import crypto from "node:crypto";
import {
  canTransitionCallState,
  isTerminalCallState,
  type CallEndReason,
  type CallMessage,
  type CallParticipantProfile,
  type CallParticipantMediaState,
  type CallReaction,
  type CallRecord,
  type CallStatus,
  type CallType,
} from "@rizchat-calling/shared";
import { CallModel, type CallDoc } from "../models/Call.js";
import type { CallingAuthAdapter } from "../types/auth.js";

const ACTIVE_STATUSES: CallStatus[] = [
  "INITIATING",
  "RINGING",
  "INCOMING",
  "ACCEPTING",
  "CONNECTING",
  "CONNECTED",
  "RECONNECTING",
];
export const MAX_CALL_PARTICIPANTS = 4;

export interface CallServiceCallbacks {
  onCallTimeout?: (call: CallRecord) => void;
  onCallDisconnectTimeout?: (call: CallRecord, disconnectedUserId: string) => void;
  onCallParticipantLeft?: (call: CallRecord, disconnectedUserId: string) => void;
  onCallStateChanged?: (call: CallRecord, previousStatus: CallStatus) => void;
}

export class CallServiceError extends Error {
  constructor(
    message: string,
    public readonly code: "BUSY" | "INVALID_STATE" | "UNAUTHORIZED" | "NOT_FOUND" | "VALIDATION_ERROR",
    public readonly statusCode: number,
    public readonly call?: CallRecord
  ) {
    super(message);
  }
}

export class CallService {
  private readonly ringTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly reconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly pendingInitiationLocks = new Set<string>();
  private readonly recentClientRequests = new Map<string, string>();

  constructor(
    private readonly authAdapter: CallingAuthAdapter,
    private readonly options: {
      ringTimeoutMs: number;
      reconnectGraceMs: number;
      callbacks?: CallServiceCallbacks;
    }
  ) {}

  setCallbacks(callbacks: CallServiceCallbacks) {
    this.options.callbacks = callbacks;
  }

  toCallRecord(doc: CallDoc | (Record<string, any> & { callId: string })): CallRecord {
    const participants = Array.isArray(doc.participants) && doc.participants.length > 0
      ? doc.participants
      : [doc.callerSnapshot, doc.receiverSnapshot].filter(Boolean);
    return {
      callId: doc.callId,
      callerId: doc.callerId,
      receiverId: doc.receiverId,
      participants: participants.map((participant: CallParticipantProfile) => ({
        id: participant.id,
        displayName: participant.displayName,
        ...(participant.avatarUrl ? { avatarUrl: participant.avatarUrl } : {}),
      })),
      participantHistory: (doc.participantHistory?.length ? doc.participantHistory : participants).map(
        (participant: CallParticipantProfile) => ({
          id: participant.id,
          displayName: participant.displayName,
          ...(participant.avatarUrl ? { avatarUrl: participant.avatarUrl } : {}),
        })
      ),
      pendingParticipants: (doc.pendingParticipants ?? []).map((participant: CallParticipantProfile) => ({
        id: participant.id,
        displayName: participant.displayName,
        ...(participant.avatarUrl ? { avatarUrl: participant.avatarUrl } : {}),
      })),
      participantMediaStates: (doc.participantMediaStates ?? []).map((state: CallParticipantMediaState) => ({
        id: state.id,
        micMuted: Boolean(state.micMuted),
        cameraEnabled: Boolean(state.cameraEnabled),
        screenSharing: Boolean(state.screenSharing),
      })),
      raisedHands: doc.raisedHands ?? [],
      messages: (doc.messages ?? []).map((message: CallMessage) => ({
        id: message.id,
        senderId: message.senderId,
        senderName: message.senderName,
        text: message.text,
        createdAt: new Date(message.createdAt).toISOString(),
      })),
      callType: doc.callType,
      status: doc.status,
      startedAt: doc.startedAt instanceof Date ? doc.startedAt.toISOString() : String(doc.startedAt),
      ...(doc.acceptedAt
        ? { acceptedAt: doc.acceptedAt instanceof Date ? doc.acceptedAt.toISOString() : String(doc.acceptedAt) }
        : {}),
      ...(doc.endedAt
        ? { endedAt: doc.endedAt instanceof Date ? doc.endedAt.toISOString() : String(doc.endedAt) }
        : {}),
      duration: Number(doc.duration ?? 0),
      ...(doc.endedBy ? { endedBy: doc.endedBy } : {}),
      ...(doc.endReason ? { endReason: doc.endReason } : {}),
      ...(doc.heldBy ? { heldBy: doc.heldBy } : {}),
      ...(doc.callerSnapshot ? { caller: doc.callerSnapshot } : {}),
      ...(doc.receiverSnapshot ? { receiver: doc.receiverSnapshot } : {}),
      createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt),
      updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : String(doc.updatedAt),
    };
  }

  async getCallById(callId: string): Promise<CallRecord | null> {
    const doc = await CallModel.findOne({ callId }).lean();
    return doc ? this.toCallRecord(doc) : null;
  }

  async getActiveCallForUser(userId: string): Promise<CallRecord | null> {
    const doc = await CallModel.findOne({
      status: { $in: ACTIVE_STATUSES },
      $or: [
        { "participants.id": userId },
        {
          $and: [
            { $or: [{ participants: { $exists: false } }, { participants: { $size: 0 } }] },
            { $or: [{ callerId: userId }, { receiverId: userId }] },
          ],
        },
      ],
    })
      .sort({ createdAt: -1 })
      .lean();
    return doc ? this.toCallRecord(doc) : null;
  }

  async initiateCall(params: {
    caller: CallParticipantProfile;
    receiverId: string;
    callType: CallType;
    clientRequestId?: string;
  }): Promise<{ call: CallRecord; caller: CallParticipantProfile; receiver: CallParticipantProfile }> {
    const { caller, receiverId, callType, clientRequestId } = params;
    if (caller.id === receiverId) {
      throw new CallServiceError("You cannot call yourself", "VALIDATION_ERROR", 400);
    }

    if (clientRequestId) {
      const existingId = this.recentClientRequests.get(`${caller.id}:${clientRequestId}`);
      if (existingId) {
        const existingDoc = await CallModel.findOne({ callId: existingId }).lean();
        if (existingDoc) {
          const receiver = (await this.authAdapter.getParticipantProfile(receiverId)) ?? {
            id: receiverId,
            displayName: "Participant",
          };
          return { call: this.toCallRecord(existingDoc), caller, receiver };
        }
      }
    }

    if (this.pendingInitiationLocks.has(caller.id) || this.pendingInitiationLocks.has(receiverId)) {
      throw new CallServiceError("Call setup already in progress", "BUSY", 409);
    }

    this.pendingInitiationLocks.add(caller.id);
    this.pendingInitiationLocks.add(receiverId);

    try {
      const receiver = await this.authAdapter.getParticipantProfile(receiverId);
      if (!receiver) {
        throw new CallServiceError("Recipient user not found", "NOT_FOUND", 404);
      }

      const [callerActive, receiverActive] = await Promise.all([
        this.getActiveCallForUser(caller.id),
        this.getActiveCallForUser(receiverId),
      ]);

      if (callerActive) {
        throw new CallServiceError("You already have an active call", "BUSY", 409, callerActive);
      }

      if (receiverActive) {
        const now = new Date();
        const busyDoc = await CallModel.create({
          callId: crypto.randomUUID(),
          callerId: caller.id,
          receiverId: receiver.id,
          callType,
          status: "BUSY",
          startedAt: now,
          endedAt: now,
          duration: 0,
          endedBy: receiver.id,
          endReason: "busy",
          callerSnapshot: {
            id: caller.id,
            displayName: caller.displayName,
            ...(caller.avatarUrl ? { avatarUrl: caller.avatarUrl } : {}),
          },
          receiverSnapshot: {
            id: receiver.id,
            displayName: receiver.displayName,
            ...(receiver.avatarUrl ? { avatarUrl: receiver.avatarUrl } : {}),
          },
          participants: [caller, receiver].map(({ id, displayName, avatarUrl }) => ({
            id,
            displayName,
            ...(avatarUrl ? { avatarUrl } : {}),
          })),
          participantHistory: [caller, receiver].map(({ id, displayName, avatarUrl }) => ({
            id,
            displayName,
            ...(avatarUrl ? { avatarUrl } : {}),
          })),
          pendingParticipants: [],
        });
        throw new CallServiceError(
          `${receiver.displayName} is currently on another call`,
          "BUSY",
          409,
          this.toCallRecord(busyDoc.toObject())
        );
      }

      const callId = crypto.randomUUID();
      const created = await CallModel.create({
        callId,
        callerId: caller.id,
        receiverId: receiver.id,
        callType,
        status: "RINGING",
        startedAt: new Date(),
        duration: 0,
        callerSnapshot: {
          id: caller.id,
          displayName: caller.displayName,
          ...(caller.avatarUrl ? { avatarUrl: caller.avatarUrl } : {}),
        },
        receiverSnapshot: {
          id: receiver.id,
          displayName: receiver.displayName,
          ...(receiver.avatarUrl ? { avatarUrl: receiver.avatarUrl } : {}),
        },
        participants: [caller, receiver].map(({ id, displayName, avatarUrl }) => ({
          id,
          displayName,
          ...(avatarUrl ? { avatarUrl } : {}),
        })),
        participantHistory: [caller, receiver].map(({ id, displayName, avatarUrl }) => ({
          id,
          displayName,
          ...(avatarUrl ? { avatarUrl } : {}),
        })),
        pendingParticipants: [],
      });

      if (clientRequestId) {
        const key = `${caller.id}:${clientRequestId}`;
        this.recentClientRequests.set(key, callId);
        setTimeout(() => this.recentClientRequests.delete(key), 60_000);
      }

      const record = this.toCallRecord(created.toObject());
      this.scheduleRingTimeout(callId);
      return { call: record, caller, receiver };
    } finally {
      this.pendingInitiationLocks.delete(caller.id);
      this.pendingInitiationLocks.delete(receiverId);
    }
  }

  private scheduleRingTimeout(callId: string) {
    this.clearRingTimeout(callId);
    const timer = setTimeout(() => {
      this.ringTimers.delete(callId);
      void this.timeoutCall(callId).catch(() => {});
    }, this.options.ringTimeoutMs);
    this.ringTimers.set(callId, timer);
  }

  private clearRingTimeout(callId: string) {
    const existing = this.ringTimers.get(callId);
    if (existing) {
      clearTimeout(existing);
      this.ringTimers.delete(callId);
    }
  }

  private clearReconnectTimer(callId: string, userId?: string) {
    const timerIds = userId
      ? [`${callId}:${userId}`]
      : Array.from(this.reconnectTimers.keys()).filter(
          (timerId) => timerId === callId || timerId.startsWith(`${callId}:`)
        );
    for (const timerId of timerIds) {
      const existing = this.reconnectTimers.get(timerId);
      if (existing) {
        clearTimeout(existing);
        this.reconnectTimers.delete(timerId);
      }
    }
  }

  async acceptCall(callId: string, userId: string): Promise<{ call: CallRecord; previousStatus: CallStatus }> {
    const existing = await CallModel.findOne({ callId }).lean();
    if (!existing) throw new CallServiceError("Call not found", "NOT_FOUND", 404);
    if (existing.receiverId !== userId) {
      throw new CallServiceError("Only the recipient can accept this call", "UNAUTHORIZED", 403);
    }
    if (isTerminalCallState(existing.status) || !canTransitionCallState(existing.status, "CONNECTING")) {
      throw new CallServiceError(`Call is ${existing.status.toLowerCase()} and cannot be accepted`, "INVALID_STATE", 409);
    }

    this.clearRingTimeout(callId);
    const now = new Date();
    const updated = await CallModel.findOneAndUpdate(
      { callId, receiverId: userId, status: { $in: ["RINGING", "INCOMING", "ACCEPTING"] } },
      { $set: { status: "CONNECTING", acceptedAt: existing.acceptedAt ?? now } },
      { new: true }
    ).lean();

    if (!updated) {
      throw new CallServiceError("Call is no longer available to accept", "INVALID_STATE", 409);
    }
    return { call: this.toCallRecord(updated), previousStatus: existing.status };
  }

  async inviteParticipant(callId: string, inviterId: string, targetUserId: string) {
    let existing = await CallModel.findOne({ callId }).lean();
    if (!existing) throw new CallServiceError("Call not found", "NOT_FOUND", 404);
    if (!existing.participants?.length) {
      const legacyParticipants = this.toCallRecord(existing).participants ?? [];
      const migrated = await CallModel.findOneAndUpdate(
        {
          callId,
          status: "CONNECTED",
          $or: [{ participants: { $exists: false } }, { participants: { $size: 0 } }],
        },
        {
          $set: {
            participants: legacyParticipants,
            participantHistory: legacyParticipants,
          },
        },
        { new: true }
      ).lean();
      if (migrated) existing = migrated;
    }
    const participants = this.toCallRecord(existing).participants ?? [];
    if (existing.status !== "CONNECTED") {
      throw new CallServiceError("Only connected calls can invite someone", "INVALID_STATE", 409);
    }
    if (existing.heldBy) {
      throw new CallServiceError("Resume the call before inviting someone", "INVALID_STATE", 409);
    }
    if (!participants.some((participant) => participant.id === inviterId)) {
      throw new CallServiceError("Only a participant in an active call can invite someone", "UNAUTHORIZED", 403);
    }
    if (inviterId === targetUserId) {
      throw new CallServiceError("You are already in this call", "VALIDATION_ERROR", 400);
    }

    const invitee = await this.authAdapter.getParticipantProfile(targetUserId);
    if (!invitee) throw new CallServiceError("Recipient user not found", "NOT_FOUND", 404);
    if (
      participants.some((participant) => participant.id === targetUserId) ||
      (existing.pendingParticipants ?? []).some((participant) => participant.id === targetUserId)
    ) {
      throw new CallServiceError("This person is already in or invited to the call", "INVALID_STATE", 409);
    }
    if (participants.length + (existing.pendingParticipants ?? []).length >= MAX_CALL_PARTICIPANTS) {
      throw new CallServiceError(`Calls can have up to ${MAX_CALL_PARTICIPANTS} people`, "INVALID_STATE", 409);
    }
    const activeCall = await this.getActiveCallForUser(targetUserId);
    if (activeCall) throw new CallServiceError("This person is already on a call", "BUSY", 409, activeCall);
    const pendingInvite = await CallModel.findOne({
      status: { $in: ACTIVE_STATUSES },
      "pendingParticipants.id": targetUserId,
    }).lean();
    if (pendingInvite) throw new CallServiceError("This person already has a call invitation", "BUSY", 409);

    const updated = await CallModel.findOneAndUpdate(
      {
        callId,
        status: "CONNECTED",
        $and: [
          { participants: { $elemMatch: { id: inviterId } } },
          { participants: { $not: { $elemMatch: { id: targetUserId } } } },
          { pendingParticipants: { $not: { $elemMatch: { id: targetUserId } } } },
        ],
        $expr: {
          $lt: [
            {
              $add: [
                { $size: { $ifNull: ["$participants", []] } },
                { $size: { $ifNull: ["$pendingParticipants", []] } },
              ],
            },
            MAX_CALL_PARTICIPANTS,
          ],
        },
      },
      {
        $addToSet: {
          pendingParticipants: {
            id: invitee.id,
            displayName: invitee.displayName,
            ...(invitee.avatarUrl ? { avatarUrl: invitee.avatarUrl } : {}),
          },
        },
      },
      { new: true }
    ).lean();
    if (!updated) throw new CallServiceError("Call changed before the invitation could be sent", "INVALID_STATE", 409);
    return {
      call: this.toCallRecord(updated),
      invitee,
      caller: participants.find((participant) => participant.id === inviterId)!,
    };
  }

  async acceptParticipantInvite(callId: string, userId: string) {
    const existing = await CallModel.findOne({
      callId,
      status: "CONNECTED",
      "pendingParticipants.id": userId,
    }).lean();
    if (!existing) throw new CallServiceError("This call invitation is no longer available", "INVALID_STATE", 409);
    const activeCall = await this.getActiveCallForUser(userId);
    if (activeCall && activeCall.callId !== callId) {
      throw new CallServiceError("You are already on a call", "BUSY", 409, activeCall);
    }
    const otherPendingInvite = await CallModel.findOne({
      callId: { $ne: callId },
      status: { $in: ACTIVE_STATUSES },
      "pendingParticipants.id": userId,
    }).lean();
    if (otherPendingInvite) {
      throw new CallServiceError("You already have another call invitation", "BUSY", 409);
    }
    const invitee = existing.pendingParticipants?.find((participant) => participant.id === userId);
    if (!invitee) throw new CallServiceError("This call invitation is no longer available", "INVALID_STATE", 409);
    const updated = await CallModel.findOneAndUpdate(
      { callId, status: "CONNECTED", "pendingParticipants.id": userId, "participants.id": { $ne: userId } },
      {
        $pull: { pendingParticipants: { id: userId } },
        $addToSet: { participants: invitee, participantHistory: invitee },
      },
      { new: true }
    ).lean();
    if (!updated) throw new CallServiceError("This invitation has already been handled", "INVALID_STATE", 409);
    return { call: this.toCallRecord(updated), participant: invitee };
  }

  async rejectParticipantInvite(callId: string, userId: string) {
    const updated = await CallModel.findOneAndUpdate(
      { callId, status: "CONNECTED", "pendingParticipants.id": userId },
      { $pull: { pendingParticipants: { id: userId } } },
      { new: true }
    ).lean();
    if (!updated) throw new CallServiceError("This call invitation is no longer available", "INVALID_STATE", 409);
    return this.toCallRecord(updated);
  }

  async leaveParticipant(callId: string, userId: string, reason: CallEndReason = "completed") {
    const existing = await CallModel.findOne({ callId }).lean();
    if (!existing) throw new CallServiceError("Call not found", "NOT_FOUND", 404);
    const participants = this.toCallRecord(existing).participants ?? [];
    const participant = participants.find((item) => item.id === userId);
    if (!participant) throw new CallServiceError("Not a participant of this call", "UNAUTHORIZED", 403);
    if (participants.length <= 2) {
      return { ...(await this.endCall(callId, userId, reason)), participant };
    }
    const updated = await CallModel.findOneAndUpdate(
      { callId, status: { $in: ACTIVE_STATUSES }, "participants.id": userId },
      {
        $pull: { participants: { id: userId } },
        ...(existing.heldBy === userId ? { $unset: { heldBy: 1 } } : {}),
      },
      { new: true }
    ).lean();
    if (!updated) throw new CallServiceError("Call changed before you could leave", "INVALID_STATE", 409);
    return {
      call: this.toCallRecord(updated),
      previousStatus: existing.status,
      participant,
    };
  }

  async rejectCall(callId: string, userId: string): Promise<{ call: CallRecord; previousStatus: CallStatus }> {
    const existing = await CallModel.findOne({ callId }).lean();
    if (!existing) throw new CallServiceError("Call not found", "NOT_FOUND", 404);
    if (existing.receiverId !== userId) {
      throw new CallServiceError("Only the recipient can reject this call", "UNAUTHORIZED", 403);
    }
    if (!canTransitionCallState(existing.status, "REJECTED")) {
      throw new CallServiceError("Call cannot be rejected in its current state", "INVALID_STATE", 409);
    }

    this.clearRingTimeout(callId);
    const updated = await CallModel.findOneAndUpdate(
      { callId, receiverId: userId, status: { $in: ["RINGING", "INCOMING", "ACCEPTING"] } },
      {
        $set: {
          status: "REJECTED",
          endedAt: new Date(),
          endedBy: userId,
          endReason: "rejected",
          duration: 0,
        },
      },
      { new: true }
    ).lean();

    if (!updated) throw new CallServiceError("Call already handled", "INVALID_STATE", 409);
    return { call: this.toCallRecord(updated), previousStatus: existing.status };
  }

  async cancelCall(callId: string, userId: string): Promise<{ call: CallRecord; previousStatus: CallStatus }> {
    const existing = await CallModel.findOne({ callId }).lean();
    if (!existing) throw new CallServiceError("Call not found", "NOT_FOUND", 404);
    if (existing.callerId !== userId) {
      throw new CallServiceError("Only the caller can cancel a ringing call", "UNAUTHORIZED", 403);
    }
    if (!canTransitionCallState(existing.status, "CANCELLED")) {
      throw new CallServiceError("Call cannot be cancelled in its current state", "INVALID_STATE", 409);
    }

    this.clearRingTimeout(callId);
    const updated = await CallModel.findOneAndUpdate(
      { callId, callerId: userId, status: { $in: ["INITIATING", "RINGING", "INCOMING"] } },
      {
        $set: {
          status: "CANCELLED",
          endedAt: new Date(),
          endedBy: userId,
          endReason: "cancelled",
          duration: 0,
        },
      },
      { new: true }
    ).lean();

    if (!updated) throw new CallServiceError("Call already answered or ended", "INVALID_STATE", 409);
    return { call: this.toCallRecord(updated), previousStatus: existing.status };
  }

  async timeoutCall(callId: string): Promise<CallRecord | null> {
    const existing = await CallModel.findOne({ callId }).lean();
    if (!existing || !canTransitionCallState(existing.status, "MISSED")) return null;
    if (existing.status !== "RINGING" && existing.status !== "INCOMING") return null;

    const updated = await CallModel.findOneAndUpdate(
      { callId, status: { $in: ["RINGING", "INCOMING"] } },
      {
        $set: {
          status: "MISSED",
          endedAt: new Date(),
          endReason: "timeout",
          duration: 0,
        },
      },
      { new: true }
    ).lean();

    if (!updated) return null;
    const record = this.toCallRecord(updated);
    this.options.callbacks?.onCallTimeout?.(record);
    return record;
  }

  async markConnected(callId: string, userId: string): Promise<{ call: CallRecord; previousStatus: CallStatus } | null> {
    const existing = await CallModel.findOne({ callId }).lean();
    if (!existing) return null;
    if (!(this.toCallRecord(existing).participants ?? []).some((participant) => participant.id === userId)) {
      throw new CallServiceError("Not a participant of this call", "UNAUTHORIZED", 403);
    }
    if (existing.status === "CONNECTED") return { call: this.toCallRecord(existing), previousStatus: "CONNECTED" };
    if (!canTransitionCallState(existing.status, "CONNECTED")) return null;

    this.clearReconnectTimer(callId);
    const updated = await CallModel.findOneAndUpdate(
      { callId, status: { $in: ["CONNECTING", "RECONNECTING"] } },
      { $set: { status: "CONNECTED", acceptedAt: existing.acceptedAt ?? new Date() } },
      { new: true }
    ).lean();
    return updated ? { call: this.toCallRecord(updated), previousStatus: existing.status } : null;
  }

  async endCall(
    callId: string,
    userId: string,
    reason: CallEndReason = "completed"
  ): Promise<{ call: CallRecord; previousStatus: CallStatus }> {
    const existing = await CallModel.findOne({ callId }).lean();
    if (!existing) throw new CallServiceError("Call not found", "NOT_FOUND", 404);
    if (!(this.toCallRecord(existing).participants ?? []).some((participant) => participant.id === userId)) {
      throw new CallServiceError("Unauthorized to terminate this call", "UNAUTHORIZED", 403);
    }

    if (isTerminalCallState(existing.status)) {
      return { call: this.toCallRecord(existing), previousStatus: existing.status };
    }

    this.clearRingTimeout(callId);
    this.clearReconnectTimer(callId);

    const now = new Date();
    const isUnanswered = existing.status === "RINGING" || existing.status === "INCOMING" || existing.status === "INITIATING";
    const nextStatus: CallStatus =
      isUnanswered && existing.callerId === userId
        ? "CANCELLED"
        : isUnanswered && existing.receiverId === userId
        ? "REJECTED"
        : reason === "error" || reason === "disconnect"
        ? "FAILED"
        : "ENDED";

    const duration =
      existing.acceptedAt && !isUnanswered
        ? Math.max(0, Math.round((now.getTime() - new Date(existing.acceptedAt).getTime()) / 1000))
        : 0;

    const updated = await CallModel.findOneAndUpdate(
      { callId, status: { $in: ACTIVE_STATUSES } },
      {
        $set: {
          status: nextStatus,
          endedAt: now,
          endedBy: userId,
          endReason: isUnanswered
            ? existing.callerId === userId
              ? "cancelled"
              : "rejected"
            : reason,
          duration,
        },
        $unset: { heldBy: 1 },
      },
      { new: true }
    ).lean();

    if (!updated) {
      const latest = await CallModel.findOne({ callId }).lean();
      if (!latest) throw new CallServiceError("Call not found", "NOT_FOUND", 404);
      return { call: this.toCallRecord(latest), previousStatus: existing.status };
    }

    return { call: this.toCallRecord(updated), previousStatus: existing.status };
  }

  async holdCall(callId: string, userId: string): Promise<CallRecord> {
    const existing = await CallModel.findOne({ callId }).lean();
    if (!existing) throw new CallServiceError("Call not found", "NOT_FOUND", 404);
    if (!(this.toCallRecord(existing).participants ?? []).some((participant) => participant.id === userId)) {
      throw new CallServiceError("Not a participant of this call", "UNAUTHORIZED", 403);
    }
    if (existing.callType !== "AUDIO" || existing.status !== "CONNECTED" || (existing.participants?.length ?? 2) > 2) {
      throw new CallServiceError("Only connected audio calls can be put on hold", "INVALID_STATE", 409);
    }
    if (existing.heldBy) {
      throw new CallServiceError("Call is already on hold", "INVALID_STATE", 409);
    }

    const updated = await CallModel.findOneAndUpdate(
      { callId, status: "CONNECTED", callType: "AUDIO", heldBy: { $exists: false } },
      { $set: { heldBy: userId } },
      { new: true }
    ).lean();
    if (!updated) throw new CallServiceError("Call state changed; try again", "INVALID_STATE", 409);
    return this.toCallRecord(updated);
  }

  async resumeCall(callId: string, userId: string): Promise<CallRecord> {
    const existing = await CallModel.findOne({ callId }).lean();
    if (!existing) throw new CallServiceError("Call not found", "NOT_FOUND", 404);
    if (!(this.toCallRecord(existing).participants ?? []).some((participant) => participant.id === userId)) {
      throw new CallServiceError("Not a participant of this call", "UNAUTHORIZED", 403);
    }
    if (existing.heldBy !== userId) {
      throw new CallServiceError("Only the participant who placed the call on hold can resume it", "UNAUTHORIZED", 403);
    }

    const updated = await CallModel.findOneAndUpdate(
      { callId, status: "CONNECTED", heldBy: userId },
      { $unset: { heldBy: 1 } },
      { new: true }
    ).lean();
    if (!updated) throw new CallServiceError("Call state changed; try again", "INVALID_STATE", 409);
    return this.toCallRecord(updated);
  }

  async validateSignalingParticipant(params: {
    callId: string;
    senderId: string;
    targetUserId: string;
  }): Promise<CallRecord> {
    const doc = await CallModel.findOne({ callId: params.callId }).lean();
    if (!doc) throw new CallServiceError("Call not found", "NOT_FOUND", 404);
    const participants = this.toCallRecord(doc).participants ?? [];
    const senderIsParticipant = participants.some((participant) => participant.id === params.senderId);
    const targetIsParticipant = participants.some((participant) => participant.id === params.targetUserId);
    if (!senderIsParticipant || !targetIsParticipant || params.senderId === params.targetUserId) {
      throw new CallServiceError("Unauthorized signalling participant", "UNAUTHORIZED", 403);
    }
    if (isTerminalCallState(doc.status)) {
      throw new CallServiceError("Call has already ended", "INVALID_STATE", 409);
    }
    return this.toCallRecord(doc);
  }

  async updateParticipantMediaState(
    callId: string,
    userId: string,
    mediaState: { micMuted: boolean; cameraEnabled: boolean; screenSharing?: boolean }
  ): Promise<CallRecord> {
    const filter = { callId, status: { $in: ACTIVE_STATUSES }, "participants.id": userId };
    const state = {
      id: userId,
      ...mediaState,
    };
    const updateExisting = () => CallModel.findOneAndUpdate(
      { ...filter, "participantMediaStates.id": userId },
      {
        $set: {
          "participantMediaStates.$.micMuted": mediaState.micMuted,
          "participantMediaStates.$.cameraEnabled": mediaState.cameraEnabled,
          "participantMediaStates.$.screenSharing": Boolean(mediaState.screenSharing),
        },
      },
      { new: true }
    ).lean();

    let updated = await updateExisting();
    if (!updated) {
      updated = await CallModel.findOneAndUpdate(
        { ...filter, "participantMediaStates.id": { $ne: userId } },
        { $push: { participantMediaStates: state } },
        { new: true }
      ).lean();
    }
    if (!updated) updated = await updateExisting();
    if (!updated) {
      const current = await CallModel.findOne({ callId }).lean();
      if (!current) throw new CallServiceError("Call not found", "NOT_FOUND", 404);
      if (!(this.toCallRecord(current).participants ?? []).some((participant) => participant.id === userId)) {
        throw new CallServiceError("Not a participant of this call", "UNAUTHORIZED", 403);
      }
      throw new CallServiceError("Call is no longer active", "INVALID_STATE", 409);
    }
    return this.toCallRecord(updated);
  }

  async setParticipantHandRaised(callId: string, userId: string, handRaised: boolean): Promise<CallRecord> {
    const filter = { callId, status: { $in: ACTIVE_STATUSES }, "participants.id": userId };
    const update = handRaised
      ? { $addToSet: { raisedHands: userId } }
      : { $pull: { raisedHands: userId } };
    const updated = await CallModel.findOneAndUpdate(filter, update, { new: true }).lean();
    if (!updated) {
      const current = await CallModel.findOne({ callId }).lean();
      if (!current) throw new CallServiceError("Call not found", "NOT_FOUND", 404);
      if (!(this.toCallRecord(current).participants ?? []).some((participant) => participant.id === userId)) {
        throw new CallServiceError("Not a participant of this call", "UNAUTHORIZED", 403);
      }
      throw new CallServiceError("Call is no longer active", "INVALID_STATE", 409);
    }
    return this.toCallRecord(updated);
  }

  async sendCallMessage(callId: string, user: CallParticipantProfile, text: string) {
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > 1000) {
      throw new CallServiceError("Message must be between 1 and 1000 characters", "VALIDATION_ERROR", 400);
    }
    const message: CallMessage = {
      id: crypto.randomUUID(),
      senderId: user.id,
      senderName: user.displayName,
      text: trimmed,
      createdAt: new Date().toISOString(),
    };
    const updated = await CallModel.findOneAndUpdate(
      { callId, status: { $in: ACTIVE_STATUSES }, "participants.id": user.id },
      { $push: { messages: { $each: [message], $slice: -100 } } },
      { new: true }
    ).lean();
    if (!updated) {
      const current = await CallModel.findOne({ callId }).lean();
      if (!current) throw new CallServiceError("Call not found", "NOT_FOUND", 404);
      if (!(this.toCallRecord(current).participants ?? []).some((participant) => participant.id === user.id)) {
        throw new CallServiceError("Not a participant of this call", "UNAUTHORIZED", 403);
      }
      throw new CallServiceError("Call is no longer active", "INVALID_STATE", 409);
    }
    return { call: this.toCallRecord(updated), message };
  }

  async validateCallReaction(callId: string, userId: string, reaction: CallReaction): Promise<CallRecord> {
    if (!["👍", "❤️", "😂", "🎉", "👏"].includes(reaction)) {
      throw new CallServiceError("Unsupported reaction", "VALIDATION_ERROR", 400);
    }
    const call = await this.getCallById(callId);
    if (!call) throw new CallServiceError("Call not found", "NOT_FOUND", 404);
    if (!(call.participants ?? []).some((participant) => participant.id === userId)) {
      throw new CallServiceError("Not a participant of this call", "UNAUTHORIZED", 403);
    }
    if (isTerminalCallState(call.status)) {
      throw new CallServiceError("Call has already ended", "INVALID_STATE", 409);
    }
    return call;
  }

  async handleParticipantDisconnected(userId: string): Promise<void> {
    const active = await this.getActiveCallForUser(userId);
    if (!active) return;

    const callId = active.callId;
    if (active.status === "RINGING" || active.status === "INCOMING" || active.status === "INITIATING") {
      // Wait grace period if caller refreshed, otherwise let ring timeout finish naturally
      if (active.callerId === userId) {
        this.clearReconnectTimer(callId);
        const timer = setTimeout(async () => {
          this.reconnectTimers.delete(callId);
          const current = await this.getCallById(callId);
          if (current && !isTerminalCallState(current.status)) {
            const ended = await this.endCall(callId, userId, "disconnect").catch(() => null);
            if (ended) this.options.callbacks?.onCallDisconnectTimeout?.(ended.call, userId);
          }
        }, Math.min(this.options.reconnectGraceMs, 8000));
        this.reconnectTimers.set(callId, timer);
      }
      return;
    }

    if ((active.participants?.length ?? 2) > 2) {
      const timerId = `${callId}:${userId}`;
      this.clearReconnectTimer(callId, userId);
      const timer = setTimeout(async () => {
        this.reconnectTimers.delete(timerId);
        const current = await this.getCallById(callId);
        if (!current || !(current.participants ?? []).some((participant) => participant.id === userId)) return;
        const result = await this.leaveParticipant(callId, userId, "disconnect").catch(() => null);
        if (result) this.options.callbacks?.onCallParticipantLeft?.(result.call, userId);
      }, this.options.reconnectGraceMs);
      this.reconnectTimers.set(timerId, timer);
      return;
    }

    if (canTransitionCallState(active.status, "RECONNECTING")) {
      const updated = await CallModel.findOneAndUpdate(
        { callId, status: { $in: ["ACCEPTING", "CONNECTING", "CONNECTED"] } },
        { $set: { status: "RECONNECTING" } },
        { new: true }
      ).lean();
      if (updated) {
        this.options.callbacks?.onCallStateChanged?.(this.toCallRecord(updated), active.status);
      }
    }

    this.clearReconnectTimer(callId);
    const timer = setTimeout(async () => {
      this.reconnectTimers.delete(callId);
      const current = await this.getCallById(callId);
      if (current && !isTerminalCallState(current.status)) {
        const ended = await this.endCall(callId, userId, "disconnect").catch(() => null);
        if (ended) this.options.callbacks?.onCallDisconnectTimeout?.(ended.call, userId);
      }
    }, this.options.reconnectGraceMs);
    this.reconnectTimers.set(callId, timer);
  }

  async handleParticipantReconnected(userId: string): Promise<CallRecord | null> {
    const active = await this.getActiveCallForUser(userId);
    if (!active) return null;
    this.clearReconnectTimer(active.callId, userId);
    this.clearReconnectTimer(active.callId);
    if (active.status === "RECONNECTING") {
      const updated = await CallModel.findOneAndUpdate(
        { callId: active.callId, status: "RECONNECTING" },
        { $set: { status: "CONNECTED" } },
        { new: true }
      ).lean();
      if (updated) {
        const record = this.toCallRecord(updated);
        this.options.callbacks?.onCallStateChanged?.(record, "RECONNECTING");
        return record;
      }
    }
    return active;
  }

  async getCallHistory(params: {
    userId: string;
    page: number;
    limit: number;
    callType?: CallType;
    status?: CallStatus;
  }): Promise<{ calls: CallRecord[]; page: number; limit: number; total: number; hasMore: boolean }> {
    const { userId, page, limit, callType, status } = params;
    const filter: Record<string, unknown> = {
      $or: [
        { callerId: userId },
        { receiverId: userId },
        { "participantHistory.id": userId },
        { "participants.id": userId },
      ],
    };
    if (callType) filter.callType = callType;
    if (status) filter.status = status;

    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      CallModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      CallModel.countDocuments(filter),
    ]);

    return {
      calls: docs.map((d) => this.toCallRecord(d)),
      page,
      limit,
      total,
      hasMore: skip + docs.length < total,
    };
  }

  clearAllTimers() {
    for (const t of this.ringTimers.values()) clearTimeout(t);
    for (const t of this.reconnectTimers.values()) clearTimeout(t);
    this.ringTimers.clear();
    this.reconnectTimers.clear();
  }
}
