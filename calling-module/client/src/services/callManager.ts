import {
  SOCKET_EVENTS,
  isTerminalCallState,
  type CallAuthAdapter,
  type CallEndReason,
  type CallParticipantProfile,
  type CallReaction,
  type CallRecord,
  type CallStatus,
  type CallType,
  type ConnectionQuality,
  type IceServerConfig,
  type RTCIceCandidatePayload,
  type RTCSessionDescriptionPayload,
} from "@rizchat-calling/shared";
import {
  getScreenShareUnavailableReason,
  mapMediaError,
  mapScreenShareError,
} from "../utils/formatters";
import { CallApiService } from "./callApiService";
import { CallSignalingService, type CallingSocket } from "./callSignalingService";

export interface CallManagerSnapshot {
  callState: CallStatus;
  activeCall: CallRecord | null;
  participantInvite: { call: CallRecord; caller: CallParticipantProfile } | null;
  endedCall: CallRecord | null;
  remoteParticipant: CallParticipantProfile | null;
  localStream: MediaStream | null;
  screenShareStream: MediaStream | null;
  screenSharing: boolean;
  screenShareStarting: boolean;
  screenShareUnavailableReason: string | null;
  remoteStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  micMuted: boolean;
  cameraEnabled: boolean;
  remoteMicMuted: boolean;
  remoteCameraEnabled: boolean;
  connectionQuality: ConnectionQuality;
  iceConnectionState: RTCIceConnectionState;
  peerConnectionState: RTCPeerConnectionState;
  mediaError: string | null;
  signalingError: string | null;
  signalingConnected: boolean;
  onlineUserIds: string[];
  audioInputs: MediaDeviceInfo[];
  videoInputs: MediaDeviceInfo[];
  audioOutputs: MediaDeviceInfo[];
  selectedAudioInputId: string;
  selectedVideoInputId: string;
  durationSeconds: number;
  latestReaction: { userId: string; reaction: CallReaction; id: number } | null;
}

const DEFAULT_SNAPSHOT: CallManagerSnapshot = {
  callState: "IDLE",
  activeCall: null,
  participantInvite: null,
  endedCall: null,
  remoteParticipant: null,
  localStream: null,
  screenShareStream: null,
  screenSharing: false,
  screenShareStarting: false,
  screenShareUnavailableReason: null,
  remoteStream: null,
  remoteStreams: {},
  micMuted: false,
  cameraEnabled: false,
  remoteMicMuted: false,
  remoteCameraEnabled: false,
  connectionQuality: "unknown",
  iceConnectionState: "new",
  peerConnectionState: "new",
  mediaError: null,
  signalingError: null,
  signalingConnected: false,
  onlineUserIds: [],
  audioInputs: [],
  videoInputs: [],
  audioOutputs: [],
  selectedAudioInputId: "",
  selectedVideoInputId: "",
  durationSeconds: 0,
  latestReaction: null,
};

function getAudioConstraints(deviceId?: string): MediaTrackConstraints {
  return {
    ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    autoGainControl: false,
    channelCount: { ideal: 1 },
    echoCancellation: true,
    noiseSuppression: true,
    sampleRate: { ideal: 48000 },
  };
}

function getVideoConstraints(deviceId?: string): MediaTrackConstraints {
  return {
    ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: "user" }),
    width: { ideal: 1280, max: 1280 },
    height: { ideal: 720, max: 720 },
    frameRate: { ideal: 24, max: 30 },
  };
}

function getVideoSender(pc: RTCPeerConnection | null): RTCRtpSender | null {
  if (!pc) return null;
  return (
    pc.getSenders().find((sender) => sender.track?.kind === "video") ??
    pc.getTransceivers().find((transceiver) => transceiver.receiver.track.kind === "video")?.sender ??
    null
  );
}

export class CallManager {
  private snapshot: CallManagerSnapshot = { ...DEFAULT_SNAPSHOT };
  private readonly listeners = new Set<() => void>();
  private readonly apiService: CallApiService;
  private readonly signaling: CallSignalingService;

  private pc: RTCPeerConnection | null = null;
  private pendingIceCandidates = new Map<string, RTCIceCandidatePayload[]>();
  private readonly peerConnections = new Map<string, RTCPeerConnection>();
  private durationTimer: ReturnType<typeof setInterval> | null = null;
  private iceRestartTimer: ReturnType<typeof setTimeout> | null = null;
  private statsTimer: ReturnType<typeof setInterval> | null = null;
  private socket: CallingSocket | null = null;
  private socketListenersBound = false;
  private isCaller = false;
  private destroyed = false;
  private screenShareRequestId = 0;
  private screenShareTrack: MediaStreamTrack | null = null;
  private screenShareSenders: RTCRtpSender[] = [];
  private cameraTrackBeforeShare: MediaStreamTrack | null = null;
  private reactionId = 0;

  constructor(private readonly adapter: CallAuthAdapter) {
    this.apiService = new CallApiService(adapter);
    this.signaling = new CallSignalingService();
    this.snapshot = {
      ...DEFAULT_SNAPSHOT,
      screenShareUnavailableReason: getScreenShareUnavailableReason(
        typeof navigator === "undefined" ? null : navigator.mediaDevices
      ),
    };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): CallManagerSnapshot => this.snapshot;

  getApiService(): CallApiService {
    return this.apiService;
  }

  private setSnapshot(patch: Partial<CallManagerSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }

  connect() {
    this.destroyed = false;
    const sock = this.signaling.connect(this.adapter);
    this.socket = sock;

    if (!this.socketListenersBound) {
      this.socketListenersBound = true;
      this.bindSocketEvents(sock);
    }
    this.setSnapshot({ signalingConnected: sock.connected });
    void this.refreshDevices();
    window.addEventListener("online", this.handleNetworkOnline);
    navigator.mediaDevices?.addEventListener?.("devicechange", this.handleDeviceChange);
  }

  destroy() {
    this.destroyed = true;
    window.removeEventListener("online", this.handleNetworkOnline);
    navigator.mediaDevices?.removeEventListener?.("devicechange", this.handleDeviceChange);
    this.cleanupCallResources();
    this.signaling.disconnect();
    this.socket = null;
    this.socketListenersBound = false;
  }

  private handleDeviceChange = () => {
    void this.refreshDevices();
  };

  private handleNetworkOnline = () => {
    if (this.pc && this.snapshot.activeCall && this.isCaller) {
      void this.triggerIceRestart();
    }
  };

  async refreshDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      this.setSnapshot({
        audioInputs: devices.filter((d) => d.kind === "audioinput"),
        videoInputs: devices.filter((d) => d.kind === "videoinput"),
        audioOutputs: devices.filter((d) => d.kind === "audiooutput"),
      });
    } catch {
      // Ignore enumerate failures before permission is granted
    }
  }

  async acquireLocalMedia(callType: CallType): Promise<MediaStream | null> {
    this.setSnapshot({ mediaError: null });
    const wantVideo = callType === "VIDEO";
    const audioConstraint = getAudioConstraints(this.snapshot.selectedAudioInputId);
    const videoConstraint = wantVideo
      ? getVideoConstraints(this.snapshot.selectedVideoInputId)
      : false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraint,
        video: videoConstraint,
      });
      this.stopStream(this.snapshot.localStream);
      const audioTrack = stream.getAudioTracks()[0];
      const videoTrack = stream.getVideoTracks()[0];
      if (audioTrack) audioTrack.contentHint = "speech";
      if (videoTrack) videoTrack.contentHint = "motion";
      this.setSnapshot({
        localStream: stream,
        micMuted: false,
        cameraEnabled: Boolean(videoTrack),
        selectedAudioInputId: audioTrack?.getSettings()?.deviceId ?? this.snapshot.selectedAudioInputId,
        selectedVideoInputId: videoTrack?.getSettings()?.deviceId ?? this.snapshot.selectedVideoInputId,
      });
      void this.refreshDevices();
      return stream;
    } catch (err) {
      if (wantVideo) {
        // Fallback to audio-only if camera failed or is busy
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({
            audio: audioConstraint,
            video: false,
          });
          this.stopStream(this.snapshot.localStream);
          this.setSnapshot({
            localStream: audioOnly,
            micMuted: false,
            cameraEnabled: false,
            mediaError: `${mapMediaError(err, "VIDEO")} Continuing with audio only.`,
          });
          void this.refreshDevices();
          return audioOnly;
        } catch (audioErr) {
          this.setSnapshot({ mediaError: mapMediaError(audioErr, "AUDIO") });
          return null;
        }
      }
      this.setSnapshot({ mediaError: mapMediaError(err, "AUDIO") });
      return null;
    }
  }

  async startCall(recipient: CallParticipantProfile, callType: CallType): Promise<boolean> {
    if (this.snapshot.callState !== "IDLE") {
      this.setSnapshot({ signalingError: "Finish or close the current call first." });
      return false;
    }
    this.isCaller = true;
    this.setSnapshot({
      endedCall: null,
      participantInvite: null,
      signalingError: null,
      mediaError: null,
      callState: "INITIATING",
      remoteParticipant: recipient,
      remoteCameraEnabled: callType === "VIDEO",
      remoteMicMuted: false,
    });

    const stream = await this.acquireLocalMedia(callType);
    if (!stream) {
      this.setSnapshot({ callState: "IDLE", remoteParticipant: null });
      return false;
    }

    const requestId =
      globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const ack = await this.signaling.initiateCall({
      receiverId: recipient.id,
      callType,
      clientRequestId: requestId,
    });

    if (!ack.ok || !ack.call) {
      this.stopStream(this.snapshot.localStream);
      if (ack.code === "BUSY" && ack.call) {
        this.setSnapshot({
          localStream: null,
          callState: "BUSY",
          activeCall: null,
          endedCall: ack.call,
          signalingError: ack.error ?? "Recipient is busy",
        });
      } else {
        this.setSnapshot({
          localStream: null,
          callState: "IDLE",
          activeCall: null,
          remoteParticipant: null,
          signalingError: ack.error ?? "Unable to initiate call",
        });
      }
      return false;
    }

    this.setSnapshot({
      activeCall: ack.call,
      callState: ack.call.status,
      signalingError: null,
    });
    this.sendCurrentMediaState(ack.call.callId);
    return true;
  }

  async acceptIncomingCall(): Promise<boolean> {
    const call = this.snapshot.activeCall;
    if (!call || this.snapshot.callState !== "INCOMING") return false;
    this.isCaller = false;
    this.setSnapshot({ callState: "ACCEPTING", participantInvite: null, signalingError: null });

    const stream = await this.acquireLocalMedia(call.callType);
    if (!stream) {
      await this.rejectIncomingCall();
      return false;
    }

    const peerId = call.callerId === this.adapter.user.id ? call.receiverId : call.callerId;
    await this.setupPeerConnection(call.callId, peerId, stream);

    const ack = await this.signaling.acceptCall(call.callId);
    if (!ack.ok || !ack.call) {
      this.cleanupCallResources();
      this.setSnapshot({
        callState: "IDLE",
        activeCall: null,
        remoteParticipant: null,
        signalingError: ack.error ?? "Call could not be accepted",
      });
      return false;
    }

    this.setSnapshot({ activeCall: ack.call, callState: ack.call.status });
    this.sendCurrentMediaState(ack.call.callId);
    return true;
  }

  async inviteParticipant(targetUserId: string): Promise<boolean> {
    const call = this.snapshot.activeCall;
    if (!call || call.heldBy || this.snapshot.callState !== "CONNECTED") return false;
    try {
      const ack = await this.signaling.inviteParticipant(call.callId, targetUserId);
      if (!ack.ok || !ack.call) {
        this.setSnapshot({ signalingError: ack.error ?? "Unable to invite this person." });
        return false;
      }
      this.setSnapshot({ activeCall: ack.call, signalingError: null });
      return true;
    } catch (error) {
      this.setSnapshot({
        signalingError: error instanceof Error && error.message
          ? error.message
          : "Unable to invite this person. Check your connection and try again.",
      });
      return false;
    }
  }

  async acceptParticipantInvite(): Promise<boolean> {
    const invite = this.snapshot.participantInvite;
    if (!invite || this.snapshot.callState !== "IDLE") return false;
    this.setSnapshot({
      participantInvite: null,
      activeCall: invite.call,
      remoteParticipant: invite.caller,
      callState: "CONNECTING",
      signalingError: null,
      mediaError: null,
    });
    const stream = await this.acquireLocalMedia(invite.call.callType);
    if (!stream) {
      this.setSnapshot({
        participantInvite: invite,
        activeCall: null,
        remoteParticipant: null,
        callState: "IDLE",
        signalingError: this.snapshot.mediaError ?? "Microphone access is required to join this call.",
      });
      return false;
    }
    const ack = await this.signaling.acceptParticipantInvite(invite.call.callId);
    if (!ack.ok || !ack.call) {
      this.cleanupCallResources();
      this.setSnapshot({
        callState: "IDLE",
        activeCall: null,
        participantInvite: invite,
        remoteParticipant: null,
        signalingError: ack.error ?? "Unable to join this call.",
      });
      return false;
    }
    this.setSnapshot({ activeCall: ack.call, callState: "CONNECTING" });
    this.sendCurrentMediaState(ack.call.callId);
    return true;
  }

  async rejectParticipantInvite() {
    const invite = this.snapshot.participantInvite;
    if (!invite) return;
    const ack = await this.signaling.rejectParticipantInvite(invite.call.callId);
    this.setSnapshot({ participantInvite: null, signalingError: ack.ok ? null : ack.error });
  }

  async toggleHandRaise(): Promise<boolean> {
    const call = this.snapshot.activeCall;
    if (!call) return false;
    const ack = await this.signaling.setHandRaised(
      call.callId,
      !call.raisedHands?.includes(this.adapter.user.id)
    );
    if (!ack.ok || !ack.call) {
      this.setSnapshot({ signalingError: ack.error ?? "Unable to update your raised hand." });
      return false;
    }
    this.setSnapshot({ activeCall: ack.call, signalingError: null });
    return true;
  }

  async sendReaction(reaction: CallReaction): Promise<boolean> {
    const call = this.snapshot.activeCall;
    if (!call) return false;
    const ack = await this.signaling.sendReaction(call.callId, reaction);
    if (!ack.ok) {
      this.setSnapshot({ signalingError: ack.error ?? "Unable to send reaction." });
      return false;
    }
    return true;
  }

  async sendMessage(text: string): Promise<boolean> {
    const call = this.snapshot.activeCall;
    if (!call || !text.trim()) return false;
    const ack = await this.signaling.sendMessage(call.callId, text);
    if (!ack.ok || !ack.call) {
      this.setSnapshot({ signalingError: ack.error ?? "Message was not sent." });
      return false;
    }
    this.setSnapshot({ activeCall: ack.call, signalingError: null });
    return true;
  }

  private sendCurrentMediaState(callId: string) {
    this.signaling.sendMediaState({
      callId,
      micMuted: this.snapshot.micMuted,
      cameraEnabled: this.snapshot.screenSharing || this.snapshot.cameraEnabled,
      screenSharing: this.snapshot.screenSharing,
    });
  }

  async rejectIncomingCall() {
    const call = this.snapshot.activeCall;
    if (!call) return;
    const ack = await this.signaling.rejectCall(call.callId);
    this.finishCallToSummary(
      ack.call ?? { ...call, status: "REJECTED", endReason: "rejected", endedAt: new Date().toISOString() },
      false
    );
  }

  async cancelOutgoingCall() {
    const call = this.snapshot.activeCall;
    if (!call) {
      this.cleanupCallResources();
      this.setSnapshot({ callState: "IDLE", remoteParticipant: null });
      return;
    }
    const ack = await this.signaling.cancelCall(call.callId);
    this.finishCallToSummary(
      ack.call ?? { ...call, status: "CANCELLED", endReason: "cancelled", endedAt: new Date().toISOString() },
      false
    );
  }

  async endActiveCall(reason: CallEndReason = "completed") {
    const call = this.snapshot.activeCall;
    if (!call) {
      this.cleanupCallResources();
      this.setSnapshot({ callState: "IDLE", remoteParticipant: null });
      return;
    }
    if ((call.participants?.length ?? 2) > 2) {
      const ack = await this.signaling.leaveCall(call.callId, reason);
      if (!ack.ok) {
        this.setSnapshot({ signalingError: ack.error ?? "Unable to leave this call." });
        return;
      }
      this.cleanupCallResources();
      this.setSnapshot({
        callState: "IDLE",
        activeCall: null,
        endedCall: null,
        remoteParticipant: null,
        durationSeconds: 0,
        signalingError: null,
      });
      return;
    }
    const ack = await this.signaling.endCall(call.callId, reason);
    this.finishCallToSummary(
      ack.call ?? { ...call, status: "ENDED", endReason: reason, endedAt: new Date().toISOString() },
      true
    );
  }

  dismissEndedScreen() {
    this.setSnapshot({
      callState: "IDLE",
      activeCall: null,
      endedCall: null,
      remoteParticipant: null,
      durationSeconds: 0,
      signalingError: null,
      mediaError: null,
    });
  }

  toggleMute() {
    const stream = this.snapshot.localStream;
    if (!stream) return;
    const nextMuted = !this.snapshot.micMuted;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted && !this.snapshot.activeCall?.heldBy;
    });
    this.setSnapshot({ micMuted: nextMuted });
    if (this.snapshot.activeCall) {
      this.signaling.sendMediaState({
        callId: this.snapshot.activeCall.callId,
        micMuted: nextMuted,
        cameraEnabled: this.snapshot.screenSharing || this.snapshot.cameraEnabled,
        screenSharing: this.snapshot.screenSharing,
      });
    }
  }

  sendDtmfTone(tone: string): boolean {
    if (!/^[0-9*#]$/.test(tone)) {
      this.setSnapshot({ signalingError: "Choose a valid keypad tone." });
      return false;
    }

    const sender = this.pc?.getSenders().find((candidate) => candidate.track?.kind === "audio");
    if (!sender?.dtmf?.canInsertDTMF) {
      this.setSnapshot({ signalingError: "Keypad tones are not supported by this browser." });
      return false;
    }

    try {
      sender.dtmf.insertDTMF(tone);
      this.setSnapshot({ signalingError: null });
      return true;
    } catch (error) {
      this.setSnapshot({
        signalingError: error instanceof Error ? error.message : "Unable to send keypad tone.",
      });
      return false;
    }
  }

  async toggleHold(): Promise<boolean> {
    const call = this.snapshot.activeCall;
    if (!call || call.callType !== "AUDIO" || this.snapshot.callState !== "CONNECTED") return false;

    const resuming = call.heldBy === this.adapter.user.id;
    if (call.heldBy && !resuming) {
      this.setSnapshot({ signalingError: "The other participant has put the call on hold." });
      return false;
    }

    const ack = resuming
      ? await this.signaling.resumeCall(call.callId)
      : await this.signaling.holdCall(call.callId);
    if (!ack.ok || !ack.call) {
      this.setSnapshot({ signalingError: ack.error ?? "Unable to update call hold state." });
      return false;
    }

    this.applyCallHoldState(ack.call);
    this.setSnapshot({ signalingError: null });
    return true;
  }

  private applyCallHoldState(call: CallRecord) {
    this.snapshot.localStream?.getAudioTracks().forEach((track) => {
      track.enabled = !this.snapshot.micMuted && !call.heldBy;
    });
    this.setSnapshot({ activeCall: call });
  }

  async toggleCamera() {
    const stream = this.snapshot.localStream;
    if (!stream) return;
    const videoTracks = stream.getVideoTracks();
    if (videoTracks.length === 0) {
      // Try enabling camera mid-call if permission becomes available
      try {
        const extra = await navigator.mediaDevices.getUserMedia({
          video: getVideoConstraints(this.snapshot.selectedVideoInputId),
        });
        const newTrack = extra.getVideoTracks()[0];
        if (newTrack) {
          newTrack.contentHint = "motion";
          stream.addTrack(newTrack);
          const videoSenders = this.getVideoSenders();
          if (videoSenders.length > 0) {
            await Promise.all(videoSenders.map((sender) => sender.replaceTrack(newTrack)));
          } else {
            for (const pc of this.peerConnections.values()) pc.addTrack(newTrack, stream);
          }
          this.setSnapshot({ cameraEnabled: true, mediaError: null });
          if (this.snapshot.activeCall) {
            this.signaling.sendMediaState({
              callId: this.snapshot.activeCall.callId,
              micMuted: this.snapshot.micMuted,
              cameraEnabled: true,
              screenSharing: this.snapshot.screenSharing,
            });
          }
        }
      } catch (err) {
        this.setSnapshot({ mediaError: mapMediaError(err, "VIDEO") });
      }
      return;
    }

    const nextEnabled = !this.snapshot.cameraEnabled;
    videoTracks.forEach((track) => {
      track.enabled = nextEnabled;
    });
    this.setSnapshot({ cameraEnabled: nextEnabled });
    if (this.snapshot.activeCall) {
      this.signaling.sendMediaState({
        callId: this.snapshot.activeCall.callId,
        micMuted: this.snapshot.micMuted,
        cameraEnabled: this.snapshot.screenSharing || nextEnabled,
        screenSharing: this.snapshot.screenSharing,
      });
    }
  }

  async toggleScreenShare() {
    if (this.snapshot.screenSharing) {
      await this.stopScreenShare();
      return;
    }
    await this.startScreenShare();
  }

  async startScreenShare(): Promise<boolean> {
    if (this.snapshot.screenSharing) return true;
    if (this.snapshot.screenShareStarting) return false;

    const unavailableReason = getScreenShareUnavailableReason(
      typeof navigator === "undefined" ? null : navigator.mediaDevices
    );
    if (unavailableReason) {
      this.setSnapshot({ screenShareUnavailableReason: unavailableReason, mediaError: unavailableReason });
      return false;
    }
    const call = this.snapshot.activeCall;
    if (!call || this.getPeerConnections().length === 0) {
      this.setSnapshot({ mediaError: "Screen sharing is available after a call connects." });
      return false;
    }

    const senders = this.getVideoSenders();
    const cameraTrack = senders[0]?.track ?? null;
    if (senders.length === 0 || !cameraTrack) {
      if (call.callType === "VIDEO") {
        this.setSnapshot({
          mediaError: "Turn on your camera before sharing so the video call can carry your screen.",
        });
        return false;
      }
      if (senders.length === 0) {
        this.setSnapshot({ mediaError: "This call does not support screen sharing." });
        return false;
      }
    }

    const requestId = ++this.screenShareRequestId;
    this.setSnapshot({ mediaError: null, screenShareStarting: true });
    let displayStream: MediaStream | null = null;
    try {
      displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const displayTrack = displayStream.getVideoTracks()[0];
      if (!displayTrack) {
        this.stopStream(displayStream);
        if (requestId === this.screenShareRequestId) {
          this.setSnapshot({
            screenShareStarting: false,
            mediaError: "The selected screen did not provide a video track.",
          });
        }
        return false;
      }

      if (
        requestId !== this.screenShareRequestId ||
        this.destroyed ||
        this.snapshot.activeCall?.callId !== call.callId ||
        this.getPeerConnections().length === 0
      ) {
        this.stopStream(displayStream);
        return false;
      }

      await Promise.all(senders.map((sender) => sender.replaceTrack(displayTrack)));
      if (
        requestId !== this.screenShareRequestId ||
        this.destroyed ||
        this.snapshot.activeCall?.callId !== call.callId ||
        this.getPeerConnections().length === 0
      ) {
        await Promise.all(senders.map((sender) => sender.replaceTrack(cameraTrack)));
        this.stopStream(displayStream);
        return false;
      }
      this.screenShareTrack = displayTrack;
      this.screenShareSenders = senders;
      this.cameraTrackBeforeShare = cameraTrack;
      displayTrack.addEventListener("ended", this.handleScreenShareEnded, { once: true });
      this.setSnapshot({
        screenShareStream: displayStream,
        screenSharing: true,
        screenShareStarting: false,
        mediaError: null,
      });
      this.signaling.sendMediaState({
        callId: call.callId,
        micMuted: this.snapshot.micMuted,
        cameraEnabled: true,
        screenSharing: true,
      });
      return true;
    } catch (error) {
      if (displayStream) this.stopStream(displayStream);
      if (requestId === this.screenShareRequestId) {
        this.setSnapshot({
          screenShareStarting: false,
          mediaError: mapScreenShareError(error),
        });
      }
      return false;
    }
  }

  async stopScreenShare(): Promise<void> {
    this.screenShareRequestId += 1;
    const stream = this.snapshot.screenShareStream;
    const screenTrack = this.screenShareTrack;
    const senders = this.screenShareSenders;
    const cameraTrack = this.cameraTrackBeforeShare;
    const wasSharing = this.snapshot.screenSharing;
    this.screenShareTrack = null;
    this.screenShareSenders = [];
    this.cameraTrackBeforeShare = null;
    this.setSnapshot({
      screenShareStream: null,
      screenSharing: false,
      screenShareStarting: false,
    });

    try {
      if (senders.length > 0 && wasSharing) {
        if (cameraTrack && cameraTrack.readyState !== "ended") {
          cameraTrack.enabled = this.snapshot.cameraEnabled;
          await Promise.all(senders.map((sender) => sender.replaceTrack(cameraTrack)));
        } else {
          await Promise.all(senders.map((sender) => sender.replaceTrack(null)));
        }
      }
    } catch {
      this.setSnapshot({
        mediaError: "Screen sharing stopped, but the camera could not be restored. Try turning your camera on again.",
      });
    } finally {
      if (stream) this.stopStream(stream);
      else screenTrack?.stop();
      if (this.snapshot.activeCall) {
        this.signaling.sendMediaState({
          callId: this.snapshot.activeCall.callId,
          micMuted: this.snapshot.micMuted,
          cameraEnabled: this.snapshot.cameraEnabled,
          screenSharing: false,
        });
      }
    }
  }

  private handleScreenShareEnded = () => {
    void this.stopScreenShare();
  };

  async switchMicrophone(deviceId: string) {
    this.setSnapshot({ selectedAudioInputId: deviceId });
    const stream = this.snapshot.localStream;
    if (!stream) return;
    try {
      const next = await navigator.mediaDevices.getUserMedia({
        audio: getAudioConstraints(deviceId),
        video: false,
      });
      const newTrack = next.getAudioTracks()[0];
      if (!newTrack) return;
      newTrack.contentHint = "speech";
      newTrack.enabled = !this.snapshot.micMuted && !this.snapshot.activeCall?.heldBy;
      stream.getAudioTracks().forEach((t) => {
        stream.removeTrack(t);
        t.stop();
      });
      stream.addTrack(newTrack);
      const senders = this.getAudioSenders();
      await Promise.all(senders.map((sender) => sender.replaceTrack(newTrack)));
    } catch (err) {
      this.setSnapshot({ mediaError: mapMediaError(err, "AUDIO") });
    }
  }

  async switchCamera(deviceId: string) {
    this.setSnapshot({ selectedVideoInputId: deviceId });
    const stream = this.snapshot.localStream;
    if (!stream) return;
    try {
      const next = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: getVideoConstraints(deviceId),
      });
      const newTrack = next.getVideoTracks()[0];
      if (!newTrack) return;
      newTrack.contentHint = "motion";
      newTrack.enabled = this.snapshot.cameraEnabled;
      stream.getVideoTracks().forEach((t) => {
        stream.removeTrack(t);
        t.stop();
      });
      stream.addTrack(newTrack);
      const senders = this.getVideoSenders();
      if (this.snapshot.screenSharing) {
        this.cameraTrackBeforeShare = newTrack;
      } else if (senders.length > 0) {
        await Promise.all(senders.map((sender) => sender.replaceTrack(newTrack)));
      }
    } catch (err) {
      this.setSnapshot({ mediaError: mapMediaError(err, "VIDEO") });
    }
  }

  private async fetchIceServers(): Promise<IceServerConfig[]> {
    try {
      const cfg = await this.apiService.getIceConfig();
      return cfg.iceServers;
    } catch {
      return [{ urls: ["stun:stun.l.google.com:19302"] }];
    }
  }

  private getAudioSenders() {
    return this.getPeerConnections()
      .flatMap((pc) => pc.getSenders())
      .filter((sender) => sender.track?.kind === "audio");
  }

  private getVideoSenders() {
    return this.getPeerConnections()
      .map((pc) => getVideoSender(pc))
      .filter((sender): sender is RTCRtpSender => Boolean(sender));
  }

  private getPeerConnections() {
    const peers = Array.from(this.peerConnections.values());
    if (peers.length === 0 && this.pc) peers.push(this.pc);
    return peers;
  }

  private async setupPeerConnection(
    callId: string,
    targetUserId: string,
    localStream: MediaStream
  ): Promise<RTCPeerConnection> {
    const existing = this.peerConnections.get(targetUserId);
    if (existing && existing.signalingState !== "closed") return existing;
    const iceServers = await this.fetchIceServers();
    const pc = new RTCPeerConnection({ iceServers });
    this.peerConnections.set(targetUserId, pc);
    if (!this.pc) this.pc = pc;

    const remoteStream = new MediaStream();
    const remoteStreams = { ...this.snapshot.remoteStreams, [targetUserId]: remoteStream };
    this.setSnapshot({
      remoteStream: this.snapshot.remoteStream ?? remoteStream,
      remoteStreams,
      iceConnectionState: pc.iceConnectionState,
      peerConnectionState: pc.connectionState,
      connectionQuality: "unknown",
    });

    for (const track of localStream.getTracks()) {
      pc.addTrack(track, localStream);
    }
    if (this.snapshot.activeCall?.callType === "AUDIO") {
      pc.addTransceiver("video", { direction: "sendrecv" });
    }

    pc.ontrack = (event) => {
      const [incomingStream] = event.streams;
      if (incomingStream) {
        incomingStream.getTracks().forEach((t) => {
          if (!remoteStream.getTracks().some((e) => e.id === t.id)) {
            remoteStream.addTrack(t);
          }
        });
      } else if (event.track && !remoteStream.getTracks().some((e) => e.id === event.track.id)) {
        remoteStream.addTrack(event.track);
      }
      const currentRemoteStreams = {
        ...this.snapshot.remoteStreams,
        [targetUserId]: new MediaStream(remoteStream.getTracks()),
      };
      const currentPrimary = this.snapshot.remoteStream;
      this.setSnapshot({
        remoteStreams: currentRemoteStreams,
        remoteStream: currentPrimary?.getTracks().length
          ? currentPrimary
          : currentRemoteStreams[targetUserId],
      });
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.signaling.sendIceCandidate({
          callId,
          targetUserId,
          candidate: {
            candidate: event.candidate.candidate,
            sdpMid: event.candidate.sdpMid,
            sdpMLineIndex: event.candidate.sdpMLineIndex,
            usernameFragment: event.candidate.usernameFragment,
          },
        });
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (this.peerConnections.get(targetUserId) !== pc) return;
      const state = pc.iceConnectionState;
      if (this.pc === pc) this.setSnapshot({ iceConnectionState: state });

      if (state === "connected" || state === "completed") {
        if (this.iceRestartTimer) {
          clearTimeout(this.iceRestartTimer);
          this.iceRestartTimer = null;
        }
        this.signaling.sendConnected(callId);
        this.startDurationClock();
        if (this.pc === pc) this.startStatsMonitor(pc);
        if (this.snapshot.callState === "CONNECTING" || this.snapshot.callState === "RECONNECTING") {
          this.setSnapshot({ callState: "CONNECTED", connectionQuality: "excellent" });
        }
      } else if (state === "disconnected") {
        this.setSnapshot({ connectionQuality: "poor" });
        if (this.isCaller && !this.iceRestartTimer) {
          this.iceRestartTimer = setTimeout(() => {
            this.iceRestartTimer = null;
            void this.triggerIceRestart();
          }, 2500);
        }
      } else if (state === "failed") {
        this.setSnapshot({ connectionQuality: "disconnected" });
        if (this.isCaller) {
          void this.triggerIceRestart();
        }
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.peerConnections.get(targetUserId) !== pc) return;
      if (this.pc === pc) this.setSnapshot({ peerConnectionState: pc.connectionState });
    };

    return pc;
  }

  private async triggerIceRestart() {
    const call = this.snapshot.activeCall;
    if (!call) return;
    for (const [targetUserId, pc] of this.peerConnections) {
      if (pc.signalingState === "closed") continue;
      try {
        const offer = await pc.createOffer({ iceRestart: true });
        await pc.setLocalDescription(offer);
        this.signaling.sendOffer({
          callId: call.callId,
          targetUserId,
          sdp: { type: offer.type, sdp: offer.sdp },
          iceRestart: true,
        });
      } catch {
        // Ignore if the peer connection closed while restarting ICE.
      }
    }
  }

  private startDurationClock() {
    if (this.durationTimer) return;
    this.durationTimer = setInterval(() => {
      const started = this.snapshot.activeCall?.acceptedAt
        ? new Date(this.snapshot.activeCall.acceptedAt).getTime()
        : null;
      if (started) {
        this.setSnapshot({ durationSeconds: Math.max(0, Math.floor((Date.now() - started) / 1000)) });
      } else {
        this.setSnapshot({ durationSeconds: this.snapshot.durationSeconds + 1 });
      }
    }, 1000);
  }

  private startStatsMonitor(pc: RTCPeerConnection) {
    if (this.statsTimer) clearInterval(this.statsTimer);
    this.statsTimer = setInterval(async () => {
      if (this.pc !== pc || pc.connectionState === "closed") return;
      try {
        const stats = await pc.getStats();
        let rttMs = 0;
        let packetsLost = 0;
        let packetsReceived = 0;
        stats.forEach((report) => {
          if (report.type === "candidate-pair" && report.state === "succeeded" && report.currentRoundTripTime) {
            rttMs = report.currentRoundTripTime * 1000;
          }
          if (report.type === "inbound-rtp") {
            packetsLost += report.packetsLost ?? 0;
            packetsReceived += report.packetsReceived ?? 0;
          }
        });
        const lossRate = packetsReceived > 0 ? packetsLost / (packetsReceived + packetsLost) : 0;
        const quality: ConnectionQuality =
          rttMs > 350 || lossRate > 0.08 ? "poor" : rttMs > 150 || lossRate > 0.02 ? "good" : "excellent";
        this.setSnapshot({ connectionQuality: quality });
      } catch {
        // Stats unsupported on some mock/headless WebRTC peers
      }
    }, 3000);
  }

  private async handleRemoteOffer(payload: {
    callId: string;
    fromUserId: string;
    sdp: RTCSessionDescriptionPayload;
  }) {
    if (!this.snapshot.activeCall || this.snapshot.activeCall.callId !== payload.callId) return;
    let pc = this.peerConnections.get(payload.fromUserId);
    if (!pc && this.snapshot.localStream) {
      pc = await this.setupPeerConnection(payload.callId, payload.fromUserId, this.snapshot.localStream);
    }
    if (!pc) return;

    await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
    await this.flushPendingIceCandidates(payload.fromUserId, pc);

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    this.signaling.sendAnswer({
      callId: payload.callId,
      targetUserId: payload.fromUserId,
      sdp: { type: answer.type, sdp: answer.sdp },
    });
  }

  private async handleRemoteAnswer(payload: {
    callId: string;
    fromUserId: string;
    sdp: RTCSessionDescriptionPayload;
  }) {
    if (!this.snapshot.activeCall || this.snapshot.activeCall.callId !== payload.callId) return;
    const pc = this.peerConnections.get(payload.fromUserId);
    if (!pc) return;
    await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
    await this.flushPendingIceCandidates(payload.fromUserId, pc);
  }

  private async handleRemoteIceCandidate(payload: {
    callId: string;
    fromUserId: string;
    candidate: RTCIceCandidatePayload;
  }) {
    if (!this.snapshot.activeCall || this.snapshot.activeCall.callId !== payload.callId) return;
    const pc = this.peerConnections.get(payload.fromUserId);
    if (!pc || !pc.remoteDescription) {
      const pending = this.pendingIceCandidates.get(payload.fromUserId) ?? [];
      pending.push(payload.candidate);
      this.pendingIceCandidates.set(payload.fromUserId, pending);
      return;
    }
    try {
      await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
    } catch {
      // Ignore late or duplicate ICE candidate
    }
  }

  private async flushPendingIceCandidates(userId: string, pc: RTCPeerConnection) {
    const queue = this.pendingIceCandidates.get(userId) ?? [];
    this.pendingIceCandidates.delete(userId);
    for (const c of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {
        // Ignore late candidate
      }
    }
  }

  private bindSocketEvents(socket: CallingSocket) {
    socket.on("connect", () => {
      this.setSnapshot({ signalingConnected: true });
    });

    socket.on("disconnect", () => {
      this.setSnapshot({ signalingConnected: false });
    });

    socket.on("connect_error", (err) => {
      this.setSnapshot({ signalingConnected: false, signalingError: err.message });
      if (err.message.toLowerCase().includes("authentication")) {
        this.adapter.onAuthError?.(err);
      }
    });

    socket.on(SOCKET_EVENTS.PRESENCE_LIST, ({ onlineUserIds }) => {
      this.setSnapshot({ onlineUserIds });
    });

    socket.on(SOCKET_EVENTS.PRESENCE_UPDATE, ({ userId, online }) => {
      const next = new Set(this.snapshot.onlineUserIds);
      if (online) next.add(userId);
      else next.delete(userId);
      this.setSnapshot({ onlineUserIds: Array.from(next) });
    });

    socket.on(SOCKET_EVENTS.CALL_INCOMING, ({ call, caller }) => {
      if (this.snapshot.activeCall && !isTerminalCallState(this.snapshot.callState)) {
        return;
      }
      this.isCaller = false;
      this.setSnapshot({
        activeCall: call,
        participantInvite: null,
        endedCall: null,
        callState: "INCOMING",
        remoteParticipant: caller,
        remoteCameraEnabled: call.callType === "VIDEO",
        remoteMicMuted: false,
        signalingError: null,
        mediaError: null,
      });
    });

    socket.on(SOCKET_EVENTS.CALL_PARTICIPANT_INVITE, ({ call, caller }) => {
      if (this.snapshot.activeCall && !isTerminalCallState(this.snapshot.callState)) return;
      this.setSnapshot({
        participantInvite: { call, caller },
        activeCall: null,
        endedCall: null,
        callState: "IDLE",
        remoteParticipant: null,
        durationSeconds: 0,
        signalingError: null,
      });
    });

    socket.on(SOCKET_EVENTS.CALL_ACCEPT, async ({ callId, call }) => {
      if (!this.snapshot.activeCall || this.snapshot.activeCall.callId !== callId) return;
      this.setSnapshot({ activeCall: call, callState: call.status });
      if (this.isCaller && this.snapshot.localStream) {
        const pc = await this.setupPeerConnection(callId, call.receiverId, this.snapshot.localStream);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        this.signaling.sendOffer({
          callId,
          targetUserId: call.receiverId,
          sdp: { type: offer.type, sdp: offer.sdp },
        });
      }
    });

    socket.on(SOCKET_EVENTS.CALL_PARTICIPANT_JOINED, async ({ callId, call, participant }) => {
      if (this.snapshot.activeCall?.callId !== callId) return;
      this.setSnapshot({ activeCall: call });
      if (participant.id === this.adapter.user.id || !this.snapshot.localStream) return;
      try {
        const pc = await this.setupPeerConnection(callId, participant.id, this.snapshot.localStream);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        this.signaling.sendOffer({
          callId,
          targetUserId: participant.id,
          sdp: { type: offer.type, sdp: offer.sdp },
        });
      } catch (error) {
        this.setSnapshot({
          signalingError: error instanceof Error ? error.message : "Could not connect the new participant.",
        });
      }
    });

    socket.on(SOCKET_EVENTS.CALL_PARTICIPANT_DECLINED, ({ callId, call }) => {
      if (this.snapshot.activeCall?.callId === callId) this.setSnapshot({ activeCall: call });
    });

    socket.on(SOCKET_EVENTS.CALL_PARTICIPANT_LEFT, ({ callId, call, userId }) => {
      if (this.snapshot.activeCall?.callId !== callId) return;
      this.closePeerConnection(userId);
      const nextRemote = call.participants?.find((participant) => participant.id !== this.adapter.user.id) ?? null;
      this.setSnapshot({
        activeCall: call,
        remoteParticipant: this.snapshot.remoteParticipant?.id === userId ? nextRemote : this.snapshot.remoteParticipant,
        remoteMicMuted: false,
        remoteCameraEnabled: false,
      });
    });

    socket.on(SOCKET_EVENTS.CALL_OFFER, (payload) => {
      void this.handleRemoteOffer(payload).catch((error: unknown) => {
        this.setSnapshot({
          signalingError: error instanceof Error && error.message
            ? error.message
            : "Could not connect the invited participant.",
        });
      });
    });

    socket.on(SOCKET_EVENTS.CALL_ANSWER, (payload) => {
      void this.handleRemoteAnswer(payload).catch((error: unknown) => {
        this.setSnapshot({
          signalingError: error instanceof Error && error.message
            ? error.message
            : "Could not complete the participant connection.",
        });
      });
    });

    socket.on(SOCKET_EVENTS.CALL_ICE_CANDIDATE, (payload) => {
      void this.handleRemoteIceCandidate(payload).catch((error: unknown) => {
        this.setSnapshot({
          signalingError: error instanceof Error && error.message
            ? error.message
            : "Could not update the participant's network connection.",
        });
      });
    });

    socket.on(SOCKET_EVENTS.CALL_REJECT, ({ callId, call }) => {
      if (this.snapshot.activeCall?.callId === callId) {
        this.finishCallToSummary(call, true);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_CANCEL, ({ callId, call }) => {
      if (this.snapshot.activeCall?.callId === callId) {
        this.finishCallToSummary(call, false);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_TIMEOUT, ({ callId, call }) => {
      if (this.snapshot.activeCall?.callId === callId) {
        this.finishCallToSummary(call, this.isCaller);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_BUSY, ({ call }) => {
      if (call) {
        this.finishCallToSummary(call, true);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_END, ({ callId, call }) => {
      if (this.snapshot.participantInvite?.call.callId === callId) {
        this.setSnapshot({ participantInvite: null });
      }
      if (this.snapshot.activeCall?.callId === callId) {
        this.finishCallToSummary(call, true);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_HOLD, ({ callId, call }) => {
      if (this.snapshot.activeCall?.callId === callId) this.applyCallHoldState(call);
    });

    socket.on(SOCKET_EVENTS.CALL_RESUME, ({ callId, call }) => {
      if (this.snapshot.activeCall?.callId === callId) this.applyCallHoldState(call);
    });

    socket.on(SOCKET_EVENTS.CALL_STATE, ({ callId, status, call }) => {
      if (this.snapshot.participantInvite?.call.callId === callId && isTerminalCallState(status)) {
        this.setSnapshot({ participantInvite: null });
      }
      if (this.snapshot.activeCall?.callId !== callId) return;
      if (isTerminalCallState(status)) {
        this.finishCallToSummary(call, true);
        return;
      }
      // Keep receiver in INCOMING view until receiver accepts
      if (this.snapshot.callState === "INCOMING" && status === "RINGING") return;
      this.snapshot.localStream?.getAudioTracks().forEach((track) => {
        track.enabled = !this.snapshot.micMuted && !call.heldBy;
      });
      this.setSnapshot({ activeCall: call, callState: status });
    });

    socket.on(SOCKET_EVENTS.CALL_MEDIA_STATE, ({ callId, userId, micMuted, cameraEnabled, call }) => {
      if (this.snapshot.activeCall?.callId !== callId) return;
      if (userId === this.adapter.user.id) return;
      this.setSnapshot({
        activeCall: call,
        ...(userId === this.snapshot.remoteParticipant?.id
          ? { remoteMicMuted: micMuted, remoteCameraEnabled: cameraEnabled }
          : {}),
      });
    });

    socket.on(SOCKET_EVENTS.CALL_HAND_STATE, ({ callId, call }) => {
      if (this.snapshot.activeCall?.callId === callId) this.setSnapshot({ activeCall: call });
    });

    socket.on(SOCKET_EVENTS.CALL_REACTION, ({ callId, userId, reaction }) => {
      if (this.snapshot.activeCall?.callId === callId) {
        this.setSnapshot({ latestReaction: { userId, reaction, id: ++this.reactionId } });
      }
    });

    socket.on(SOCKET_EVENTS.CALL_MESSAGE, ({ callId, message }) => {
      const call = this.snapshot.activeCall;
      if (!call || call.callId !== callId || call.messages?.some((item) => item.id === message.id)) return;
      this.setSnapshot({ activeCall: { ...call, messages: [...(call.messages ?? []), message] } });
    });
  }

  private finishCallToSummary(call: CallRecord, showEndedSummary: boolean) {
    this.cleanupCallResources();
    this.setSnapshot({ participantInvite: null });
    if (showEndedSummary) {
      this.setSnapshot({
        callState: call.status,
        activeCall: null,
        endedCall: call,
        durationSeconds: call.duration || this.snapshot.durationSeconds,
      });
    } else {
      this.setSnapshot({
        callState: "IDLE",
        activeCall: null,
        endedCall: null,
        remoteParticipant: null,
        durationSeconds: 0,
      });
    }
  }

  private closePeerConnection(userId?: string) {
    if (userId) {
      const pc = this.peerConnections.get(userId);
      if (!pc) return;
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.oniceconnectionstatechange = null;
      pc.onconnectionstatechange = null;
      try {
        pc.close();
      } catch {
        // Ignore already-closed errors
      }
      this.peerConnections.delete(userId);
      this.pendingIceCandidates.delete(userId);
      const remoteStreams = { ...this.snapshot.remoteStreams };
      const removedStream = remoteStreams[userId];
      delete remoteStreams[userId];
      this.stopStream(removedStream ?? null);
      const nextRemoteStream = Object.values(remoteStreams)[0] ?? null;
      this.pc = this.peerConnections.values().next().value ?? null;
      this.setSnapshot({ remoteStreams, remoteStream: nextRemoteStream });
      return;
    }
    if (this.statsTimer) {
      clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
    if (this.iceRestartTimer) {
      clearTimeout(this.iceRestartTimer);
      this.iceRestartTimer = null;
    }
    for (const pc of this.peerConnections.values()) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.oniceconnectionstatechange = null;
      pc.onconnectionstatechange = null;
      try {
        pc.close();
      } catch {
        // Ignore already-closed errors
      }
    }
    this.peerConnections.clear();
    this.pc = null;
    this.pendingIceCandidates.clear();
  }

  private stopStream(stream: MediaStream | null) {
    if (!stream) return;
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        // Ignore track stop errors
      }
    }
  }

  private cleanupCallResources() {
    this.screenShareRequestId += 1;
    if (this.snapshot.screenSharing) {
      const restoreTrack = this.cameraTrackBeforeShare;
      if (restoreTrack && restoreTrack.readyState !== "ended") {
        restoreTrack.enabled = this.snapshot.cameraEnabled;
        for (const sender of this.screenShareSenders) {
          void sender.replaceTrack(restoreTrack).catch(() => undefined);
        }
      }
    }
    this.stopStream(this.snapshot.screenShareStream);
    this.screenShareTrack = null;
    this.screenShareSenders = [];
    this.cameraTrackBeforeShare = null;
    if (this.durationTimer) {
      clearInterval(this.durationTimer);
      this.durationTimer = null;
    }
    this.closePeerConnection();
    this.stopStream(this.snapshot.localStream);
    for (const stream of new Set(Object.values(this.snapshot.remoteStreams))) this.stopStream(stream);
    if (this.snapshot.remoteStream && !Object.values(this.snapshot.remoteStreams).includes(this.snapshot.remoteStream)) {
      this.stopStream(this.snapshot.remoteStream);
    }
    this.setSnapshot({
      localStream: null,
      screenShareStream: null,
      screenSharing: false,
      screenShareStarting: false,
      remoteStream: null,
      remoteStreams: {},
      micMuted: false,
      cameraEnabled: false,
      remoteMicMuted: false,
      remoteCameraEnabled: false,
      latestReaction: null,
      connectionQuality: "unknown",
      iceConnectionState: "new",
      peerConnectionState: "new",
    });
  }
}
