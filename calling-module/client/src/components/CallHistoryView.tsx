import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  LoaderCircle,
  Phone,
  PhoneMissed,
  Video,
} from "lucide-react";
import type { CallParticipantProfile, CallRecord, CallStatus, CallType } from "@cipherchat-calling/shared";
import { useCalling } from "../contexts/CallContext";
import { extractApiError, formatCallDuration, formatCallTimestamp } from "../utils/formatters";
import { AvatarBadge } from "./AvatarBadge";

type FilterKind = "ALL" | "AUDIO" | "VIDEO" | "MISSED";

export function CallHistoryView() {
  const { currentUser, apiService, startAudioCall, startVideoCall, callState } = useCalling();
  const [filter, setFilter] = useState<FilterKind>("ALL");
  const [page, setPage] = useState(1);
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const callType: CallType | undefined =
        filter === "AUDIO" || filter === "VIDEO" ? filter : undefined;
      const status: CallStatus | undefined = filter === "MISSED" ? "MISSED" : undefined;
      const res = await apiService.getCallHistory({ page, limit: 10, callType, status });
      setCalls(res.calls);
      setTotal(res.total);
      setHasMore(res.hasMore);
      setError("");
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, [apiService, filter, page]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory, callState]);

  return (
    <section aria-label="Call history" className="glass-panel rounded-window p-4 sm:p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-light-on-surface dark:text-dark-on-surface">Recent calls</h2>
          <p className="text-xs text-light-text-tertiary dark:text-dark-text-tertiary">{total} recorded call(s)</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter calls">
          {(["ALL", "AUDIO", "VIDEO", "MISSED"] as FilterKind[]).map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => {
                setFilter(kind);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                filter === kind
                  ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                  : "glass-pill text-light-on-surface dark:text-dark-on-surface hover:bg-black/5 dark:hover:bg-white/10"
              }`}
            >
              {kind === "ALL" ? "All" : kind.charAt(0) + kind.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="py-10 flex items-center justify-center gap-2 text-sm text-light-text-secondary dark:text-dark-text-secondary">
          <LoaderCircle className="w-5 h-5 animate-spin text-light-primary dark:text-dark-primary" aria-hidden="true" />
          <span>Loading call history…</span>
        </div>
      ) : error ? (
        <p role="alert" className="text-sm text-rose-700 dark:text-rose-300 py-6 text-center">{error}</p>
      ) : calls.length === 0 ? (
        <p className="text-sm text-light-text-secondary dark:text-dark-text-secondary py-10 text-center">No calls recorded yet.</p>
      ) : (
        <div className="divide-y divide-ink-black/10 dark:divide-white/10">
          {calls.map((c) => {
            const isOutgoing = c.callerId === currentUser.id;
            const other: CallParticipantProfile = isOutgoing
              ? c.receiver ?? { id: c.receiverId, displayName: "Recipient" }
              : c.caller ?? { id: c.callerId, displayName: "Caller" };
            const isMissedOrFailed = c.status === "MISSED" || c.status === "REJECTED" || c.status === "BUSY";

            return (
              <div key={c.callId} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <AvatarBadge name={other.displayName} avatarUrl={other.avatarUrl} size="sm" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface truncate">{other.displayName}</span>
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                          isMissedOrFailed
                            ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                            : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-light-text-tertiary dark:text-dark-text-tertiary mt-0.5">
                      <span className="inline-flex items-center gap-1">
                        {isMissedOrFailed ? (
                          <PhoneMissed className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                        ) : isOutgoing ? (
                          <ArrowUpRight className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" aria-hidden="true" />
                        ) : (
                          <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                        )}
                        {isOutgoing ? "Outgoing" : "Incoming"} · {c.callType}
                      </span>
                      <span>·</span>
                      <span>{formatCallTimestamp(c.startedAt)}</span>
                      {c.duration > 0 && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="w-3 h-3" aria-hidden="true" />
                            {formatCallDuration(c.duration)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label={`Redial audio ${other.displayName}`}
                    onClick={() => void startAudioCall(other)}
                    className="w-10 h-10 rounded-input glass-pill hover:bg-light-primary/10 dark:hover:bg-white/10 inline-flex items-center justify-center text-light-on-surface dark:text-dark-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                  >
                    <Phone className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Redial video ${other.displayName}`}
                    onClick={() => void startVideoCall(other)}
                    className="w-10 h-10 rounded-input glass-pill hover:bg-light-primary/10 dark:hover:bg-white/10 inline-flex items-center justify-center text-light-on-surface dark:text-dark-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                  >
                    <Video className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {(page > 1 || hasMore) && (
        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-3 py-1.5 rounded-input glass-pill text-xs font-medium text-light-on-surface dark:text-dark-on-surface inline-flex items-center gap-1 disabled:opacity-40"
          >
            <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" /> Prev
          </button>
          <span className="text-xs text-light-text-tertiary dark:text-dark-text-tertiary">Page {page}</span>
          <button
            type="button"
            disabled={!hasMore}
            onClick={() => setPage((p) => p + 1)}
            className="px-3 py-1.5 rounded-input glass-pill text-xs font-medium text-light-on-surface dark:text-dark-on-surface inline-flex items-center gap-1 disabled:opacity-40"
          >
            Next <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}
