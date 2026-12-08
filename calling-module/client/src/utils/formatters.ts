import type { CallStatus, CallType } from "@rizchat-calling/shared";

export function formatCallDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatCallTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function initialOf(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || "?";
}

export function mapMediaError(error: unknown, callType: CallType): string {
  const err = error as { name?: string; message?: string };
  const name = err?.name ?? "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return callType === "VIDEO"
      ? "Camera or microphone permission was denied. Please allow access in browser settings."
      : "Microphone permission was denied. Please allow microphone access in browser settings.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return callType === "VIDEO"
      ? "No camera or microphone was detected on this device."
      : "No microphone device was detected on this device.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Your microphone or camera is already in use by another application.";
  }
  if (name === "OverconstrainedError") {
    return "The selected media device does not match required constraints.";
  }
  return err?.message || "Unable to access audio/video hardware.";
}

export function isMobileBrowser(userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent): boolean {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent);
}

export function getScreenShareUnavailableReason(
  mediaDevices: { getDisplayMedia?: unknown } | null | undefined,
  mobile = isMobileBrowser()
): string | null {
  if (mobile) {
    return "Screen sharing isn't available in mobile browsers. Use a desktop browser to share your screen.";
  }
  if (typeof mediaDevices?.getDisplayMedia !== "function") {
    return "Screen sharing isn't supported by this browser. Use a current desktop browser.";
  }
  return null;
}

export function mapScreenShareError(error: unknown): string {
  const err = error as { name?: string; message?: string };
  switch (err?.name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "Screen sharing was denied or cancelled. Choose a screen or window and allow sharing to continue.";
    case "NotFoundError":
      return "No screen or window is available to share.";
    case "NotReadableError":
      return "The selected screen could not be shared. Close other capture tools and try again.";
    case "SecurityError":
      return "Screen sharing requires a secure page (HTTPS or localhost).";
    case "TypeError":
      return "Screen sharing isn't available in this browser or page context.";
    default:
      return err?.message || "Unable to start screen sharing. Check browser permissions and try again.";
  }
}

export function describeTerminalStatus(status: CallStatus, duration: number): string {
  switch (status) {
    case "ENDED":
      return duration > 0 ? `Call ended · ${formatCallDuration(duration)}` : "Call ended";
    case "REJECTED":
      return "Call declined";
    case "BUSY":
      return "Recipient is busy on another call";
    case "MISSED":
      return "No answer · Missed call";
    case "CANCELLED":
      return "Call cancelled";
    case "FAILED":
      return "Call connection lost";
    default:
      return status;
  }
}

export function extractApiError(err: unknown): string {
  const e = err as { response?: { data?: { error?: string } }; message?: string };
  return e?.response?.data?.error ?? e?.message ?? "Request failed";
}
