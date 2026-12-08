import rateLimit from "express-rate-limit";
import { env } from "../config/env.js";

export const authHttpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === "production" ? 40 : 400,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many authentication requests, try again shortly" },
});

export const callsHttpLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.NODE_ENV === "production" ? 90 : 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Rate limit exceeded on calling API" },
});

/**
 * In-memory per-user sliding window limiter for Socket.IO call:initiate events.
 */
export class SocketRateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number
  ) {}

  allow(userId: string): boolean {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const recent = (this.hits.get(userId) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= this.maxRequests) {
      this.hits.set(userId, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(userId, recent);
    return true;
  }
}
