import React from "react";
import { Phone, PhoneOff, Video } from "lucide-react";
import type { CallParticipantProfile, CallRecord } from "@cipherchat-calling/shared";
import { AvatarBadge } from "./AvatarBadge";
import { useCallRingtone } from "../hooks/useCallRingtone";

export function IncomingCallModal({
  call,
  caller,
  accepting,
  participantInvite = false,
  error,
  onAccept,
  onReject,
}: {
  call: CallRecord;
  caller: CallParticipantProfile;
  accepting: boolean;
  participantInvite?: boolean;
  error?: string | null;
  onAccept: () => void;
  onReject: () => void;
}) {
  const isVideo = call.callType === "VIDEO";
  const ringtoneError = useCallRingtone(!accepting, "incoming");

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={participantInvite ? `Call invitation from ${caller.displayName}` : `Incoming ${isVideo ? "video" : "audio"} call`}
      className="call-overlay call-backdrop fixed inset-0 z-50 flex items-end justify-center p-3 sm:items-center sm:p-4"
    >
      <div className="call-panel call-incoming-sheet glass-panel w-full max-w-sm p-5 sm:p-6 flex flex-col items-center text-center gap-4">
        <AvatarBadge name={caller.displayName} avatarUrl={caller.avatarUrl} size="lg" />

        <div>
          <h2 className="text-xl font-semibold call-text-primary">{caller.displayName}</h2>
          <p className="text-sm call-text-secondary mt-1">
            {accepting
              ? "Connecting…"
              : participantInvite
              ? "Invited you to join a call"
              : `Incoming ${isVideo ? "video" : "audio"} call`}
          </p>
        </div>
        {error && <p role="alert" className="call-tone-error">{error}</p>}
        {ringtoneError && <p role="status" className="call-tone-error">{ringtoneError}</p>}

        <div className="w-full grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            aria-label="Decline call"
            disabled={accepting}
            onClick={onReject}
            className="call-danger-button h-12 rounded-xl font-semibold inline-flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-50"
          >
            <PhoneOff className="w-5 h-5" aria-hidden="true" />
            <span>Decline</span>
          </button>

          <button
            type="button"
            aria-label="Accept call"
            disabled={accepting}
            onClick={onAccept}
            className="call-accept-button h-12 rounded-xl font-semibold inline-flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-60"
          >
            {isVideo ? <Video className="w-5 h-5" aria-hidden="true" /> : <Phone className="w-5 h-5" aria-hidden="true" />}
            <span>{accepting ? "Joining…" : participantInvite ? "Join" : "Accept"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
