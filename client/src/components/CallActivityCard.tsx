import { Phone, PhoneCall, Video } from "lucide-react";
import type { CallActivityDto } from "@cipherchat/shared";
import { formatMessageTime } from "../lib/api";

export function CallActivityCard({
  activity,
  onCallback,
}: {
  activity: CallActivityDto;
  onCallback: () => void;
}) {
  const media = activity.callType === "AUDIO" ? "audio" : "video";
  const outcome =
    activity.outcome === "missed"
      ? activity.direction === "incoming"
        ? `Missed ${media} call`
        : `${media[0].toUpperCase()}${media.slice(1)} call not answered`
      : activity.outcome === "declined"
      ? activity.direction === "incoming"
        ? `You declined the ${media} call`
        : `${media[0].toUpperCase()}${media.slice(1)} call declined`
      : activity.outcome === "completed"
      ? `${media[0].toUpperCase()}${media.slice(1)} call`
      : activity.outcome === "busy"
      ? `${media[0].toUpperCase()}${media.slice(1)} call · busy`
      : activity.outcome === "cancelled"
      ? `${media[0].toUpperCase()}${media.slice(1)} call cancelled`
      : `${media[0].toUpperCase()}${media.slice(1)} call failed`;
  const duration =
    activity.duration > 0
      ? `${Math.floor(activity.duration / 60)}:${String(activity.duration % 60).padStart(2, "0")}`
      : null;

  return (
    <article
      aria-label={`${activity.direction} ${outcome}`}
      className={`glass-card rounded-bubble px-space-3 py-space-2.5 flex items-center justify-between gap-space-3 w-fit max-w-[85%] ${
        activity.direction === "outgoing" ? "self-end" : "self-start"
      }`}
    >
      <div className="flex items-center gap-space-2.5 min-w-0">
        <span className="w-10 h-10 rounded-pill bg-light-primary/10 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary inline-flex items-center justify-center shrink-0">
          {activity.callType === "AUDIO" ? (
            <PhoneCall className="w-5 h-5" aria-hidden="true" />
          ) : (
            <Video className="w-5 h-5" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0">
          <p className="text-secondary-md font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
            {outcome}
          </p>
          <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
            {duration ? `${duration} · ` : ""}{formatMessageTime(activity.createdAt)}
          </p>
        </div>
      </div>
      <button
        type="button"
        aria-label={`Call back with ${media}`}
        title={`Call back with ${media}`}
        onClick={onCallback}
        className="ui-icon-btn min-w-12 min-h-12 bg-light-primary/10 dark:bg-white/10 text-light-primary dark:text-dark-on-surface hover:bg-light-primary/20 dark:hover:bg-white/20 shrink-0"
      >
        <Phone className="w-5 h-5" aria-hidden="true" />
      </button>
    </article>
  );
}
