import React, { useEffect, useRef } from "react";
import { Hand, MicOff, VideoOff } from "lucide-react";
import { AvatarBadge } from "./AvatarBadge";

export type MeetingLayout = "auto" | "tiled" | "spotlight" | "sidebar";

export interface MeetingParticipantTile {
  id: string;
  name: string;
  avatarUrl?: string | null;
  stream: MediaStream | null;
  videoEnabled: boolean;
  micMuted: boolean;
  handRaised: boolean;
  local?: boolean;
  screenSharing?: boolean;
}

function ParticipantTile({
  participant,
  selected,
  onSelect,
}: {
  participant: MeetingParticipantTile;
  selected: boolean;
  onSelect: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const hasVideo = Boolean(
    participant.videoEnabled &&
    participant.stream?.getVideoTracks().some((track) => track.readyState === "live")
  );

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = hasVideo ? participant.stream : null;
    if (audioRef.current) {
      const tracks = participant.stream?.getAudioTracks() ?? [];
      audioRef.current.srcObject = tracks.length ? new MediaStream(tracks) : null;
    }
  }, [hasVideo, participant.stream]);

  return (
    <article
      className={`call-meeting-tile ${participant.local ? "call-meeting-tile--local" : ""} ${selected ? "call-meeting-tile--selected" : ""}`}
      role="button"
      tabIndex={0}
      aria-label={`Spotlight ${participant.local ? "you" : participant.name}`}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
    >
      <audio
        ref={audioRef}
        autoPlay
        playsInline
        muted={Boolean(participant.local)}
        data-call-remote-audio={!participant.local ? "" : undefined}
        className="sr-only"
      />
      {hasVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`call-meeting-video ${participant.screenSharing ? "call-meeting-video--screen" : ""} ${participant.local && !participant.screenSharing ? "call-meeting-video--self" : ""}`}
        />
      ) : (
        <div className="call-meeting-avatar">
          <AvatarBadge
            name={participant.local ? "You" : participant.name}
            avatarUrl={participant.avatarUrl}
            size="xl"
          />
          {!participant.videoEnabled && (
            <span className="call-meeting-camera-status">
              <VideoOff size={14} aria-hidden="true" />
              Camera off
            </span>
          )}
        </div>
      )}
      <div className="call-meeting-tile-footer">
        <span className="call-meeting-name">
          {participant.local ? "You" : participant.name}
          {participant.screenSharing ? " · Presenting" : ""}
        </span>
        <span className="call-meeting-badges">
          {participant.micMuted && (
            <span className="call-meeting-status-icon" aria-label={`${participant.name} muted`}>
              <MicOff size={14} aria-hidden="true" />
            </span>
          )}
          {participant.handRaised && (
            <span className="call-meeting-status-icon call-meeting-status-icon--hand" aria-label={`${participant.name} raised hand`}>
              <Hand size={14} aria-hidden="true" />
            </span>
          )}
        </span>
      </div>
    </article>
  );
}

export function MeetingParticipantGrid({
  participants,
  layout,
  spotlightId,
  onSpotlight,
}: {
  participants: MeetingParticipantTile[];
  layout: MeetingLayout;
  spotlightId: string;
  onSpotlight: (userId: string) => void;
}) {
  if (participants.length === 0) return null;
  const spotlight = participants.find((participant) => participant.id === spotlightId) ?? participants[0];
  const useSpotlight = layout === "spotlight" || layout === "sidebar";

  if (!useSpotlight || participants.length === 1) {
    return (
      <div className={`call-meeting-grid call-meeting-grid--${layout} call-meeting-grid--count-${participants.length}`} role="group" aria-label="Meeting participants">
        {participants.map((participant) => (
          <ParticipantTile
            key={participant.id}
            participant={participant}
            selected={participant.id === spotlight.id}
            onSelect={() => onSpotlight(participant.id)}
          />
        ))}
      </div>
    );
  }

  return (
    <div className={`call-meeting-spotlight call-meeting-spotlight--${layout}`} role="group" aria-label="Meeting participants">
      <ParticipantTile
        participant={spotlight}
        selected
        onSelect={() => onSpotlight(spotlight.id)}
      />
      <div className="call-meeting-filmstrip" aria-label="Other participants">
        {participants.filter((participant) => participant.id !== spotlight.id).map((participant) => (
          <ParticipantTile
            key={participant.id}
            participant={participant}
            selected={false}
            onSelect={() => onSpotlight(participant.id)}
          />
        ))}
      </div>
    </div>
  );
}
