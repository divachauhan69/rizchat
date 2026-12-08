import React from "react";
import { Phone, RotateCcw, Video, X } from "lucide-react";
import type { CallParticipantProfile, CallRecord } from "@cipherchat-calling/shared";
import { describeTerminalStatus } from "../utils/formatters";
import { AvatarBadge } from "./AvatarBadge";

export function CallEndedView({
  call,
  remoteParticipant,
  onRecall,
  onClose,
}: {
  call: CallRecord;
  remoteParticipant: CallParticipantProfile;
  onRecall: () => void;
  onClose: () => void;
}) {
  const isVideo = call.callType === "VIDEO";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Call ended"
      className="call-overlay call-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div className="call-panel glass-panel w-full max-w-sm p-8 flex flex-col items-center text-center gap-5">
        <AvatarBadge name={remoteParticipant.displayName} avatarUrl={remoteParticipant.avatarUrl} size="lg" />

        <div>
          <h2 className="text-xl font-semibold call-text-primary">{remoteParticipant.displayName}</h2>
          <p className="text-sm call-text-secondary mt-1">{describeTerminalStatus(call.status, call.duration)}</p>
        </div>

        <div className="w-full grid grid-cols-2 gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="call-control h-12 rounded-2xl font-medium inline-flex items-center justify-center gap-2"
          >
            <X className="w-4 h-4" aria-hidden="true" />
            <span>Close</span>
          </button>

          <button
            type="button"
            onClick={onRecall}
            className="call-accept-button h-12 rounded-2xl font-semibold inline-flex items-center justify-center gap-2"
          >
            {isVideo ? <Video className="w-4 h-4" aria-hidden="true" /> : <Phone className="w-4 h-4" aria-hidden="true" />}
            <span>Call Again</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onRecall}
          className="sr-only"
          aria-label="Retry call"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
