import type { CallStatus } from "../constants/callStates.js";

export type CallType = "AUDIO" | "VIDEO";

export type CallEndReason =
  | "completed"
  | "rejected"
  | "busy"
  | "missed"
  | "timeout"
  | "cancelled"
  | "disconnect"
  | "error";

export type ConnectionQuality = "unknown" | "excellent" | "good" | "poor" | "disconnected";

/**
 * Host-agnostic user identity adapter interface.
 * CipherChat (or any host app) maps its own user schema to this minimal contract.
 */
export interface CallParticipantProfile {
  id: string;
  displayName: string;
  avatarUrl?: string | null;
  online?: boolean;
}

export interface CallParticipantMediaState {
  id: string;
  micMuted: boolean;
  cameraEnabled: boolean;
  screenSharing?: boolean;
}

export interface CallMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string;
}

export type CallReaction = "👍" | "❤️" | "😂" | "🎉" | "👏";

export interface CallRecord {
  callId: string;
  callerId: string;
  receiverId: string;
  participants?: CallParticipantProfile[];
  participantMediaStates?: CallParticipantMediaState[];
  raisedHands?: string[];
  participantHistory?: CallParticipantProfile[];
  pendingParticipants?: CallParticipantProfile[];
  messages?: CallMessage[];
  callType: CallType;
  status: CallStatus;
  startedAt: string;
  acceptedAt?: string;
  endedAt?: string;
  duration: number;
  endedBy?: string;
  endReason?: CallEndReason;
  heldBy?: string;
  caller?: CallParticipantProfile;
  receiver?: CallParticipantProfile;
  createdAt: string;
  updatedAt: string;
}

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface IceConfigResponse {
  iceServers: IceServerConfig[];
  iceTransportPolicy: "all" | "relay";
  ttlSeconds: number;
}

export interface PaginatedCallHistoryResponse {
  calls: CallRecord[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

/**
 * Host authentication & transport adapter contract for mounting into CipherChat.
 */
export interface CallAuthAdapter {
  /** Authenticated user profile from the host application */
  user: CallParticipantProfile;
  /** Optional JWT or host-issued bearer token sent to Calling API & Socket handshake */
  token?: string;
  /** Optional async header factory if host uses custom auth headers or refreshing tokens */
  getAuthHeaders?: () => Record<string, string> | Promise<Record<string, string>>;
  /** Calling API base URL (e.g., https://api.example.com/api) */
  apiBaseUrl: string;
  /** Socket.IO server URL */
  socketUrl: string;
  /** Socket.IO namespace (defaults to "/"; host apps may mount under "/calling") */
  socketNamespace?: string;
  /** Send cookies with cross-origin requests/socket handshake if host uses httpOnly cookies */
  withCredentials?: boolean;
  /** Optional externally managed Socket.IO client instance */
  externalSocket?: unknown;
  /** Callback when authentication fails */
  onAuthError?: (error: Error) => void;
}
