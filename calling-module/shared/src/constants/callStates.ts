export const CALL_STATES = [
  "IDLE",
  "INITIATING",
  "RINGING",
  "INCOMING",
  "ACCEPTING",
  "CONNECTING",
  "CONNECTED",
  "RECONNECTING",
  "REJECTED",
  "BUSY",
  "MISSED",
  "CANCELLED",
  "ENDED",
  "FAILED",
] as const;

export type CallStatus = (typeof CALL_STATES)[number];

export const TERMINAL_CALL_STATES: ReadonlySet<CallStatus> = new Set([
  "REJECTED",
  "BUSY",
  "MISSED",
  "CANCELLED",
  "ENDED",
  "FAILED",
]);

export const ACTIVE_CALL_STATES: ReadonlySet<CallStatus> = new Set([
  "INITIATING",
  "RINGING",
  "INCOMING",
  "ACCEPTING",
  "CONNECTING",
  "CONNECTED",
  "RECONNECTING",
]);

export const ALLOWED_CALL_TRANSITIONS: Record<CallStatus, readonly CallStatus[]> = {
  IDLE: ["INITIATING", "INCOMING"],
  INITIATING: ["RINGING", "BUSY", "FAILED", "CANCELLED"],
  RINGING: ["ACCEPTING", "CONNECTING", "REJECTED", "MISSED", "CANCELLED", "FAILED", "ENDED"],
  INCOMING: ["ACCEPTING", "CONNECTING", "REJECTED", "MISSED", "CANCELLED", "FAILED"],
  ACCEPTING: ["CONNECTING", "FAILED", "ENDED", "CANCELLED"],
  CONNECTING: ["CONNECTED", "RECONNECTING", "FAILED", "ENDED"],
  CONNECTED: ["RECONNECTING", "ENDED", "FAILED"],
  RECONNECTING: ["CONNECTED", "FAILED", "ENDED"],
  REJECTED: [],
  BUSY: [],
  MISSED: [],
  CANCELLED: [],
  ENDED: [],
  FAILED: [],
};

export function isTerminalCallState(status: CallStatus): boolean {
  return TERMINAL_CALL_STATES.has(status);
}

export function isActiveCallState(status: CallStatus): boolean {
  return ACTIVE_CALL_STATES.has(status);
}

export function canTransitionCallState(from: CallStatus, to: CallStatus): boolean {
  if (from === to) return true;
  return ALLOWED_CALL_TRANSITIONS[from]?.includes(to) ?? false;
}

export const CALL_DEFAULT_RING_TIMEOUT_MS = 35_000;
export const CALL_DEFAULT_RECONNECT_GRACE_MS = 15_000;
