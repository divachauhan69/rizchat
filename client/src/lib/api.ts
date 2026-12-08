import axios from "axios";

export const apiBaseUrl = import.meta.env.VITE_API_URL ?? "http://localhost:4000/api";
export const socketUrl = import.meta.env.VITE_SOCKET_URL ?? "http://localhost:4000";

export const api = axios.create({
  baseURL: apiBaseUrl,
  withCredentials: true,
});

export function resolveAttachmentUrl(url: string, download = false): string {
  const apiOrigin = apiBaseUrl.replace(/\/api\/?$/, "");
  const full = url.startsWith("/api") ? `${apiOrigin}${url}` : url;
  if (!download) return full;
  return full.includes("?") ? `${full}&download=1` : `${full}?download=1`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const apiError = (error: unknown): string => {
  const maybeAxios = error as { response?: { data?: { error?: string } } };
  return maybeAxios?.response?.data?.error ?? "Something went wrong. Try again.";
};

export const newRequestId = (): string =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export const initialOf = (name: string): string => name.trim().slice(0, 1).toUpperCase() || "?";

export const formatMessageTime = (value: string): string =>
  new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export const formatConversationTimestamp = (value: string): string => {
  const date = new Date(value);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((startOfToday.getTime() - startOfDate.getTime()) / 86_400_000);

  if (diffDays === 0) return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return date.toLocaleDateString([], { weekday: "short" });
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
};

export const formatDateDivider = (value: string): string => {
  const date = new Date(value);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((startOfToday.getTime() - startOfDate.getTime()) / 86_400_000);

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return date.toLocaleDateString([], {
    month: "short",
    day: "numeric",
    year: date.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
};

export const dayKey = (value: string): string => {
  const d = new Date(value);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};
