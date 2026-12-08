import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { initialOf } from "../lib/api";

type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

const SIZE_CLASSES: Record<AvatarSize, string> = {
  xs: "w-7 h-7 text-caption-sm",
  sm: "w-10 h-10 text-secondary-md",
  md: "w-11 h-11 text-body-md",
  lg: "w-12 h-12 text-title-md",
  xl: "w-[88px] h-[88px] text-[28px]",
};

const DOT_CLASSES: Record<AvatarSize, string> = {
  xs: "w-2 h-2 bottom-0 right-0 ring-[1.5px]",
  sm: "w-2.5 h-2.5 bottom-0 right-0 ring-2",
  md: "w-3 h-3 bottom-0 right-0 ring-2",
  lg: "w-3 h-3 bottom-0 right-0 ring-2",
  xl: "w-4 h-4 bottom-1 right-1 ring-2",
};

export function Avatar({
  name,
  src,
  size = "md",
  presence = false,
  isGroup = false,
  glow = false,
  className = "",
}: {
  name: string;
  src?: string | null;
  size?: AvatarSize;
  presence?: boolean;
  isGroup?: boolean;
  glow?: boolean;
  className?: string;
}) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  const showImage = Boolean(src && !imgError && !isGroup);

  return (
    <span
      className={`relative inline-flex items-center justify-center rounded-pill shrink-0 select-none ${SIZE_CLASSES[size]} ${className}`}
      style={glow ? { boxShadow: "0 0 24px var(--avatar-ring)" } : undefined}
    >
      <span
        className={`w-full h-full rounded-pill overflow-hidden flex items-center justify-center font-semibold border border-ink-black/10 dark:border-white/15 ${
          isGroup
            ? "bg-gradient-to-br from-light-primary to-air-force-blue dark:bg-none dark:bg-dark-secondary dark:text-dark-on-secondary"
            : "bg-gradient-to-br from-dark-teal/85 to-air-force-blue dark:bg-none dark:bg-dark-secondary dark:text-dark-on-surface"
        }`}
      >
        {showImage ? (
          <img
            src={src!}
            alt={name}
            onError={() => setImgError(true)}
            className="w-full h-full object-cover"
          />
        ) : isGroup ? (
          <Users className={size === "xl" ? "w-9 h-9" : size === "xs" ? "w-3.5 h-3.5" : "w-5 h-5"} aria-hidden="true" />
        ) : (
          <span aria-hidden="true">{initialOf(name)}</span>
        )}
      </span>
      {presence && !isGroup && (
        <span
          aria-label="Active now"
          className={`absolute rounded-pill bg-online ring-light-surface dark:ring-dark-surface ${DOT_CLASSES[size]}`}
        />
      )}
    </span>
  );
}
