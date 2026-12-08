import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { Request, Response } from "express";
import type { CallParticipantProfile } from "@rizchat-calling/shared";
import { env } from "../config/env.js";
import { DemoUserModel } from "../models/User.js";
import type { CallingAuthAdapter } from "../types/auth.js";

export const CALLING_COOKIE_NAME = "calling_token";

export const hashDemoPassword = (pw: string) => bcrypt.hash(pw, 10);
export const compareDemoPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);

export function signStandaloneToken(userId: string): string {
  return jwt.sign({ sub: userId }, env.JWT_SECRET, { expiresIn: "7d" });
}

export function setStandaloneAuthCookie(res: Response, userId: string): string {
  const token = signStandaloneToken(userId);
  res.cookie(CALLING_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    maxAge: 7 * 86_400_000,
    path: "/",
  });
  return token;
}

export function clearStandaloneAuthCookie(res: Response): void {
  res.clearCookie(CALLING_COOKIE_NAME, { path: "/" });
}

export function parseCookieValue(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${name}=`)) {
      return decodeURIComponent(trimmed.slice(name.length + 1));
    }
  }
  return undefined;
}

export function extractTokenFromRequest(req: Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    return authHeader.slice(7).trim();
  }
  const cookieToken = req.cookies?.[CALLING_COOKIE_NAME] as string | undefined;
  if (cookieToken) return cookieToken;
  return parseCookieValue(req.headers.cookie, CALLING_COOKIE_NAME);
}

export function toParticipantProfile(u: {
  _id: unknown;
  displayName: string;
  avatarUrl?: string;
}): CallParticipantProfile {
  return {
    id: String(u._id),
    displayName: u.displayName,
    avatarUrl: u.avatarUrl ?? null,
  };
}

export function createStandaloneAuthAdapter(): CallingAuthAdapter {
  const verifyJwtAndFetch = async (token: string): Promise<CallParticipantProfile | null> => {
    try {
      const payload = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload;
      if (!payload.sub) return null;
      const user = await DemoUserModel.findById(payload.sub)
        .select("displayName avatarUrl")
        .lean();
      if (!user) return null;
      return toParticipantProfile(user);
    } catch {
      return null;
    }
  };

  return {
    verifyRequest: async (req) => {
      const token = extractTokenFromRequest(req);
      if (!token) return null;
      return verifyJwtAndFetch(token);
    },
    verifySocketHandshake: async ({ token, cookieHeader }) => {
      const resolved =
        token ||
        parseCookieValue(cookieHeader, CALLING_COOKIE_NAME);
      if (!resolved) return null;
      return verifyJwtAndFetch(resolved);
    },
    getParticipantProfile: async (userId) => {
      try {
        const user = await DemoUserModel.findById(userId).select("displayName avatarUrl").lean();
        if (!user) return null;
        return toParticipantProfile(user);
      } catch {
        return null;
      }
    },
  };
}

export async function ensureDemoAccountsSeeded(): Promise<void> {
  const demos = [
    {
      username: "alice",
      email: "alice@calling.test",
      displayName: "Alice Vance",
      password: "DemoPass123!",
    },
    {
      username: "bob",
      email: "bob@calling.test",
      displayName: "Bob Mercer",
      password: "DemoPass123!",
    },
    {
      username: "charlie",
      email: "charlie@calling.test",
      displayName: "Charlie Kim",
      password: "DemoPass123!",
    },
  ];

  for (const d of demos) {
    const exists = await DemoUserModel.exists({ email: d.email });
    if (!exists) {
      await DemoUserModel.create({
        username: d.username,
        email: d.email,
        displayName: d.displayName,
        passwordHash: await hashDemoPassword(d.password),
      }).catch(() => {});
    }
  }
}
