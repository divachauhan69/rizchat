import React from "react";
import { initialOf } from "../utils/formatters";

export function AvatarBadge({
  name,
  avatarUrl,
  size = "md",
  online,
  pulse = false,
}: {
  name: string;
  avatarUrl?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  online?: boolean;
  pulse?: boolean;
}) {
  const sizes = {
    sm: "w-10 h-10 text-sm",
    md: "w-12 h-12 text-base",
    lg: "w-20 h-20 text-2xl",
    xl: "w-28 h-28 text-4xl",
  }[size];

  return (
    <div className={`relative inline-flex items-center justify-center shrink-0 ${pulse ? "ring-pulse" : ""}`}>
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt={name}
          className={`call-avatar-image ${sizes} rounded-full object-cover`}
        />
      ) : (
        <div
          aria-hidden="true"
          className={`call-avatar-fallback ${sizes} rounded-full font-semibold flex items-center justify-center`}
        >
          {initialOf(name)}
        </div>
      )}
      {typeof online === "boolean" && (
        <span
          aria-label={online ? "Online" : "Offline"}
          className={`call-avatar-online-indicator absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full border-2 ${
            online ? "bg-emerald-400" : "bg-slate-500"
          }`}
        />
      )}
    </div>
  );
}
