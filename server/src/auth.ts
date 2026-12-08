import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";
import { config } from "./config.js";
import { SessionModel, UserModel } from "./models.js";

export const hashPassword = (value: string) => bcrypt.hash(value, 12);
export const comparePassword = (value: string, hash: string) => bcrypt.compare(value, hash);

const tokenFor = (id: string, tokenVersion = 0, sessionId?: string) =>
  jwt.sign({ sub: id, v: tokenVersion, ...(sessionId ? { sid: sessionId } : {}) }, config.JWT_SECRET, {
    expiresIn: "7d",
  });

export const setAuthCookie = (res: Response, id: string, tokenVersion = 0, sessionId?: string) =>
  res.cookie("rizchat_token", tokenFor(id, tokenVersion, sessionId), {
    httpOnly: true,
    sameSite: config.NODE_ENV === "production" ? "none" : "lax",
    secure: config.NODE_ENV === "production",
    maxAge: 7 * 86400000,
    path: "/",
  });

export const signTempTwoFactorToken = (userId: string, tokenVersion = 0) =>
  jwt.sign({ sub: userId, v: tokenVersion, purpose: "2fa" }, config.JWT_SECRET, { expiresIn: "5m" });

export const verifyTempTwoFactorToken = (token: string) => {
  const payload = jwt.verify(token, config.JWT_SECRET) as jwt.JwtPayload;
  if (!payload.sub || payload.purpose !== "2fa") throw new Error("Invalid 2FA token");
  return { userId: String(payload.sub), tokenVersion: Number(payload.v ?? 0) };
};

export type AuthedRequest = Request & { userId?: string; sessionId?: string };

export async function verifySessionToken(token: string): Promise<{ userId: string; sessionId?: string } | null> {
  try {
    const payload = jwt.verify(token, config.JWT_SECRET) as jwt.JwtPayload;
    if (!payload.sub || payload.purpose === "2fa") return null;
    const user = await UserModel.findById(payload.sub).select("tokenVersion").lean();
    if (!user || (user.tokenVersion ?? 0) !== Number(payload.v ?? 0)) return null;

    const sid = payload.sid ? String(payload.sid) : undefined;
    if (sid) {
      const session = await SessionModel.findById(sid).select("userId revokedAt expiresAt lastActiveAt").lean();
      if (!session || String(session.userId) !== payload.sub || session.revokedAt || session.expiresAt <= new Date()) {
        return null;
      }
      if (Date.now() - new Date(session.lastActiveAt).getTime() > 60_000) {
        void SessionModel.updateOne({ _id: sid }, { $set: { lastActiveAt: new Date() } }).catch(() => {});
      }
    }
    return { userId: String(payload.sub), sessionId: sid };
  } catch {
    return null;
  }
}

export async function createSessionAndCookie(
  req: Request,
  res: Response,
  userId: string,
  tokenVersion = 0
): Promise<string> {
  const session = await SessionModel.create({
    userId,
    tokenVersion,
    userAgent: String(req.headers["user-agent"] ?? "Browser session").slice(0, 256),
    ip: String(req.ip ?? req.socket?.remoteAddress ?? "").slice(0, 64),
    lastActiveAt: new Date(),
    expiresAt: new Date(Date.now() + 7 * 86400000),
  });
  const sid = String(session._id);
  setAuthCookie(res, userId, tokenVersion, sid);
  return sid;
}

export const requireAuth = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  const token = req.cookies?.rizchat_token;
  if (!token) return res.status(401).json({ error: "Authentication required" });
  const verified = await verifySessionToken(token);
  if (!verified) return res.status(401).json({ error: "Authentication required" });
  req.userId = verified.userId;
  req.sessionId = verified.sessionId;
  next();
};

export const publicUser = (u: any, includeSelf = false) => {
  const hideAvatar = !includeSelf && u?.privacy?.profilePhotoVisibility === "nobody";
  return {
    id: String(u._id),
    username: u.username,
    ...(includeSelf ? { email: u.email } : {}),
    avatar: hideAvatar ? undefined : u.avatar,
    ...(includeSelf
      ? {
          emailVerified: Boolean(u.emailVerified),
          twoFactorEnabled: Boolean(u.twoFactorEnabled),
          appLockEnabled: Boolean(u.appLockPinHash),
          autoLockMinutes: Number(u.autoLockMinutes ?? 0),
          privacy: {
            profilePhotoVisibility: u.privacy?.profilePhotoVisibility ?? "everyone",
            onlineStatusVisibility: u.privacy?.onlineStatusVisibility ?? "everyone",
            readReceipts: u.privacy?.readReceipts ?? true,
            allowDirectMessages: u.privacy?.allowDirectMessages ?? "everyone",
            allowGroupAdds: u.privacy?.allowGroupAdds ?? "everyone",
            notificationPreviews: u.privacy?.notificationPreviews ?? true,
          },
        }
      : {}),
  };
};

export const userById = (id: string) => UserModel.findById(id);
