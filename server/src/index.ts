import express from "express";
import http from "node:http";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import { Server } from "socket.io";
import { z } from "zod";
import type { AttachmentMeta, CallActivityDto, GhostStatus, MessageDto, MessageKind, ReplyRef } from "@rizchat/shared";
import {
  attachCallSignaling,
  callingEnv,
  CallModel,
  CallService,
  GroupCallService,
  createCallRoutes,
} from "@rizchat-calling/server/integration";
import { config } from "./config.js";
import { AttachmentModel, ConversationModel, MessageModel, ReportModel, SessionModel, UserModel } from "./models.js";
import { publicUser, requireAuth, verifySessionToken, type AuthedRequest } from "./auth.js";
import { cipherChatCallingAuthAdapter } from "./callingAdapter.js";
import { copyStoredFile, deleteStoredFile, openUploadStream, parseMultipartFiles, saveValidatedFile } from "./storage.js";
import { fetchGifs, isAllowedGifUrl } from "./gifs.js";
import { findStickerById, STICKER_PACKS } from "./stickers.js";
import { generateOpaqueToken } from "./security.js";
import { createAccountRouter } from "./routes/account.js";

const app = express();
const httpServer = http.createServer(app);

app.use(helmet());
app.use(cors({ origin: config.CLIENT_ORIGIN, credentials: true }));
app.use((req, res, next) => {
  const origin = req.get("origin");
  if (origin && ["POST", "PUT", "PATCH", "DELETE"].includes(req.method) && origin !== config.CLIENT_ORIGIN) {
    return res.status(403).json({ error: "Cross-origin request rejected" });
  }
  next();
});
app.use(express.json({ limit: "64kb" }));
app.use(cookieParser());

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.NODE_ENV === "production" ? 60 : 500,
  standardHeaders: true,
});

const io = new Server(httpServer, {
  cors: { origin: config.CLIENT_ORIGIN, credentials: true },
  allowRequest: (req, callback) => {
    const origin = req.headers.origin;
    callback(null, !origin || origin === config.CLIENT_ORIGIN);
  },
});

const callService = new CallService(cipherChatCallingAuthAdapter, {
  ringTimeoutMs: callingEnv.CALL_RING_TIMEOUT_MS,
  reconnectGraceMs: callingEnv.CALL_RECONNECT_GRACE_MS,
});
const groupCallService = new GroupCallService(cipherChatCallingAuthAdapter);

app.use("/api", createCallRoutes({ authAdapter: cipherChatCallingAuthAdapter, callService }));
attachCallSignaling({
  ioTarget: io.of("/calling"),
  authAdapter: cipherChatCallingAuthAdapter,
  callService,
  groupCallService,
});

// Multi-session presence tracker: userId -> Set<socketId>
const onlineUsers = new Map<string, Set<string>>();
const isUserOnline = (userId: string) => (onlineUsers.get(userId)?.size ?? 0) > 0;

const idSchema = z.string().regex(/^[a-f\d]{24}$/i);
const safeHttpUrlSchema = z
  .string()
  .trim()
  .url()
  .max(500)
  .refine((val) => /^https?:\/\//i.test(val), "URL must start with http:// or https://");

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const parseObjectId = (value: unknown) => {
  const parsed = idSchema.safeParse(String(value));
  if (!parsed.success) throw Object.assign(new Error("Invalid identifier"), { status: 400 });
  return parsed.data;
};
const isMember = (conversation: any, id: string) =>
  Boolean(conversation?.participants?.some((p: any) => String(p._id ?? p) === id));

const safeUserWithPresence = (u: any, includeSelf = false) => {
  const hideOnline = !includeSelf && u?.privacy?.onlineStatusVisibility === "nobody";
  return {
    ...publicUser(u, includeSelf),
    online: hideOnline ? false : isUserOnline(String(u._id)),
  };
};

const hasBlockedRelationship = async (userAId: string, userBId: string): Promise<boolean> => {
  const users = await UserModel.find({ _id: { $in: [userAId, userBId] } })
    .select("blockedUsers")
    .lean();
  for (const u of users) {
    const uid = String(u._id);
    const otherId = uid === userAId ? userBId : userAId;
    if ((u.blockedUsers ?? []).some((b) => String(b) === otherId)) return true;
  }
  return false;
};

const computeGhostView = (m: any, viewerId?: string) => {
  if (m.kind !== "ghost" || !m.ghost) return undefined;
  const now = new Date();
  const expiresAt = m.ghost.expiresAt instanceof Date ? m.ghost.expiresAt : new Date(m.ghost.expiresAt);
  const recipients: any[] = Array.isArray(m.ghost.recipients) ? m.ghost.recipients : [];

  let status: GhostStatus = m.ghost.status ?? "available";
  if (status !== "revoked") {
    if (viewerId && String(m.senderId) !== viewerId && recipients.length > 0) {
      const entry = recipients.find((r) => String(r.userId) === viewerId);
      if (entry) status = entry.status;
    } else if (String(m.senderId) === viewerId && recipients.length > 0) {
      const allConsumed = recipients.every((r) => r.status === "consumed");
      const anyClaimed = recipients.some((r) => r.status === "claimed");
      if (allConsumed) status = "consumed";
      else if (anyClaimed) status = "claimed";
    }
    if (status === "available" && expiresAt <= now) {
      status = "expired";
    }
  }

  return {
    expiresAt: expiresAt.toISOString(),
    viewDurationSeconds: m.ghost.viewDurationSeconds,
    status,
    ...(m.ghost.attachment
      ? {
          hasAttachment: true,
          attachmentCategory: m.ghost.attachment.category,
          attachmentName: m.ghost.attachment.originalName,
        }
      : {}),
    ...(recipients.length > 1
      ? {
          recipientCount: recipients.length,
          claimedCount: recipients.filter((r) => r.status !== "available").length,
        }
      : {}),
  };
};

const buildReplyPreview = (orig: any, senderMap: Map<string, string>): ReplyRef | undefined => {
  if (!orig) return undefined;
  const senderId = String(orig.senderId);
  const senderName = senderMap.get(senderId) ?? "Member";
  if (orig.deletedAt) {
    return {
      messageId: String(orig._id),
      senderId,
      senderName,
      kind: orig.kind,
      previewText: "This message was deleted",
      deleted: true,
    };
  }
  let previewText = orig.body ? String(orig.body).slice(0, 120) : undefined;
  if (!previewText) {
    if (orig.kind === "ghost") previewText = "Ghost Message";
    else if (orig.kind === "gif") previewText = "GIF";
    else if (orig.kind === "sticker") previewText = orig.sticker?.label ? `Sticker: ${orig.sticker.label}` : "Sticker";
    else if (orig.attachments?.length) previewText = orig.attachments[0].originalName ?? orig.kind;
  }
  return {
    messageId: String(orig._id),
    senderId,
    senderName,
    kind: orig.kind,
    previewText,
    deleted: false,
  };
};

const safeMessage = (
  m: any,
  replyMap?: Map<string, any>,
  senderMap?: Map<string, string>,
  viewerId?: string
): MessageDto => {
  const isDeleted = Boolean(m.deletedAt);
  let replyTo: ReplyRef | undefined;
  if (m.replyTo) {
    const replyId = String(m.replyTo._id ?? m.replyTo);
    const orig = m.replyTo?.senderId ? m.replyTo : replyMap?.get(replyId);
    if (orig) {
      replyTo = buildReplyPreview(orig, senderMap ?? new Map());
    } else {
      replyTo = {
        messageId: replyId,
        senderId: "",
        senderName: "Message",
        kind: "text",
        previewText: "Message unavailable",
        deleted: true,
      };
    }
  }

  return {
    id: String(m._id),
    conversationId: String(m.conversationId),
    senderId: String(m.senderId),
    kind: m.kind,
    body: isDeleted ? undefined : m.kind === "ghost" ? undefined : m.body,
    attachments: isDeleted ? undefined : m.attachments?.length ? m.attachments : undefined,
    gif: isDeleted ? undefined : m.gif?.url ? m.gif : undefined,
    sticker: isDeleted ? undefined : m.sticker?.url ? m.sticker : undefined,
    mentions: isDeleted
      ? undefined
      : m.mentions?.length
      ? m.mentions.map((x: any) => ({ userId: String(x.userId), username: x.username }))
      : undefined,
    replyTo,
    reactions: isDeleted
      ? undefined
      : (m.reactions ?? [])
          .filter((r: any) => Array.isArray(r.userIds) && r.userIds.length > 0)
          .map((r: any) => ({
            emoji: String(r.emoji),
            userIds: r.userIds.map((id: any) => String(id)),
          })),
    requestId: m.requestId,
    createdAt: m.createdAt instanceof Date ? m.createdAt.toISOString() : m.createdAt,
    editedAt: m.editedAt ? new Date(m.editedAt).toISOString() : undefined,
    deletedAt: m.deletedAt ? new Date(m.deletedAt).toISOString() : undefined,
    deliveredTo: (m.deliveredTo ?? []).map((id: any) => String(id)),
    readBy: (m.readBy ?? []).map((id: any) => String(id)),
    ghost: computeGhostView(m, viewerId),
  };
};

const hydrateMessages = async (messages: any[], viewerId?: string): Promise<MessageDto[]> => {
  const replyIds = Array.from(
    new Set(messages.map((m) => (m.replyTo ? String(m.replyTo._id ?? m.replyTo) : null)).filter(Boolean) as string[])
  );
  const replyMap = new Map<string, any>();
  const senderIds = new Set<string>();

  if (replyIds.length) {
    const originals = await MessageModel.find({ _id: { $in: replyIds } }).lean();
    for (const orig of originals) {
      replyMap.set(String(orig._id), orig);
      senderIds.add(String(orig.senderId));
    }
  }

  const senderMap = new Map<string, string>();
  if (senderIds.size) {
    const users = await UserModel.find({ _id: { $in: Array.from(senderIds) } })
      .select("username")
      .lean();
    for (const u of users) senderMap.set(String(u._id), u.username);
  }

  return messages.map((m) => safeMessage(m, replyMap, senderMap, viewerId));
};

const hydrateSingleMessage = async (m: any, viewerId?: string): Promise<MessageDto> => {
  const [dto] = await hydrateMessages([m], viewerId);
  return dto;
};

const emitToConversation = (conversation: any, event: string, payload: unknown) => {
  const rooms = [
    `conversation:${String(conversation._id)}`,
    ...(conversation.participants ?? []).map((p: any) => `user:${String(p._id ?? p)}`),
  ];
  io.to(rooms).emit(event, payload);
};

const formatConversationSummary = async (c: any, currentUserId: string) => {
  const participants = (c.participants ?? []).map((u: any) => safeUserWithPresence(u));
  const participant = participants.find((p: any) => p.id !== currentUserId) ?? participants[0];
  if (!participant) return null;

  let lastMsg = c.lastMessage;
  if (lastMsg && (lastMsg.deletedFor ?? []).some((id: any) => String(id) === currentUserId)) {
    lastMsg = await MessageModel.findOne({
      conversationId: c._id,
      deletedFor: { $ne: currentUserId },
    })
      .sort({ createdAt: -1 })
      .lean();
  }

  const unreadCount = await MessageModel.countDocuments({
    conversationId: c._id,
    senderId: { $ne: currentUserId },
    readBy: { $ne: currentUserId },
    deletedFor: { $ne: currentUserId },
    deletedAt: { $exists: false },
  });

  const isAdmin = c.type === "group" && String(c.creatorId) === currentUserId;
  let pendingJoinRequests: any[] | undefined;
  if (isAdmin && Array.isArray(c.pendingJoinRequests) && c.pendingJoinRequests.length > 0) {
    const pendingDocs = await UserModel.find({ _id: { $in: c.pendingJoinRequests } })
      .select("username avatar privacy")
      .lean();
    pendingJoinRequests = pendingDocs.map((u) => safeUserWithPresence(u));
  }

  return {
    id: String(c._id),
    type: c.type ?? "direct",
    name: c.name,
    description: c.description,
    avatar: c.avatar,
    creatorId: c.creatorId ? String(c.creatorId) : undefined,
    participants,
    participant,
    lastMessage: lastMsg ? safeMessage(lastMsg, undefined, undefined, currentUserId) : undefined,
    unreadCount,
    pinned: (c.pinnedBy ?? []).some((id: any) => String(id) === currentUserId),
    archived: (c.archivedBy ?? []).some((id: any) => String(id) === currentUserId),
    muted: (c.mutedBy ?? []).some((id: any) => String(id) === currentUserId),
    pinnedMessageIds: (c.pinnedMessageIds ?? []).map(String),
    ...(isAdmin && c.inviteCode
      ? {
          inviteCode: c.inviteCode,
          inviteExpiresAt: c.inviteExpiresAt ? new Date(c.inviteExpiresAt).toISOString() : undefined,
        }
      : {}),
    inviteJoinApproval: Boolean(c.inviteJoinApproval),
    ...(pendingJoinRequests ? { pendingJoinRequests } : {}),
    updatedAt: c.updatedAt instanceof Date ? c.updatedAt.toISOString() : c.updatedAt,
  };
};

// Health & Account Router
app.get("/api/health", (_req, res) => res.json({ ok: true, service: "rizchat-server" }));
app.use(
  "/api",
  createAccountRouter({ io, onlineUsers, safeUserWithPresence, emitToConversation, authLimiter })
);

// Users search (respects blocking)
app.get("/api/users", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const q = String(req.query.query ?? "").trim();
    const me = await UserModel.findById(req.userId).select("blockedUsers").lean();
    const excluded = [req.userId, ...(me?.blockedUsers ?? []).map(String)];
    const users = await UserModel.find({
      _id: { $nin: excluded },
      blockedUsers: { $ne: req.userId },
      ...(q ? { username: new RegExp(escapeRegex(q), "i") } : {}),
    })
      .select("username avatar privacy")
      .limit(20)
      .lean();
    res.json({ users: users.map((u) => safeUserWithPresence(u)) });
  } catch (e) {
    next(e);
  }
});

// Stickers & GIFs
app.get("/api/stickers", requireAuth, (_req, res) => {
  res.json({ packs: STICKER_PACKS });
});

app.get("/api/gifs/trending", requireAuth, async (req, res, next) => {
  try {
    const limit = z.coerce.number().int().min(1).max(30).default(20).parse(req.query.limit);
    const pos = req.query.pos ? String(req.query.pos) : undefined;
    const result = await fetchGifs({ mode: "trending", limit, pos });
    res.json(result);
  } catch (e) {
    next(e);
  }
});

app.get("/api/gifs/search", requireAuth, async (req, res, next) => {
  try {
    const q = z.string().trim().min(1).max(100).parse(req.query.q ?? "");
    const limit = z.coerce.number().int().min(1).max(30).default(20).parse(req.query.limit);
    const pos = req.query.pos ? String(req.query.pos) : undefined;
    const result = await fetchGifs({ mode: "search", query: q, limit, pos });
    res.json(result);
  } catch (e) {
    next(e);
  }
});

// Global message search across member conversations (strictly excludes Ghost & deleted messages)
app.get("/api/messages/search", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const q = z.string().trim().min(1).max(100).parse(req.query.q ?? "");
    const convos = await ConversationModel.find({ participants: req.userId })
      .populate("participants", "username")
      .lean();
    if (!convos.length) return res.json({ results: [] });

    const convoMap = new Map<string, any>();
    for (const c of convos) convoMap.set(String(c._id), c);

    const matches = await MessageModel.find({
      conversationId: { $in: convos.map((c) => c._id) },
      kind: { $ne: "ghost" },
      deletedAt: { $exists: false },
      deletedFor: { $ne: req.userId },
      body: new RegExp(escapeRegex(q), "i"),
    })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();

    const results = matches.map((m) => {
      const c = convoMap.get(String(m.conversationId));
      const sender = (c?.participants ?? []).find((p: any) => String(p._id) === String(m.senderId));
      const other = (c?.participants ?? []).find((p: any) => String(p._id) !== req.userId);
      return {
        id: String(m._id),
        conversationId: String(m.conversationId),
        conversationName: c?.type === "group" ? c.name ?? "Group" : other?.username ?? "Chat",
        senderId: String(m.senderId),
        senderName: sender?.username ?? "Member",
        body: m.body ?? "",
        createdAt: m.createdAt instanceof Date ? m.createdAt.toISOString() : m.createdAt,
      };
    });

    res.json({ results });
  } catch (e) {
    next(e);
  }
});

// Conversations
app.get("/api/conversations", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const rows = await ConversationModel.find({ participants: req.userId })
      .populate("participants", "username avatar privacy")
      .populate("lastMessage")
      .sort({ updatedAt: -1 });
    const summaries = (await Promise.all(rows.map((c) => formatConversationSummary(c, req.userId!)))).filter(
      (c): c is NonNullable<typeof c> => Boolean(c)
    );
    summaries.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
    res.json({ conversations: summaries });
  } catch (e) {
    next(e);
  }
});

app.post("/api/conversations/direct", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const { userId } = z.object({ userId: idSchema }).parse(req.body);
    if (userId === req.userId) return res.status(400).json({ error: "Invalid conversation participant" });
    const targetUser = await UserModel.findById(userId).select("privacy").lean();
    if (!targetUser) return res.status(400).json({ error: "Invalid conversation participant" });

    if (await hasBlockedRelationship(req.userId!, userId)) {
      return res.status(403).json({ error: "Cannot start conversation due to block settings" });
    }

    if (targetUser.privacy?.allowDirectMessages === "shared_groups") {
      const sharesGroup = await ConversationModel.exists({
        type: "group",
        participants: { $all: [req.userId, userId] },
      });
      if (!sharesGroup) {
        return res.status(403).json({ error: "This user only accepts direct messages from shared group members" });
      }
    }

    const key = [req.userId, userId].sort().join(":");
    const c = await ConversationModel.findOneAndUpdate(
      { participantKey: key },
      { $setOnInsert: { participants: [req.userId, userId], participantKey: key } },
      { upsert: true, new: true }
    )
      .populate("participants", "username avatar privacy")
      .populate("lastMessage");

    const summary = await formatConversationSummary(c, req.userId!);
    res.json({ conversation: summary });
  } catch (e) {
    next(e);
  }
});

app.get("/api/conversations/:id/call-activities", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const conversationId = parseObjectId(req.params.id);
    const conversation = await ConversationModel.findById(conversationId).lean();
    if (!conversation || !isMember(conversation, req.userId!)) {
      return res.status(403).json({ error: "Not a conversation member" });
    }
    if (conversation.type !== "direct" || conversation.participants.length !== 2) {
      return res.status(400).json({ error: "Call activity is only available in direct conversations" });
    }

    const participantIds = conversation.participants.map((participant) => String(participant));
    const otherParticipantId = participantIds.find((participantId) => participantId !== req.userId);
    if (!otherParticipantId) return res.status(400).json({ error: "Invalid direct conversation" });

    const calls = await CallModel.find({
      $or: [
        { callerId: req.userId, receiverId: otherParticipantId },
        { callerId: otherParticipantId, receiverId: req.userId },
      ],
      status: { $in: ["REJECTED", "BUSY", "MISSED", "CANCELLED", "ENDED", "FAILED"] },
    })
      .sort({ createdAt: 1 })
      .lean();

    const outcomeByStatus: Record<string, CallActivityDto["outcome"]> = {
      REJECTED: "declined",
      BUSY: "busy",
      MISSED: "missed",
      CANCELLED: "cancelled",
      ENDED: "completed",
      FAILED: "failed",
    };
    const activities: CallActivityDto[] = calls.map((call) => ({
      id: call.callId,
      callId: call.callId,
      callType: call.callType,
      outcome: outcomeByStatus[call.status],
      direction: call.callerId === req.userId ? "outgoing" : "incoming",
      duration: Number(call.duration ?? 0),
      createdAt: (call.endedAt ?? call.createdAt).toISOString(),
    }));

    res.json({ activities });
  } catch (e) {
    next(e);
  }
});

const validateGroupMemberPermissions = async (requesterId: string, candidateIds: string[]) => {
  const candidates = await UserModel.find({ _id: { $in: candidateIds } })
    .select("blockedUsers privacy")
    .lean();
  if (candidates.length !== candidateIds.length) {
    throw Object.assign(new Error("One or more group members do not exist"), { status: 400 });
  }
  const requester = await UserModel.findById(requesterId).select("blockedUsers").lean();
  for (const cand of candidates) {
    const cid = String(cand._id);
    if (
      (cand.blockedUsers ?? []).some((b) => String(b) === requesterId) ||
      (requester?.blockedUsers ?? []).some((b) => String(b) === cid)
    ) {
      throw Object.assign(new Error("Cannot add a user due to block settings"), { status: 403 });
    }
    if (cand.privacy?.allowGroupAdds === "contacts_or_dm") {
      const hasDm = await ConversationModel.exists({
        type: "direct",
        participants: { $all: [requesterId, cid] },
      });
      if (!hasDm) {
        throw Object.assign(new Error("A selected user restricts group invites to existing contacts"), { status: 403 });
      }
    }
  }
};

app.post("/api/conversations/group", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const data = z
      .object({
        name: z.string().trim().min(1).max(100),
        description: z.string().trim().max(300).optional(),
        avatar: safeHttpUrlSchema.optional(),
        memberIds: z.array(idSchema).min(1).max(49),
      })
      .parse(req.body);
    if (new Set(data.memberIds).size !== data.memberIds.length) {
      return res.status(400).json({ error: "Duplicate group members are not allowed" });
    }
    if (data.memberIds.includes(req.userId!)) {
      return res.status(400).json({ error: "The creator is added automatically" });
    }

    await validateGroupMemberPermissions(req.userId!, data.memberIds);

    const memberIds = [req.userId!, ...data.memberIds];
    const c = await ConversationModel.create({
      type: "group",
      name: data.name,
      ...(data.description ? { description: data.description } : {}),
      ...(data.avatar ? { avatar: data.avatar } : {}),
      creatorId: req.userId,
      participants: memberIds,
      participantKey: `group:${new mongoose.Types.ObjectId().toString()}`,
    });
    const populated = await ConversationModel.findById(c._id).populate("participants", "username avatar privacy");
    const payload = await formatConversationSummary(populated, req.userId!);
    emitToConversation(c, "conversation:created", { conversationId: String(c._id) });
    res.status(201).json({ conversation: payload });
  } catch (e) {
    next(e);
  }
});

// Group administration, descriptions & invite links
app.patch("/api/conversations/:id/group", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const conversationId = parseObjectId(req.params.id);
    const data = z
      .object({
        name: z.string().trim().min(1).max(100).optional(),
        description: z.string().trim().max(300).nullable().optional(),
        avatar: safeHttpUrlSchema.nullable().optional(),
        inviteJoinApproval: z.boolean().optional(),
      })
      .refine(
        (v) =>
          v.name !== undefined ||
          v.description !== undefined ||
          v.avatar !== undefined ||
          v.inviteJoinApproval !== undefined,
        "No group updates supplied"
      )
      .parse(req.body);

    const c = await ConversationModel.findById(conversationId);
    if (!c || !isMember(c, req.userId!)) return res.status(403).json({ error: "Not a conversation member" });
    if (c.type !== "group") return res.status(400).json({ error: "Not a group conversation" });
    if (String(c.creatorId) !== req.userId) {
      return res.status(403).json({ error: "Only the group admin can update group settings" });
    }

    if (data.name !== undefined) c.name = data.name;
    if (data.description === null) c.description = undefined;
    else if (data.description !== undefined) c.description = data.description;
    if (data.avatar === null) c.avatar = undefined;
    else if (data.avatar !== undefined) c.avatar = data.avatar;
    if (data.inviteJoinApproval !== undefined) c.inviteJoinApproval = data.inviteJoinApproval;
    await c.save();

    const populated = await ConversationModel.findById(c._id)
      .populate("participants", "username avatar privacy")
      .populate("lastMessage");
    const summary = await formatConversationSummary(populated, req.userId!);
    emitToConversation(c, "conversation:updated", { conversationId: String(c._id) });
    res.json({ conversation: summary });
  } catch (e) {
    next(e);
  }
});

app.post("/api/conversations/:id/invite", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const conversationId = parseObjectId(req.params.id);
    const { expiresInHours } = z.object({ expiresInHours: z.coerce.number().min(1).max(720).default(72) }).parse(req.body ?? {});

    const c = await ConversationModel.findById(conversationId);
    if (!c || !isMember(c, req.userId!)) return res.status(403).json({ error: "Not a conversation member" });
    if (c.type !== "group") return res.status(400).json({ error: "Invites are only available for groups" });
    if (String(c.creatorId) !== req.userId) {
      return res.status(403).json({ error: "Only the group admin can generate invite links" });
    }

    c.inviteCode = generateOpaqueToken(12);
    c.inviteExpiresAt = new Date(Date.now() + expiresInHours * 3600_000);
    await c.save();

    emitToConversation(c, "conversation:updated", { conversationId: String(c._id) });
    res.json({ inviteCode: c.inviteCode, inviteExpiresAt: c.inviteExpiresAt.toISOString() });
  } catch (e) {
    next(e);
  }
});

app.delete("/api/conversations/:id/invite", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const conversationId = parseObjectId(req.params.id);
    const c = await ConversationModel.findById(conversationId);
    if (!c || !isMember(c, req.userId!)) return res.status(403).json({ error: "Not a conversation member" });
    if (c.type !== "group") return res.status(400).json({ error: "Not a group conversation" });
    if (String(c.creatorId) !== req.userId) {
      return res.status(403).json({ error: "Only the group admin can revoke invite links" });
    }

    c.inviteCode = undefined;
    c.inviteExpiresAt = undefined;
    await c.save();
    emitToConversation(c, "conversation:updated", { conversationId: String(c._id) });
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

app.post("/api/conversations/join/:inviteCode", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const code = z.string().trim().min(8).max(64).parse(req.params.inviteCode);
    const c = await ConversationModel.findOne({ inviteCode: code, type: "group" });
    if (!c || (c.inviteExpiresAt && c.inviteExpiresAt <= new Date())) {
      return res.status(404).json({ error: "Invite link is invalid or has expired" });
    }
    if (isMember(c, req.userId!)) {
      const populated = await ConversationModel.findById(c._id)
        .populate("participants", "username avatar privacy")
        .populate("lastMessage");
      return res.json({ joined: true, conversation: await formatConversationSummary(populated, req.userId!) });
    }
    if (c.participants.length >= 50) {
      return res.status(400).json({ error: "Group has reached maximum capacity" });
    }

    if (c.inviteJoinApproval) {
      await ConversationModel.updateOne(
        { _id: c._id },
        { $addToSet: { pendingJoinRequests: new mongoose.Types.ObjectId(req.userId!) } }
      );
      io.to(`user:${String(c.creatorId)}`).emit("conversation:updated", { conversationId: String(c._id) });
      return res.json({ joined: false, pendingApproval: true, conversationId: String(c._id) });
    }

    c.participants.push(new mongoose.Types.ObjectId(req.userId!));
    await c.save();
    const populated = await ConversationModel.findById(c._id)
      .populate("participants", "username avatar privacy")
      .populate("lastMessage");
    emitToConversation(c, "conversation:updated", { conversationId: String(c._id) });
    res.json({ joined: true, conversation: await formatConversationSummary(populated, req.userId!) });
  } catch (e) {
    next(e);
  }
});

app.post("/api/conversations/:id/requests/:userId", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const conversationId = parseObjectId(req.params.id);
    const targetUserId = parseObjectId(req.params.userId);
    const { approve } = z.object({ approve: z.boolean() }).parse(req.body);

    const c = await ConversationModel.findById(conversationId);
    if (!c || c.type !== "group" || String(c.creatorId) !== req.userId) {
      return res.status(403).json({ error: "Only the group admin can review join requests" });
    }

    c.pendingJoinRequests = c.pendingJoinRequests.filter((id) => String(id) !== targetUserId);
    if (approve && !isMember(c, targetUserId)) {
      c.participants.push(new mongoose.Types.ObjectId(targetUserId));
    }
    await c.save();
    emitToConversation(c, "conversation:updated", { conversationId });
    if (approve) io.to(`user:${targetUserId}`).emit("conversation:created", { conversationId });
    res.json({ ok: true, approved: approve });
  } catch (e) {
    next(e);
  }
});

app.post("/api/conversations/:id/participants", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const conversationId = parseObjectId(req.params.id);
    const { userIds } = z.object({ userIds: z.array(idSchema).min(1).max(20) }).parse(req.body);
    if (new Set(userIds).size !== userIds.length) {
      return res.status(400).json({ error: "Duplicate users in request" });
    }

    const c = await ConversationModel.findById(conversationId);
    if (!c || !isMember(c, req.userId!)) return res.status(403).json({ error: "Not a conversation member" });
    if (c.type !== "group") return res.status(400).json({ error: "Cannot add participants to a direct chat" });
    if (String(c.creatorId) !== req.userId) {
      return res.status(403).json({ error: "Only the group admin can add participants" });
    }

    const existing = new Set(c.participants.map((p) => String(p)));
    const newIds = userIds.filter((id) => !existing.has(id));
    if (!newIds.length) return res.status(400).json({ error: "Selected users are already group members" });
    if (c.participants.length + newIds.length > 50) {
      return res.status(400).json({ error: "Group cannot exceed 50 members" });
    }

    await validateGroupMemberPermissions(req.userId!, newIds);

    for (const id of newIds) c.participants.push(new mongoose.Types.ObjectId(id));
    await c.save();

    const populated = await ConversationModel.findById(c._id)
      .populate("participants", "username avatar privacy")
      .populate("lastMessage");
    const summary = await formatConversationSummary(populated, req.userId!);
    emitToConversation(c, "conversation:updated", { conversationId: String(c._id) });
    res.json({ conversation: summary });
  } catch (e) {
    next(e);
  }
});

app.delete("/api/conversations/:id/participants/:userId", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const conversationId = parseObjectId(req.params.id);
    const targetUserId = parseObjectId(req.params.userId);

    const c = await ConversationModel.findById(conversationId);
    if (!c || !isMember(c, req.userId!)) return res.status(403).json({ error: "Not a conversation member" });
    if (c.type !== "group") return res.status(400).json({ error: "Not a group conversation" });
    if (!isMember(c, targetUserId)) return res.status(404).json({ error: "User is not a group member" });

    const isSelfLeave = targetUserId === req.userId;
    const isAdmin = String(c.creatorId) === req.userId;
    if (!isSelfLeave && !isAdmin) {
      return res.status(403).json({ error: "Only the group admin can remove members" });
    }
    if (!isSelfLeave && targetUserId === String(c.creatorId)) {
      return res.status(400).json({ error: "Cannot remove the group creator" });
    }

    c.participants = c.participants.filter((p) => String(p) !== targetUserId);
    io.in(`user:${targetUserId}`).socketsLeave(`conversation:${conversationId}`);
    io.to(`user:${targetUserId}`).emit("conversation:removed", { conversationId });

    if (c.participants.length === 0) {
      const atts = await AttachmentModel.find({ conversationId: c._id }).lean();
      for (const att of atts) await deleteStoredFile(att.storageName);
      await AttachmentModel.deleteMany({ conversationId: c._id });
      await MessageModel.deleteMany({ conversationId: c._id });
      await ConversationModel.deleteOne({ _id: c._id });
      return res.json({ deleted: true, conversationId });
    }

    if (String(c.creatorId) === targetUserId) c.creatorId = c.participants[0];
    await c.save();

    emitToConversation(c, "conversation:updated", { conversationId });
    const populated = await ConversationModel.findById(c._id)
      .populate("participants", "username avatar privacy")
      .populate("lastMessage");
    const summary = isSelfLeave ? null : await formatConversationSummary(populated, req.userId!);
    res.json({ ok: true, conversation: summary });
  } catch (e) {
    next(e);
  }
});

app.delete("/api/conversations/:id", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const conversationId = parseObjectId(req.params.id);
    const c = await ConversationModel.findById(conversationId);
    if (!c || !isMember(c, req.userId!)) return res.status(403).json({ error: "Not a conversation member" });
    if (c.type !== "group") {
      return res.status(400).json({ error: "Direct conversations cannot be deleted globally; use clear or archive" });
    }
    if (String(c.creatorId) !== req.userId) {
      return res.status(403).json({ error: "Only the group admin can delete this group" });
    }

    const participants = [...c.participants];
    const atts = await AttachmentModel.find({ conversationId: c._id }).lean();
    for (const att of atts) await deleteStoredFile(att.storageName);
    await AttachmentModel.deleteMany({ conversationId: c._id });
    await MessageModel.deleteMany({ conversationId: c._id });
    await ConversationModel.deleteOne({ _id: c._id });

    for (const p of participants) {
      io.in(`user:${String(p)}`).socketsLeave(`conversation:${conversationId}`);
      io.to(`user:${String(p)}`).emit("conversation:removed", { conversationId });
    }
    res.json({ ok: true, conversationId });
  } catch (e) {
    next(e);
  }
});

// Conversation management: pin, archive, mute, clear, pinned messages
app.patch("/api/conversations/:id/pin", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const conversationId = parseObjectId(req.params.id);
    const { pinned } = z.object({ pinned: z.boolean() }).parse(req.body);
    const c = await ConversationModel.findById(conversationId);
    if (!c || !isMember(c, req.userId!)) return res.status(403).json({ error: "Not a conversation member" });

    await ConversationModel.updateOne(
      { _id: conversationId },
      pinned ? { $addToSet: { pinnedBy: req.userId } } : { $pull: { pinnedBy: req.userId } }
    );
    res.json({ ok: true, pinned });
  } catch (e) {
    next(e);
  }
});

app.patch("/api/conversations/:id/archive", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const conversationId = parseObjectId(req.params.id);
    const { archived } = z.object({ archived: z.boolean() }).parse(req.body);
    const c = await ConversationModel.findById(conversationId);
    if (!c || !isMember(c, req.userId!)) return res.status(403).json({ error: "Not a conversation member" });

    await ConversationModel.updateOne(
      { _id: conversationId },
      archived ? { $addToSet: { archivedBy: req.userId } } : { $pull: { archivedBy: req.userId } }
    );
    res.json({ ok: true, archived });
  } catch (e) {
    next(e);
  }
});

app.patch("/api/conversations/:id/mute", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const conversationId = parseObjectId(req.params.id);
    const { muted } = z.object({ muted: z.boolean() }).parse(req.body);
    const c = await ConversationModel.findById(conversationId);
    if (!c || !isMember(c, req.userId!)) return res.status(403).json({ error: "Not a conversation member" });

    await ConversationModel.updateOne(
      { _id: conversationId },
      muted ? { $addToSet: { mutedBy: req.userId } } : { $pull: { mutedBy: req.userId } }
    );
    res.json({ ok: true, muted });
  } catch (e) {
    next(e);
  }
});

app.post("/api/conversations/:id/pins/:messageId", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const conversationId = parseObjectId(req.params.id);
    const messageId = parseObjectId(req.params.messageId);
    const c = await ConversationModel.findById(conversationId);
    if (!c || !isMember(c, req.userId!)) return res.status(403).json({ error: "Not a conversation member" });
    if (c.type === "group" && String(c.creatorId) !== req.userId) {
      return res.status(403).json({ error: "Only the group admin can pin messages" });
    }
    const msg = await MessageModel.findOne({ _id: messageId, conversationId: c._id, deletedAt: { $exists: false } }).lean();
    if (!msg) return res.status(404).json({ error: "Message not found" });

    await ConversationModel.updateOne(
      { _id: c._id },
      { $addToSet: { pinnedMessageIds: new mongoose.Types.ObjectId(messageId) } }
    );
    emitToConversation(c, "conversation:updated", { conversationId });
    res.json({ ok: true, messageId });
  } catch (e) {
    next(e);
  }
});

app.delete("/api/conversations/:id/pins/:messageId", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const conversationId = parseObjectId(req.params.id);
    const messageId = parseObjectId(req.params.messageId);
    const c = await ConversationModel.findById(conversationId);
    if (!c || !isMember(c, req.userId!)) return res.status(403).json({ error: "Not a conversation member" });
    if (c.type === "group" && String(c.creatorId) !== req.userId) {
      return res.status(403).json({ error: "Only the group admin can unpin messages" });
    }
    await ConversationModel.updateOne(
      { _id: c._id },
      { $pull: { pinnedMessageIds: new mongoose.Types.ObjectId(messageId) } }
    );
    emitToConversation(c, "conversation:updated", { conversationId });
    res.json({ ok: true, messageId });
  } catch (e) {
    next(e);
  }
});

app.post("/api/conversations/:id/clear", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const conversationId = parseObjectId(req.params.id);
    const c = await ConversationModel.findById(conversationId);
    if (!c || !isMember(c, req.userId!)) return res.status(403).json({ error: "Not a conversation member" });

    await MessageModel.updateMany(
      { conversationId: c._id },
      { $addToSet: { deletedFor: req.userId, readBy: req.userId, deliveredTo: req.userId } }
    );
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

// Attachments Upload & Authorized Download (non-Ghost attachments only)
app.post("/api/conversations/:id/attachments", requireAuth, async (req: AuthedRequest, res, next) => {
  const savedFiles: string[] = [];
  try {
    const conversationId = parseObjectId(req.params.id);
    const c = await ConversationModel.findById(conversationId);
    if (!c || !isMember(c, req.userId!)) {
      return res.status(403).json({ error: "Not a conversation member" });
    }

    const parsedFiles = await parseMultipartFiles(req);
    const createdAttachments: AttachmentMeta[] = [];

    for (const file of parsedFiles) {
      const stored = await saveValidatedFile(file.name, file.buffer);
      savedFiles.push(stored.storageName);

      const doc = await AttachmentModel.create({
        conversationId: c._id,
        uploaderId: req.userId,
        storageName: stored.storageName,
        originalName: stored.originalName,
        mimeType: stored.mimeType,
        size: stored.size,
        category: stored.category,
      });

      createdAttachments.push({
        id: String(doc._id),
        originalName: doc.originalName,
        mimeType: doc.mimeType,
        size: doc.size,
        url: `/api/attachments/${doc._id}`,
        category: doc.category as AttachmentMeta["category"],
      });
    }

    res.status(201).json({ attachments: createdAttachments });
  } catch (e) {
    for (const name of savedFiles) await deleteStoredFile(name);
    next(e);
  }
});

const streamAuthorizedAttachment = (res: express.Response, att: any, forceAttachment = false, noCache = false) => {
  const inlineAllowed =
    !forceAttachment &&
    (att.category === "image" ||
      att.category === "video" ||
      att.category === "audio" ||
      att.mimeType === "application/pdf");
  const disposition = forceAttachment || !inlineAllowed ? "attachment" : "inline";
  const safeQuotedName = String(att.originalName).replace(/["\\\r\n]/g, "_");

  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "sandbox");
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  res.setHeader("Cache-Control", noCache ? "no-store" : "private, max-age=3600");
  res.setHeader("Content-Type", att.mimeType);
  res.setHeader("Content-Disposition", `${disposition}; filename="${safeQuotedName}"`);

  const stream = openUploadStream(att.storageName);
  stream.on("error", () => {
    if (!res.headersSent) res.status(404).json({ error: "Attachment file missing" });
  });
  stream.pipe(res);
};

app.get("/api/attachments/:id", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const attachmentId = parseObjectId(req.params.id);
    const att = await AttachmentModel.findById(attachmentId).lean();
    if (!att) return res.status(404).json({ error: "Attachment not found" });
    if (att.isGhost) {
      return res.status(403).json({ error: "Ghost attachments require authorized one-time retrieval" });
    }

    const c = await ConversationModel.findById(att.conversationId).lean();
    if (!c || !isMember(c, req.userId!)) {
      return res.status(403).json({ error: "Not authorized to access this attachment" });
    }

    streamAuthorizedAttachment(res, att, req.query.download === "1", false);
  } catch (e) {
    next(e);
  }
});

// Mark messages read (respects privacy.readReceipts)
const markConversationRead = async (conversationId: string, userId: string) => {
  const c = await ConversationModel.findById(conversationId);
  if (!c || !isMember(c, userId)) throw Object.assign(new Error("Not a conversation member"), { status: 403 });

  const reader = await UserModel.findById(userId).select("privacy").lean();
  const shareReadReceipts = reader?.privacy?.readReceipts !== false;

  const unread = await MessageModel.find({
    conversationId: c._id,
    senderId: { $ne: userId },
    readBy: { $ne: userId },
    deletedFor: { $ne: userId },
  })
    .select("_id")
    .lean();

  if (unread.length > 0) {
    const ids = unread.map((m) => m._id);
    await MessageModel.updateMany(
      { _id: { $in: ids } },
      { $addToSet: { readBy: userId, deliveredTo: userId } }
    );
    const payload = { conversationId, readerId: userId, messageIds: ids.map(String) };
    if (shareReadReceipts) {
      emitToConversation(c, "messages:read", payload);
    }
    return payload;
  }
  return { conversationId, readerId: userId, messageIds: [] as string[] };
};

app.post("/api/conversations/:id/read", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const conversationId = parseObjectId(req.params.id);
    const result = await markConversationRead(conversationId, req.userId!);
    res.json({ ok: true, ...result });
  } catch (e) {
    next(e);
  }
});

// Messages history & rich sending
app.get("/api/conversations/:id/messages", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const conversationId = parseObjectId(req.params.id);
    const c = await ConversationModel.findById(conversationId);
    if (!isMember(c, req.userId!)) return res.status(403).json({ error: "Not a conversation member" });

    const limit = z.coerce.number().int().min(1).max(100).default(50).parse(req.query.limit);
    const before = req.query.before ? z.coerce.date().parse(req.query.before) : undefined;
    const query: any = { conversationId: c!._id, deletedFor: { $ne: req.userId } };
    if (before) query.createdAt = { $lt: before };

    const messages = await MessageModel.find(query).sort({ createdAt: -1 }).limit(limit + 1).lean();
    const hasMore = messages.length > limit;
    const page = messages.slice(0, limit).reverse();
    const nextCursor = hasMore && page[0] ? new Date(page[0].createdAt).toISOString() : null;
    const hydrated = await hydrateMessages(page, req.userId!);
    res.json({ messages: hydrated, nextCursor });
  } catch (e) {
    next(e);
  }
});

const richMessageSchema = z.object({
  text: z.string().trim().max(4000).optional(),
  kind: z.enum(["text", "image", "video", "document", "audio", "gif", "sticker"]).optional(),
  attachmentIds: z.array(idSchema).max(5).optional(),
  gif: z
    .object({
      id: z.string().min(1).max(120),
      url: safeHttpUrlSchema,
      previewUrl: safeHttpUrlSchema,
      title: z.string().max(200).optional(),
      width: z.number().int().positive().optional(),
      height: z.number().int().positive().optional(),
      provider: z.enum(["giphy", "tenor"]),
    })
    .optional(),
  stickerId: z.string().min(1).max(80).optional(),
  replyToId: idSchema.optional(),
  mentionUserIds: z.array(idSchema).max(20).optional(),
  requestId: z.string().max(100).optional(),
});

const createMessage = async (
  userId: string,
  conversationId: string,
  rawPayload: z.infer<typeof richMessageSchema>
) => {
  const c = await ConversationModel.findById(conversationId);
  if (!isMember(c, userId)) throw Object.assign(new Error("Not a conversation member"), { status: 403 });

  if (c!.type !== "group" && c!.participants.length === 2) {
    const otherId = String(c!.participants.find((p) => String(p) !== userId));
    if (otherId && (await hasBlockedRelationship(userId, otherId))) {
      throw Object.assign(new Error("Cannot send messages due to block settings"), { status: 403 });
    }
  }

  if (rawPayload.requestId) {
    const existing = await MessageModel.findOne({ senderId: userId, requestId: rawPayload.requestId, conversationId });
    if (existing) {
      return { message: existing, conversation: c, mentions: [] as Array<{ userId: string; username: string }> };
    }
  }

  let resolvedKind: MessageKind = rawPayload.kind ?? "text";
  let attachments: AttachmentMeta[] = [];
  let gifData = undefined;
  let stickerData = undefined;

  if (rawPayload.attachmentIds?.length) {
    const docs = await AttachmentModel.find({
      _id: { $in: rawPayload.attachmentIds },
      conversationId: c!._id,
      uploaderId: userId,
      isGhost: { $ne: true },
    }).lean();
    if (docs.length !== rawPayload.attachmentIds.length) {
      throw Object.assign(new Error("One or more attachments are invalid or unauthorized"), { status: 400 });
    }
    attachments = docs.map((d) => ({
      id: String(d._id),
      originalName: d.originalName,
      mimeType: d.mimeType,
      size: d.size,
      url: `/api/attachments/${d._id}`,
      category: d.category as AttachmentMeta["category"],
    }));
    resolvedKind = attachments[0].category;
  } else if (rawPayload.gif) {
    if (!isAllowedGifUrl(rawPayload.gif.url) || !isAllowedGifUrl(rawPayload.gif.previewUrl)) {
      throw Object.assign(new Error("GIF URL must come from an approved GIPHY or Tenor CDN"), { status: 400 });
    }
    resolvedKind = "gif";
    gifData = rawPayload.gif;
  } else if (rawPayload.stickerId) {
    const sticker = findStickerById(rawPayload.stickerId);
    if (!sticker) {
      throw Object.assign(new Error("Unknown sticker selection"), { status: 400 });
    }
    resolvedKind = "sticker";
    stickerData = sticker;
  } else if (!rawPayload.text || !rawPayload.text.trim()) {
    throw Object.assign(new Error("Message cannot be empty"), { status: 400 });
  }

  let replyToObjectId: mongoose.Types.ObjectId | undefined;
  if (rawPayload.replyToId) {
    const targetMsg = await MessageModel.findOne({
      _id: rawPayload.replyToId,
      conversationId: c!._id,
      deletedFor: { $ne: userId },
    })
      .select("_id")
      .lean();
    if (!targetMsg) {
      throw Object.assign(new Error("Referenced reply message was not found in this conversation"), { status: 400 });
    }
    replyToObjectId = targetMsg._id;
  }

  const validMentionIds = Array.from(new Set(rawPayload.mentionUserIds ?? [])).filter((id) => isMember(c, id));
  if ((rawPayload.mentionUserIds?.length ?? 0) > 0 && validMentionIds.length !== new Set(rawPayload.mentionUserIds).size) {
    throw Object.assign(new Error("Mentioned user must be a current member of this conversation"), { status: 400 });
  }
  const mentions: Array<{ userId: string; username: string }> = [];
  if (validMentionIds.length) {
    const mentionedUsers = await UserModel.find({ _id: { $in: validMentionIds } })
      .select("username")
      .lean();
    for (const mu of mentionedUsers) {
      mentions.push({ userId: String(mu._id), username: mu.username });
    }
  }

  const onlineRecipients = c!.participants
    .map((p) => String(p))
    .filter((p) => p === userId || isUserOnline(p));

  const m = await MessageModel.create({
    conversationId,
    senderId: userId,
    kind: resolvedKind,
    body: rawPayload.text?.trim() || undefined,
    attachments,
    ...(gifData ? { gif: gifData } : {}),
    ...(stickerData ? { sticker: stickerData } : {}),
    mentions: mentions.map((x) => ({ userId: new mongoose.Types.ObjectId(x.userId), username: x.username })),
    ...(replyToObjectId ? { replyTo: replyToObjectId } : {}),
    requestId: rawPayload.requestId,
    deliveredTo: onlineRecipients,
    readBy: [userId],
  });

  await ConversationModel.findByIdAndUpdate(conversationId, { lastMessage: m._id });
  return { message: m, conversation: c, mentions };
};

const emitMentionNotifications = async (
  conversationId: string,
  senderId: string,
  messageDto: MessageDto,
  mentions: Array<{ userId: string; username: string }>
) => {
  const targets = mentions.filter((m) => m.userId !== senderId);
  if (!targets.length) return;
  const sender = await UserModel.findById(senderId).select("username").lean();
  const senderName = sender?.username ?? "Someone";
  const preview = messageDto.body?.slice(0, 100) ?? "Mentioned you";

  for (const target of targets) {
    io.to(`user:${target.userId}`).emit("mention:notify", {
      conversationId,
      messageId: messageDto.id,
      senderId,
      senderName,
      preview,
    });
  }
};

app.post("/api/conversations/:id/messages", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const data = richMessageSchema.parse(req.body);
    const conversationId = parseObjectId(req.params.id);
    const { message: m, conversation: c, mentions } = await createMessage(req.userId!, conversationId, data);
    const dto = await hydrateSingleMessage(m, req.userId!);
    emitToConversation(c, "message:new", dto);
    await emitMentionNotifications(conversationId, req.userId!, dto, mentions);
    res.status(201).json({ message: dto });
  } catch (e) {
    next(e);
  }
});

// Forward a message into another authorized conversation
app.post("/api/messages/:id/forward", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const sourceId = parseObjectId(req.params.id);
    const { targetConversationId } = z.object({ targetConversationId: idSchema }).parse(req.body);

    const src = await MessageModel.findById(sourceId).lean();
    if (!src || src.deletedAt || (src.deletedFor ?? []).some((id) => String(id) === req.userId)) {
      return res.status(404).json({ error: "Message not found" });
    }
    if (src.kind === "ghost") {
      return res.status(400).json({ error: "Ghost messages cannot be forwarded" });
    }

    const srcConvo = await ConversationModel.findById(src.conversationId).lean();
    const targetConvo = await ConversationModel.findById(targetConversationId);
    if (!srcConvo || !isMember(srcConvo, req.userId!) || !targetConvo || !isMember(targetConvo, req.userId!)) {
      return res.status(403).json({ error: "Not authorized to forward between these conversations" });
    }

    let clonedAttachments: AttachmentMeta[] = [];
    if (Array.isArray(src.attachments) && src.attachments.length) {
      for (const att of src.attachments as AttachmentMeta[]) {
        const origDoc = await AttachmentModel.findById(att.id).lean();
        if (!origDoc) continue;
        const stored = await copyStoredFile(origDoc.storageName, origDoc.originalName).catch(() => null);
        if (!stored) continue;
        const newDoc = await AttachmentModel.create({
          conversationId: targetConvo._id,
          uploaderId: req.userId,
          storageName: stored.storageName,
          originalName: stored.originalName,
          mimeType: stored.mimeType,
          size: stored.size,
          category: stored.category,
        });
        clonedAttachments.push({
          id: String(newDoc._id),
          originalName: newDoc.originalName,
          mimeType: newDoc.mimeType,
          size: newDoc.size,
          url: `/api/attachments/${newDoc._id}`,
          category: newDoc.category as AttachmentMeta["category"],
        });
      }
    }

    const onlineRecipients = targetConvo.participants
      .map((p) => String(p))
      .filter((p) => p === req.userId || isUserOnline(p));

    const forwarded = await MessageModel.create({
      conversationId: targetConvo._id,
      senderId: req.userId,
      kind: src.kind,
      body: src.body,
      attachments: clonedAttachments,
      ...(src.gif?.url ? { gif: src.gif } : {}),
      ...(src.sticker?.url ? { sticker: src.sticker } : {}),
      deliveredTo: onlineRecipients,
      readBy: [req.userId],
    });
    await ConversationModel.findByIdAndUpdate(targetConvo._id, { lastMessage: forwarded._id });
    const dto = await hydrateSingleMessage(forwarded, req.userId!);
    emitToConversation(targetConvo, "message:new", dto);
    res.status(201).json({ message: dto });
  } catch (e) {
    next(e);
  }
});

// Message Reactions
app.post("/api/messages/:id/reactions", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const messageId = parseObjectId(req.params.id);
    const { emoji } = z.object({ emoji: z.string().trim().min(1).max(16) }).parse(req.body);

    const m = await MessageModel.findById(messageId);
    if (!m || m.deletedAt) return res.status(404).json({ error: "Message not found" });

    const c = await ConversationModel.findById(m.conversationId);
    if (!c || !isMember(c, req.userId!)) {
      return res.status(403).json({ error: "Not a conversation member" });
    }

    const existing = m.reactions.find((r) => r.emoji === emoji);
    if (existing) {
      const alreadyReacted = existing.userIds.some((id) => String(id) === req.userId);
      if (alreadyReacted) {
        existing.userIds = existing.userIds.filter((id) => String(id) !== req.userId);
      } else {
        existing.userIds.push(new mongoose.Types.ObjectId(req.userId!));
      }
      m.reactions = m.reactions.filter((r) => r.userIds.length > 0) as any;
    } else {
      m.reactions.push({ emoji, userIds: [new mongoose.Types.ObjectId(req.userId!)] });
    }

    await m.save();
    const dto = await hydrateSingleMessage(m, req.userId!);
    emitToConversation(c, "message:updated", dto);
    res.json({ message: dto });
  } catch (e) {
    next(e);
  }
});

// Message Edit & Delete
app.patch("/api/messages/:id", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const messageId = parseObjectId(req.params.id);
    const { text } = z.object({ text: z.string().trim().min(1).max(4000) }).parse(req.body);

    const m = await MessageModel.findById(messageId);
    if (!m) return res.status(404).json({ error: "Message not found" });

    const c = await ConversationModel.findById(m.conversationId);
    if (!c || !isMember(c, req.userId!)) return res.status(403).json({ error: "Not a conversation member" });
    if (String(m.senderId) !== req.userId) {
      return res.status(403).json({ error: "You can only edit your own messages" });
    }
    if (m.kind !== "text" || m.deletedAt) {
      return res.status(400).json({ error: "This message cannot be edited" });
    }

    m.body = text;
    m.editedAt = new Date();
    await m.save();

    const dto = await hydrateSingleMessage(m, req.userId!);
    emitToConversation(c, "message:updated", dto);
    res.json({ message: dto });
  } catch (e) {
    next(e);
  }
});

app.delete("/api/messages/:id", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const messageId = parseObjectId(req.params.id);
    const scope = z.enum(["self", "everyone"]).default("self").parse(req.query.scope ?? "self");

    const m = await MessageModel.findById(messageId);
    if (!m) return res.status(404).json({ error: "Message not found" });

    const c = await ConversationModel.findById(m.conversationId);
    if (!c || !isMember(c, req.userId!)) return res.status(403).json({ error: "Not a conversation member" });

    if (scope === "self") {
      await MessageModel.updateOne({ _id: m._id }, { $addToSet: { deletedFor: req.userId } });
      return res.json({ ok: true, id: String(m._id), scope: "self" });
    }

    if (String(m.senderId) !== req.userId) {
      return res.status(403).json({ error: "You can only delete your own messages for everyone" });
    }

    const updated = await MessageModel.findByIdAndUpdate(
      m._id,
      {
        $set: { deletedAt: new Date(), attachments: [], reactions: [], mentions: [] },
        $unset: { body: 1, gif: 1, sticker: 1, "ghost.ciphertext": 1, "ghost.attachment": 1 },
      },
      { new: true }
    );
    const dto = await hydrateSingleMessage(updated, req.userId!);
    emitToConversation(c, "message:updated", dto);
    res.json({ ok: true, scope: "everyone", message: dto });
  } catch (e) {
    next(e);
  }
});

// Ghost Mode (1-to-1 and per-recipient Group Ghost Mode, Ghost Images/Docs, Revocation, Retrieval Receipts)
app.post("/api/conversations/:id/ghost", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const data = z
      .object({
        text: z.string().trim().max(4000).optional(),
        attachmentId: idSchema.optional(),
        expiresInSeconds: z.number().int().min(30).max(604800),
        viewDurationSeconds: z.number().int().min(3).max(60),
      })
      .refine((v) => (v.text && v.text.length > 0) || Boolean(v.attachmentId), "Ghost message requires text or attachment")
      .parse(req.body);

    const conversationId = parseObjectId(req.params.id);
    const c = await ConversationModel.findById(conversationId);
    if (!isMember(c, req.userId!)) return res.status(403).json({ error: "Not a conversation member" });

    if (c!.type !== "group" && c!.participants.length === 2) {
      const otherId = String(c!.participants.find((p) => String(p) !== req.userId));
      if (otherId && (await hasBlockedRelationship(req.userId!, otherId))) {
        return res.status(403).json({ error: "Cannot send Ghost message due to block settings" });
      }
    }

    let ghostAttachment: any = undefined;
    if (data.attachmentId) {
      const att = await AttachmentModel.findOneAndUpdate(
        {
          _id: data.attachmentId,
          conversationId: c!._id,
          uploaderId: req.userId,
          isGhost: { $ne: true },
        },
        { $set: { isGhost: true } },
        { new: true }
      ).lean();
      if (!att) return res.status(400).json({ error: "Ghost attachment is invalid or unauthorized" });
      ghostAttachment = {
        id: String(att._id),
        originalName: att.originalName,
        mimeType: att.mimeType,
        size: att.size,
        category: att.category,
      };
    }

    const recipientIds = c!.participants.map((p) => String(p)).filter((id) => id !== req.userId);
    if (!recipientIds.length) {
      return res.status(400).json({ error: "Conversation has no recipients" });
    }

    const deliveredTo = [req.userId!, ...recipientIds.filter((id) => isUserOnline(id))];
    const m = await MessageModel.create({
      conversationId: c!._id,
      senderId: req.userId,
      kind: "ghost",
      deliveredTo,
      readBy: [req.userId],
      ghost: {
        ...(data.text ? { ciphertext: data.text } : {}),
        ...(ghostAttachment ? { attachment: ghostAttachment } : {}),
        ...(recipientIds.length === 1 ? { recipientId: new mongoose.Types.ObjectId(recipientIds[0]) } : {}),
        recipients: recipientIds.map((uid) => ({
          userId: new mongoose.Types.ObjectId(uid),
          status: "available",
        })),
        expiresAt: new Date(Date.now() + data.expiresInSeconds * 1000),
        viewDurationSeconds: data.viewDurationSeconds,
        status: "available",
      },
    });

    await ConversationModel.findByIdAndUpdate(c!._id, { lastMessage: m._id });

    // Emit safe metadata per participant
    for (const pid of c!.participants) {
      const idStr = String(pid);
      io.to(`user:${idStr}`).emit("message:new", safeMessage(m, undefined, undefined, idStr));
    }

    res.status(201).json({ message: safeMessage(m, undefined, undefined, req.userId!) });
  } catch (e) {
    next(e);
  }
});

app.post("/api/ghost/:id/claim", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const messageId = parseObjectId(req.params.id);
    const now = new Date();
    const deadline = new Date(now.getTime() + 60000);

    // Concurrency-safe atomic claim per recipient (supports both recipients[] and legacy recipientId)
    let m = await MessageModel.findOneAndUpdate(
      {
        _id: messageId,
        kind: "ghost",
        deletedAt: { $exists: false },
        "ghost.status": { $nin: ["revoked", "expired"] },
        "ghost.expiresAt": { $gt: now },
        "ghost.recipients": { $elemMatch: { userId: req.userId, status: "available" } },
      },
      {
        $set: {
          "ghost.recipients.$.status": "claimed",
          "ghost.recipients.$.claimedAt": now,
          "ghost.recipients.$.claimDeadline": deadline,
        },
        $addToSet: { readBy: req.userId, deliveredTo: req.userId },
      },
      { new: true }
    );

    if (!m) {
      m = await MessageModel.findOneAndUpdate(
        {
          _id: messageId,
          kind: "ghost",
          deletedAt: { $exists: false },
          "ghost.recipients.0": { $exists: false },
          "ghost.recipientId": req.userId,
          "ghost.status": "available",
          "ghost.expiresAt": { $gt: now },
        },
        {
          $set: {
            "ghost.status": "claimed",
            "ghost.claimedAt": now,
            "ghost.claimDeadline": deadline,
          },
          $addToSet: { readBy: req.userId, deliveredTo: req.userId },
        },
        { new: true }
      );
    }

    if (!m) return res.status(410).json({ error: "This Ghost Message is no longer available" });

    if (m.ghost?.recipients?.length === 1) {
      await MessageModel.updateOne(
        { _id: m._id },
        { $set: { "ghost.status": "claimed", "ghost.claimedAt": now, "ghost.claimDeadline": deadline } }
      );
    }

    const c = await ConversationModel.findById(m.conversationId);
    if (c) {
      for (const pid of c.participants) {
        const idStr = String(pid);
        io.to(`user:${idStr}`).emit("message:updated", safeMessage(m, undefined, undefined, idStr));
      }
      io.to(`user:${String(m.senderId)}`).emit("ghost:receipt", {
        messageId: String(m._id),
        conversationId: String(m.conversationId),
        status: "claimed",
        actorId: req.userId,
      });
    }

    res.json({
      text: m.ghost?.ciphertext,
      viewDurationSeconds: m.ghost?.viewDurationSeconds,
      attachment: m.ghost?.attachment
        ? {
            ...m.ghost.attachment,
            url: `/api/ghost/${m._id}/attachment`,
          }
        : undefined,
    });
  } catch (e) {
    next(e);
  }
});

app.get("/api/ghost/:id/attachment", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const messageId = parseObjectId(req.params.id);
    const now = new Date();
    const m = await MessageModel.findOne({
      _id: messageId,
      kind: "ghost",
      deletedAt: { $exists: false },
      "ghost.status": { $nin: ["revoked", "expired"] },
      "ghost.expiresAt": { $gt: now },
      $or: [
        {
          "ghost.recipients": {
            $elemMatch: { userId: req.userId, status: "claimed", claimDeadline: { $gt: now } },
          },
        },
        {
          "ghost.recipients.0": { $exists: false },
          "ghost.recipientId": req.userId,
          "ghost.status": "claimed",
          "ghost.claimDeadline": { $gt: now },
        },
      ],
    }).lean();

    if (!m || !m.ghost?.attachment?.id) {
      return res.status(403).json({ error: "Ghost attachment is locked, expired, or unauthorized" });
    }
    const att = await AttachmentModel.findById(m.ghost.attachment.id).lean();
    if (!att) return res.status(404).json({ error: "Ghost attachment no longer exists" });

    streamAuthorizedAttachment(res, att, req.query.download === "1", true);
  } catch (e) {
    next(e);
  }
});

app.post("/api/ghost/:id/consume", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const messageId = parseObjectId(req.params.id);
    const now = new Date();

    let m = await MessageModel.findOneAndUpdate(
      {
        _id: messageId,
        kind: "ghost",
        "ghost.recipients": {
          $elemMatch: { userId: req.userId, status: "claimed", claimDeadline: { $gt: now } },
        },
      },
      {
        $set: {
          "ghost.recipients.$.status": "consumed",
          "ghost.recipients.$.consumedAt": now,
        },
      },
      { new: true }
    );

    if (!m) {
      m = await MessageModel.findOneAndUpdate(
        {
          _id: messageId,
          kind: "ghost",
          "ghost.recipients.0": { $exists: false },
          "ghost.recipientId": req.userId,
          "ghost.status": "claimed",
          "ghost.claimDeadline": { $gt: now },
        },
        {
          $set: { "ghost.status": "consumed", "ghost.consumedAt": now },
          $unset: { "ghost.ciphertext": 1, "ghost.attachment": 1 },
        },
        { new: true }
      );
    }

    if (!m) return res.status(410).json({ error: "Ghost Message has expired" });

    const allRecipients = m.ghost?.recipients ?? [];
    const allDone = allRecipients.length === 0 || allRecipients.every((r: any) => r.status === "consumed");
    if (allDone) {
      const attId = m.ghost?.attachment?.id;
      m = await MessageModel.findByIdAndUpdate(
        m._id,
        {
          $set: { "ghost.status": "consumed", "ghost.consumedAt": now },
          $unset: { "ghost.ciphertext": 1, "ghost.attachment": 1 },
        },
        { new: true }
      );
      if (attId) {
        const att = await AttachmentModel.findByIdAndDelete(attId).lean();
        if (att) await deleteStoredFile(att.storageName);
      }
    }

    const c = await ConversationModel.findById(m!.conversationId);
    if (c) {
      for (const pid of c.participants) {
        const idStr = String(pid);
        io.to(`user:${idStr}`).emit("message:updated", safeMessage(m, undefined, undefined, idStr));
      }
      io.to(`user:${String(m!.senderId)}`).emit("ghost:receipt", {
        messageId: String(m!._id),
        conversationId: String(m!.conversationId),
        status: "consumed",
        actorId: req.userId,
      });
    }

    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

app.post("/api/ghost/:id/revoke", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const messageId = parseObjectId(req.params.id);
    const now = new Date();
    const existing = await MessageModel.findOne({
      _id: messageId,
      kind: "ghost",
      senderId: req.userId,
      "ghost.status": { $nin: ["revoked", "consumed"] },
    }).lean();

    if (!existing) {
      return res.status(404).json({ error: "Ghost message not found or already consumed/revoked" });
    }

    const attId = existing.ghost?.attachment?.id;
    const updated = await MessageModel.findOneAndUpdate(
      { _id: messageId, senderId: req.userId, "ghost.status": { $ne: "revoked" } },
      {
        $set: { "ghost.status": "revoked", "ghost.revokedAt": now },
        $unset: { "ghost.ciphertext": 1, "ghost.attachment": 1 },
      },
      { new: true }
    );

    if (attId) {
      const att = await AttachmentModel.findByIdAndDelete(attId).lean();
      if (att) await deleteStoredFile(att.storageName);
    }

    const c = await ConversationModel.findById(existing.conversationId);
    if (c && updated) {
      for (const pid of c.participants) {
        const idStr = String(pid);
        io.to(`user:${idStr}`).emit("message:updated", safeMessage(updated, undefined, undefined, idStr));
      }
      io.to(`user:${String(updated.senderId)}`).emit("ghost:receipt", {
        messageId: String(updated._id),
        conversationId: String(updated.conversationId),
        status: "revoked",
        actorId: req.userId,
      });
    }

    res.json({ ok: true, message: updated ? safeMessage(updated, undefined, undefined, req.userId!) : undefined });
  } catch (e) {
    next(e);
  }
});

// Socket.IO authentication middleware (uses shared verifySessionToken)
io.use(async (socket, next) => {
  try {
    const token = socket.handshake.headers.cookie
      ?.split(";")
      .map((v) => v.trim())
      .find((v) => v.startsWith("rizchat_token="))
      ?.slice("rizchat_token=".length);
    if (!token) return next(new Error("Authentication required"));
    const verified = await verifySessionToken(token);
    if (!verified) return next(new Error("Authentication required"));
    socket.data.userId = verified.userId;
    socket.data.sessionId = verified.sessionId;
    socket.data.token = token;
    next();
  } catch {
    next(new Error("Authentication required"));
  }
});

io.on("connection", async (socket) => {
  const userId = String(socket.data.userId);
  socket.join(`user:${userId}`);
  const typingRooms = new Set<string>();

  const userDoc = await UserModel.findById(userId).select("privacy").lean().catch(() => null);
  const hideOnline = userDoc?.privacy?.onlineStatusVisibility === "nobody";

  let userSockets = onlineUsers.get(userId);
  if (!userSockets) {
    userSockets = new Set();
    onlineUsers.set(userId, userSockets);
  }
  userSockets.add(socket.id);
  if (userSockets.size === 1 && !hideOnline) {
    io.emit("presence:update", { userId, online: true });
  }

  socket.emit("connection:status", { status: "connected" });

  // Only list online users whose onlineStatusVisibility !== "nobody"
  const onlineIds = Array.from(onlineUsers.keys());
  const visibleUsers = await UserModel.find({
    _id: { $in: onlineIds },
    "privacy.onlineStatusVisibility": { $ne: "nobody" },
  })
    .select("_id")
    .lean()
    .catch(() => []);
  const visibleOnlineIds = Array.from(new Set([...visibleUsers.map((u) => String(u._id)), userId]));
  socket.emit("presence:list", { onlineUserIds: visibleOnlineIds });

  ConversationModel.find({ participants: userId })
    .select("_id participants")
    .lean()
    .then(async (convos) => {
      for (const c of convos) {
        const undelivered = await MessageModel.find({
          conversationId: c._id,
          senderId: { $ne: userId },
          deliveredTo: { $ne: userId },
        })
          .select("_id")
          .lean();
        if (undelivered.length > 0) {
          const ids = undelivered.map((m) => m._id);
          await MessageModel.updateMany({ _id: { $in: ids } }, { $addToSet: { deliveredTo: userId } });
          emitToConversation(c, "messages:delivered", {
            conversationId: String(c._id),
            userId,
            messageIds: ids.map(String),
          });
        }
      }
    })
    .catch(() => {});

  socket.on("conversation:join", async (id: string, callback?: (ok: boolean) => void) => {
    if (userId && idSchema.safeParse(id).success && isMember(await ConversationModel.findById(id), userId)) {
      socket.join(`conversation:${id}`);
      callback?.(true);
    } else {
      callback?.(false);
    }
  });

  socket.on("typing:start", async (payload: { conversationId?: string }) => {
    try {
      const conversationId = parseObjectId(payload?.conversationId);
      const c = await ConversationModel.findById(conversationId).lean();
      if (!c || !isMember(c, userId)) return;
      typingRooms.add(conversationId);
      socket.to(`conversation:${conversationId}`).emit("typing:update", {
        conversationId,
        userId,
        typing: true,
      });
    } catch {
      // Ignore
    }
  });

  socket.on("typing:stop", async (payload: { conversationId?: string }) => {
    try {
      const conversationId = parseObjectId(payload?.conversationId);
      const c = await ConversationModel.findById(conversationId).lean();
      if (!c || !isMember(c, userId)) return;
      typingRooms.delete(conversationId);
      socket.to(`conversation:${conversationId}`).emit("typing:update", {
        conversationId,
        userId,
        typing: false,
      });
    } catch {
      // Ignore
    }
  });

  socket.on("conversation:read", async (payload: { conversationId?: string }) => {
    try {
      const conversationId = parseObjectId(payload?.conversationId);
      await markConversationRead(conversationId, userId);
    } catch {
      // Ignore
    }
  });

  socket.on("message:send", async (payload: unknown, callback?: (response: any) => void) => {
    try {
      const parsed = richMessageSchema.extend({ conversationId: idSchema }).parse(payload);
      const { conversationId, ...rest } = parsed;
      const { message, conversation, mentions } = await createMessage(userId, conversationId, rest);
      const dto = await hydrateSingleMessage(message, userId);
      typingRooms.delete(conversationId);
      socket.to(`conversation:${conversationId}`).emit("typing:update", {
        conversationId,
        userId,
        typing: false,
      });
      emitToConversation(conversation, "message:new", dto);
      await emitMentionNotifications(conversationId, userId, dto, mentions);
      callback?.({ ok: true, message: dto });
    } catch (error: any) {
      callback?.({ ok: false, error: error?.message ?? "Unable to send message" });
    }
  });

  socket.on("disconnect", () => {
    for (const conversationId of typingRooms) {
      socket.to(`conversation:${conversationId}`).emit("typing:update", {
        conversationId,
        userId,
        typing: false,
      });
    }
    typingRooms.clear();

    const sockets = onlineUsers.get(userId);
    if (sockets) {
      sockets.delete(socket.id);
      if (sockets.size === 0) {
        onlineUsers.delete(userId);
        io.emit("presence:update", { userId, online: false });
      }
    }
  });
});

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status = err.status ?? (err.name === "ZodError" ? 400 : 500);
  res.status(status).json({ error: status === 500 ? "Unexpected server error" : err.message });
});

export { app, httpServer };

const start = async () => {
  await mongoose.connect(config.MONGODB_URI);
  await MessageModel.collection.dropIndex("senderId_1_requestId_1").catch(() => undefined);
  await Promise.all([
    UserModel.createIndexes(),
    SessionModel.createIndexes(),
    ReportModel.createIndexes(),
    ConversationModel.createIndexes(),
    AttachmentModel.createIndexes(),
    MessageModel.createIndexes(),
    CallModel.createIndexes(),
  ]);
  return httpServer.listen(config.PORT, () => console.log(`CipherChat API listening on ${config.PORT}`));
};

const shutdown = async (signal: string) => {
  console.log(`Received ${signal}; shutting down`);
  await new Promise<void>((resolve) => io.close(() => resolve()));
  await mongoose.connection.close();
  httpServer.close(() => process.exit(0));
};

if (process.env.NODE_ENV !== "test") {
  start().catch((err) => {
    console.error("CipherChat startup failed", err.message);
    process.exit(1);
  });
  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
}
