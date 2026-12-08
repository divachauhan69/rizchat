import crypto from "node:crypto";
import type {
  CallParticipantProfile,
  CallType,
  GroupCallMessage,
  GroupCallParticipant,
  GroupCallReaction,
  GroupCallRecord,
} from "@rizchat-calling/shared";
import { GroupCallModel, toGroupCallRecord } from "../models/GroupCall.js";
import type { CallingAuthAdapter } from "../types/auth.js";

export const MAX_GROUP_CALL_PARTICIPANTS = 4;
const REACTIONS = new Set<GroupCallReaction>(["👍", "❤️", "😂", "🎉", "👏"]);

export class GroupCallServiceError extends Error {
  constructor(
    message: string,
    public readonly code: "UNAUTHORIZED" | "NOT_FOUND" | "INVALID_STATE" | "ROOM_FULL" | "ALREADY_IN_CALL",
    public readonly statusCode: number
  ) {
    super(message);
  }
}

export interface GroupCallRepository {
  findById(callId: string): Promise<GroupCallRecord | null>;
  findActiveByConversation(conversationId: string): Promise<GroupCallRecord | null>;
  create(call: GroupCallRecord): Promise<GroupCallRecord>;
  addParticipant(callId: string, participant: GroupCallParticipant): Promise<GroupCallRecord | null>;
  removeParticipant(callId: string, userId: string): Promise<GroupCallRecord | null>;
  setHandRaised(callId: string, userId: string, handRaised: boolean): Promise<GroupCallRecord | null>;
  setMediaState(
    callId: string,
    userId: string,
    mediaState: { micMuted: boolean; cameraEnabled: boolean; screenSharing?: boolean }
  ): Promise<GroupCallRecord | null>;
  addMessage(callId: string, message: GroupCallMessage): Promise<GroupCallRecord | null>;
  endIfEmpty(callId: string): Promise<GroupCallRecord | null>;
}

export class MongoGroupCallRepository implements GroupCallRepository {
  async findById(callId: string) {
    const doc = await GroupCallModel.findOne({ callId }).lean();
    return doc ? toGroupCallRecord(doc) : null;
  }

  async findActiveByConversation(conversationId: string) {
    const doc = await GroupCallModel.findOne({ conversationId, status: "ACTIVE" }).lean();
    return doc ? toGroupCallRecord(doc) : null;
  }

  async create(call: GroupCallRecord) {
    const doc = await GroupCallModel.create(call);
    return toGroupCallRecord(doc.toObject());
  }

  async addParticipant(callId: string, participant: GroupCallParticipant) {
    const doc = await GroupCallModel.findOneAndUpdate(
      {
        callId,
        status: "ACTIVE",
        "participants.id": { $ne: participant.id },
        $expr: { $lt: [{ $size: "$participants" }, MAX_GROUP_CALL_PARTICIPANTS] },
      },
      { $push: { participants: participant } },
      { new: true }
    ).lean();
    return doc ? toGroupCallRecord(doc) : null;
  }

  async removeParticipant(callId: string, userId: string) {
    const doc = await GroupCallModel.findOneAndUpdate(
      { callId, status: "ACTIVE", "participants.id": userId },
      { $pull: { participants: { id: userId } } },
      { new: true }
    ).lean();
    return doc ? toGroupCallRecord(doc) : null;
  }

  async setHandRaised(callId: string, userId: string, handRaised: boolean) {
    const doc = await GroupCallModel.findOneAndUpdate(
      { callId, status: "ACTIVE", "participants.id": userId },
      { $set: { "participants.$.handRaised": handRaised } },
      { new: true }
    ).lean();
    return doc ? toGroupCallRecord(doc) : null;
  }

  async setMediaState(callId: string, userId: string, mediaState: { micMuted: boolean; cameraEnabled: boolean; screenSharing?: boolean }) {
    const doc = await GroupCallModel.findOneAndUpdate(
      { callId, status: "ACTIVE", "participants.id": userId },
      {
        $set: {
          "participants.$.micMuted": mediaState.micMuted,
          "participants.$.cameraEnabled": mediaState.cameraEnabled,
          "participants.$.screenSharing": Boolean(mediaState.screenSharing),
        },
      },
      { new: true }
    ).lean();
    return doc ? toGroupCallRecord(doc) : null;
  }

  async addMessage(callId: string, message: GroupCallMessage) {
    const doc = await GroupCallModel.findOneAndUpdate(
      { callId, status: "ACTIVE", "participants.id": message.senderId },
      { $push: { messages: { $each: [message], $slice: -100 } } },
      { new: true }
    ).lean();
    return doc ? toGroupCallRecord(doc) : null;
  }

  async endIfEmpty(callId: string) {
    const doc = await GroupCallModel.findOneAndUpdate(
      { callId, status: "ACTIVE", participants: { $size: 0 } },
      { $set: { status: "ENDED", endedAt: new Date() } },
      { new: true }
    ).lean();
    return doc ? toGroupCallRecord(doc) : null;
  }
}

export class GroupCallService {
  constructor(
    private readonly authAdapter: CallingAuthAdapter,
    private readonly repository: GroupCallRepository = new MongoGroupCallRepository()
  ) {}

  private async getConversationMembers(conversationId: string) {
    if (!this.authAdapter.getGroupConversationParticipants) {
      throw new GroupCallServiceError("Group calling is unavailable", "INVALID_STATE", 503);
    }
    const members = await this.authAdapter.getGroupConversationParticipants(conversationId);
    if (!members) throw new GroupCallServiceError("Group conversation not found", "NOT_FOUND", 404);
    return members;
  }

  private async requireCallParticipant(callId: string, userId: string) {
    const call = await this.repository.findById(callId);
    if (!call) throw new GroupCallServiceError("Group call not found", "NOT_FOUND", 404);
    if (call.status !== "ACTIVE") throw new GroupCallServiceError("Group call has ended", "INVALID_STATE", 409);
    const members = await this.getConversationMembers(call.conversationId);
    if (!members.some((m) => m.id === userId)) {
      throw new GroupCallServiceError("Not a member of this conversation", "UNAUTHORIZED", 403);
    }
    if (!call.participants.some((p) => p.id === userId)) {
      throw new GroupCallServiceError("Not a participant of this call", "UNAUTHORIZED", 403);
    }
    return call;
  }

  async start(conversationId: string, caller: CallParticipantProfile, callType: CallType) {
    const members = await this.getConversationMembers(conversationId);
    if (!members.some((member) => member.id === caller.id)) {
      throw new GroupCallServiceError("Not a member of this conversation", "UNAUTHORIZED", 403);
    }
    const existing = await this.repository.findActiveByConversation(conversationId);
    if (existing) throw new GroupCallServiceError("A group call is already active", "INVALID_STATE", 409);
    const participant: GroupCallParticipant = {
      ...caller,
      handRaised: false,
      micMuted: false,
      cameraEnabled: callType === "VIDEO",
      screenSharing: false,
    };
    try {
      return await this.repository.create({
        callId: crypto.randomUUID(),
        conversationId,
        callerId: caller.id,
        callType,
        status: "ACTIVE",
        participants: [participant],
        messages: [],
        createdAt: new Date().toISOString(),
      });
    } catch (error) {
      if ((error as { code?: number })?.code === 11000) {
        throw new GroupCallServiceError("A group call is already active", "INVALID_STATE", 409);
      }
      throw error;
    }
  }

  async findActive(conversationId: string, userId: string) {
    const members = await this.getConversationMembers(conversationId);
    if (!members.some((member) => member.id === userId)) {
      throw new GroupCallServiceError("Not a member of this conversation", "UNAUTHORIZED", 403);
    }
    const call = await this.repository.findActiveByConversation(conversationId);
    if (!call || call.participants.some((participant) => participant.id === userId)) return call;
    return { ...call, messages: [] };
  }

  async join(callId: string, userId: string) {
    const call = await this.repository.findById(callId);
    if (!call) throw new GroupCallServiceError("Group call not found", "NOT_FOUND", 404);
    if (call.status !== "ACTIVE") throw new GroupCallServiceError("Group call has ended", "INVALID_STATE", 409);
    const members = await this.getConversationMembers(call.conversationId);
    const profile = members.find((member) => member.id === userId);
    if (!profile) throw new GroupCallServiceError("Not a member of this conversation", "UNAUTHORIZED", 403);
    if (call.participants.some((p) => p.id === userId)) return call;
    if (call.participants.length >= MAX_GROUP_CALL_PARTICIPANTS) {
      throw new GroupCallServiceError(
        `This mesh call is full (maximum ${MAX_GROUP_CALL_PARTICIPANTS} participants, including the caller)`,
        "ROOM_FULL",
        409
      );
    }
    const updated = await this.repository.addParticipant(callId, {
      ...profile,
      handRaised: false,
      micMuted: false,
      cameraEnabled: call.callType === "VIDEO",
      screenSharing: false,
    });
    if (updated) return updated;
    const latest = await this.repository.findById(callId);
    if (!latest || latest.status !== "ACTIVE") {
      throw new GroupCallServiceError("Group call has ended", "INVALID_STATE", 409);
    }
    if (latest.participants.some((p) => p.id === userId)) return latest;
    if (latest.participants.length >= MAX_GROUP_CALL_PARTICIPANTS) {
      throw new GroupCallServiceError(
        `This mesh call is full (maximum ${MAX_GROUP_CALL_PARTICIPANTS} participants, including the caller)`,
        "ROOM_FULL",
        409
      );
    }
    throw new GroupCallServiceError("Could not join this group call", "INVALID_STATE", 409);
  }

  async leave(callId: string, userId: string) {
    await this.requireCallParticipant(callId, userId);
    const updated = await this.repository.removeParticipant(callId, userId);
    if (!updated) throw new GroupCallServiceError("Group call has ended", "INVALID_STATE", 409);
    return (await this.repository.endIfEmpty(callId)) ?? updated;
  }

  async setHandRaised(callId: string, userId: string, handRaised: boolean) {
    await this.requireCallParticipant(callId, userId);
    const updated = await this.repository.setHandRaised(callId, userId, handRaised);
    if (!updated) throw new GroupCallServiceError("Group call has ended", "INVALID_STATE", 409);
    return updated;
  }

  async setMediaState(callId: string, userId: string, mediaState: { micMuted: boolean; cameraEnabled: boolean; screenSharing?: boolean }) {
    await this.requireCallParticipant(callId, userId);
    const updated = await this.repository.setMediaState(callId, userId, mediaState);
    if (!updated) throw new GroupCallServiceError("Group call has ended", "INVALID_STATE", 409);
    return updated;
  }

  async sendReaction(callId: string, userId: string, reaction: GroupCallReaction) {
    await this.requireCallParticipant(callId, userId);
    if (!REACTIONS.has(reaction)) throw new GroupCallServiceError("Unsupported reaction", "INVALID_STATE", 400);
    return this.repository.findById(callId);
  }

  async sendMessage(callId: string, user: CallParticipantProfile, text: string) {
    await this.requireCallParticipant(callId, user.id);
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > 1000) {
      throw new GroupCallServiceError("Message must be between 1 and 1000 characters", "INVALID_STATE", 400);
    }
    const message: GroupCallMessage = {
      id: crypto.randomUUID(),
      senderId: user.id,
      senderName: user.displayName,
      text: trimmed,
      createdAt: new Date().toISOString(),
    };
    const updated = await this.repository.addMessage(callId, message);
    if (!updated) throw new GroupCallServiceError("Group call has ended", "INVALID_STATE", 409);
    return { call: updated, message };
  }

  async validateSignal(callId: string, senderId: string, targetUserId: string) {
    const call = await this.requireCallParticipant(callId, senderId);
    if (!call.participants.some((p) => p.id === targetUserId)) {
      throw new GroupCallServiceError("Target is not an active call participant", "UNAUTHORIZED", 403);
    }
    return call;
  }
}
