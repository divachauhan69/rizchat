import crypto from "node:crypto";
import type { IceConfigResponse, IceServerConfig } from "@rizchat-calling/shared";
import { env } from "../config/env.js";

/**
 * Generates sanitized ICE server configuration for authenticated WebRTC clients.
 * Supports:
 * 1) Public/self-hosted STUN servers (STUN_URLS)
 * 2) Coturn REST API time-limited HMAC-SHA1 credentials (TURN_SHARED_SECRET)
 * 3) Static configured TURN credentials (TURN_USERNAME + TURN_CREDENTIAL)
 * Secrets never leave the backend unless converted into temporary TURN credentials.
 */
export function buildIceConfigForUser(userId: string): IceConfigResponse {
  const iceServers: IceServerConfig[] = [];

  const stunUrls = env.STUN_URLS.split(",")
    .map((u) => u.trim())
    .filter(Boolean);
  if (stunUrls.length > 0) {
    iceServers.push({ urls: stunUrls });
  }

  const turnUrls = env.TURN_URLS.split(",")
    .map((u) => u.trim())
    .filter(Boolean);

  if (turnUrls.length > 0) {
    if (env.TURN_SHARED_SECRET) {
      const expiry = Math.floor(Date.now() / 1000) + env.TURN_TTL_SECONDS;
      const tempUsername = `${expiry}:${userId}`;
      const tempCredential = crypto
        .createHmac("sha1", env.TURN_SHARED_SECRET)
        .update(tempUsername)
        .digest("base64");
      iceServers.push({
        urls: turnUrls,
        username: tempUsername,
        credential: tempCredential,
      });
    } else if (env.TURN_USERNAME && env.TURN_CREDENTIAL) {
      iceServers.push({
        urls: turnUrls,
        username: env.TURN_USERNAME,
        credential: env.TURN_CREDENTIAL,
      });
    } else {
      iceServers.push({ urls: turnUrls });
    }
  }

  return {
    iceServers,
    iceTransportPolicy: "all",
    ttlSeconds: env.TURN_TTL_SECONDS,
  };
}
