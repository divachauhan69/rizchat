import type { CallStatus } from "../constants/callStates.js";
import type {
  CallEndReason,
  CallMessage,
  CallParticipantProfile,
  CallReaction,
  CallRecord,
  CallType,
} from "../types/call.js";
import type { GroupCallReaction, GroupCallRecord } from "../types/groupCall.js";

export interface RTCSessionDescriptionPayload {
  type: "offer" | "answer" | "pranswer" | "rollback";
  sdp?: string;
}

export interface RTCIceCandidatePayload {
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

export interface CallAckResponse {
  ok: boolean;
  call?: CallRecord;
  error?: string;
  code?: "BUSY" | "INVALID_STATE" | "UNAUTHORIZED" | "NOT_FOUND" | "RATE_LIMITED" | "VALIDATION_ERROR";
}

export const SOCKET_EVENTS = {
  CALL_INITIATE: "call:initiate",
  CALL_INCOMING: "call:incoming",
  CALL_ACCEPT: "call:accept",
  CALL_REJECT: "call:reject",
  CALL_CANCEL: "call:cancel",
  CALL_OFFER: "call:offer",
  CALL_ANSWER: "call:answer",
  CALL_ICE_CANDIDATE: "call:ice-candidate",
  CALL_CONNECTED: "call:connected",
  CALL_END: "call:end",
  CALL_HOLD: "call:hold",
  CALL_RESUME: "call:resume",
  CALL_BUSY: "call:busy",
  CALL_TIMEOUT: "call:timeout",
  CALL_STATE: "call:state",
  CALL_MEDIA_STATE: "call:media-state",
  CALL_HAND_RAISE: "call:hand-raise",
  CALL_HAND_STATE: "call:hand-state",
  CALL_REACTION: "call:reaction",
  CALL_MESSAGE: "call:message",
  CALL_INVITE_PARTICIPANT: "call:invite-participant",
  CALL_PARTICIPANT_INVITE: "call:participant-invite",
  CALL_PARTICIPANT_ACCEPT: "call:participant-accept",
  CALL_PARTICIPANT_REJECT: "call:participant-reject",
  CALL_PARTICIPANT_JOINED: "call:participant-joined",
  CALL_PARTICIPANT_DECLINED: "call:participant-declined",
  CALL_PARTICIPANT_LEAVE: "call:participant-leave",
  CALL_PARTICIPANT_LEFT: "call:participant-left",
  PRESENCE_LIST: "presence:list",
  PRESENCE_UPDATE: "presence:update",
  GROUP_CALL_START: "group-call:start",
  GROUP_CALL_FIND_ACTIVE: "group-call:find-active",
  GROUP_CALL_JOIN: "group-call:join",
  GROUP_CALL_LEAVE: "group-call:leave",
  GROUP_CALL_HAND_RAISE: "group-call:hand-raise",
  GROUP_CALL_MEDIA_STATE: "group-call:media-state",
  GROUP_CALL_REACTION: "group-call:reaction",
  GROUP_CALL_MESSAGE: "group-call:message",
  GROUP_CALL_OFFER: "group-call:offer",
  GROUP_CALL_ANSWER: "group-call:answer",
  GROUP_CALL_ICE_CANDIDATE: "group-call:ice-candidate",
  GROUP_CALL_INVITE: "group-call:invite",
  GROUP_CALL_UPDATED: "group-call:updated",
  GROUP_CALL_ENDED: "group-call:ended",
} as const;

export interface ClientToServerEvents {
  [SOCKET_EVENTS.CALL_INITIATE]: (
    payload: { receiverId: string; callType: CallType; clientRequestId?: string },
    ack?: (res: CallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.CALL_ACCEPT]: (
    payload: { callId: string },
    ack?: (res: CallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.CALL_REJECT]: (
    payload: { callId: string; reason?: string },
    ack?: (res: CallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.CALL_CANCEL]: (
    payload: { callId: string },
    ack?: (res: CallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.CALL_END]: (
    payload: { callId: string; reason?: CallEndReason },
    ack?: (res: CallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.CALL_HOLD]: (payload: { callId: string }, ack?: (res: CallAckResponse) => void) => void;
  [SOCKET_EVENTS.CALL_RESUME]: (payload: { callId: string }, ack?: (res: CallAckResponse) => void) => void;
  [SOCKET_EVENTS.CALL_OFFER]: (
    payload: { callId: string; targetUserId: string; sdp: RTCSessionDescriptionPayload; iceRestart?: boolean },
    ack?: (res: CallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.CALL_ANSWER]: (
    payload: { callId: string; targetUserId: string; sdp: RTCSessionDescriptionPayload },
    ack?: (res: CallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.CALL_ICE_CANDIDATE]: (
    payload: { callId: string; targetUserId: string; candidate: RTCIceCandidatePayload },
    ack?: (res: CallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.CALL_CONNECTED]: (
    payload: { callId: string },
    ack?: (res: CallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.CALL_MEDIA_STATE]: (payload: {
    callId: string;
    micMuted: boolean;
    cameraEnabled: boolean;
    screenSharing?: boolean;
  }) => void;
  [SOCKET_EVENTS.CALL_HAND_RAISE]: (
    payload: { callId: string; handRaised: boolean },
    ack?: (res: CallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.CALL_REACTION]: (
    payload: { callId: string; reaction: CallReaction },
    ack?: (res: CallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.CALL_MESSAGE]: (
    payload: { callId: string; text: string },
    ack?: (res: CallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.CALL_INVITE_PARTICIPANT]: (
    payload: { callId: string; targetUserId: string },
    ack?: (res: CallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.CALL_PARTICIPANT_ACCEPT]: (
    payload: { callId: string },
    ack?: (res: CallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.CALL_PARTICIPANT_REJECT]: (
    payload: { callId: string },
    ack?: (res: CallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.CALL_PARTICIPANT_LEAVE]: (
    payload: { callId: string; reason?: CallEndReason },
    ack?: (res: CallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.GROUP_CALL_START]: (
    payload: { conversationId: string; callType: CallType },
    ack?: (res: GroupCallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.GROUP_CALL_FIND_ACTIVE]: (
    payload: { conversationId: string },
    ack?: (res: GroupCallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.GROUP_CALL_JOIN]: (
    payload: { callId: string },
    ack?: (res: GroupCallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.GROUP_CALL_LEAVE]: (payload: { callId: string }) => void;
  [SOCKET_EVENTS.GROUP_CALL_HAND_RAISE]: (payload: { callId: string; handRaised: boolean }) => void;
  [SOCKET_EVENTS.GROUP_CALL_MEDIA_STATE]: (payload: {
    callId: string;
    micMuted: boolean;
    cameraEnabled: boolean;
    screenSharing?: boolean;
  }) => void;
  [SOCKET_EVENTS.GROUP_CALL_REACTION]: (payload: { callId: string; reaction: GroupCallReaction }) => void;
  [SOCKET_EVENTS.GROUP_CALL_MESSAGE]: (
    payload: { callId: string; text: string },
    ack?: (res: GroupCallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.GROUP_CALL_OFFER]: (
    payload: { callId: string; targetUserId: string; sdp: RTCSessionDescriptionPayload },
    ack?: (res: GroupCallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.GROUP_CALL_ANSWER]: (
    payload: { callId: string; targetUserId: string; sdp: RTCSessionDescriptionPayload },
    ack?: (res: GroupCallAckResponse) => void
  ) => void;
  [SOCKET_EVENTS.GROUP_CALL_ICE_CANDIDATE]: (
    payload: { callId: string; targetUserId: string; candidate: RTCIceCandidatePayload },
    ack?: (res: GroupCallAckResponse) => void
  ) => void;
}

export interface GroupCallAckResponse {
  ok: boolean;
  call?: GroupCallRecord;
  error?: string;
  code?: "UNAUTHORIZED" | "NOT_FOUND" | "INVALID_STATE" | "ROOM_FULL" | "ALREADY_IN_CALL" | "VALIDATION_ERROR";
}

export interface ServerToClientEvents {
  [SOCKET_EVENTS.CALL_INCOMING]: (payload: {
    call: CallRecord;
    caller: CallParticipantProfile;
  }) => void;
  [SOCKET_EVENTS.CALL_ACCEPT]: (payload: {
    callId: string;
    acceptedBy: string;
    call: CallRecord;
  }) => void;
  [SOCKET_EVENTS.CALL_REJECT]: (payload: {
    callId: string;
    rejectedBy: string;
    call: CallRecord;
  }) => void;
  [SOCKET_EVENTS.CALL_CANCEL]: (payload: {
    callId: string;
    cancelledBy: string;
    call: CallRecord;
  }) => void;
  [SOCKET_EVENTS.CALL_BUSY]: (payload: {
    callId?: string;
    receiverId: string;
    call?: CallRecord;
  }) => void;
  [SOCKET_EVENTS.CALL_TIMEOUT]: (payload: {
    callId: string;
    call: CallRecord;
  }) => void;
  [SOCKET_EVENTS.CALL_STATE]: (payload: {
    callId: string;
    status: CallStatus;
    previousStatus?: CallStatus;
    call: CallRecord;
    timestamp: string;
  }) => void;
  [SOCKET_EVENTS.CALL_OFFER]: (payload: {
    callId: string;
    fromUserId: string;
    sdp: RTCSessionDescriptionPayload;
    iceRestart?: boolean;
  }) => void;
  [SOCKET_EVENTS.CALL_ANSWER]: (payload: {
    callId: string;
    fromUserId: string;
    sdp: RTCSessionDescriptionPayload;
  }) => void;
  [SOCKET_EVENTS.CALL_ICE_CANDIDATE]: (payload: {
    callId: string;
    fromUserId: string;
    candidate: RTCIceCandidatePayload;
  }) => void;
  [SOCKET_EVENTS.CALL_END]: (payload: {
    callId: string;
    endedBy: string;
    reason: CallEndReason;
    call: CallRecord;
  }) => void;
  [SOCKET_EVENTS.CALL_HOLD]: (payload: { callId: string; call: CallRecord; heldBy: string }) => void;
  [SOCKET_EVENTS.CALL_RESUME]: (payload: { callId: string; call: CallRecord; resumedBy: string }) => void;
  [SOCKET_EVENTS.CALL_MEDIA_STATE]: (payload: {
    callId: string;
    userId: string;
    micMuted: boolean;
    cameraEnabled: boolean;
    screenSharing: boolean;
    call: CallRecord;
  }) => void;
  [SOCKET_EVENTS.CALL_HAND_STATE]: (payload: {
    callId: string;
    userId: string;
    handRaised: boolean;
    call: CallRecord;
  }) => void;
  [SOCKET_EVENTS.CALL_REACTION]: (payload: {
    callId: string;
    userId: string;
    reaction: CallReaction;
  }) => void;
  [SOCKET_EVENTS.CALL_MESSAGE]: (payload: { callId: string; message: CallMessage }) => void;
  [SOCKET_EVENTS.CALL_PARTICIPANT_INVITE]: (payload: {
    callId: string;
    call: CallRecord;
    caller: CallParticipantProfile;
  }) => void;
  [SOCKET_EVENTS.CALL_PARTICIPANT_JOINED]: (payload: {
    callId: string;
    call: CallRecord;
    participant: CallParticipantProfile;
  }) => void;
  [SOCKET_EVENTS.CALL_PARTICIPANT_DECLINED]: (payload: {
    callId: string;
    call: CallRecord;
    userId: string;
  }) => void;
  [SOCKET_EVENTS.CALL_PARTICIPANT_LEFT]: (payload: {
    callId: string;
    call: CallRecord;
    userId: string;
  }) => void;
  [SOCKET_EVENTS.PRESENCE_LIST]: (payload: { onlineUserIds: string[] }) => void;
  [SOCKET_EVENTS.PRESENCE_UPDATE]: (payload: { userId: string; online: boolean }) => void;
  [SOCKET_EVENTS.GROUP_CALL_INVITE]: (payload: {
    callId: string;
    conversationId: string;
    caller: CallParticipantProfile;
    callType: CallType;
  }) => void;
  [SOCKET_EVENTS.GROUP_CALL_UPDATED]: (payload: { call: GroupCallRecord }) => void;
  [SOCKET_EVENTS.GROUP_CALL_ENDED]: (payload: { callId: string; conversationId: string }) => void;
  [SOCKET_EVENTS.GROUP_CALL_HAND_RAISE]: (payload: {
    callId: string;
    userId: string;
    handRaised: boolean;
  }) => void;
  [SOCKET_EVENTS.GROUP_CALL_REACTION]: (payload: {
    callId: string;
    userId: string;
    reaction: GroupCallReaction;
  }) => void;
  [SOCKET_EVENTS.GROUP_CALL_MESSAGE]: (payload: { callId: string; message: GroupCallRecord["messages"][number] }) => void;
  [SOCKET_EVENTS.GROUP_CALL_OFFER]: (payload: {
    callId: string;
    fromUserId: string;
    sdp: RTCSessionDescriptionPayload;
  }) => void;
  [SOCKET_EVENTS.GROUP_CALL_ANSWER]: (payload: {
    callId: string;
    fromUserId: string;
    sdp: RTCSessionDescriptionPayload;
  }) => void;
  [SOCKET_EVENTS.GROUP_CALL_ICE_CANDIDATE]: (payload: {
    callId: string;
    fromUserId: string;
    candidate: RTCIceCandidatePayload;
  }) => void;
}
