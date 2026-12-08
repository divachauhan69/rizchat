import type { Request } from "express";
import type { CallParticipantProfile } from "@rizchat-calling/shared";

/**
 * Decouples Calling routes & Socket.IO signalling from any specific user DB or auth provider.
 * Standalone mode uses StandaloneAuthAdapter; CipherChat can pass a host adapter.
 */
export interface CallingAuthAdapter {
  verifyRequest: (req: Request) => Promise<CallParticipantProfile | null>;
  verifySocketHandshake: (params: {
    token?: string;
    cookieHeader?: string;
  }) => Promise<CallParticipantProfile | null>;
  getParticipantProfile: (userId: string) => Promise<CallParticipantProfile | null>;
  getGroupConversationParticipants?: (
    conversationId: string
  ) => Promise<CallParticipantProfile[] | null>;
}

export type AuthedCallRequest = Request & {
  callingUser?: CallParticipantProfile;
};
