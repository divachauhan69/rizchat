import {
  SOCKET_EVENTS,
  type CallAckResponse,
  type CallParticipantProfile,
  type CallRecord,
  type CallStatus,
  type ClientToServerEvents,
  type GroupCallAckResponse,
  type GroupCallRecord,
  type GroupCallReaction,
  type ServerToClientEvents,
} from "@rizchat-calling/shared";
import type { Namespace, Server, Socket } from "socket.io";
import { z } from "zod";
import { env } from "../config/env.js";
import { SocketRateLimiter } from "../middleware/rateLimiter.js";
import { CallService, CallServiceError } from "../services/callService.js";
import { GroupCallService, GroupCallServiceError } from "../services/groupCallService.js";
import type { CallingAuthAdapter } from "../types/auth.js";

const uuidSchema = z.string().uuid();

const initiateSchema = z.object({
  receiverId: z.string().trim().min(1).max(128),
  callType: z.enum(["AUDIO", "VIDEO"]),
  clientRequestId: z.string().max(128).optional(),
});

const callIdOnlySchema = z.object({
  callId: uuidSchema,
});

const endCallSchema = z.object({
  callId: uuidSchema,
  reason: z.enum(["completed", "rejected", "busy", "missed", "timeout", "cancelled", "disconnect", "error"]).optional(),
});
const participantInviteSchema = z.object({
  callId: uuidSchema,
  targetUserId: z.string().trim().min(1).max(128),
});

const offerAnswerSchema = z.object({
  callId: uuidSchema,
  targetUserId: z.string().trim().min(1).max(128),
  sdp: z.object({
    type: z.enum(["offer", "answer", "pranswer", "rollback"]),
    sdp: z.string().max(250_000).optional(),
  }),
  iceRestart: z.boolean().optional(),
});

const iceCandidateSchema = z.object({
  callId: uuidSchema,
  targetUserId: z.string().trim().min(1).max(128),
  candidate: z.object({
    candidate: z.string().max(4096),
    sdpMid: z.string().max(128).nullable().optional(),
    sdpMLineIndex: z.number().int().min(0).max(64).nullable().optional(),
    usernameFragment: z.string().max(256).nullable().optional(),
  }),
});

const mediaStateSchema = z.object({
  callId: uuidSchema,
  micMuted: z.boolean(),
  cameraEnabled: z.boolean(),
  screenSharing: z.boolean().optional().default(false),
});
const callReactionSchema = z.object({
  callId: uuidSchema,
  reaction: z.enum(["👍", "❤️", "😂", "🎉", "👏"]),
});
const callMessageSchema = z.object({
  callId: uuidSchema,
  text: z.string().trim().min(1).max(1000),
});
const groupStartSchema = z.object({
  conversationId: z.string().regex(/^[a-f\d]{24}$/i),
  callType: z.enum(["AUDIO", "VIDEO"]),
});
const groupConversationSchema = z.object({
  conversationId: z.string().regex(/^[a-f\d]{24}$/i),
});
const groupCallIdSchema = z.object({ callId: uuidSchema });
const handRaiseSchema = z.object({ callId: uuidSchema, handRaised: z.boolean() });
const groupReactionSchema = z.object({
  callId: uuidSchema,
  reaction: z.enum(["👍", "❤️", "😂", "🎉", "👏"]),
});
const groupMessageSchema = z.object({ callId: uuidSchema, text: z.string().trim().min(1).max(1000) });
const groupDescriptionSchema = z.object({
  callId: uuidSchema,
  targetUserId: z.string().trim().min(1).max(128),
  sdp: z.object({
    type: z.enum(["offer", "answer", "pranswer", "rollback"]),
    sdp: z.string().max(250_000).optional(),
  }),
});
const groupIceSchema = z.object({
  callId: uuidSchema,
  targetUserId: z.string().trim().min(1).max(128),
  candidate: z.object({
    candidate: z.string().max(4096),
    sdpMid: z.string().max(128).nullable().optional(),
    sdpMLineIndex: z.number().int().min(0).max(64).nullable().optional(),
    usernameFragment: z.string().max(256).nullable().optional(),
  }),
});

type TypedIO = Server<ClientToServerEvents, ServerToClientEvents> | Namespace<ClientToServerEvents, ServerToClientEvents>;
type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

/**
 * Registers Socket.IO authentication, presence, and authoritative WebRTC call signalling.
 * Can be attached to a dedicated Socket.IO root server OR any host namespace (e.g. io.of("/calling")).
 */
export function attachCallSignaling(deps: {
  ioTarget: TypedIO;
  authAdapter: CallingAuthAdapter;
  callService: CallService;
  groupCallService?: GroupCallService;
}) {
  const { ioTarget, authAdapter, callService, groupCallService = new GroupCallService(authAdapter) } = deps;
  const userSockets = new Map<string, Set<string>>();
  const groupCallSocketUsers = new Map<string, Map<string, Set<string>>>();
  const initiateLimiter = new SocketRateLimiter(env.CALL_INITIATE_RATE_MAX, 60_000);
  const participantInviteLimiter = new SocketRateLimiter(env.CALL_INITIATE_RATE_MAX, 60_000);

  const emitToCallParticipants = <E extends keyof ServerToClientEvents>(
    call: CallRecord,
    event: E,
    payload: Parameters<ServerToClientEvents[E]>[0]
  ) => {
    const participants = call.participants?.length
      ? call.participants
      : [{ id: call.callerId }, { id: call.receiverId }];
    const recipientIds = new Set([
      ...participants.map((participant) => participant.id),
      ...(call.pendingParticipants ?? []).map((participant) => participant.id),
    ]);
    for (const participantId of recipientIds) {
      (ioTarget.to(`user:${participantId}`) as any).emit(event, payload);
    }
  };
  const emitToActiveCallParticipants = <E extends keyof ServerToClientEvents>(
    call: CallRecord,
    event: E,
    payload: Parameters<ServerToClientEvents[E]>[0]
  ) => {
    const participants = call.participants?.length
      ? call.participants
      : [{ id: call.callerId }, { id: call.receiverId }];
    for (const participant of participants) {
      (ioTarget.to(`user:${participant.id}`) as any).emit(event, payload);
    }
  };
  const emitToAuthorizedGroupParticipants = async <E extends keyof ServerToClientEvents>(
    call: GroupCallRecord,
    event: E,
    payload: Parameters<ServerToClientEvents[E]>[0]
  ) => {
    const members = await authAdapter.getGroupConversationParticipants?.(call.conversationId) ?? [];
    const memberIds = new Set(members.map((member) => member.id));
    for (const participant of call.participants) {
      if (memberIds.has(participant.id)) {
        (ioTarget.to(`user:${participant.id}`) as any).emit(event, payload);
      }
    }
  };

  callService.setCallbacks({
    onCallTimeout: (call) => {
      emitToCallParticipants(call, SOCKET_EVENTS.CALL_TIMEOUT, { callId: call.callId, call });
      emitToCallParticipants(call, SOCKET_EVENTS.CALL_STATE, {
        callId: call.callId,
        status: call.status,
        previousStatus: "RINGING",
        call,
        timestamp: new Date().toISOString(),
      });
    },
    onCallStateChanged: (call, previousStatus) => {
      emitToCallParticipants(call, SOCKET_EVENTS.CALL_STATE, {
        callId: call.callId,
        status: call.status,
        previousStatus,
        call,
        timestamp: new Date().toISOString(),
      });
    },
    onCallDisconnectTimeout: (call, disconnectedUserId) => {
      emitToCallParticipants(call, SOCKET_EVENTS.CALL_END, {
        callId: call.callId,
        endedBy: disconnectedUserId,
        reason: "disconnect",
        call,
      });
      emitToCallParticipants(call, SOCKET_EVENTS.CALL_STATE, {
        callId: call.callId,
        status: call.status,
        call,
        timestamp: new Date().toISOString(),
      });
    },
    onCallParticipantLeft: (call, disconnectedUserId) => {
      emitToCallParticipants(call, SOCKET_EVENTS.CALL_PARTICIPANT_LEFT, {
        callId: call.callId,
        call,
        userId: disconnectedUserId,
      });
    },
  });

  ioTarget.use(async (socket, next) => {
    try {
      const authToken =
        typeof socket.handshake.auth?.token === "string"
          ? socket.handshake.auth.token
          : typeof socket.handshake.headers.authorization === "string" &&
            socket.handshake.headers.authorization.toLowerCase().startsWith("bearer ")
          ? socket.handshake.headers.authorization.slice(7).trim()
          : undefined;

      const user = await authAdapter.verifySocketHandshake({
        token: authToken,
        cookieHeader: socket.handshake.headers.cookie,
      });

      if (!user) return next(new Error("Authentication required"));
      socket.data.user = user;
      next();
    } catch {
      next(new Error("Authentication failed"));
    }
  });

  const handleErrorAck = (ack: ((res: CallAckResponse) => void) | undefined, err: unknown) => {
    if (!ack) return;
    if (err instanceof CallServiceError) {
      ack({ ok: false, error: err.message, code: err.code, call: err.call });
      return;
    }
    if (err instanceof z.ZodError) {
      ack({ ok: false, error: "Invalid signalling payload", code: "VALIDATION_ERROR" });
      return;
    }
    ack({ ok: false, error: "Signalling error occurred", code: "INVALID_STATE" });
  };
  const handleGroupErrorAck = (
    ack: ((res: GroupCallAckResponse) => void) | undefined,
    err: unknown
  ) => {
    if (!ack) return;
    if (err instanceof GroupCallServiceError) {
      ack({ ok: false, error: err.message, code: err.code });
    } else if (err instanceof z.ZodError) {
      ack({ ok: false, error: "Invalid group call payload", code: "VALIDATION_ERROR" });
    } else {
      ack({ ok: false, error: "Group call request failed", code: "INVALID_STATE" });
    }
  };
  const groupRoom = (callId: string) => `group-call:${callId}`;
  const registerGroupSocket = (callId: string, userId: string, socketId: string) => {
    const participants = groupCallSocketUsers.get(callId) ?? new Map<string, Set<string>>();
    const sockets = participants.get(userId) ?? new Set<string>();
    sockets.add(socketId);
    participants.set(userId, sockets);
    groupCallSocketUsers.set(callId, participants);
  };
  const unregisterGroupSocket = (callId: string, userId: string, socketId: string) => {
    const participants = groupCallSocketUsers.get(callId);
    const sockets = participants?.get(userId);
    sockets?.delete(socketId);
    if (sockets?.size) return false;
    participants?.delete(userId);
    if (participants?.size === 0) groupCallSocketUsers.delete(callId);
    return true;
  };

  ioTarget.on("connection", async (socket: TypedSocket) => {
    const user = socket.data.user as CallParticipantProfile;
    const uid = user.id;
    const joinedGroupCalls = new Set<string>();
    socket.join(`user:${uid}`);

    const set = userSockets.get(uid) ?? new Set<string>();
    const wasOffline = set.size === 0;
    set.add(socket.id);
    userSockets.set(uid, set);

    socket.emit(SOCKET_EVENTS.PRESENCE_LIST, { onlineUserIds: Array.from(userSockets.keys()) });
    if (wasOffline) {
      socket.broadcast.emit(SOCKET_EVENTS.PRESENCE_UPDATE, { userId: uid, online: true });
    }

    void callService.handleParticipantReconnected(uid).then((active) => {
      if (!active || !socket.connected) return;
      socket.emit(SOCKET_EVENTS.CALL_STATE, {
        callId: active.callId,
        status: active.status,
        call: active,
        timestamp: new Date().toISOString(),
      });
    }).catch(() => null);

    socket.on(SOCKET_EVENTS.CALL_INITIATE, async (rawPayload, ack) => {
      try {
        if (!initiateLimiter.allow(uid)) {
          ack?.({ ok: false, error: "Too many call attempts. Please wait a moment.", code: "RATE_LIMITED" });
          return;
        }
        const payload = initiateSchema.parse(rawPayload);
        const result = await callService.initiateCall({
          caller: user,
          receiverId: payload.receiverId,
          callType: payload.callType,
          clientRequestId: payload.clientRequestId,
        });

        ack?.({ ok: true, call: result.call });

        (ioTarget.to(`user:${payload.receiverId}`) as any).emit(SOCKET_EVENTS.CALL_INCOMING, {
          call: result.call,
          caller: result.caller,
        });
        emitToCallParticipants(result.call, SOCKET_EVENTS.CALL_STATE, {
          callId: result.call.callId,
          status: result.call.status,
          previousStatus: "INITIATING",
          call: result.call,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        if (err instanceof CallServiceError && err.code === "BUSY" && err.call) {
          socket.emit(SOCKET_EVENTS.CALL_BUSY, {
            callId: err.call.callId,
            receiverId: err.call.receiverId,
            call: err.call,
          });
        }
        handleErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_ACCEPT, async (rawPayload, ack) => {
      try {
        const { callId } = callIdOnlySchema.parse(rawPayload);
        const { call, previousStatus } = await callService.acceptCall(callId, uid);
        ack?.({ ok: true, call });

        emitToCallParticipants(call, SOCKET_EVENTS.CALL_ACCEPT, {
          callId: call.callId,
          acceptedBy: uid,
          call,
        });
        emitToCallParticipants(call, SOCKET_EVENTS.CALL_STATE, {
          callId: call.callId,
          status: call.status,
          previousStatus,
          call,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        handleErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_INVITE_PARTICIPANT, async (rawPayload, ack) => {
      try {
        if (!participantInviteLimiter.allow(uid)) {
          ack?.({ ok: false, error: "Too many call invitations. Please wait a moment.", code: "RATE_LIMITED" });
          return;
        }
        const payload = participantInviteSchema.parse(rawPayload);
        const result = await callService.inviteParticipant(payload.callId, uid, payload.targetUserId);
        ack?.({ ok: true, call: result.call });
        (ioTarget.to(`user:${result.invitee.id}`) as any).emit(SOCKET_EVENTS.CALL_PARTICIPANT_INVITE, {
          callId: result.call.callId,
          call: result.call,
          caller: result.caller,
        });
        emitToCallParticipants(result.call, SOCKET_EVENTS.CALL_STATE, {
          callId: result.call.callId,
          status: result.call.status,
          call: result.call,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        handleErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_PARTICIPANT_ACCEPT, async (rawPayload, ack) => {
      try {
        const { callId } = callIdOnlySchema.parse(rawPayload);
        const { call, participant } = await callService.acceptParticipantInvite(callId, uid);
        ack?.({ ok: true, call });
        emitToCallParticipants(call, SOCKET_EVENTS.CALL_PARTICIPANT_JOINED, {
          callId,
          call,
          participant,
        });
      } catch (err) {
        handleErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_PARTICIPANT_REJECT, async (rawPayload, ack) => {
      try {
        const { callId } = callIdOnlySchema.parse(rawPayload);
        const call = await callService.rejectParticipantInvite(callId, uid);
        ack?.({ ok: true, call });
        emitToCallParticipants(call, SOCKET_EVENTS.CALL_PARTICIPANT_DECLINED, {
          callId,
          call,
          userId: uid,
        });
      } catch (err) {
        handleErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_PARTICIPANT_LEAVE, async (rawPayload, ack) => {
      try {
        const payload = endCallSchema.parse(rawPayload);
        const result = await callService.leaveParticipant(
          payload.callId,
          uid,
          payload.reason ?? "completed"
        );
        ack?.({ ok: true, call: result.call });
        if (result.call.status === "ENDED" || result.call.status === "FAILED") {
          emitToCallParticipants(result.call, SOCKET_EVENTS.CALL_END, {
            callId: result.call.callId,
            endedBy: uid,
            reason: result.call.endReason ?? "completed",
            call: result.call,
          });
        } else {
          emitToCallParticipants(result.call, SOCKET_EVENTS.CALL_PARTICIPANT_LEFT, {
            callId: result.call.callId,
            call: result.call,
            userId: uid,
          });
        }
      } catch (err) {
        handleErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_REJECT, async (rawPayload, ack) => {
      try {
        const { callId } = callIdOnlySchema.parse(rawPayload);
        const { call, previousStatus } = await callService.rejectCall(callId, uid);
        ack?.({ ok: true, call });

        emitToCallParticipants(call, SOCKET_EVENTS.CALL_REJECT, {
          callId: call.callId,
          rejectedBy: uid,
          call,
        });
        emitToCallParticipants(call, SOCKET_EVENTS.CALL_STATE, {
          callId: call.callId,
          status: call.status,
          previousStatus,
          call,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        handleErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_CANCEL, async (rawPayload, ack) => {
      try {
        const { callId } = callIdOnlySchema.parse(rawPayload);
        const { call, previousStatus } = await callService.cancelCall(callId, uid);
        ack?.({ ok: true, call });

        emitToCallParticipants(call, SOCKET_EVENTS.CALL_CANCEL, {
          callId: call.callId,
          cancelledBy: uid,
          call,
        });
        emitToCallParticipants(call, SOCKET_EVENTS.CALL_STATE, {
          callId: call.callId,
          status: call.status,
          previousStatus,
          call,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        handleErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_END, async (rawPayload, ack) => {
      try {
        const payload = endCallSchema.parse(rawPayload);
        const activeCall = await callService.getCallById(payload.callId);
        if (activeCall && (activeCall.participants?.length ?? 2) > 2) {
          const result = await callService.leaveParticipant(
            payload.callId,
            uid,
            payload.reason ?? "completed"
          );
          ack?.({ ok: true, call: result.call });
          emitToCallParticipants(result.call, SOCKET_EVENTS.CALL_PARTICIPANT_LEFT, {
            callId: result.call.callId,
            call: result.call,
            userId: uid,
          });
          return;
        }
        const { call, previousStatus } = await callService.endCall(
          payload.callId,
          uid,
          payload.reason ?? "completed"
        );
        ack?.({ ok: true, call });

        emitToCallParticipants(call, SOCKET_EVENTS.CALL_END, {
          callId: call.callId,
          endedBy: uid,
          reason: call.endReason ?? "completed",
          call,
        });
        emitToCallParticipants(call, SOCKET_EVENTS.CALL_STATE, {
          callId: call.callId,
          status: call.status,
          previousStatus,
          call,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        handleErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_HOLD, async (rawPayload, ack) => {
      try {
        const { callId } = callIdOnlySchema.parse(rawPayload);
        const call = await callService.holdCall(callId, uid);
        ack?.({ ok: true, call });
        emitToCallParticipants(call, SOCKET_EVENTS.CALL_HOLD, {
          callId: call.callId,
          call,
          heldBy: uid,
        });
      } catch (err) {
        handleErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_RESUME, async (rawPayload, ack) => {
      try {
        const { callId } = callIdOnlySchema.parse(rawPayload);
        const call = await callService.resumeCall(callId, uid);
        ack?.({ ok: true, call });
        emitToCallParticipants(call, SOCKET_EVENTS.CALL_RESUME, {
          callId: call.callId,
          call,
          resumedBy: uid,
        });
      } catch (err) {
        handleErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_OFFER, async (rawPayload, ack) => {
      try {
        const payload = offerAnswerSchema.parse(rawPayload);
        await callService.validateSignalingParticipant({
          callId: payload.callId,
          senderId: uid,
          targetUserId: payload.targetUserId,
        });
        (ioTarget.to(`user:${payload.targetUserId}`) as any).emit(SOCKET_EVENTS.CALL_OFFER, {
          callId: payload.callId,
          fromUserId: uid,
          sdp: payload.sdp,
          iceRestart: payload.iceRestart,
        });
        ack?.({ ok: true });
      } catch (err) {
        handleErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_ANSWER, async (rawPayload, ack) => {
      try {
        const payload = offerAnswerSchema.parse(rawPayload);
        await callService.validateSignalingParticipant({
          callId: payload.callId,
          senderId: uid,
          targetUserId: payload.targetUserId,
        });
        (ioTarget.to(`user:${payload.targetUserId}`) as any).emit(SOCKET_EVENTS.CALL_ANSWER, {
          callId: payload.callId,
          fromUserId: uid,
          sdp: payload.sdp,
        });
        ack?.({ ok: true });
      } catch (err) {
        handleErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_ICE_CANDIDATE, async (rawPayload, ack) => {
      try {
        const payload = iceCandidateSchema.parse(rawPayload);
        await callService.validateSignalingParticipant({
          callId: payload.callId,
          senderId: uid,
          targetUserId: payload.targetUserId,
        });
        (ioTarget.to(`user:${payload.targetUserId}`) as any).emit(SOCKET_EVENTS.CALL_ICE_CANDIDATE, {
          callId: payload.callId,
          fromUserId: uid,
          candidate: payload.candidate,
        });
        ack?.({ ok: true });
      } catch (err) {
        handleErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_CONNECTED, async (rawPayload, ack) => {
      try {
        const { callId } = callIdOnlySchema.parse(rawPayload);
        const res = await callService.markConnected(callId, uid);
        ack?.({ ok: true, call: res?.call });
        if (res && res.previousStatus !== ("CONNECTED" as CallStatus)) {
          emitToCallParticipants(res.call, SOCKET_EVENTS.CALL_STATE, {
            callId: res.call.callId,
            status: res.call.status,
            previousStatus: res.previousStatus,
            call: res.call,
            timestamp: new Date().toISOString(),
          });
        }
      } catch (err) {
        handleErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_MEDIA_STATE, async (rawPayload) => {
      try {
        const payload = mediaStateSchema.parse(rawPayload);
        const call = await callService.updateParticipantMediaState(payload.callId, uid, {
          micMuted: payload.micMuted,
          cameraEnabled: payload.cameraEnabled,
          screenSharing: payload.screenSharing,
        });
        emitToActiveCallParticipants(call, SOCKET_EVENTS.CALL_MEDIA_STATE, {
          callId: payload.callId,
          userId: uid,
          micMuted: payload.micMuted,
          cameraEnabled: payload.cameraEnabled,
          screenSharing: payload.screenSharing,
          call,
        });
      } catch {
        // Media state is best-effort telemetry; call control events report actionable errors.
      }
    });

    socket.on(SOCKET_EVENTS.CALL_HAND_RAISE, async (rawPayload, ack) => {
      try {
        const payload = handRaiseSchema.parse(rawPayload);
        const call = await callService.setParticipantHandRaised(payload.callId, uid, payload.handRaised);
        ack?.({ ok: true, call });
        emitToActiveCallParticipants(call, SOCKET_EVENTS.CALL_HAND_STATE, {
          callId: payload.callId,
          userId: uid,
          handRaised: payload.handRaised,
          call,
        });
      } catch (err) {
        handleErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_REACTION, async (rawPayload, ack) => {
      try {
        const payload = callReactionSchema.parse(rawPayload);
        const call = await callService.validateCallReaction(payload.callId, uid, payload.reaction);
        ack?.({ ok: true });
        emitToActiveCallParticipants(call, SOCKET_EVENTS.CALL_REACTION, {
          callId: payload.callId,
          userId: uid,
          reaction: payload.reaction,
        });
      } catch (err) {
        handleErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_MESSAGE, async (rawPayload, ack) => {
      try {
        const payload = callMessageSchema.parse(rawPayload);
        const result = await callService.sendCallMessage(payload.callId, user, payload.text);
        ack?.({ ok: true, call: result.call });
        emitToActiveCallParticipants(result.call, SOCKET_EVENTS.CALL_MESSAGE, {
          callId: payload.callId,
          message: result.message,
        });
      } catch (err) {
        handleErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.GROUP_CALL_START, async (rawPayload, ack) => {
      try {
        const payload = groupStartSchema.parse(rawPayload);
        const call = await groupCallService.start(payload.conversationId, user, payload.callType);
        await socket.join(groupRoom(call.callId));
        joinedGroupCalls.add(call.callId);
        registerGroupSocket(call.callId, uid, socket.id);
        ack?.({ ok: true, call });
        await emitToAuthorizedGroupParticipants(call, SOCKET_EVENTS.GROUP_CALL_UPDATED, { call });
        const members = await authAdapter.getGroupConversationParticipants?.(payload.conversationId) ?? [];
        for (const member of members) {
          if (member.id === uid) continue;
          (ioTarget.to(`user:${member.id}`) as any).emit(SOCKET_EVENTS.GROUP_CALL_INVITE, {
            callId: call.callId,
            conversationId: call.conversationId,
            caller: user,
            callType: call.callType,
          });
        }
      } catch (err) {
        handleGroupErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.GROUP_CALL_FIND_ACTIVE, async (rawPayload, ack) => {
      try {
        const { conversationId } = groupConversationSchema.parse(rawPayload);
        const call = await groupCallService.findActive(conversationId, uid);
        ack?.({ ok: true, ...(call ? { call } : {}) });
      } catch (err) {
        handleGroupErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.GROUP_CALL_JOIN, async (rawPayload, ack) => {
      try {
        const { callId } = groupCallIdSchema.parse(rawPayload);
        const call = await groupCallService.join(callId, uid);
        await socket.join(groupRoom(callId));
        joinedGroupCalls.add(callId);
        registerGroupSocket(callId, uid, socket.id);
        ack?.({ ok: true, call });
        await emitToAuthorizedGroupParticipants(call, SOCKET_EVENTS.GROUP_CALL_UPDATED, { call });
      } catch (err) {
        handleGroupErrorAck(ack, err);
      }
    });

    socket.on(SOCKET_EVENTS.GROUP_CALL_LEAVE, async (rawPayload) => {
      try {
        const { callId } = groupCallIdSchema.parse(rawPayload);
        joinedGroupCalls.delete(callId);
        await socket.leave(groupRoom(callId));
        if (!unregisterGroupSocket(callId, uid, socket.id)) return;
        const call = await groupCallService.leave(callId, uid);
        if (call.status === "ENDED") {
          await emitToAuthorizedGroupParticipants(call, SOCKET_EVENTS.GROUP_CALL_ENDED, {
            callId,
            conversationId: call.conversationId,
          });
          await emitToAuthorizedGroupParticipants(call, SOCKET_EVENTS.GROUP_CALL_UPDATED, { call });
        } else {
          await emitToAuthorizedGroupParticipants(call, SOCKET_EVENTS.GROUP_CALL_UPDATED, { call });
        }
      } catch {
        // Ignore invalid or stale leave events.
      }
    });

    socket.on(SOCKET_EVENTS.GROUP_CALL_HAND_RAISE, async (rawPayload) => {
      try {
        const payload = handRaiseSchema.parse(rawPayload);
        const call = await groupCallService.setHandRaised(payload.callId, uid, payload.handRaised);
        await emitToAuthorizedGroupParticipants(call, SOCKET_EVENTS.GROUP_CALL_UPDATED, { call });
      } catch {
        // Ignore invalid hand-raise updates.
      }
    });

    socket.on(SOCKET_EVENTS.GROUP_CALL_MEDIA_STATE, async (rawPayload) => {
      try {
        const payload = mediaStateSchema.parse(rawPayload);
        const call = await groupCallService.setMediaState(payload.callId, uid, {
          micMuted: payload.micMuted,
          cameraEnabled: payload.cameraEnabled,
          screenSharing: payload.screenSharing,
        });
        await emitToAuthorizedGroupParticipants(call, SOCKET_EVENTS.GROUP_CALL_UPDATED, { call });
      } catch {
        // Media state is best-effort telemetry.
      }
    });

    socket.on(SOCKET_EVENTS.GROUP_CALL_REACTION, async (rawPayload) => {
      try {
        const payload = groupReactionSchema.parse(rawPayload);
        const call = await groupCallService.sendReaction(payload.callId, uid, payload.reaction as GroupCallReaction);
        if (!call) return;
        await emitToAuthorizedGroupParticipants(call, SOCKET_EVENTS.GROUP_CALL_REACTION, {
          callId: payload.callId,
          userId: uid,
          reaction: payload.reaction,
        });
      } catch {
        // Ignore invalid reactions and unauthorized senders.
      }
    });

    socket.on(SOCKET_EVENTS.GROUP_CALL_MESSAGE, async (rawPayload, ack) => {
      try {
        const payload = groupMessageSchema.parse(rawPayload);
        const result = await groupCallService.sendMessage(payload.callId, user, payload.text);
        ack?.({ ok: true, call: result.call });
        await emitToAuthorizedGroupParticipants(result.call, SOCKET_EVENTS.GROUP_CALL_MESSAGE, {
          callId: payload.callId,
          message: result.message,
        });
      } catch (err) {
        handleGroupErrorAck(ack, err);
      }
    });

    const relayGroupDescription = async (
      event: typeof SOCKET_EVENTS.GROUP_CALL_OFFER | typeof SOCKET_EVENTS.GROUP_CALL_ANSWER,
      rawPayload: unknown,
      ack?: (res: GroupCallAckResponse) => void
    ) => {
      try {
        const payload = groupDescriptionSchema.parse(rawPayload);
        await groupCallService.validateSignal(payload.callId, uid, payload.targetUserId);
        (ioTarget.to(`user:${payload.targetUserId}`) as any).emit(event, {
          callId: payload.callId,
          fromUserId: uid,
          sdp: payload.sdp,
        });
        ack?.({ ok: true });
      } catch (err) {
        handleGroupErrorAck(ack, err);
      }
    };
    const relayGroupIce = async (rawPayload: unknown, ack?: (res: GroupCallAckResponse) => void) => {
      try {
        const payload = groupIceSchema.parse(rawPayload);
        await groupCallService.validateSignal(payload.callId, uid, payload.targetUserId);
        (ioTarget.to(`user:${payload.targetUserId}`) as any).emit(SOCKET_EVENTS.GROUP_CALL_ICE_CANDIDATE, {
          callId: payload.callId,
          fromUserId: uid,
          candidate: payload.candidate,
        });
        ack?.({ ok: true });
      } catch (err) {
        handleGroupErrorAck(ack, err);
      }
    };
    socket.on(SOCKET_EVENTS.GROUP_CALL_OFFER, (payload, ack) =>
      void relayGroupDescription(SOCKET_EVENTS.GROUP_CALL_OFFER, payload, ack));
    socket.on(SOCKET_EVENTS.GROUP_CALL_ANSWER, (payload, ack) =>
      void relayGroupDescription(SOCKET_EVENTS.GROUP_CALL_ANSWER, payload, ack));
    socket.on(SOCKET_EVENTS.GROUP_CALL_ICE_CANDIDATE, (payload, ack) => void relayGroupIce(payload, ack));

    socket.on("disconnect", () => {
      for (const callId of joinedGroupCalls) {
        if (unregisterGroupSocket(callId, uid, socket.id)) {
          void groupCallService.leave(callId, uid).then((call) => {
            if (call.status === "ENDED") {
              return emitToAuthorizedGroupParticipants(call, SOCKET_EVENTS.GROUP_CALL_ENDED, {
                callId,
                conversationId: call.conversationId,
              });
            }
            return emitToAuthorizedGroupParticipants(call, SOCKET_EVENTS.GROUP_CALL_UPDATED, { call });
          }).catch(() => {});
        }
      }
      const current = userSockets.get(uid);
      if (current) {
        current.delete(socket.id);
        if (current.size === 0) {
          userSockets.delete(uid);
          socket.broadcast.emit(SOCKET_EVENTS.PRESENCE_UPDATE, { userId: uid, online: false });
          void callService.handleParticipantDisconnected(uid).catch(() => {});
        }
      }
    });
  });

  return { userSockets };
}
