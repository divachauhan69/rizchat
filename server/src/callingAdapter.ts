import type { Request } from "express";
import type { CallParticipantProfile } from "@rizchat-calling/shared";
import type { CallingAuthAdapter } from "@rizchat-calling/server/integration";
import { verifySessionToken } from "./auth.js";
import { UserModel } from "./models.js";
import { ConversationModel } from "./models.js";

function cookieValue(header: string | undefined, name: string): string | undefined {
  const prefix = `${name}=`;
  const cookie = header?.split(";").map((value) => value.trim()).find((value) => value.startsWith(prefix));
  return cookie?.slice(prefix.length);
}

async function getParticipantProfile(userId: string): Promise<CallParticipantProfile | null> {
  const user = await UserModel.findById(userId).select("username avatar").lean();
  if (!user) return null;
  return {
    id: String(user._id),
    displayName: user.username,
    avatarUrl: user.avatar ?? null,
  };
}

export const cipherChatCallingAuthAdapter: CallingAuthAdapter = {
  async verifyRequest(req: Request) {
    const token =
      req.cookies?.rizchat_token ??
      req.headers.authorization?.replace(/^Bearer\s+/i, "");
    if (!token) return null;
    const verified = await verifySessionToken(token);
    return verified ? getParticipantProfile(verified.userId) : null;
  },

  async verifySocketHandshake({ token, cookieHeader }) {
    const resolved = token || cookieValue(cookieHeader, "rizchat_token");
    if (!resolved) return null;
    const verified = await verifySessionToken(resolved);
    return verified ? getParticipantProfile(verified.userId) : null;
  },

  getParticipantProfile,
  async getGroupConversationParticipants(conversationId) {
    const conversation = await ConversationModel.findById(conversationId)
      .select("type participants")
      .populate("participants", "username avatar")
      .lean();
    if (!conversation || conversation.type !== "group") return null;
    return (conversation.participants as any[]).map((participant) => ({
      id: String(participant._id),
      displayName: participant.username,
      avatarUrl: participant.avatar ?? null,
    }));
  },
};
