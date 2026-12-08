import mongoose, { Schema, type InferSchemaType } from "mongoose";

const privacySchema = new Schema(
  {
    profilePhotoVisibility: { type: String, enum: ["everyone", "nobody"], default: "everyone" },
    onlineStatusVisibility: { type: String, enum: ["everyone", "nobody"], default: "everyone" },
    readReceipts: { type: Boolean, default: true },
    allowDirectMessages: { type: String, enum: ["everyone", "shared_groups"], default: "everyone" },
    allowGroupAdds: { type: String, enum: ["everyone", "contacts_or_dm"], default: "everyone" },
    notificationPreviews: { type: Boolean, default: true },
  },
  { _id: false }
);

const userSchema = new Schema(
  {
    username: { type: String, required: true, unique: true, trim: true, minlength: 2, maxlength: 32 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    avatar: { type: String, maxlength: 500 },
    tokenVersion: { type: Number, default: 0 },
    emailVerified: { type: Boolean, default: false },
    emailVerificationTokenHash: { type: String },
    emailVerificationExpiresAt: { type: Date },
    passwordResetTokenHash: { type: String },
    passwordResetExpiresAt: { type: Date },
    twoFactorEnabled: { type: Boolean, default: false },
    twoFactorSecret: { type: String },
    twoFactorRecoveryHashes: { type: [String], default: [] },
    appLockPinHash: { type: String },
    autoLockMinutes: { type: Number, default: 0 },
    privacy: { type: privacySchema, default: () => ({}) },
    blockedUsers: { type: [Schema.Types.ObjectId], ref: "User", default: [] },
    securityLogs: {
      type: [
        {
          _id: false,
          action: { type: String, required: true },
          ip: { type: String, default: "" },
          userAgent: { type: String, default: "" },
          createdAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
  },
  { timestamps: true }
);

const sessionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tokenVersion: { type: Number, required: true },
    userAgent: { type: String, default: "Browser session", maxlength: 256 },
    ip: { type: String, default: "", maxlength: 64 },
    lastActiveAt: { type: Date, default: Date.now },
    revokedAt: { type: Date },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const reportSchema = new Schema(
  {
    reporterId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    targetUserId: { type: Schema.Types.ObjectId, ref: "User" },
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation" },
    messageId: { type: Schema.Types.ObjectId, ref: "Message" },
    reason: { type: String, required: true, trim: true, maxlength: 120 },
    details: { type: String, trim: true, maxlength: 1000 },
    status: { type: String, enum: ["open", "reviewed"], default: "open" },
  },
  { timestamps: true }
);

const conversationSchema = new Schema(
  {
    type: { type: String, enum: ["direct", "group"], default: "direct" },
    name: { type: String, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 300 },
    avatar: { type: String, maxlength: 500 },
    creatorId: { type: Schema.Types.ObjectId, ref: "User" },
    participants: { type: [Schema.Types.ObjectId], ref: "User", required: true },
    participantKey: { type: String, required: true, unique: true },
    lastMessage: { type: Schema.Types.ObjectId, ref: "Message" },
    pinnedBy: { type: [Schema.Types.ObjectId], ref: "User", default: [] },
    archivedBy: { type: [Schema.Types.ObjectId], ref: "User", default: [] },
    mutedBy: { type: [Schema.Types.ObjectId], ref: "User", default: [] },
    pinnedMessageIds: { type: [Schema.Types.ObjectId], ref: "Message", default: [] },
    inviteCode: { type: String, unique: true, sparse: true },
    inviteExpiresAt: { type: Date },
    inviteJoinApproval: { type: Boolean, default: false },
    pendingJoinRequests: { type: [Schema.Types.ObjectId], ref: "User", default: [] },
  },
  { timestamps: true }
);
conversationSchema.index({ participants: 1, updatedAt: -1 });

const attachmentSchema = new Schema(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", required: true, index: true },
    uploaderId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    storageName: { type: String, required: true, unique: true },
    originalName: { type: String, required: true, maxlength: 255 },
    mimeType: { type: String, required: true, maxlength: 120 },
    size: { type: Number, required: true },
    category: { type: String, enum: ["image", "video", "document", "audio"], required: true },
    isGhost: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const ghostRecipientSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    status: { type: String, enum: ["available", "claimed", "consumed"], default: "available" },
    claimedAt: { type: Date },
    claimDeadline: { type: Date },
    consumedAt: { type: Date },
  },
  { _id: false }
);

const messageSchema = new Schema(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", required: true, index: true },
    senderId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    kind: {
      type: String,
      enum: ["text", "ghost", "image", "video", "document", "audio", "gif", "sticker"],
      required: true,
    },
    body: { type: String, maxlength: 4000 },
    attachments: { type: [Schema.Types.Mixed], default: [] },
    gif: {
      id: String,
      url: String,
      previewUrl: String,
      title: String,
      width: Number,
      height: Number,
      provider: { type: String, enum: ["giphy", "tenor"] },
    },
    sticker: {
      id: String,
      packId: String,
      label: String,
      url: String,
    },
    mentions: {
      type: [
        {
          _id: false,
          userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
          username: { type: String, required: true },
        },
      ],
      default: [],
    },
    replyTo: { type: Schema.Types.ObjectId, ref: "Message" },
    reactions: {
      type: [
        {
          _id: false,
          emoji: { type: String, required: true, maxlength: 16 },
          userIds: { type: [Schema.Types.ObjectId], ref: "User", default: [] },
        },
      ],
      default: [],
    },
    requestId: { type: String, maxlength: 100 },
    editedAt: { type: Date },
    deletedAt: { type: Date },
    deletedFor: { type: [Schema.Types.ObjectId], ref: "User", default: [] },
    deliveredTo: { type: [Schema.Types.ObjectId], ref: "User", default: [] },
    readBy: { type: [Schema.Types.ObjectId], ref: "User", default: [] },
    ghost: {
      ciphertext: String,
      attachment: Schema.Types.Mixed,
      recipientId: Schema.Types.ObjectId,
      recipients: { type: [ghostRecipientSchema], default: [] },
      expiresAt: Date,
      viewDurationSeconds: Number,
      status: { type: String, enum: ["available", "claimed", "consumed", "expired", "revoked"] },
      claimedAt: Date,
      claimDeadline: Date,
      consumedAt: Date,
      revokedAt: Date,
    },
  },
  { timestamps: true }
);
messageSchema.index({ "ghost.expiresAt": 1 }, { expireAfterSeconds: 86400 });
messageSchema.index({ conversationId: 1, createdAt: 1 });
messageSchema.index({ conversationId: 1, kind: 1, createdAt: -1 });
messageSchema.index({ conversationId: 1, senderId: 1, readBy: 1 });
messageSchema.index(
  { senderId: 1, requestId: 1 },
  { unique: true, partialFilterExpression: { requestId: { $type: "string" } }, name: "sender_request_unique" }
);

export type User = InferSchemaType<typeof userSchema>;
export const UserModel = mongoose.model("User", userSchema);
export const SessionModel = mongoose.model("Session", sessionSchema);
export const ReportModel = mongoose.model("Report", reportSchema);
export const ConversationModel = mongoose.model("Conversation", conversationSchema);
export const AttachmentModel = mongoose.model("Attachment", attachmentSchema);
export const MessageModel = mongoose.model("Message", messageSchema);
