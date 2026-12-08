import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { DemoUserModel } from "../models/User.js";
import {
  clearStandaloneAuthCookie,
  compareDemoPassword,
  hashDemoPassword,
  setStandaloneAuthCookie,
  toParticipantProfile,
} from "../services/standaloneAuthAdapter.js";
import type { AuthedCallRequest } from "../types/auth.js";

export function createAuthController() {
  return {
    register: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const data = z
          .object({
            username: z.string().trim().min(2).max(32).regex(/^[a-zA-Z0-9_.-]+$/),
            email: z.string().trim().email(),
            displayName: z.string().trim().min(1).max(60).optional(),
            password: z.string().min(8).max(128),
            avatarUrl: z.string().url().max(500).optional(),
          })
          .parse(req.body);

        const normalizedEmail = data.email.toLowerCase();
        const exists = await DemoUserModel.findOne({
          $or: [{ email: normalizedEmail }, { username: data.username }],
        }).lean();
        if (exists) {
          return res.status(409).json({
            error: exists.email === normalizedEmail ? "Email already registered" : "Username already taken",
          });
        }

        const created = await DemoUserModel.create({
          username: data.username,
          email: normalizedEmail,
          displayName: data.displayName ?? data.username,
          avatarUrl: data.avatarUrl,
          passwordHash: await hashDemoPassword(data.password),
        });

        const token = setStandaloneAuthCookie(res, String(created._id));
        res.status(201).json({
          user: toParticipantProfile(created),
          token,
        });
      } catch (err) {
        next(err);
      }
    },

    login: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const data = z
          .object({
            email: z.string().trim().email(),
            password: z.string().min(1),
          })
          .parse(req.body);

        const user = await DemoUserModel.findOne({ email: data.email.toLowerCase() });
        if (!user || !(await compareDemoPassword(data.password, user.passwordHash))) {
          return res.status(401).json({ error: "Invalid email or password" });
        }

        const token = setStandaloneAuthCookie(res, String(user._id));
        res.json({
          user: toParticipantProfile(user),
          token,
        });
      } catch (err) {
        next(err);
      }
    },

    logout: (_req: Request, res: Response) => {
      clearStandaloneAuthCookie(res);
      res.json({ ok: true });
    },

    me: (req: AuthedCallRequest, res: Response) => {
      res.json({ user: req.callingUser });
    },

    listUsers: async (req: AuthedCallRequest, res: Response, next: NextFunction) => {
      try {
        const q = String(req.query.query ?? "").trim();
        const filter: Record<string, unknown> = {
          _id: { $ne: req.callingUser!.id },
        };
        if (q) {
          const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          filter.$or = [
            { displayName: new RegExp(safe, "i") },
            { username: new RegExp(safe, "i") },
          ];
        }
        const docs = await DemoUserModel.find(filter).select("displayName avatarUrl").limit(30).lean();
        res.json({ users: docs.map(toParticipantProfile) });
      } catch (err) {
        next(err);
      }
    },
  };
}
