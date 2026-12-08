import React, { useEffect, useRef } from "react";
import { AlertTriangle, Phone, PhoneOff, Video } from "lucide-react";
import type { CallParticipantProfile, CallStatus, CallType } from "@cipherchat-calling/shared";
import { AvatarBadge } from "./AvatarBadge";
import { useCallRingtone } from "../hooks/useCallRingtone";

export function OutgoingCallView({
  callType,
  status,
  recipient,
  localStream,
  cameraEnabled,
  mediaError,
  onCancel,
}: {
  callType: CallType;
  status: CallStatus;
  recipient: CallParticipantProfile;
  localStream: MediaStream | null;
  cameraEnabled: boolean;
  mediaError: string | null;
  onCancel: () => void;
}) {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const isVideo = callType === "VIDEO";
  const ringtoneError = useCallRingtone(status === "RINGING", "outgoing");

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Outgoing ${isVideo ? "video" : "audio"} call`}
      className="call-overlay call-backdrop fixed inset-0 z-50 flex flex-col items-center justify-center p-4"
    >
      <div className="call-panel glass-panel w-full max-w-md p-6 sm:p-8 flex flex-col items-center text-center gap-5 relative overflow-hidden">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full glass-pill text-xs font-semibold uppercase tracking-wider call-text-accent">
          {isVideo ? <Video className="w-3.5 h-3.5" aria-hidden="true" /> : <Phone className="w-3.5 h-3.5" aria-hidden="true" />}
          <span>Outgoing {isVideo ? "Video" : "Audio"} Call</span>
        </div>

        {isVideo && cameraEnabled && localStream ? (
          <div className="call-stage w-full aspect-video rounded-2xl overflow-hidden relative">
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="w-full h-full object-cover scale-x-[-1]"
            />
            <span className="absolute bottom-2 left-2 px-2.5 py-0.5 rounded-full glass-pill text-[11px] call-text-primary">
              Camera preview
            </span>
          </div>
        ) : (
          <div className="py-4">
            <AvatarBadge name={recipient.displayName} avatarUrl={recipient.avatarUrl} size="xl" pulse />
          </div>
        )}

        <div>
          <h2 className="text-2xl font-semibold call-text-primary">{recipient.displayName}</h2>
          <p className="text-sm call-text-secondary mt-1" aria-live="polite">
            {status === "INITIATING" ? "Preparing media & calling…" : "Ringing… waiting for answer"}
          </p>
        </div>
        {ringtoneError && <p role="status" className="call-tone-error">{ringtoneError}</p>}

        {mediaError && (
          <div className="call-alert-warning w-full rounded-xl px-3 py-2 text-xs flex items-center gap-2 text-left">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{mediaError}</span>
          </div>
        )}

        <button
          type="button"
          aria-label="Cancel call"
          onClick={onCancel}
          className="call-danger-button mt-2 w-16 h-16 rounded-full inline-flex items-center justify-center shadow-lg transition active:scale-95"
          title="Cancel call"
        >
          <PhoneOff className="w-6 h-6" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
