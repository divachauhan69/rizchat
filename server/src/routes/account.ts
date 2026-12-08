import { Router, type Response } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import {
  comparePassword,
  createSessionAndCookie,
  hashPassword,
  requireAuth,
  signTempTwoFactorToken,
  verifyTempTwoFactorToken,
  type AuthedRequest,
} from "../auth.js";
import { config } from "../config.js";
import { AttachmentModel, ConversationModel, MessageModel, ReportModel, SessionModel, UserModel } from "../models.js";
import {
  buildOtpAuthUri,
  generateBase32Secret,
  generateOpaqueToken,
  generateRecoveryCodes,
  hashOpaqueToken,
  verifyTotpCode,
} from "../security.js";
import { deleteStoredFile } from "../storage.js";

const safeHttpUrlSchema = z
  .string()
  .trim()
  .url()
  .max(500)
  .refine((val) => /^https?:\/\//i.test(val), "URL must start with http:// or https://");

const idSchema = z.string().regex(/^[a-f\d]{24}$/i);
const parseObjectId = (value: unknown): string => idSchema.parse(value);

export function createAccountRouter(deps: {
  io: any;
  onlineUsers: Map<string, Set<string>>;
  safeUserWithPresence: (u: any, includeSelf?: boolean) => any;
  emitToConversation: (conversation: any, event: string, payload: unknown) => void;
  authLimiter: any;
}) {
  const { io, onlineUsers, safeUserWithPresence, emitToConversation, authLimiter } = deps;
  const router = Router();

  const logSecurityEvent = async (userId: string, action: string, req: any) => {
    const entry = {
      action,
      ip: String(req.ip ?? req.socket?.remoteAddress ?? "").slice(0, 64),
      userAgent: String(req.headers?.["user-agent"] ?? "").slice(0, 200),
      createdAt: new Date(),
    };
    await UserModel.updateOne(
      { _id: userId },
      { $push: { securityLogs: { $each: [entry], $slice: -25 } } }
    ).catch(() => {});
  };

  // Register
  router.post("/auth/register", authLimiter, async (req, res, next) => {
    try {
      const data = z
        .object({
          username: z.string().trim().min(2).max(32),
          email: z.string().trim().email(),
          password: z.string().min(8).max(128),
        })
        .parse(req.body);
      const normalizedEmail = data.email.toLowerCase();
      const exists = await UserModel.findOne({
        $or: [{ email: normalizedEmail }, { username: data.username }],
      });
      if (exists) {
        return res
          .status(409)
          .json({ error: exists.email === normalizedEmail ? "Email already registered" : "Username already taken" });
      }

      const verifyToken = generateOpaqueToken(20);
      const user = await UserModel.create({
        username: data.username,
        email: normalizedEmail,
        passwordHash: await hashPassword(data.password),
        emailVerified: false,
        emailVerificationTokenHash: hashOpaqueToken(verifyToken),
        emailVerificationExpiresAt: new Date(Date.now() + 24 * 3600_000),
      });

      await createSessionAndCookie(req, res, String(user._id), user.tokenVersion);
      await logSecurityEvent(String(user._id), "account_registered", req);
      res.status(201).json({
        user: safeUserWithPresence(user, true),
        ...(config.NODE_ENV !== "production" ? { devVerificationToken: verifyToken } : {}),
      });
    } catch (e: any) {
      if (e?.code === 11000) return res.status(409).json({ error: "Email or username already registered" });
      next(e);
    }
  });

  // Login (supports 2FA challenge)
  router.post("/auth/login", authLimiter, async (req, res, next) => {
    try {
      const data = z.object({ email: z.string().trim().email(), password: z.string() }).parse(req.body);
      const user = await UserModel.findOne({ email: data.email.toLowerCase() });
      if (!user || !(await comparePassword(data.password, user.passwordHash))) {
        return res.status(401).json({ error: "Invalid email or password" });
      }
      if (user.twoFactorEnabled && user.twoFactorSecret) {
        return res.json({
          requiresTwoFactor: true,
          tempToken: signTempTwoFactorToken(String(user._id), user.tokenVersion),
        });
      }
      await createSessionAndCookie(req, res, String(user._id), user.tokenVersion);
      await logSecurityEvent(String(user._id), "login_success", req);
      res.json({ user: safeUserWithPresence(user, true) });
    } catch (e) {
      next(e);
    }
  });

  // 2FA Login completion
  router.post("/auth/2fa/login", authLimiter, async (req, res, next) => {
    try {
      const { tempToken, code } = z.object({ tempToken: z.string().min(10), code: z.string().min(6).max(16) }).parse(req.body);
      let decoded: { userId: string; tokenVersion: number };
      try {
        decoded = verifyTempTwoFactorToken(tempToken);
      } catch {
        return res.status(401).json({ error: "Two-factor challenge expired. Please sign in again." });
      }
      const user = await UserModel.findById(decoded.userId);
      if (!user || (user.tokenVersion ?? 0) !== decoded.tokenVersion || !user.twoFactorEnabled || !user.twoFactorSecret) {
        return res.status(401).json({ error: "Invalid two-factor challenge" });
      }

      const totpValid = verifyTotpCode(user.twoFactorSecret, code);
      let recoveryValid = false;
      if (!totpValid) {
        const hashed = hashOpaqueToken(code.trim().toUpperCase());
        const idx = (user.twoFactorRecoveryHashes ?? []).indexOf(hashed);
        if (idx !== -1) {
          recoveryValid = true;
          user.twoFactorRecoveryHashes.splice(idx, 1);
          await user.save();
        }
      }

      if (!totpValid && !recoveryValid) {
        return res.status(401).json({ error: "Invalid authentication code" });
      }

      await createSessionAndCookie(req, res, String(user._id), user.tokenVersion);
      await logSecurityEvent(String(user._id), recoveryValid ? "login_recovery_code" : "login_2fa_success", req);
      res.json({ user: safeUserWithPresence(user, true) });
    } catch (e) {
      next(e);
    }
  });

  // 2FA Setup / Enable / Disable
  router.post("/auth/2fa/setup", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const user = await UserModel.findById(req.userId);
      if (!user) return res.status(404).json({ error: "Account not found" });
      const secret = generateBase32Secret(20);
      user.twoFactorSecret = secret;
      await user.save();
      res.json({ secret, otpAuthUri: buildOtpAuthUri(user.username, secret) });
    } catch (e) {
      next(e);
    }
  });

  router.post("/auth/2fa/enable", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const { code } = z.object({ code: z.string().length(6) }).parse(req.body);
      const user = await UserModel.findById(req.userId);
      if (!user || !user.twoFactorSecret) {
        return res.status(400).json({ error: "Run 2FA setup first" });
      }
      if (!verifyTotpCode(user.twoFactorSecret, code)) {
        return res.status(400).json({ error: "Verification code did not match" });
      }
      const { codes, hashes } = generateRecoveryCodes(6);
      user.twoFactorEnabled = true;
      user.twoFactorRecoveryHashes = hashes;
      await user.save();
      await logSecurityEvent(String(user._id), "2fa_enabled", req);
      res.json({ user: safeUserWithPresence(user, true), recoveryCodes: codes });
    } catch (e) {
      next(e);
    }
  });

  router.post("/auth/2fa/disable", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const { password } = z.object({ password: z.string().min(1) }).parse(req.body);
      const user = await UserModel.findById(req.userId);
      if (!user || !(await comparePassword(password, user.passwordHash))) {
        return res.status(401).json({ error: "Password is incorrect" });
      }
      user.twoFactorEnabled = false;
      user.twoFactorSecret = undefined;
      user.twoFactorRecoveryHashes = [];
      await user.save();
      await logSecurityEvent(String(user._id), "2fa_disabled", req);
      res.json({ user: safeUserWithPresence(user, true) });
    } catch (e) {
      next(e);
    }
  });

  // Email verification
  router.post("/auth/verify-email", async (req, res, next) => {
    try {
      const { token } = z.object({ token: z.string().min(10).max(200) }).parse(req.body);
      const hash = hashOpaqueToken(token.trim());
      const user = await UserModel.findOneAndUpdate(
        {
          emailVerificationTokenHash: hash,
          emailVerificationExpiresAt: { $gt: new Date() },
        },
        {
          $set: { emailVerified: true },
          $unset: { emailVerificationTokenHash: 1, emailVerificationExpiresAt: 1 },
        },
        { new: true }
      );
      if (!user) return res.status(400).json({ error: "Verification link is invalid or expired" });
      await logSecurityEvent(String(user._id), "email_verified", req);
      res.json({ ok: true, user: safeUserWithPresence(user, true) });
    } catch (e) {
      next(e);
    }
  });

  router.post("/auth/resend-verification", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const verifyToken = generateOpaqueToken(20);
      await UserModel.updateOne(
        { _id: req.userId },
        {
          $set: {
            emailVerificationTokenHash: hashOpaqueToken(verifyToken),
            emailVerificationExpiresAt: new Date(Date.now() + 24 * 3600_000),
          },
        }
      );
      res.json({
        ok: true,
        ...(config.NODE_ENV !== "production" ? { devVerificationToken: verifyToken } : {}),
      });
    } catch (e) {
      next(e);
    }
  });

  // Forgot & Reset Password
  router.post("/auth/forgot-password", authLimiter, async (req, res, next) => {
    try {
      const { email } = z.object({ email: z.string().trim().email() }).parse(req.body);
      const user = await UserModel.findOne({ email: email.toLowerCase() });
      let devResetToken: string | undefined;
      if (user) {
        const raw = generateOpaqueToken(20);
        user.passwordResetTokenHash = hashOpaqueToken(raw);
        user.passwordResetExpiresAt = new Date(Date.now() + 15 * 60_000);
        await user.save();
        await logSecurityEvent(String(user._id), "password_reset_requested", req);
        if (config.NODE_ENV !== "production") devResetToken = raw;
      }
      res.json({
        ok: true,
        message: "If an account with that email exists, a reset token has been generated.",
        ...(devResetToken ? { devResetToken } : {}),
      });
    } catch (e) {
      next(e);
    }
  });

  router.post("/auth/reset-password", authLimiter, async (req, res, next) => {
    try {
      const { token, newPassword } = z
        .object({ token: z.string().min(10).max(200), newPassword: z.string().min(8).max(128) })
        .parse(req.body);
      const hash = hashOpaqueToken(token.trim());
      const user = await UserModel.findOne({
        passwordResetTokenHash: hash,
        passwordResetExpiresAt: { $gt: new Date() },
      });
      if (!user) return res.status(400).json({ error: "Reset token is invalid or expired" });

      user.passwordHash = await hashPassword(newPassword);
      user.tokenVersion = (user.tokenVersion ?? 0) + 1;
      user.passwordResetTokenHash = undefined;
      user.passwordResetExpiresAt = undefined;
      await user.save();

      await SessionModel.updateMany({ userId: user._id, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } });
      io.in(`user:${String(user._id)}`).disconnectSockets(true);
      await logSecurityEvent(String(user._id), "password_reset_completed", req);
      res.json({ ok: true });
    } catch (e) {
      next(e);
    }
  });

  // Logout & Logout-all
  router.post("/auth/logout", async (req: AuthedRequest, res) => {
    const token = req.cookies?.rizchat_token;
    if (token) {
      const { verifySessionToken } = await import("../auth.js");
      const verified = await verifySessionToken(token);
      if (verified) {
        if (verified.sessionId) {
          await SessionModel.updateOne({ _id: verified.sessionId }, { $set: { revokedAt: new Date() } }).catch(() => {});
        }
        const socketIds = onlineUsers.get(verified.userId);
        if (socketIds) {
          for (const sid of socketIds) {
            const s = io.sockets.sockets.get(sid);
            if (s && s.data.token === token) s.disconnect(true);
          }
        }
      }
    }
    res.clearCookie("rizchat_token", { path: "/" });
    res.json({ ok: true });
  });

  router.post("/auth/logout-all", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      await UserModel.updateOne({ _id: req.userId }, { $inc: { tokenVersion: 1 } });
      await SessionModel.updateMany({ userId: req.userId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } });
      io.in(`user:${req.userId}`).disconnectSockets(true);
      await logSecurityEvent(req.userId!, "logout_all_devices", req);
      res.clearCookie("rizchat_token", { path: "/" });
      res.json({ ok: true });
    } catch (e) {
      next(e);
    }
  });

  // Active sessions & revocation
  router.get("/auth/sessions", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const rows = await SessionModel.find({
        userId: req.userId,
        revokedAt: { $exists: false },
        expiresAt: { $gt: new Date() },
      })
        .sort({ lastActiveAt: -1 })
        .limit(20)
        .lean();
      res.json({
        sessions: rows.map((s) => ({
          id: String(s._id),
          userAgent: s.userAgent,
          ip: s.ip,
          lastActiveAt: s.lastActiveAt instanceof Date ? s.lastActiveAt.toISOString() : s.lastActiveAt,
          createdAt: s.createdAt instanceof Date ? s.createdAt.toISOString() : s.createdAt,
          current: String(s._id) === req.sessionId,
        })),
      });
    } catch (e) {
      next(e);
    }
  });

  router.delete("/auth/sessions/:id", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const sid = parseObjectId(req.params.id);
      const updated = await SessionModel.findOneAndUpdate(
        { _id: sid, userId: req.userId, revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date() } },
        { new: true }
      );
      if (!updated) return res.status(404).json({ error: "Session not found" });

      const userSockets = onlineUsers.get(req.userId!);
      if (userSockets) {
        for (const sockId of userSockets) {
          const s = io.sockets.sockets.get(sockId);
          if (s && s.data.sessionId === sid) s.disconnect(true);
        }
      }
      if (sid === req.sessionId) {
        res.clearCookie("rizchat_token", { path: "/" });
      }
      await logSecurityEvent(req.userId!, "session_revoked", req);
      res.json({ ok: true, id: sid });
    } catch (e) {
      next(e);
    }
  });

  // Security logs
  router.get("/auth/security-logs", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const user = await UserModel.findById(req.userId).select("securityLogs").lean();
      const logs = [...(user?.securityLogs ?? [])]
        .reverse()
        .map((l: any) => ({
          action: l.action,
          ip: l.ip,
          userAgent: l.userAgent,
          createdAt: l.createdAt instanceof Date ? l.createdAt.toISOString() : l.createdAt,
        }));
      res.json({ logs });
    } catch (e) {
      next(e);
    }
  });

  // App Lock PIN
  router.post("/auth/pin", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const data = z
        .object({
          pin: z.string().regex(/^\d{4,8}$/, "PIN must be 4-8 digits").nullable(),
          autoLockMinutes: z.number().int().min(0).max(120).optional(),
        })
        .parse(req.body);
      const user = await UserModel.findById(req.userId);
      if (!user) return res.status(404).json({ error: "Account not found" });

      if (data.pin === null) {
        user.appLockPinHash = undefined;
        user.autoLockMinutes = 0;
        await logSecurityEvent(req.userId!, "app_lock_disabled", req);
      } else {
        user.appLockPinHash = await hashPassword(data.pin);
        if (data.autoLockMinutes !== undefined) user.autoLockMinutes = data.autoLockMinutes;
        await logSecurityEvent(req.userId!, "app_lock_enabled", req);
      }
      await user.save();
      res.json({ user: safeUserWithPresence(user, true) });
    } catch (e) {
      next(e);
    }
  });

  router.post("/auth/pin/verify", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const { pin } = z.object({ pin: z.string().min(4).max(8) }).parse(req.body);
      const user = await UserModel.findById(req.userId).select("appLockPinHash").lean();
      if (!user?.appLockPinHash) return res.status(400).json({ error: "App Lock is not enabled" });
      const ok = await comparePassword(pin, user.appLockPinHash);
      if (!ok) return res.status(401).json({ error: "Incorrect PIN" });
      res.json({ unlocked: true });
    } catch (e) {
      next(e);
    }
  });

  // Profile & Privacy
  router.get("/auth/me", requireAuth, async (req: AuthedRequest, res) => {
    const user = await UserModel.findById(req.userId);
    if (!user) return res.status(401).json({ error: "Authentication required" });
    res.json({ user: safeUserWithPresence(user, true) });
  });

  router.patch("/auth/me", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const data = z
        .object({
          username: z.string().trim().min(2).max(32).optional(),
          avatar: safeHttpUrlSchema.nullable().optional(),
        })
        .refine((value) => value.username !== undefined || value.avatar !== undefined, "No profile changes supplied")
        .parse(req.body);

      const update: Record<string, unknown> = {};
      const unset: Record<string, 1> = {};
      if (data.username !== undefined) update.username = data.username;
      if (data.avatar === null) unset.avatar = 1;
      else if (data.avatar !== undefined) update.avatar = data.avatar;

      const mongoUpdate: Record<string, unknown> = {};
      if (Object.keys(update).length) mongoUpdate.$set = update;
      if (Object.keys(unset).length) mongoUpdate.$unset = unset;

      const user = await UserModel.findByIdAndUpdate(req.userId, mongoUpdate, { new: true, runValidators: true });
      if (!user) return res.status(404).json({ error: "Account not found" });
      res.json({ user: safeUserWithPresence(user, true) });
    } catch (e: any) {
      if (e?.code === 11000) return res.status(409).json({ error: "Username already taken" });
      next(e);
    }
  });

  router.patch("/auth/privacy", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const data = z
        .object({
          profilePhotoVisibility: z.enum(["everyone", "nobody"]).optional(),
          onlineStatusVisibility: z.enum(["everyone", "nobody"]).optional(),
          readReceipts: z.boolean().optional(),
          allowDirectMessages: z.enum(["everyone", "shared_groups"]).optional(),
          allowGroupAdds: z.enum(["everyone", "contacts_or_dm"]).optional(),
          notificationPreviews: z.boolean().optional(),
        })
        .parse(req.body);

      const setFields: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(data)) {
        if (v !== undefined) setFields[`privacy.${k}`] = v;
      }
      const user = await UserModel.findByIdAndUpdate(req.userId, { $set: setFields }, { new: true });
      if (!user) return res.status(404).json({ error: "Account not found" });

      if (data.onlineStatusVisibility !== undefined) {
        const isOnline = (onlineUsers.get(req.userId!)?.size ?? 0) > 0;
        io.emit("presence:update", {
          userId: req.userId,
          online: data.onlineStatusVisibility === "nobody" ? false : isOnline,
        });
      }

      res.json({ user: safeUserWithPresence(user, true) });
    } catch (e) {
      next(e);
    }
  });

  router.post("/auth/password", authLimiter, requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const data = z
        .object({ currentPassword: z.string(), newPassword: z.string().min(8).max(128) })
        .parse(req.body);
      const user = await UserModel.findById(req.userId);
      if (!user || !(await comparePassword(data.currentPassword, user.passwordHash))) {
        return res.status(401).json({ error: "Current password is incorrect" });
      }
      user.passwordHash = await hashPassword(data.newPassword);
      user.tokenVersion = (user.tokenVersion ?? 0) + 1;
      await user.save();

      await SessionModel.updateMany({ userId: user._id, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } });
      await createSessionAndCookie(req, res, String(user._id), user.tokenVersion);
      await logSecurityEvent(String(user._id), "password_changed", req);
      res.json({ user: safeUserWithPresence(user, true) });
    } catch (e) {
      next(e);
    }
  });

  router.delete("/auth/me", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const data = z.object({ password: z.string() }).parse(req.body);
      const user = await UserModel.findById(req.userId);
      if (!user || !(await comparePassword(data.password, user.passwordHash))) {
        return res.status(401).json({ error: "Password is incorrect" });
      }

      const directChats = await ConversationModel.find({
        participants: req.userId,
        type: { $ne: "group" },
      })
        .select("_id")
        .lean();
      const directIds = directChats.map((c) => c._id);
      if (directIds.length) {
        const atts = await AttachmentModel.find({ conversationId: { $in: directIds } }).lean();
        for (const att of atts) await deleteStoredFile(att.storageName);
        await AttachmentModel.deleteMany({ conversationId: { $in: directIds } });
        await MessageModel.deleteMany({ conversationId: { $in: directIds } });
        await ConversationModel.deleteMany({ _id: { $in: directIds } });
      }

      const groups = await ConversationModel.find({ participants: req.userId, type: "group" });
      for (const g of groups) {
        g.participants = g.participants.filter((p) => String(p) !== req.userId);
        if (g.participants.length === 0) {
          const atts = await AttachmentModel.find({ conversationId: g._id }).lean();
          for (const att of atts) await deleteStoredFile(att.storageName);
          await AttachmentModel.deleteMany({ conversationId: g._id });
          await MessageModel.deleteMany({ conversationId: g._id });
          await ConversationModel.deleteOne({ _id: g._id });
        } else {
          if (String(g.creatorId) === req.userId) g.creatorId = g.participants[0];
          await g.save();
          emitToConversation(g, "conversation:updated", { conversationId: String(g._id) });
        }
      }

      await SessionModel.deleteMany({ userId: req.userId });
      await UserModel.deleteOne({ _id: req.userId });
      io.in(`user:${req.userId}`).disconnectSockets(true);
      res.clearCookie("rizchat_token", { path: "/" });
      res.status(204).send();
    } catch (e) {
      next(e);
    }
  });

  // Blocking & Reporting
  router.get("/users/blocked", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const me = await UserModel.findById(req.userId)
        .populate("blockedUsers", "username avatar privacy")
        .lean();
      const list = ((me?.blockedUsers ?? []) as any[]).map((u) => safeUserWithPresence(u));
      res.json({ blockedUsers: list });
    } catch (e) {
      next(e);
    }
  });

  router.post("/users/:id/block", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const targetId = parseObjectId(req.params.id);
      if (targetId === req.userId) return res.status(400).json({ error: "Cannot block yourself" });
      if (!(await UserModel.exists({ _id: targetId }))) {
        return res.status(404).json({ error: "User not found" });
      }
      await UserModel.updateOne(
        { _id: req.userId },
        { $addToSet: { blockedUsers: new mongoose.Types.ObjectId(targetId) } }
      );
      res.json({ ok: true, blockedUserId: targetId });
    } catch (e) {
      next(e);
    }
  });

  router.delete("/users/:id/block", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const targetId = parseObjectId(req.params.id);
      await UserModel.updateOne(
        { _id: req.userId },
        { $pull: { blockedUsers: new mongoose.Types.ObjectId(targetId) } }
      );
      res.json({ ok: true, unblockedUserId: targetId });
    } catch (e) {
      next(e);
    }
  });

  router.post("/reports", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const data = z
        .object({
          targetUserId: idSchema.optional(),
          conversationId: idSchema.optional(),
          messageId: idSchema.optional(),
          reason: z.string().trim().min(2).max(120),
          details: z.string().trim().max(1000).optional(),
        })
        .refine((v) => v.targetUserId || v.conversationId || v.messageId, "Report target is required")
        .parse(req.body);

      if (data.conversationId) {
        const c = await ConversationModel.findById(data.conversationId).lean();
        if (!c || !c.participants.some((p) => String(p) === req.userId)) {
          return res.status(403).json({ error: "Not a conversation member" });
        }
      }

      const report = await ReportModel.create({
        reporterId: req.userId,
        ...(data.targetUserId ? { targetUserId: data.targetUserId } : {}),
        ...(data.conversationId ? { conversationId: data.conversationId } : {}),
        ...(data.messageId ? { messageId: data.messageId } : {}),
        reason: data.reason,
        ...(data.details ? { details: data.details } : {}),
      });
      res.status(201).json({ ok: true, reportId: String(report._id) });
    } catch (e) {
      next(e);
    }
  });

  return router;
}
