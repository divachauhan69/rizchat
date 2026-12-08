import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Hand,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MoreHorizontal,
  MonitorUp,
  PhoneOff,
  Settings2,
  Users,
  Video,
  VideoOff,
  Wifi,
  X,
} from "lucide-react";
import type { GroupCallReaction } from "@cipherchat-calling/shared";
import type { GroupCallManager, GroupCallSnapshot } from "../services/groupCallManager";
import { formatCallDuration, formatCallTimestamp } from "../utils/formatters";
import { AvatarBadge } from "./AvatarBadge";
import { useCallRingtone } from "../hooks/useCallRingtone";
import { MeetingParticipantGrid, type MeetingLayout, type MeetingParticipantTile } from "./MeetingParticipantGrid";

const REACTIONS: GroupCallReaction[] = ["👍", "❤️", "😂", "🎉", "👏"];
type MeetingPanel = "participants" | "chat" | "details" | null;

export function GroupCallView({
  snapshot,
  currentUserId,
  manager,
}: {
  snapshot: GroupCallSnapshot;
  currentUserId: string;
  manager: GroupCallManager;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const messageListRef = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [panel, setPanel] = useState<MeetingPanel>(null);
  const [layout, setLayout] = useState<MeetingLayout>("auto");
  const [spotlightId, setSpotlightId] = useState(currentUserId);
  const [showDevices, setShowDevices] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [showReactions, setShowReactions] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedAudioOutputId, setSelectedAudioOutputId] = useState("");
  const [audioOutputError, setAudioOutputError] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const invite = snapshot.invite;
  const call = snapshot.call;
  const ringtoneError = useCallRingtone(Boolean(invite), "incoming");
  const hasSpeakerSelection = Boolean(
    typeof HTMLMediaElement !== "undefined" &&
    "setSinkId" in HTMLMediaElement.prototype
  );

  useEffect(() => {
    if (!call) return;
    const updateDuration = () => {
      const start = new Date(call.createdAt).getTime();
      setElapsedSeconds(Number.isFinite(start) ? Math.max(0, Math.floor((Date.now() - start) / 1000)) : 0);
    };
    updateDuration();
    const timer = setInterval(updateDuration, 1000);
    return () => clearInterval(timer);
  }, [call?.callId, call?.createdAt]);

  useEffect(() => {
    if (messageListRef.current) messageListRef.current.scrollTop = messageListRef.current.scrollHeight;
  }, [call?.messages.length]);

  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  useEffect(() => {
    if (!selectedAudioOutputId || !containerRef.current || !hasSpeakerSelection) return;
    const audioElements = Array.from(containerRef.current.querySelectorAll<HTMLAudioElement>("audio[data-call-remote-audio]"));
    void Promise.all(audioElements.map((audio) => {
      if ("setSinkId" in audio && typeof audio.setSinkId === "function") return audio.setSinkId(selectedAudioOutputId);
      return Promise.resolve();
    })).catch((error: unknown) => {
      setAudioOutputError(error instanceof Error ? error.message : "Could not select this speaker.");
    });
  }, [call?.participants, hasSpeakerSelection, selectedAudioOutputId, snapshot.remoteStreams]);

  const participants = useMemo(() => call?.participants ?? [], [call?.participants]);
  const tiles: MeetingParticipantTile[] = participants.map((participant) => ({
    id: participant.id,
    name: participant.displayName,
    avatarUrl: participant.avatarUrl,
    stream: participant.id === currentUserId
      ? snapshot.screenSharing ? snapshot.screenShareStream : snapshot.localStream
      : snapshot.remoteStreams[participant.id] ?? null,
    videoEnabled: participant.id === currentUserId
      ? snapshot.screenSharing || snapshot.cameraEnabled
      : participant.cameraEnabled ?? call?.callType === "VIDEO",
    micMuted: participant.id === currentUserId ? snapshot.micMuted : Boolean(participant.micMuted),
    handRaised: participant.handRaised,
    screenSharing: participant.id === currentUserId ? snapshot.screenSharing : Boolean(participant.screenSharing),
    local: participant.id === currentUserId,
  }));
  const localParticipant = participants.find((participant) => participant.id === currentUserId);

  if (!call && !invite) return null;

  if (!call && invite) {
    return (
      <div className="call-overlay call-backdrop fixed inset-0 z-[60] flex items-end justify-center p-3 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Group call invitation">
        <section className="call-panel call-incoming-sheet glass-panel w-full max-w-sm p-5 sm:p-6">
          <p className="text-xs uppercase tracking-widest call-text-accent">Group call</p>
          <h2 className="mt-2 text-xl font-semibold call-text-primary">{invite.caller.displayName} invited you</h2>
          <p className="mt-1 text-sm call-text-secondary">Join the call in your group conversation. Mesh calls support up to four people.</p>
          {snapshot.error && <p role="alert" className="call-alert-warning mt-3 rounded-xl px-3 py-2 text-sm">{snapshot.error}</p>}
          {ringtoneError && <p role="status" className="call-tone-error mt-3">{ringtoneError}</p>}
          <div className="mt-5 grid grid-cols-2 gap-3">
            <button type="button" className="call-accept-button min-h-12 rounded-xl px-4 py-3 font-semibold" onClick={() => void manager.join(invite.callId, invite.callType)}>Join call</button>
            <button type="button" className="call-control min-h-12 rounded-xl px-4 py-3" onClick={() => manager.dismissInvite()}>Not now</button>
          </div>
        </section>
      </div>
    );
  }

  if (!call) return null;

  const togglePanel = (next: Exclude<MeetingPanel, null>) => {
    setShowDevices(false);
    setShowMore(false);
    setShowReactions(false);
    setPanel((current) => current === next ? null : next);
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      } else if (!document.fullscreenElement) {
        setAudioOutputError("Fullscreen is not supported by this browser.");
      }
    } catch {
      setAudioOutputError("Could not change fullscreen mode. Check your browser permissions.");
    }
  };

  const submitMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!message.trim() || sending) return;
    setSending(true);
    try {
      if (await manager.sendMessage(message)) setMessage("");
    } finally {
      setSending(false);
    }
  };

  const changeAudioOutput = async (deviceId: string) => {
    if (!hasSpeakerSelection) {
      setAudioOutputError("Speaker selection is not supported here; the system default is in use.");
      return;
    }
    const audioElements = Array.from(containerRef.current?.querySelectorAll<HTMLAudioElement>("audio[data-call-remote-audio]") ?? []);
    try {
      await Promise.all(audioElements.map((audio) => {
        if ("setSinkId" in audio && typeof audio.setSinkId === "function") return audio.setSinkId(deviceId);
        return Promise.resolve();
      }));
      setSelectedAudioOutputId(deviceId);
      setAudioOutputError(null);
    } catch (error) {
      setAudioOutputError(error instanceof Error ? error.message : "Could not select this speaker.");
    }
  };

  return (
    <div ref={containerRef} className="call-overlay call-meeting-overlay fixed inset-0 z-[60] flex flex-col overflow-hidden" role="dialog" aria-modal="true" aria-label="Group call">
      <header className="call-meeting-header call-panel glass-panel">
        <div className="call-meeting-heading">
          <div className="call-meeting-mark" aria-hidden="true">C</div>
          <div className="min-w-0">
            <h1 className="call-meeting-title">Group meeting</h1>
            <p className="call-meeting-subtitle">
              <span className={`call-meeting-status-dot ${snapshot.signalingConnected ? "" : "call-meeting-status-dot--warning"}`} />
              {snapshot.signalingConnected ? "Signalling active" : "Reconnecting"}
              <span aria-hidden="true">·</span>
              <span>{formatCallDuration(elapsedSeconds)}</span>
              <span aria-hidden="true">·</span>
              <span>{participants.length} of 4 participants</span>
            </p>
          </div>
        </div>
        <div className="call-meeting-header-actions">
          <span className="call-meeting-quality" aria-label={`Call type: ${call.callType.toLowerCase()}`}>
            <Wifi size={15} aria-hidden="true" />
            <span>{call.callType === "VIDEO" ? "Video call" : "Audio call"}</span>
          </span>
          <label className="call-meeting-layout-picker">
            <span className="sr-only">Meeting layout</span>
            <select aria-label="Meeting layout" value={layout} onChange={(event) => setLayout(event.target.value as MeetingLayout)}>
              <option value="auto">Auto</option>
              <option value="tiled">Tiled</option>
              <option value="spotlight">Spotlight</option>
              <option value="sidebar">Sidebar</option>
            </select>
          </label>
          <button type="button" className="call-meeting-icon-button" aria-label="Meeting details" title="Meeting details" onClick={() => togglePanel("details")}><InfoIcon /></button>
          <button type="button" className="call-meeting-icon-button" aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"} title="Fullscreen" onClick={() => void toggleFullscreen()}>
            {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>
        </div>
      </header>

      <main className="call-meeting-body">
        <section className="call-meeting-stage" aria-label="Call meeting area">
          <MeetingParticipantGrid participants={tiles} layout={layout} spotlightId={spotlightId} onSpotlight={setSpotlightId} />
          {snapshot.latestReaction && (
            <div key={snapshot.latestReaction.id} className="call-meeting-reaction-floating" aria-live="polite">
              <span aria-hidden="true">{snapshot.latestReaction.reaction}</span>
              <span className="sr-only">{participants.find((participant) => participant.id === snapshot.latestReaction?.userId)?.displayName ?? "A participant"} reacted</span>
            </div>
          )}

          {showDevices && (
            <section className="call-meeting-popover call-panel glass-panel" aria-label="Audio and video settings">
              <div className="call-meeting-popover-heading">
                <h2>Devices</h2>
                <button type="button" className="call-meeting-icon-button" aria-label="Close device settings" onClick={() => setShowDevices(false)}><X size={16} /></button>
              </div>
              {snapshot.audioInputs.length > 0 ? (
                <label className="call-meeting-field">
                  <span>Microphone</span>
                  <select aria-label="Select microphone" value={snapshot.selectedAudioInputId} onChange={(event) => void manager.switchMicrophone(event.target.value)}>
                    {snapshot.audioInputs.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>)}
                  </select>
                </label>
              ) : <p className="call-meeting-hint">No microphone is currently available. Check browser permissions and the device connection.</p>}
              {snapshot.videoInputs.length > 0 && (
                <label className="call-meeting-field">
                  <span>Camera</span>
                  <select aria-label="Select camera" value={snapshot.selectedVideoInputId} onChange={(event) => void manager.switchCamera(event.target.value)}>
                    {snapshot.videoInputs.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || `Camera ${index + 1}`}</option>)}
                  </select>
                </label>
              )}
              {snapshot.audioOutputs.length > 0 && hasSpeakerSelection ? (
                <label className="call-meeting-field">
                  <span>Speaker</span>
                  <select aria-label="Select audio output" value={selectedAudioOutputId} onChange={(event) => void changeAudioOutput(event.target.value)}>
                    <option value="">System default</option>
                    {snapshot.audioOutputs.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || `Speaker ${index + 1}`}</option>)}
                  </select>
                </label>
              ) : <p className="call-meeting-hint">Speaker selection is unsupported in this browser; audio uses the system default.</p>}
              <p className="call-meeting-hint">Allow browser access to show available devices and local previews.</p>
            </section>
          )}

          {showMore && (
            <section className="call-meeting-popover call-meeting-more-menu call-panel glass-panel" aria-label="More call options">
              <div className="call-meeting-popover-heading">
                <h2>More options</h2>
                <button type="button" className="call-meeting-icon-button" aria-label="Close more options" onClick={() => setShowMore(false)}><X size={16} /></button>
              </div>
              <button type="button" className="call-meeting-menu-item" onClick={() => { setShowMore(false); setShowDevices(true); }}><Settings2 size={17} />Audio and video settings</button>
              <button type="button" className="call-meeting-menu-item" onClick={() => void toggleFullscreen()}>{isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}{isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}</button>
            </section>
          )}
          {(snapshot.error || audioOutputError) && (
            <p className="call-meeting-error" role="alert">{snapshot.error ?? audioOutputError}</p>
          )}
        </section>

        {panel && (
          <aside className="call-meeting-side-panel call-panel glass-panel" aria-label={panel === "chat" ? "In-call chat" : panel === "participants" ? "Participants" : "Meeting details"}>
            <div className="call-meeting-panel-heading">
              <div>
                <h2>{panel === "chat" ? "In-call chat" : panel === "participants" ? "Participants" : "Meeting details"}</h2>
                <p>{panel === "chat" ? "Visible only to current call participants." : `${participants.length} of 4 participants`}</p>
              </div>
              <button type="button" className="call-meeting-icon-button" aria-label="Close panel" onClick={() => setPanel(null)}><X size={18} /></button>
            </div>

            {panel === "participants" && (
              <div className="call-meeting-participant-list">
                {participants.map((participant) => (
                  <div className="call-meeting-participant-row" key={participant.id}>
                    <AvatarBadge name={participant.displayName} avatarUrl={participant.avatarUrl} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate">{participant.displayName}{participant.id === currentUserId ? " (you)" : ""}</p>
                      <span>
                        {participant.micMuted ? "Microphone off" : "Microphone on"} · {participant.cameraEnabled ? "Camera on" : "Camera off"}
                        {participant.screenSharing ? " · Presenting" : ""}
                      </span>
                    </div>
                    {participant.handRaised && <Hand size={17} className="call-text-accent" aria-label={`${participant.displayName} raised hand`} />}
                  </div>
                ))}
              </div>
            )}

            {panel === "chat" && (
              <>
                <div ref={messageListRef} className="call-meeting-chat-messages" aria-live="polite">
                  {call.messages.map((item) => (
                    <article className="call-meeting-chat-message" key={item.id}>
                      <div><strong>{item.senderName}</strong><time dateTime={item.createdAt}>{formatCallTimestamp(item.createdAt)}</time></div>
                      <p>{item.text}</p>
                    </article>
                  ))}
                  {call.messages.length === 0 && <p className="call-meeting-empty">Messages here are only visible during this call.</p>}
                </div>
                <form className="call-meeting-chat-form" onSubmit={(event) => void submitMessage(event)}>
                  <textarea aria-label="In-call message" value={message} onChange={(event) => setMessage(event.target.value)} maxLength={1000} rows={2} placeholder="Send a message" />
                  <button type="submit" className="call-meeting-send-button" aria-label="Send in-call message" disabled={sending || !message.trim()}>Send</button>
                </form>
              </>
            )}

            {panel === "details" && (
              <div className="call-meeting-details">
                <dl>
                  <div><dt>Call type</dt><dd>{call.callType === "VIDEO" ? "Video call" : "Audio call"}</dd></div>
                  <div><dt>Duration</dt><dd>{formatCallDuration(elapsedSeconds)}</dd></div>
                  <div><dt>Participants</dt><dd>{participants.length} of 4</dd></div>
                  <div><dt>Signalling</dt><dd>{snapshot.signalingConnected ? "Active" : "Reconnecting"}</dd></div>
                  <div><dt>Meeting ID</dt><dd className="call-meeting-id">{call.callId}</dd></div>
                  <div><dt>Started</dt><dd>{formatCallTimestamp(call.createdAt)}</dd></div>
                </dl>
              </div>
            )}
          </aside>
        )}
      </main>

      {showReactions && (
        <div className="call-meeting-reaction-picker call-panel glass-panel" role="group" aria-label="Quick reactions">
          {REACTIONS.map((reaction) => (
            <button key={reaction} type="button" aria-label={`Send ${reaction} reaction`} title={`Send ${reaction}`} onClick={() => { manager.sendReaction(reaction); setShowReactions(false); }}>
              {reaction}
            </button>
          ))}
        </div>
      )}

      <footer className="call-meeting-toolbar call-panel glass-panel" aria-label="Call controls">
        <div className="call-meeting-toolbar-cluster">
          <button type="button" className="call-meeting-tool" aria-label="Participants" aria-pressed={panel === "participants"} title="Participants" onClick={() => togglePanel("participants")}><Users size={20} /><span>{participants.length}</span></button>
          <button type="button" className="call-meeting-tool" aria-label="In-call chat" aria-pressed={panel === "chat"} title="In-call chat" onClick={() => togglePanel("chat")}><MessageSquare size={20} /></button>
        </div>
        <div className="call-meeting-toolbar-cluster call-meeting-primary-tools">
          <button type="button" className={`call-meeting-tool call-meeting-primary ${snapshot.micMuted ? "call-meeting-tool--muted" : ""}`} aria-label={snapshot.micMuted ? "Unmute microphone" : "Mute microphone"} aria-pressed={snapshot.micMuted} title={snapshot.micMuted ? "Unmute microphone" : "Mute microphone"} onClick={() => manager.toggleMute()}>
            {snapshot.micMuted ? <MicOff size={20} /> : <Mic size={20} />}
          </button>
          <button type="button" className={`call-meeting-tool call-meeting-primary ${!snapshot.cameraEnabled ? "call-meeting-tool--muted" : ""}`} aria-label={snapshot.cameraEnabled ? "Turn camera off" : "Turn camera on"} aria-pressed={snapshot.cameraEnabled} title={snapshot.cameraEnabled ? "Turn camera off" : "Turn camera on"} onClick={() => void manager.toggleCamera()}>
            {snapshot.cameraEnabled ? <Video size={20} /> : <VideoOff size={20} />}
          </button>
          <button type="button" className={`call-meeting-tool call-meeting-primary ${snapshot.screenSharing ? "call-meeting-tool--active" : ""}`} aria-label={snapshot.screenSharing ? "Stop sharing screen" : snapshot.screenShareUnavailableReason ? "Screen sharing unavailable" : "Share screen"} aria-pressed={snapshot.screenSharing} title={snapshot.screenShareUnavailableReason ?? (snapshot.screenSharing ? "Stop sharing screen" : "Share screen")} disabled={snapshot.screenShareStarting || Boolean(snapshot.screenShareUnavailableReason)} onClick={() => void manager.toggleScreenShare()}>
            <MonitorUp size={20} />
          </button>
          <button type="button" className={`call-meeting-tool call-meeting-primary ${localParticipant?.handRaised ? "call-meeting-tool--active" : ""}`} aria-label={localParticipant?.handRaised ? "Lower hand" : "Raise hand"} aria-pressed={Boolean(localParticipant?.handRaised)} title={localParticipant?.handRaised ? "Lower hand" : "Raise hand"} onClick={() => manager.toggleHandRaise()}>
            <Hand size={20} />
          </button>
          <button type="button" className={`call-meeting-tool call-meeting-primary ${showReactions ? "call-meeting-tool--active" : ""}`} aria-label="Reactions" aria-pressed={showReactions} title="Reactions" onClick={() => { setShowReactions((value) => !value); setShowMore(false); }}>
            <span aria-hidden="true">☺</span>
          </button>
        </div>
        <div className="call-meeting-toolbar-cluster">
          <button type="button" className="call-meeting-tool" aria-label="Audio and video settings" aria-pressed={showDevices} title="Audio and video settings" onClick={() => { setPanel(null); setShowDevices((value) => !value); }}><Settings2 size={20} /></button>
          <button type="button" className={`call-meeting-tool ${showMore ? "call-meeting-tool--active" : ""}`} aria-label="More options" aria-pressed={showMore} title="More options" onClick={() => { setShowMore((value) => !value); setShowDevices(false); }}><MoreHorizontal size={20} /></button>
          <button type="button" className="call-meeting-tool call-meeting-leave" aria-label="Leave group call" title="Leave call" onClick={() => manager.leave()}><PhoneOff size={20} /></button>
        </div>
      </footer>
    </div>
  );
}

function InfoIcon() {
  return <span aria-hidden="true" className="text-base font-semibold">i</span>;
}
