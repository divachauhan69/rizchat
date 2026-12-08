import {
  SOCKET_EVENTS,
  type CallAuthAdapter,
  type CallType,
  type GroupCallReaction,
  type GroupCallRecord,
  type IceConfigResponse,
  type RTCIceCandidatePayload,
  type RTCSessionDescriptionPayload,
} from "@rizchat-calling/shared";
import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "@rizchat-calling/shared";
import { CallApiService } from "./callApiService";
import { getScreenShareUnavailableReason, mapMediaError, mapScreenShareError } from "../utils/formatters";

type GroupSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
export type GroupCallInvite = {
  callId: string;
  conversationId: string;
  callType: CallType;
  caller: { id: string; displayName: string; avatarUrl?: string | null };
};
export interface GroupCallSnapshot {
  call: GroupCallRecord | null;
  invite: GroupCallInvite | null;
  localStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  micMuted: boolean;
  cameraEnabled: boolean;
  screenShareStream: MediaStream | null;
  screenSharing: boolean;
  screenShareStarting: boolean;
  screenShareUnavailableReason: string | null;
  audioInputs: MediaDeviceInfo[];
  videoInputs: MediaDeviceInfo[];
  audioOutputs: MediaDeviceInfo[];
  selectedAudioInputId: string;
  selectedVideoInputId: string;
  signalingConnected: boolean;
  latestReaction: { userId: string; reaction: GroupCallReaction; id: number } | null;
  error: string | null;
}

const EMPTY: GroupCallSnapshot = {
  call: null,
  invite: null,
  localStream: null,
  remoteStreams: {},
  micMuted: false,
  cameraEnabled: false,
  screenShareStream: null,
  screenSharing: false,
  screenShareStarting: false,
  screenShareUnavailableReason: null,
  audioInputs: [],
  videoInputs: [],
  audioOutputs: [],
  selectedAudioInputId: "",
  selectedVideoInputId: "",
  signalingConnected: false,
  latestReaction: null,
  error: null,
};

export class GroupCallManager {
  private socket: GroupSocket | null = null;
  private ownsSocket = false;
  private snapshot: GroupCallSnapshot = { ...EMPTY };
  private listeners = new Set<() => void>();
  private peerConnections = new Map<string, RTCPeerConnection>();
  private readonly joinedCallIds = new Set<string>();
  private readonly pendingIceCandidates = new Map<string, RTCIceCandidatePayload[]>();
  private readonly requestedConversations = new Set<string>();
  private readonly boundHandlers: Array<{ event: string; handler: (...args: any[]) => void }> = [];
  private readonly apiService: CallApiService;
  private iceConfig: IceConfigResponse | null = null;
  private iceConfigExpiresAt = 0;
  private reactionId = 0;
  private screenShareTrack: MediaStreamTrack | null = null;
  private screenShareSenders: RTCRtpSender[] = [];
  private cameraTrackBeforeShare: MediaStreamTrack | null = null;

  constructor(private readonly adapter: CallAuthAdapter) {
    this.apiService = new CallApiService(adapter);
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  private setSnapshot(patch: Partial<GroupCallSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }

  private listen(event: string, handler: (...args: any[]) => void) {
    this.socket?.on(event as any, handler as any);
    this.boundHandlers.push({ event, handler });
  }

  connect() {
    const namespace = this.adapter.socketNamespace && this.adapter.socketNamespace !== "/"
      ? this.adapter.socketNamespace
      : "";
    const url = `${this.adapter.socketUrl.replace(/\/$/, "")}${namespace}`;
    this.socket = this.adapter.externalSocket as GroupSocket | undefined ?? io(url, {
      withCredentials: this.adapter.withCredentials ?? true,
      auth: this.adapter.token ? { token: this.adapter.token } : undefined,
      reconnection: true,
    });
    this.setSnapshot({
      screenShareUnavailableReason: getScreenShareUnavailableReason(
        typeof navigator === "undefined" ? null : navigator.mediaDevices
      ),
    });
    void this.refreshDevices();
    navigator.mediaDevices?.addEventListener?.("devicechange", this.handleDeviceChange);
    const ownsSocket = !this.adapter.externalSocket;
    this.listen("disconnect", () => {
      this.setSnapshot({ signalingConnected: false });
      const call = this.snapshot.call;
      if (call) {
        this.joinedCallIds.delete(call.callId);
        this.reset();
        this.requestedConversations.add(call.conversationId);
        this.setSnapshot({ error: "Signalling disconnected. Rejoin when connection returns." });
      }
    });
    this.listen(SOCKET_EVENTS.GROUP_CALL_INVITE, (invite) => {
      if (!this.snapshot.call) this.setSnapshot({ invite });
    });
    this.listen(SOCKET_EVENTS.GROUP_CALL_UPDATED, ({ call }) => {
      if (this.snapshot.call?.callId !== call.callId && !this.joinedCallIds.has(call.callId)) return;
      this.applyCallUpdate(call);
    });
    this.listen(SOCKET_EVENTS.GROUP_CALL_ENDED, ({ callId }) => {
      if (this.snapshot.call?.callId === callId) this.reset();
    });
    this.listen(SOCKET_EVENTS.GROUP_CALL_MESSAGE, ({ callId, message }) => {
      const currentCall = this.snapshot.call;
      if (!currentCall || currentCall.callId !== callId) return;
      if (!currentCall.messages.some((m) => m.id === message.id)) {
        this.setSnapshot({ call: { ...currentCall, messages: [...currentCall.messages, message] } });
      }
    });
    this.listen(SOCKET_EVENTS.GROUP_CALL_REACTION, ({ callId, userId, reaction }) => {
      if (this.snapshot.call?.callId === callId) {
        this.setSnapshot({ latestReaction: { userId, reaction, id: ++this.reactionId } });
      }
    });
    this.listen(SOCKET_EVENTS.GROUP_CALL_OFFER, (payload) => void this.handleOffer(payload));
    this.listen(SOCKET_EVENTS.GROUP_CALL_ANSWER, (payload) => void this.handleAnswer(payload));
    this.listen(SOCKET_EVENTS.GROUP_CALL_ICE_CANDIDATE, (payload) => void this.handleIce(payload));
    this.listen("connect_error", () => this.setSnapshot({
      signalingConnected: false,
      error: "Could not connect to call signalling. Check your connection.",
    }));
    this.listen("connect", () => {
      this.setSnapshot({ signalingConnected: true, error: null });
      for (const conversationId of this.requestedConversations) void this.findActive(conversationId);
    });
    this.setSnapshot({ signalingConnected: Boolean(this.socket.connected) });
    this.ownsSocket = ownsSocket;
  }

  async start(conversationId: string, callType: CallType): Promise<boolean> {
    this.setSnapshot({ error: null });
    const stream = await this.acquireMedia(callType);
    if (!stream) return false;
    await this.loadIceConfig();
    const response = await this.emitAck(SOCKET_EVENTS.GROUP_CALL_START, { conversationId, callType });
    if (!response.ok || !response.call) {
      this.stopStream(stream);
      this.setSnapshot({ error: response.error ?? "Could not start group call" });
      return false;
    }
    this.joinedCallIds.add(response.call.callId);
    this.requestedConversations.delete(response.call.conversationId);
    this.setSnapshot({ call: response.call, invite: null, localStream: stream });
    this.sendMediaState(this.snapshot.micMuted, this.snapshot.cameraEnabled, false);
    return true;
  }

  async findActive(conversationId: string) {
    this.requestedConversations.add(conversationId);
    if (!this.socket?.connected) return;
    const response = await this.emitAck(SOCKET_EVENTS.GROUP_CALL_FIND_ACTIVE, { conversationId });
    const call = response.call;
    if (!response.ok || !call || this.snapshot.call) return;
    const caller = call.participants.find((participant) => participant.id === call.callerId) ?? call.participants[0];
    if (!caller) return;
    this.setSnapshot({
      invite: {
        callId: call.callId,
        conversationId: call.conversationId,
        callType: call.callType,
        caller,
      },
    });
  }

  async join(callId: string, callType?: CallType): Promise<boolean> {
    const type = callType ?? this.snapshot.invite?.callType ?? this.snapshot.call?.callType ?? "VIDEO";
    this.setSnapshot({ error: null });
    const stream = await this.acquireMedia(type);
    if (!stream) return false;
    await this.loadIceConfig();
    const response = await this.emitAck(SOCKET_EVENTS.GROUP_CALL_JOIN, { callId });
    if (!response.ok || !response.call) {
      this.stopStream(stream);
      this.setSnapshot({ error: response.error ?? "Could not join group call" });
      return false;
    }
    this.joinedCallIds.add(callId);
    this.requestedConversations.delete(response.call.conversationId);
    this.setSnapshot({ call: response.call, invite: null, localStream: stream });
    this.sendMediaState(this.snapshot.micMuted, this.snapshot.cameraEnabled);
    for (const participant of response.call.participants) {
      if (participant.id !== this.adapter.user.id) void this.createOffer(callId, participant.id);
    }
    return true;
  }

  leave() {
    const callId = this.snapshot.call?.callId;
    if (this.snapshot.call) this.requestedConversations.delete(this.snapshot.call.conversationId);
    if (callId) this.socket?.emit(SOCKET_EVENTS.GROUP_CALL_LEAVE, { callId });
    this.reset();
  }

  dismissInvite() {
    if (this.snapshot.invite) this.requestedConversations.delete(this.snapshot.invite.conversationId);
    this.setSnapshot({ invite: null });
  }

  toggleHandRaise() {
    const participant = this.localParticipant();
    if (!participant || !this.snapshot.call) return;
    this.socket?.emit(SOCKET_EVENTS.GROUP_CALL_HAND_RAISE, {
      callId: this.snapshot.call.callId,
      handRaised: !participant.handRaised,
    });
  }

  sendReaction(reaction: GroupCallReaction) {
    if (this.snapshot.call) {
      this.socket?.emit(SOCKET_EVENTS.GROUP_CALL_REACTION, { callId: this.snapshot.call.callId, reaction });
    }
  }

  async sendMessage(text: string) {
    if (!this.snapshot.call || !text.trim()) return false;
    const response = await this.emitAck(SOCKET_EVENTS.GROUP_CALL_MESSAGE, {
      callId: this.snapshot.call.callId,
      text: text.trim(),
    });
    if (!response.ok) this.setSnapshot({ error: response.error ?? "Message was not sent" });
    return response.ok;
  }

  toggleMute() {
    const muted = !this.snapshot.micMuted;
    this.snapshot.localStream?.getAudioTracks().forEach((track) => (track.enabled = !muted));
    this.setSnapshot({ micMuted: muted });
    this.sendMediaState(muted, this.snapshot.screenSharing || this.snapshot.cameraEnabled);
  }

  async toggleCamera() {
    const enabled = !this.snapshot.cameraEnabled;
    const stream = this.snapshot.localStream;
    if (!stream) return;
    let tracks = stream.getVideoTracks();
    if (enabled && tracks.length === 0) {
      try {
        const cameraStream = await navigator.mediaDevices.getUserMedia({
          video: this.snapshot.selectedVideoInputId
            ? { deviceId: { exact: this.snapshot.selectedVideoInputId } }
            : { facingMode: "user" },
          audio: false,
        });
        const track = cameraStream.getVideoTracks()[0];
        if (!track) {
          this.stopStream(cameraStream);
          this.setSnapshot({ error: "No camera track is available." });
          return;
        }
        stream.addTrack(track);
        tracks = [track];
        if (this.snapshot.screenSharing) {
          this.cameraTrackBeforeShare = track;
        } else {
          const senders = this.getVideoSenders();
          await Promise.all(senders.map((sender) => sender.replaceTrack(track)));
        }
      } catch (error) {
        this.setSnapshot({ error: mapMediaError(error, "VIDEO") });
        return;
      }
    }
    tracks.forEach((track) => (track.enabled = enabled));
    this.setSnapshot({ cameraEnabled: enabled });
    this.sendMediaState(this.snapshot.micMuted, this.snapshot.screenSharing || enabled);
  }

  private localParticipant() {
    return this.snapshot.call?.participants.find((p) => p.id === this.adapter.user.id);
  }

  private async acquireMedia(callType: CallType) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: callType === "VIDEO",
      });
      this.setSnapshot({ cameraEnabled: stream.getVideoTracks().length > 0, micMuted: false, error: null });
      void this.refreshDevices();
      return stream;
    } catch (error) {
      if (callType === "VIDEO") {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          this.setSnapshot({
            cameraEnabled: false,
            micMuted: false,
            error: `${mapMediaError(error, "VIDEO")} Continuing with audio only.`,
          });
          void this.refreshDevices();
          return audioOnly;
        } catch (audioError) {
          this.setSnapshot({ error: mapMediaError(audioError, "AUDIO") });
          return null;
        }
      }
      this.setSnapshot({ error: mapMediaError(error, "AUDIO") });
      return null;
    }
  }

  private handleDeviceChange = () => {
    void this.refreshDevices();
  };

  async refreshDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      this.setSnapshot({
        audioInputs: devices.filter((device) => device.kind === "audioinput"),
        videoInputs: devices.filter((device) => device.kind === "videoinput"),
        audioOutputs: devices.filter((device) => device.kind === "audiooutput"),
      });
    } catch {
      this.setSnapshot({ error: "Could not read available audio and video devices." });
    }
  }

  async switchMicrophone(deviceId: string) {
    this.setSnapshot({ selectedAudioInputId: deviceId });
    const stream = this.snapshot.localStream;
    if (!stream) return;
    try {
      const next = await navigator.mediaDevices.getUserMedia({
        audio: deviceId ? { deviceId: { exact: deviceId } } : true,
        video: false,
      });
      const track = next.getAudioTracks()[0];
      if (!track) {
        this.stopStream(next);
        this.setSnapshot({ error: "The selected microphone is unavailable." });
        return;
      }
      track.enabled = !this.snapshot.micMuted;
      const oldTracks = stream.getAudioTracks();
      const senders = this.getAudioSenders();
      await Promise.all(senders.map((sender) => sender.replaceTrack(track)));
      oldTracks.forEach((oldTrack) => {
        stream.removeTrack(oldTrack);
        oldTrack.stop();
      });
      stream.addTrack(track);
      this.setSnapshot({ error: null });
      this.sendMediaState(this.snapshot.micMuted, this.snapshot.screenSharing || this.snapshot.cameraEnabled);
    } catch (error) {
      this.setSnapshot({ error: mapMediaError(error, "AUDIO") });
    }
  }

  async switchCamera(deviceId: string) {
    this.setSnapshot({ selectedVideoInputId: deviceId });
    const stream = this.snapshot.localStream;
    if (!stream) return;
    try {
      const next = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: "user" },
      });
      const track = next.getVideoTracks()[0];
      if (!track) {
        this.stopStream(next);
        this.setSnapshot({ error: "The selected camera is unavailable." });
        return;
      }
      track.enabled = this.snapshot.cameraEnabled;
      const oldTracks = stream.getVideoTracks();
      if (this.snapshot.screenSharing) {
        this.cameraTrackBeforeShare = track;
      } else {
        const senders = this.getVideoSenders();
        await Promise.all(senders.map((sender) => sender.replaceTrack(track)));
      }
      oldTracks.forEach((oldTrack) => {
        stream.removeTrack(oldTrack);
        oldTrack.stop();
      });
      stream.addTrack(track);
      this.setSnapshot({ error: null });
    } catch (error) {
      this.setSnapshot({ error: mapMediaError(error, "VIDEO") });
    }
  }

  async toggleScreenShare() {
    if (this.snapshot.screenSharing) {
      await this.stopScreenShare();
      return true;
    }
    return this.startScreenShare();
  }

  private async startScreenShare() {
    const unavailable = getScreenShareUnavailableReason(navigator.mediaDevices);
    if (unavailable) {
      this.setSnapshot({ screenShareUnavailableReason: unavailable, error: unavailable });
      return false;
    }
    const call = this.snapshot.call;
    const stream = this.snapshot.localStream;
    const senders = this.getVideoSenders();
    if (!call || !stream || senders.length === 0) {
      this.setSnapshot({ error: "Screen sharing is available after the call connects." });
      return false;
    }
    this.setSnapshot({ screenShareStarting: true, error: null });
    let displayStream: MediaStream | null = null;
    try {
      displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const track = displayStream.getVideoTracks()[0];
      if (!track) {
        this.stopStream(displayStream);
        this.setSnapshot({ screenShareStarting: false, error: "The selected screen did not provide video." });
        return false;
      }
      await Promise.all(senders.map((sender) => sender.replaceTrack(track)));
      this.screenShareTrack = track;
      this.screenShareSenders = senders;
      this.cameraTrackBeforeShare = stream.getVideoTracks()[0] ?? null;
      track.addEventListener("ended", this.handleScreenShareEnded, { once: true });
      this.setSnapshot({
        screenShareStream: displayStream,
        screenSharing: true,
        screenShareStarting: false,
        error: null,
      });
      this.sendMediaState(this.snapshot.micMuted, true, true);
      return true;
    } catch (error) {
      if (displayStream) this.stopStream(displayStream);
      this.setSnapshot({ screenShareStarting: false, error: mapScreenShareError(error) });
      return false;
    }
  }

  private async stopScreenShare() {
    const displayStream = this.snapshot.screenShareStream;
    const cameraTrack = this.cameraTrackBeforeShare;
    const wasSharing = this.snapshot.screenSharing;
    try {
      if (wasSharing) {
        await Promise.all(this.screenShareSenders.map((sender) =>
          sender.replaceTrack(cameraTrack?.readyState === "live" ? cameraTrack : null)
        ));
      }
    } catch {
      this.setSnapshot({ error: "Screen sharing stopped, but the camera could not be restored." });
    } finally {
      if (displayStream) this.stopStream(displayStream);
      else this.screenShareTrack?.stop();
      this.screenShareTrack = null;
      this.screenShareSenders = [];
      this.cameraTrackBeforeShare = null;
      this.setSnapshot({ screenShareStream: null, screenSharing: false, screenShareStarting: false });
      this.sendMediaState(this.snapshot.micMuted, this.snapshot.cameraEnabled);
    }
  }

  private handleScreenShareEnded = () => {
    void this.stopScreenShare();
  };

  private getAudioSenders() {
    return Array.from(this.peerConnections.values())
      .flatMap((pc) => pc.getSenders())
      .filter((sender) => sender.track?.kind === "audio");
  }

  private getVideoSenders() {
    return Array.from(this.peerConnections.values())
      .map((pc) =>
        pc.getSenders().find((sender) => sender.track?.kind === "video") ??
        pc.getTransceivers().find((transceiver) => transceiver.receiver.track.kind === "video")?.sender
      )
      .filter((sender): sender is RTCRtpSender => Boolean(sender));
  }

  private sendMediaState(
    micMuted: boolean,
    cameraEnabled: boolean,
    screenSharing = this.snapshot.screenSharing
  ) {
    const callId = this.snapshot.call?.callId;
    if (callId) this.socket?.emit(SOCKET_EVENTS.GROUP_CALL_MEDIA_STATE, {
      callId,
      micMuted,
      cameraEnabled,
      screenSharing,
    });
  }

  private async loadIceConfig() {
    if (this.iceConfig && Date.now() < this.iceConfigExpiresAt) return;
    try {
      this.iceConfig = await this.apiService.getIceConfig();
      this.iceConfigExpiresAt = Date.now() + this.iceConfig.ttlSeconds * 1000;
    } catch {
      this.iceConfig = { iceServers: [], iceTransportPolicy: "all", ttlSeconds: 0 };
      this.iceConfigExpiresAt = Date.now() + 30_000;
    }
  }

  private emitAck(
    event:
      | typeof SOCKET_EVENTS.GROUP_CALL_START
      | typeof SOCKET_EVENTS.GROUP_CALL_FIND_ACTIVE
      | typeof SOCKET_EVENTS.GROUP_CALL_JOIN
      | typeof SOCKET_EVENTS.GROUP_CALL_MESSAGE,
    payload: unknown
  ): Promise<{ ok: boolean; call?: GroupCallRecord; error?: string }> {
    if (!this.socket?.connected) return Promise.resolve({ ok: false, error: "Signalling is disconnected" });
    return new Promise((resolve) => this.socket?.emit(event as any, payload as any, resolve as any));
  }

  private applyCallUpdate(call: GroupCallRecord) {
    if (call.status === "ENDED" || !call.participants.some((p) => p.id === this.adapter.user.id)) {
      this.reset();
      return;
    }
    const activeIds = new Set(call.participants.map((p) => p.id));
    for (const [userId, pc] of this.peerConnections) {
      if (!activeIds.has(userId)) {
        pc.close();
        this.peerConnections.delete(userId);
        this.pendingIceCandidates.delete(userId);
      }
    }
    const remoteStreams = Object.fromEntries(
      Object.entries(this.snapshot.remoteStreams).filter(([userId]) => activeIds.has(userId))
    );
    this.setSnapshot({ call, remoteStreams });
  }

  private createPeer(callId: string, userId: string) {
    const existing = this.peerConnections.get(userId);
    if (existing) return existing;
    const pc = new RTCPeerConnection({
      iceServers: this.iceConfig?.iceServers ?? [],
      iceTransportPolicy: this.iceConfig?.iceTransportPolicy ?? "all",
    });
    this.peerConnections.set(userId, pc);
    this.snapshot.localStream?.getTracks().forEach((track) => pc.addTrack(track, this.snapshot.localStream!));
    if (!this.snapshot.localStream?.getVideoTracks().length) {
      pc.addTransceiver("video", { direction: "sendrecv" });
    }
    pc.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      this.setSnapshot({ remoteStreams: { ...this.snapshot.remoteStreams, [userId]: stream } });
    };
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.socket?.emit(SOCKET_EVENTS.GROUP_CALL_ICE_CANDIDATE, {
          callId,
          targetUserId: userId,
          candidate: event.candidate.toJSON() as RTCIceCandidatePayload,
        });
      }
    };
    return pc;
  }

  private async createOffer(callId: string, userId: string) {
    if (!this.snapshot.localStream || this.peerConnections.has(userId)) return;
    const pc = this.createPeer(callId, userId);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.socket?.emit(SOCKET_EVENTS.GROUP_CALL_OFFER, {
      callId,
      targetUserId: userId,
      sdp: { type: offer.type, sdp: offer.sdp },
    });
  }

  private async handleOffer(payload: {
    callId: string;
    fromUserId: string;
    sdp: RTCSessionDescriptionPayload;
  }) {
    if (this.snapshot.call?.callId !== payload.callId || !this.snapshot.localStream) return;
    const pc = this.createPeer(payload.callId, payload.fromUserId);
    await pc.setRemoteDescription(payload.sdp as RTCSessionDescriptionInit);
    await this.flushPendingIce(payload.fromUserId, pc);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    this.socket?.emit(SOCKET_EVENTS.GROUP_CALL_ANSWER, {
      callId: payload.callId,
      targetUserId: payload.fromUserId,
      sdp: { type: answer.type, sdp: answer.sdp },
    });
  }

  private async handleAnswer(payload: {
    callId: string;
    fromUserId: string;
    sdp: RTCSessionDescriptionPayload;
  }) {
    if (this.snapshot.call?.callId !== payload.callId) return;
    const pc = this.peerConnections.get(payload.fromUserId);
    if (pc) {
      await pc.setRemoteDescription(payload.sdp as RTCSessionDescriptionInit);
      await this.flushPendingIce(payload.fromUserId, pc);
    }
  }

  private async handleIce(payload: {
    callId: string;
    fromUserId: string;
    candidate: RTCIceCandidatePayload;
  }) {
    if (this.snapshot.call?.callId !== payload.callId) return;
    if (!payload.candidate) return;
    const pc = this.peerConnections.get(payload.fromUserId) ??
      (this.snapshot.localStream ? this.createPeer(payload.callId, payload.fromUserId) : undefined);
    if (!pc?.remoteDescription) {
      const pending = this.pendingIceCandidates.get(payload.fromUserId) ?? [];
      pending.push(payload.candidate);
      this.pendingIceCandidates.set(payload.fromUserId, pending);
    } else {
      await pc.addIceCandidate(payload.candidate as RTCIceCandidateInit);
    }
  }

  private async flushPendingIce(userId: string, pc: RTCPeerConnection) {
    const candidates = this.pendingIceCandidates.get(userId) ?? [];
    this.pendingIceCandidates.delete(userId);
    for (const candidate of candidates) {
      await pc.addIceCandidate(candidate as RTCIceCandidateInit);
    }
  }

  private stopStream(stream: MediaStream) {
    stream.getTracks().forEach((track) => track.stop());
  }

  private reset() {
    const callId = this.snapshot.call?.callId;
    if (callId) this.joinedCallIds.delete(callId);
    for (const pc of this.peerConnections.values()) pc.close();
    this.peerConnections.clear();
    this.pendingIceCandidates.clear();
    this.requestedConversations.clear();
    if (this.snapshot.screenShareStream) this.stopStream(this.snapshot.screenShareStream);
    if (this.snapshot.localStream) this.stopStream(this.snapshot.localStream);
    this.screenShareTrack = null;
    this.screenShareSenders = [];
    this.cameraTrackBeforeShare = null;
    this.setSnapshot({
      ...EMPTY,
      audioInputs: this.snapshot.audioInputs,
      videoInputs: this.snapshot.videoInputs,
      audioOutputs: this.snapshot.audioOutputs,
      selectedAudioInputId: this.snapshot.selectedAudioInputId,
      selectedVideoInputId: this.snapshot.selectedVideoInputId,
      signalingConnected: Boolean(this.socket?.connected),
      screenShareUnavailableReason: getScreenShareUnavailableReason(
        typeof navigator === "undefined" ? null : navigator.mediaDevices
      ),
    });
  }

  destroy() {
    this.reset();
    navigator.mediaDevices?.removeEventListener?.("devicechange", this.handleDeviceChange);
    if (this.socket && this.ownsSocket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
    } else if (this.socket) {
      for (const { event, handler } of this.boundHandlers) {
        this.socket.off(event as any, handler as any);
      }
    }
    this.boundHandlers.length = 0;
    this.socket = null;
    this.ownsSocket = false;
  }
}
