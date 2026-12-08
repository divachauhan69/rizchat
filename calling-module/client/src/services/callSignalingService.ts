import {
  SOCKET_EVENTS,
  type CallAckResponse,
  type CallAuthAdapter,
  type CallEndReason,
  type CallReaction,
  type CallType,
  type ClientToServerEvents,
  type RTCIceCandidatePayload,
  type RTCSessionDescriptionPayload,
  type ServerToClientEvents,
} from "@rizchat-calling/shared";
import { io, type Socket } from "socket.io-client";

export type CallingSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export class CallSignalingService {
  private socket: CallingSocket | null = null;
  private ownsSocket = false;

  connect(adapter: CallAuthAdapter): CallingSocket {
    if (this.socket) return this.socket;

    if (adapter.externalSocket) {
      this.socket = adapter.externalSocket as CallingSocket;
      this.ownsSocket = false;
      return this.socket;
    }

    const ns = adapter.socketNamespace && adapter.socketNamespace !== "/" ? adapter.socketNamespace : "";
    const targetUrl = `${adapter.socketUrl.replace(/\/$/, "")}${ns}`;
    this.socket = io(targetUrl, {
      withCredentials: adapter.withCredentials ?? true,
      auth: adapter.token ? { token: adapter.token } : undefined,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });
    this.ownsSocket = true;
    return this.socket;
  }

  getSocket(): CallingSocket | null {
    return this.socket;
  }

  disconnect() {
    if (!this.socket) return;
    if (this.ownsSocket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
    }
    this.socket = null;
    this.ownsSocket = false;
  }

  private emitWithAck<T>(
    emitter: (ack: (res: CallAckResponse) => void) => void
  ): Promise<CallAckResponse> {
    if (!this.socket?.connected) {
      return Promise.resolve({ ok: false, error: "Signalling socket is disconnected" });
    }
    return new Promise((resolve) => {
      emitter((res) => resolve(res));
    });
  }

  initiateCall(params: { receiverId: string; callType: CallType; clientRequestId?: string }) {
    return this.emitWithAck((ack) => {
      this.socket?.emit(SOCKET_EVENTS.CALL_INITIATE, params, ack);
    });
  }

  acceptCall(callId: string) {
    return this.emitWithAck((ack) => {
      this.socket?.emit(SOCKET_EVENTS.CALL_ACCEPT, { callId }, ack);
    });
  }

  inviteParticipant(callId: string, targetUserId: string) {
    return this.emitWithAck((ack) => {
      this.socket?.emit(SOCKET_EVENTS.CALL_INVITE_PARTICIPANT, { callId, targetUserId }, ack);
    });
  }

  acceptParticipantInvite(callId: string) {
    return this.emitWithAck((ack) => {
      this.socket?.emit(SOCKET_EVENTS.CALL_PARTICIPANT_ACCEPT, { callId }, ack);
    });
  }

  rejectParticipantInvite(callId: string) {
    return this.emitWithAck((ack) => {
      this.socket?.emit(SOCKET_EVENTS.CALL_PARTICIPANT_REJECT, { callId }, ack);
    });
  }

  leaveCall(callId: string, reason: CallEndReason = "completed") {
    return this.emitWithAck((ack) => {
      this.socket?.emit(SOCKET_EVENTS.CALL_PARTICIPANT_LEAVE, { callId, reason }, ack);
    });
  }

  rejectCall(callId: string) {
    return this.emitWithAck((ack) => {
      this.socket?.emit(SOCKET_EVENTS.CALL_REJECT, { callId }, ack);
    });
  }

  cancelCall(callId: string) {
    return this.emitWithAck((ack) => {
      this.socket?.emit(SOCKET_EVENTS.CALL_CANCEL, { callId }, ack);
    });
  }

  endCall(callId: string, reason: CallEndReason = "completed") {
    return this.emitWithAck((ack) => {
      this.socket?.emit(SOCKET_EVENTS.CALL_END, { callId, reason }, ack);
    });
  }

  holdCall(callId: string) {
    return this.emitWithAck((ack) => {
      this.socket?.emit(SOCKET_EVENTS.CALL_HOLD, { callId }, ack);
    });
  }

  resumeCall(callId: string) {
    return this.emitWithAck((ack) => {
      this.socket?.emit(SOCKET_EVENTS.CALL_RESUME, { callId }, ack);
    });
  }

  sendOffer(params: {
    callId: string;
    targetUserId: string;
    sdp: RTCSessionDescriptionPayload;
    iceRestart?: boolean;
  }) {
    this.socket?.emit(SOCKET_EVENTS.CALL_OFFER, params);
  }

  sendAnswer(params: {
    callId: string;
    targetUserId: string;
    sdp: RTCSessionDescriptionPayload;
  }) {
    this.socket?.emit(SOCKET_EVENTS.CALL_ANSWER, params);
  }

  sendIceCandidate(params: {
    callId: string;
    targetUserId: string;
    candidate: RTCIceCandidatePayload;
  }) {
    this.socket?.emit(SOCKET_EVENTS.CALL_ICE_CANDIDATE, params);
  }

  sendConnected(callId: string) {
    this.socket?.emit(SOCKET_EVENTS.CALL_CONNECTED, { callId });
  }

  sendMediaState(params: { callId: string; micMuted: boolean; cameraEnabled: boolean; screenSharing?: boolean }) {
    this.socket?.emit(SOCKET_EVENTS.CALL_MEDIA_STATE, params);
  }

  setHandRaised(callId: string, handRaised: boolean) {
    return this.emitWithAck((ack) => {
      this.socket?.emit(SOCKET_EVENTS.CALL_HAND_RAISE, { callId, handRaised }, ack);
    });
  }

  sendReaction(callId: string, reaction: CallReaction) {
    return this.emitWithAck((ack) => {
      this.socket?.emit(SOCKET_EVENTS.CALL_REACTION, { callId, reaction }, ack);
    });
  }

  sendMessage(callId: string, text: string) {
    return this.emitWithAck((ack) => {
      this.socket?.emit(SOCKET_EVENTS.CALL_MESSAGE, { callId, text }, ack);
    });
  }
}
