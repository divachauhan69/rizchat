import mongoose, { Schema } from "mongoose";
import {
  CALL_STATES,
  type CallEndReason,
  type CallMessage,
  type CallParticipantMediaState,
  type CallStatus,
  type CallType,
} from "@rizchat-calling/shared";

export interface CallDoc {
  _id: mongoose.Types.ObjectId;
  callId: string;
  callerId: string;
  receiverId: string;
  callType: CallType;
  status: CallStatus;
  startedAt: Date;
  acceptedAt?: Date;
  endedAt?: Date;
  duration: number;
  endedBy?: string;
  endReason?: CallEndReason;
  heldBy?: string;
  participants?: Array<{ id: string; displayName: string; avatarUrl?: string }>;
  participantHistory?: Array<{ id: string; displayName: string; avatarUrl?: string }>;
  pendingParticipants?: Array<{ id: string; displayName: string; avatarUrl?: string }>;
  participantMediaStates?: CallParticipantMediaState[];
  messages?: CallMessage[];
  raisedHands?: string[];
  callerSnapshot?: { id: string; displayName: string; avatarUrl?: string };
  receiverSnapshot?: { id: string; displayName: string; avatarUrl?: string };
  createdAt: Date;
  updatedAt: Date;
}

const participantSnapshotSchema = new Schema(
  {
    id: { type: String, required: true },
    displayName: { type: String, required: true },
    avatarUrl: { type: String },
  },
  { _id: false }
);
const participantMediaStateSchema = new Schema(
  {
    id: { type: String, required: true },
    micMuted: { type: Boolean, default: false },
    cameraEnabled: { type: Boolean, default: false },
    screenSharing: { type: Boolean, default: false },
  },
  { _id: false }
);
const callMessageSchema = new Schema(
  {
    id: { type: String, required: true },
    senderId: { type: String, required: true },
    senderName: { type: String, required: true },
    text: { type: String, required: true, maxlength: 1000 },
    createdAt: { type: Date, required: true },
  },
  { _id: false }
);

const callSchema = new Schema<CallDoc>(
  {
    callId: { type: String, required: true, unique: true, index: true },
    callerId: { type: String, required: true, index: true },
    receiverId: { type: String, required: true, index: true },
    callType: { type: String, enum: ["AUDIO", "VIDEO"], required: true },
    status: { type: String, enum: CALL_STATES, required: true, index: true },
    startedAt: { type: Date, required: true, default: () => new Date() },
    acceptedAt: { type: Date },
    endedAt: { type: Date },
    duration: { type: Number, required: true, default: 0, min: 0 },
    endedBy: { type: String },
    heldBy: { type: String },
    endReason: {
      type: String,
      enum: ["completed", "rejected", "busy", "missed", "timeout", "cancelled", "disconnect", "error"],
    },
    callerSnapshot: { type: participantSnapshotSchema },
    receiverSnapshot: { type: participantSnapshotSchema },
    participants: { type: [participantSnapshotSchema], default: [] },
    participantHistory: { type: [participantSnapshotSchema], default: [] },
    pendingParticipants: { type: [participantSnapshotSchema], default: [] },
    participantMediaStates: { type: [participantMediaStateSchema], default: [] },
    messages: { type: [callMessageSchema], default: [] },
    raisedHands: { type: [String], default: [] },
  },
  { timestamps: true }
);

// Indexes for participant history, recent calls, and active call guards
callSchema.index({ callerId: 1, createdAt: -1 });
callSchema.index({ receiverId: 1, createdAt: -1 });
callSchema.index({ status: 1, callerId: 1 });
callSchema.index({ status: 1, receiverId: 1 });
callSchema.index({ status: 1, "participants.id": 1 });
callSchema.index({ createdAt: -1 });

export const CallModel =
  (mongoose.models.CallingRecord as mongoose.Model<CallDoc>) ||
  mongoose.model<CallDoc>("CallingRecord", callSchema);
