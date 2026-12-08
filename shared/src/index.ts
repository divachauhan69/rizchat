export type MessageKind =
  | "text"
  | "ghost"
  | "image"
  | "video"
  | "document"
  | "audio"
  | "gif"
  | "sticker";

export type CallActivityOutcome = "missed" | "declined" | "completed" | "cancelled" | "busy" | "failed";

export type CallActivityDto = {
  id: string;
  callId: string;
  callType: "AUDIO" | "VIDEO";
  outcome: CallActivityOutcome;
  direction: "incoming" | "outgoing";
  duration: number;
  createdAt: string;
};

export type AttachmentCategory = "image" | "video" | "document" | "audio";

export type AttachmentMeta = {
  id: string;
  originalName: string;
  mimeType: string;
  size: number;
  url: string;
  category: AttachmentCategory;
};

export type GifMeta = {
  id: string;
  url: string;
  previewUrl: string;
  title?: string;
  width?: number;
  height?: number;
  provider: "giphy" | "tenor";
};

export type StickerMeta = {
  id: string;
  packId: string;
  label: string;
  url: string;
};

export type StickerPackDto = {
  id: string;
  name: string;
  category: string;
  stickers: StickerMeta[];
};

export type MentionMeta = {
  userId: string;
  username: string;
};

export type ReplyRef = {
  messageId: string;
  senderId: string;
  senderName: string;
  kind: MessageKind;
  previewText?: string;
  deleted?: boolean;
};

export type ReactionItem = {
  emoji: string;
  userIds: string[];
};

export type PrivacySettings = {
  profilePhotoVisibility: "everyone" | "nobody";
  onlineStatusVisibility: "everyone" | "nobody";
  readReceipts: boolean;
  allowDirectMessages: "everyone" | "shared_groups";
  allowGroupAdds: "everyone" | "contacts_or_dm";
  notificationPreviews: boolean;
};

export type SessionInfo = {
  id: string;
  userAgent: string;
  ip: string;
  lastActiveAt: string;
  createdAt: string;
  current: boolean;
};

export type SecurityLogEntry = {
  action: string;
  ip: string;
  userAgent: string;
  createdAt: string;
};

export type PublicUser = {
  id: string;
  username: string;
  email?: string;
  avatar?: string;
  online?: boolean;
  emailVerified?: boolean;
  twoFactorEnabled?: boolean;
  appLockEnabled?: boolean;
  autoLockMinutes?: number;
  privacy?: PrivacySettings;
};

export type ConversationSummary = {
  id: string;
  type: "direct" | "group";
  name?: string;
  description?: string;
  avatar?: string;
  participant: PublicUser;
  participants?: PublicUser[];
  creatorId?: string;
  lastMessage?: MessageDto;
  unreadCount?: number;
  pinned?: boolean;
  archived?: boolean;
  muted?: boolean;
  pinnedMessageIds?: string[];
  inviteCode?: string;
  inviteExpiresAt?: string;
  inviteJoinApproval?: boolean;
  pendingJoinRequests?: PublicUser[];
  updatedAt: string;
};

export type GhostStatus = "available" | "claimed" | "consumed" | "expired" | "revoked";

export type MessageDto = {
  id: string;
  conversationId: string;
  senderId: string;
  kind: MessageKind;
  body?: string;
  attachments?: AttachmentMeta[];
  gif?: GifMeta;
  sticker?: StickerMeta;
  mentions?: MentionMeta[];
  replyTo?: ReplyRef;
  reactions?: ReactionItem[];
  createdAt: string;
  editedAt?: string;
  deletedAt?: string;
  requestId?: string;
  deliveredTo?: string[];
  readBy?: string[];
  ghost?: {
    expiresAt: string;
    viewDurationSeconds: number;
    status: GhostStatus;
    hasAttachment?: boolean;
    attachmentCategory?: AttachmentCategory;
    attachmentName?: string;
    recipientCount?: number;
    claimedCount?: number;
  };
};

export type SearchMessageResult = {
  id: string;
  conversationId: string;
  conversationName: string;
  senderId: string;
  senderName: string;
  body: string;
  createdAt: string;
};

export type AuthResponse = { user: PublicUser; requiresTwoFactor?: boolean; tempToken?: string };
