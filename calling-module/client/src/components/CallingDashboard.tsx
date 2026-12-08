import React, { useEffect, useState } from "react";
import { LoaderCircle, Phone, Search, Video, Wifi, WifiOff } from "lucide-react";
import type { CallParticipantProfile } from "@cipherchat-calling/shared";
import { useCalling } from "../contexts/CallContext";
import { extractApiError } from "../utils/formatters";
import { AvatarBadge } from "./AvatarBadge";

export function CallingDashboard() {
  const {
    currentUser,
    apiService,
    onlineUserIds,
    signalingConnected,
    signalingError,
    mediaError,
    startAudioCall,
    startVideoCall,
  } = useCalling();

  const [query, setQuery] = useState("");
  const [contacts, setContacts] = useState<CallParticipantProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      apiService
        .listDemoUsers(query.trim())
        .then((list) => {
          if (active) {
            setContacts(list);
            setError("");
          }
        })
        .catch((err) => {
          if (active) setError(extractApiError(err));
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [apiService, query]);

  const onlineSet = new Set(onlineUserIds);

  return (
    <div className="flex flex-col gap-5">
      {/* Status Banner */}
      <div className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <AvatarBadge name={currentUser.displayName} avatarUrl={currentUser.avatarUrl} size="md" online={signalingConnected} />
          <div>
            <p className="text-xs text-slate-400">Signed in as</p>
            <h2 className="text-lg font-semibold text-white">{currentUser.displayName}</h2>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium ${
            signalingConnected
              ? "bg-emerald-500/15 text-emerald-300 border border-emerald-400/25"
              : "bg-amber-500/15 text-amber-200 border border-amber-400/25"
          }`}
        >
          {signalingConnected ? <Wifi className="w-3.5 h-3.5" aria-hidden="true" /> : <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />}
          <span>{signalingConnected ? "Signalling Live" : "Signalling Reconnecting…"}</span>
        </span>
      </div>

      {(signalingError || mediaError) && (
        <div
          role="alert"
          className="rounded-2xl bg-rose-500/15 border border-rose-400/35 px-4 py-3 text-sm text-rose-200"
        >
          {signalingError || mediaError}
        </div>
      )}

      {/* Search & Contacts */}
      <div className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">Calling Directory</h3>
            <p className="text-xs text-slate-400">
              Open a second browser window signed in as another user to test real WebRTC calls.
            </p>
          </div>
          <label className="relative flex items-center w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" aria-hidden="true" />
            <input
              type="search"
              aria-label="Filter contacts"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search contacts…"
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-400"
            />
          </label>
        </div>

        {loading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-400">
            <LoaderCircle className="w-5 h-5 animate-spin text-violet-400" aria-hidden="true" />
            <span>Loading contacts…</span>
          </div>
        ) : error ? (
          <p className="text-sm text-rose-300 py-6 text-center">{error}</p>
        ) : contacts.length === 0 ? (
          <p className="text-sm text-slate-400 py-8 text-center">No matching contacts found.</p>
        ) : (
          <div className="divide-y divide-white/10">
            {contacts.map((person) => {
              const isOnline = onlineSet.has(person.id);
              return (
                <div
                  key={person.id}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <AvatarBadge name={person.displayName} avatarUrl={person.avatarUrl} size="sm" online={isOnline} />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{person.displayName}</p>
                      <p className="text-xs text-slate-400">{isOnline ? "Online & reachable" : "Offline"}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      aria-label={`Audio call ${person.displayName}`}
                      onClick={() => void startAudioCall(person)}
                      className="px-3 py-2 rounded-xl glass-pill hover:bg-violet-500/25 text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                      title={`Start audio call with ${person.displayName}`}
                    >
                      <Phone className="w-4 h-4 text-violet-300" aria-hidden="true" />
                      <span className="hidden sm:inline">Audio</span>
                    </button>

                    <button
                      type="button"
                      aria-label={`Video call ${person.displayName}`}
                      onClick={() => void startVideoCall(person)}
                      className="px-3 py-2 rounded-xl bg-gradient-to-r from-[#7C5CFF] to-[#4E8EFF] hover:opacity-95 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
                      title={`Start video call with ${person.displayName}`}
                    >
                      <Video className="w-4 h-4" aria-hidden="true" />
                      <span className="hidden sm:inline">Video</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
