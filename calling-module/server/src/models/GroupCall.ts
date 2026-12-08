import mongoose, { Schema } from "mongoose";
import type { CallType, GroupCallMessage, GroupCallParticipant, GroupCallRecord } from "@rizchat-calling/shared";

const participantSchema = new Schema(
  {
    id: { type: String, required: true },
    displayName: { type: String, required: true },
    avatarUrl: String,
    handRaised: { type: Boolean, default: false },
    micMuted: { type: Boolean, default: false },
    cameraEnabled: { type: Boolean, default: false },
    screenSharing: { type: Boolean, default: false },
  },
  { _id: false }
);

const messageSchema = new Schema(
  {
    id: { type: String, required: true },
    senderId: { type: String, required: true },
    senderName: { type: String, required: true },
    text: { type: String, required: true, maxlength: 1000 },
    createdAt: { type: Date, required: true },
  },
  { _id: false }
);

const groupCallSchema = new Schema(
  {
    callId: { type: String, required: true, unique: true, index: true },
    conversationId: { type: String, required: true },
    callerId: { type: String, required: true },
    callType: { type: String, enum: ["AUDIO", "VIDEO"], required: true },
    status: { type: String, enum: ["ACTIVE", "ENDED"], default: "ACTIVE", index: true },
    participants: { type: [participantSchema], default: [] },
    messages: { type: [messageSchema], default: [] },
    createdAt: { type: Date, required: true },
    endedAt: Date,
  },
  { versionKey: false }
);
groupCallSchema.index({ conversationId: 1, status: 1 });
groupCallSchema.index(
  { conversationId: 1 },
  { unique: true, partialFilterExpression: { status: "ACTIVE" } }
);

type GroupCallDoc = {
  callId: string;
  conversationId: string;
  callerId: string;
  callType: CallType;
  status: "ACTIVE" | "ENDED";
  participants: GroupCallParticipant[];
  messages: GroupCallMessage[];
  createdAt: Date;
  endedAt?: Date;
};

export function toGroupCallRecord(doc: any): GroupCallRecord {
  return {
    callId: doc.callId,
    conversationId: doc.conversationId,
    callerId: doc.callerId,
    callType: doc.callType,
    status: doc.status,
    participants: (doc.participants ?? []).map((p: any) => ({
      id: p.id,
      displayName: p.displayName,
      ...(p.avatarUrl ? { avatarUrl: p.avatarUrl } : {}),
      handRaised: Boolean(p.handRaised),
      micMuted: Boolean(p.micMuted),
      cameraEnabled: Boolean(p.cameraEnabled),
      screenSharing: Boolean(p.screenSharing),
    })),
    messages: (doc.messages ?? []).map((m: any) => ({
      id: m.id,
      senderId: m.senderId,
      senderName: m.senderName,
      text: m.text,
      createdAt: new Date(m.createdAt).toISOString(),
    })),
    createdAt: new Date(doc.createdAt).toISOString(),
    ...(doc.endedAt ? { endedAt: new Date(doc.endedAt).toISOString() } : {}),
  };
}

export type { GroupCallDoc };
export const GroupCallModel =
  (mongoose.models.GroupCall as mongoose.Model<GroupCallDoc>) ||
  mongoose.model<GroupCallDoc>("GroupCall", groupCallSchema);
