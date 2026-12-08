import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  FileText,
  Hand,
  Info,
  LoaderCircle,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MoreHorizontal,
  MonitorUp,
  Pause,
  PhoneOff,
  Play,
  Search,
  Settings2,
  Users,
  Video,
  VideoOff,
  Wifi,
  X,
} from "lucide-react";
import type {
  CallParticipantProfile,
  CallReaction,
  CallRecord,
  CallStatus,
  ConnectionQuality,
} from "@cipherchat-calling/shared";
import type { MediaDeviceLists } from "../types/calling";
import { formatCallDuration } from "../utils/formatters";
import { AvatarBadge } from "./AvatarBadge";
import { MeetingParticipantGrid, type MeetingLayout, type MeetingParticipantTile } from "./MeetingParticipantGrid";

const REACTIONS: CallReaction[] = ["👍", "❤️", "😂", "🎉", "👏"];
const noSearchContacts = async () => [] as CallParticipantProfile[];
const noInviteParticipant = async () => false;
const noSendMessage = async () => false;
const noSendReaction = async () => false;
const noToggleHand = async () => false;

type MeetingPanel = "participants" | "chat" | "details" | null;

export function ActiveCallView({
  call,
  currentUserId,
  status,
  remoteParticipant,
  localStream,
  remoteStream,
  remoteStreams = {},
  screenShareStream,
  screenSharing,
  screenShareStarting,
  screenShareUnavailableReason,
  micMuted,
  cameraEnabled,
  remoteMicMuted,
  remoteCameraEnabled,
  durationSeconds,
  connectionQuality,
  latestReaction,
  mediaError,
  callError,
  devices,
  selectedAudioInputId,
  selectedVideoInputId,
  onToggleMute,
  onToggleHold,
  onToggleCamera,
  onToggleScreenShare,
  onInviteParticipant = noInviteParticipant,
  searchContacts = noSearchContacts,
  onSwitchMicrophone,
  onSwitchCamera,
  onToggleHandRaise = noToggleHand,
  onSendReaction = noSendReaction,
  onSendMessage = noSendMessage,
  onEndCall,
}: {
  call: CallRecord;
  currentUserId: string;
  status: CallStatus;
  remoteParticipant: CallParticipantProfile;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  remoteStreams?: Record<string, MediaStream>;
  screenShareStream: MediaStream | null;
  screenSharing: boolean;
  screenShareStarting: boolean;
  screenShareUnavailableReason: string | null;
  micMuted: boolean;
  cameraEnabled: boolean;
  remoteMicMuted: boolean;
  remoteCameraEnabled: boolean;
  durationSeconds: number;
  connectionQuality: ConnectionQuality;
  latestReaction: { userId: string; reaction: CallReaction; id: number } | null;
  mediaError: string | null;
  callError: string | null;
  devices: MediaDeviceLists;
  selectedAudioInputId: string;
  selectedVideoInputId: string;
  onToggleMute: () => void;
  onToggleHold: () => Promise<boolean>;
  onToggleCamera: () => void;
  onToggleScreenShare: () => void;
  onInviteParticipant?: (userId: string) => Promise<boolean>;
  searchContacts?: (query: string) => Promise<CallParticipantProfile[]>;
  onSwitchMicrophone: (id: string) => void;
  onSwitchCamera: (id: string) => void;
  onToggleHandRaise?: () => Promise<boolean>;
  onSendReaction?: (reaction: CallReaction) => Promise<boolean>;
  onSendMessage?: (text: string) => Promise<boolean>;
  onEndCall: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const messageListRef = useRef<HTMLDivElement>(null);
  const [panel, setPanel] = useState<MeetingPanel>(null);
  const [showDevices, setShowDevices] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [showReactions, setShowReactions] = useState(false);
  const [showAddPerson, setShowAddPerson] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [layout, setLayout] = useState<MeetingLayout>("auto");
  const [spotlightId, setSpotlightId] = useState(remoteParticipant.id);
  const [message, setMessage] = useState("");
  const [sendingMessage, setSendingMessage] = useState(false);
  const [contactQuery, setContactQuery] = useState("");
  const [contacts, setContacts] = useState<CallParticipantProfile[]>([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactsError, setContactsError] = useState("");
  const [invitingUserId, setInvitingUserId] = useState<string | null>(null);
  const [selectedAudioOutputId, setSelectedAudioOutputId] = useState("");
  const [audioOutputError, setAudioOutputError] = useState<string | null>(null);
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const [holdPending, setHoldPending] = useState(false);
  const [notes, setNotes] = useState("");

  const participants = useMemo(() => {
    const fromCall = call.participants?.length
      ? call.participants
      : [{ id: currentUserId, displayName: "You" }, remoteParticipant];
    if (fromCall.some((participant) => participant.id === currentUserId)) return fromCall;
    return [{ id: currentUserId, displayName: "You" }, ...fromCall];
  }, [call.participants, currentUserId, remoteParticipant]);
  const participantCount = participants.length;
  const pendingCount = call.pendingParticipants?.length ?? 0;
  const canInvite = !call.heldBy && participantCount + pendingCount < 4;
  const isHeldByCurrentUser = call.heldBy === currentUserId;
  const heldByName = participants.find((participant) => participant.id === call.heldBy)?.displayName ?? "Another participant";
  const statusLabel =
    status === "CONNECTING"
      ? "Connecting"
      : status === "RECONNECTING"
      ? "Reconnecting"
      : call.heldBy
      ? "On hold"
      : formatCallDuration(durationSeconds);
  const callMessages = call.messages ?? [];
  const localHandRaised = call.raisedHands?.includes(currentUserId) ?? false;
  const hasSpeakerSelection = Boolean(
    typeof HTMLMediaElement !== "undefined" &&
    "setSinkId" in HTMLMediaElement.prototype
  );
  const visibleError = callError ?? mediaError ?? audioOutputError ?? fullscreenError;

  const tiles: MeetingParticipantTile[] = participants.map((participant) => {
    const isLocal = participant.id === currentUserId;
    const state = call.participantMediaStates?.find((item) => item.id === participant.id);
    const primaryRemote = participant.id === remoteParticipant.id;
    return {
      id: participant.id,
      name: participant.displayName,
      avatarUrl: participant.avatarUrl,
      stream: isLocal
        ? screenSharing ? screenShareStream : localStream
        : remoteStreams[participant.id] ?? (primaryRemote ? remoteStream : null),
      videoEnabled: isLocal
        ? screenSharing || cameraEnabled
        : state?.cameraEnabled ?? (primaryRemote ? remoteCameraEnabled : call.callType === "VIDEO"),
      micMuted: isLocal ? micMuted : state?.micMuted ?? (primaryRemote && remoteMicMuted),
      handRaised: call.raisedHands?.includes(participant.id) ?? false,
      local: isLocal,
      screenSharing: isLocal ? screenSharing : Boolean(state?.screenSharing),
    };
  });

  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  useEffect(() => {
    if (messageListRef.current) messageListRef.current.scrollTop = messageListRef.current.scrollHeight;
  }, [callMessages.length]);

  useEffect(() => {
    if (!showAddPerson) return;
    let active = true;
    const timer = setTimeout(() => {
      setContactsLoading(true);
      setContactsError("");
      void searchContacts(contactQuery.trim())
        .then((people) => {
          if (!active) return;
          const currentIds = new Set([
            currentUserId,
            ...participants.map((participant) => participant.id),
            ...(call.pendingParticipants ?? []).map((participant) => participant.id),
          ]);
          setContacts(people.filter((person) => !currentIds.has(person.id)));
        })
        .catch((error: unknown) => {
          if (active) setContactsError(error instanceof Error ? error.message : "Could not load contacts.");
        })
        .finally(() => {
          if (active) setContactsLoading(false);
        });
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [call.pendingParticipants, contactQuery, currentUserId, participants, searchContacts, showAddPerson]);

  useEffect(() => {
    if (!selectedAudioOutputId || !containerRef.current) return;
    const audioElements = Array.from(containerRef.current.querySelectorAll<HTMLAudioElement>("audio[data-call-remote-audio]"));
    const setSinkId = async () => {
      if (!hasSpeakerSelection) return;
      try {
        await Promise.all(audioElements.map((audio) => {
          if ("setSinkId" in audio && typeof audio.setSinkId === "function") {
            return audio.setSinkId(selectedAudioOutputId);
          }
          return Promise.resolve();
        }));
      } catch (error) {
        setAudioOutputError(error instanceof Error ? error.message : "Could not select this speaker.");
      }
    };
    void setSinkId();
  }, [hasSpeakerSelection, remoteStreams, selectedAudioOutputId]);

  const togglePanel = (next: Exclude<MeetingPanel, null>) => {
    setShowDevices(false);
    setShowMore(false);
    setShowReactions(false);
    setShowAddPerson(false);
    setPanel((current) => current === next ? null : next);
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && !containerRef.current?.requestFullscreen) {
        setFullscreenError("Fullscreen is not supported by this browser.");
        return;
      }
      if (!document.fullscreenElement && containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
      setFullscreenError(null);
    } catch {
      setFullscreenError("Could not change fullscreen mode. Check your browser permissions.");
    }
  };

  const submitMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!message.trim() || sendingMessage) return;
    setSendingMessage(true);
    try {
      if (await onSendMessage(message)) setMessage("");
    } finally {
      setSendingMessage(false);
    }
  };

  const invitePerson = async (person: CallParticipantProfile) => {
    setInvitingUserId(person.id);
    setContactsError("");
    try {
      if (await onInviteParticipant(person.id)) {
        setContacts((current) => current.filter((contact) => contact.id !== person.id));
      }
    } catch (error) {
      setContactsError(error instanceof Error && error.message ? error.message : "Could not invite this person. Check your connection and try again.");
    } finally {
      setInvitingUserId(null);
    }
  };

  const changeAudioOutput = async (deviceId: string) => {
    if (!hasSpeakerSelection) {
      setAudioOutputError("Speaker selection is not supported by this browser. The system default will be used.");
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

  const toggleHold = async () => {
    if (holdPending) return;
    setHoldPending(true);
    try {
      await onToggleHold();
    } finally {
      setHoldPending(false);
    }
  };

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Active ${call.callType.toLowerCase()} call with ${remoteParticipant.displayName}`}
      className="call-overlay call-meeting-overlay fixed inset-0 z-50 flex flex-col overflow-hidden"
    >
      <header className="call-meeting-header call-panel glass-panel">
        <div className="call-meeting-heading">
          <div className="call-meeting-mark" aria-hidden="true">C</div>
          <div className="min-w-0">
            <h1 className="call-meeting-title">{remoteParticipant.displayName}{participantCount > 2 ? "’s call" : ""}</h1>
            <p className="call-meeting-subtitle">
              <span className={`call-meeting-status-dot ${status === "RECONNECTING" ? "call-meeting-status-dot--warning" : ""}`} />
              {statusLabel}
              <span aria-hidden="true">·</span>
              <span>{participantCount} participants</span>
            </p>
          </div>
        </div>
        <div className="call-meeting-header-actions">
          <span className={`call-meeting-quality call-quality--${connectionQuality}`} aria-label={`Connection quality: ${connectionQuality}`}>
            <Wifi size={15} aria-hidden="true" />
            <span>{status === "RECONNECTING" ? "Reconnecting" : connectionQuality}</span>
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
          <button type="button" className="call-meeting-icon-button" aria-label="Meeting details" title="Meeting details" onClick={() => togglePanel("details")}>
            <Info size={18} aria-hidden="true" />
          </button>
          <button type="button" className="call-meeting-icon-button" aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"} title={isFullscreen ? "Exit fullscreen" : "Fullscreen"} onClick={() => void toggleFullscreen()}>
            {isFullscreen ? <Minimize2 size={18} aria-hidden="true" /> : <Maximize2 size={18} aria-hidden="true" />}
          </button>
        </div>
      </header>

      <main className={`call-meeting-body ${panel ? "call-meeting-body--panel-open" : ""}`}>
        <section className="call-meeting-stage" aria-label="Call meeting area">
          <MeetingParticipantGrid
            participants={tiles}
            layout={layout}
            spotlightId={spotlightId}
            onSpotlight={setSpotlightId}
          />
          {latestReaction && (
            <div key={latestReaction.id} aria-live="polite" className="call-meeting-reaction">
              <span aria-hidden="true">{latestReaction.reaction}</span>
              <span className="sr-only">{participants.find((participant) => participant.id === latestReaction.userId)?.displayName ?? "A participant"} reacted</span>
            </div>
          )}

          {showDevices && (
            <section className="call-meeting-popover call-panel glass-panel" aria-label="Audio and video settings">
              <div className="call-meeting-popover-heading">
                <h2>Devices</h2>
                <button type="button" className="call-meeting-icon-button" aria-label="Close device settings" onClick={() => setShowDevices(false)}><X size={16} /></button>
              </div>
              {devices.audioInputs.length > 0 ? (
                <label className="call-meeting-field">
                  <span>Microphone</span>
                  <select aria-label="Select microphone" value={selectedAudioInputId} onChange={(event) => onSwitchMicrophone(event.target.value)}>
                    {devices.audioInputs.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>)}
                  </select>
                </label>
              ) : <p className="call-meeting-hint">No microphone is currently available. Check the browser permission and device connection.</p>}
              {devices.videoInputs.length > 0 && (
                <label className="call-meeting-field">
                  <span>Camera</span>
                  <select aria-label="Select camera" value={selectedVideoInputId} onChange={(event) => onSwitchCamera(event.target.value)}>
                    {devices.videoInputs.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || `Camera ${index + 1}`}</option>)}
                  </select>
                </label>
              )}
              {devices.audioOutputs.length > 0 && hasSpeakerSelection ? (
                <label className="call-meeting-field">
                  <span>Speaker</span>
                  <select aria-label="Select audio output" value={selectedAudioOutputId} onChange={(event) => void changeAudioOutput(event.target.value)}>
                    <option value="">System default</option>
                    {devices.audioOutputs.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || `Speaker ${index + 1}`}</option>)}
                  </select>
                </label>
              ) : (
                <p className="call-meeting-hint">Speaker selection is not supported here; audio uses the system default.</p>
              )}
              <p className="call-meeting-hint">Allow microphone and camera access in your browser to see available devices and previews.</p>
            </section>
          )}

          {showMore && (
            <section className="call-meeting-popover call-meeting-more-menu call-panel glass-panel" aria-label="More call options">
              <div className="call-meeting-popover-heading">
                <h2>More options</h2>
                <button type="button" className="call-meeting-icon-button" aria-label="Close more options" onClick={() => setShowMore(false)}><X size={16} /></button>
              </div>
              <button type="button" className="call-meeting-menu-item" onClick={() => { setShowMore(false); setShowDevices(true); }}>
                <Settings2 size={17} /> Audio and video settings
              </button>
              <button type="button" className="call-meeting-menu-item" onClick={() => void toggleFullscreen()}>
                {isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
                {isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              </button>
            </section>
          )}

          {showAddPerson && (
            <section className="call-meeting-popover call-meeting-invite call-panel glass-panel" aria-label="Add person to call" role="dialog" aria-modal="true">
              <div className="call-meeting-popover-heading">
                <div>
                  <h2>Add people</h2>
                  <p>{participantCount + pendingCount}/4 participants</p>
                </div>
                <button type="button" className="call-meeting-icon-button" aria-label="Close invite panel" onClick={() => setShowAddPerson(false)}><X size={16} /></button>
              </div>
              <label className="call-contact-search">
                <Search size={16} aria-hidden="true" />
                <input type="search" aria-label="Search people to add" value={contactQuery} onChange={(event) => setContactQuery(event.target.value)} placeholder="Search people" autoFocus />
              </label>
              {call.pendingParticipants?.length ? <p className="call-meeting-hint">Waiting for {call.pendingParticipants.map((item) => item.displayName).join(", ")}…</p> : null}
              {contactsLoading ? (
                <div className="call-contact-empty"><LoaderCircle size={16} className="animate-spin" /> Searching…</div>
              ) : contactsError ? (
                <p className="call-contact-empty call-contact-error" role="alert">{contactsError}</p>
              ) : !canInvite ? (
                <p className="call-contact-empty">This call has reached its four-person limit.</p>
              ) : contacts.length === 0 ? (
                <p className="call-contact-empty">No people found.</p>
              ) : (
                <ul className="call-contact-list">
                  {contacts.map((person) => (
                    <li key={person.id}>
                      <div className="call-contact-person"><AvatarBadge name={person.displayName} avatarUrl={person.avatarUrl} size="sm" /><span>{person.displayName}</span></div>
                      <button type="button" className="call-contact-invite" aria-label={`Invite ${person.displayName}`} disabled={Boolean(invitingUserId)} onClick={() => void invitePerson(person)}>
                        {invitingUserId === person.id ? <LoaderCircle size={16} className="animate-spin" /> : call.pendingParticipants?.some((item) => item.id === person.id) ? <Check size={16} /> : <Users size={16} />}
                        {call.pendingParticipants?.some((item) => item.id === person.id) ? "Invited" : "Add"}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {visibleError && <p className="call-meeting-error" role="alert"><AlertTriangle size={16} />{visibleError}</p>}
          {call.heldBy && <p className="call-meeting-hold-state" role="status">{isHeldByCurrentUser ? "You put the call on hold" : `${heldByName} put the call on hold`}</p>}
        </section>

        {panel && (
          <aside className="call-meeting-side-panel call-panel glass-panel" aria-label={panel === "chat" ? "In-call chat" : panel === "participants" ? "Participants" : "Meeting details"}>
            <div className="call-meeting-panel-heading">
              <div>
                <h2>{panel === "chat" ? "In-call chat" : panel === "participants" ? "Participants" : "Meeting details"}</h2>
                <p>{panel === "chat" ? "Messages are only visible during this call." : `${participantCount} of 4 participants`}</p>
              </div>
              <button type="button" className="call-meeting-icon-button" aria-label="Close panel" onClick={() => setPanel(null)}><X size={18} /></button>
            </div>

            {panel === "participants" && (
              <div className="call-meeting-participant-list">
                {participants.map((participant) => {
                  const state = call.participantMediaStates?.find((item) => item.id === participant.id);
                  const isLocal = participant.id === currentUserId;
                  const muted = isLocal ? micMuted : state?.micMuted ?? (participant.id === remoteParticipant.id && remoteMicMuted);
                  const cameraOn = isLocal ? cameraEnabled || screenSharing : state?.cameraEnabled ?? (participant.id === remoteParticipant.id ? remoteCameraEnabled : call.callType === "VIDEO");
                  return (
                    <div className="call-meeting-participant-row" key={participant.id}>
                      <AvatarBadge name={participant.displayName} avatarUrl={participant.avatarUrl} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate">{participant.displayName}{isLocal ? " (you)" : ""}</p>
                        <span>{muted ? "Microphone off" : "Microphone on"} · {cameraOn ? "Camera on" : "Camera off"}{state?.screenSharing ? " · Presenting" : ""}</span>
                      </div>
                      {call.raisedHands?.includes(participant.id) && <Hand size={17} className="call-text-accent" aria-label={`${participant.displayName} raised hand`} />}
                    </div>
                  );
                })}
                {call.pendingParticipants?.map((participant) => (
                  <div className="call-meeting-participant-row" key={participant.id}>
                    <AvatarBadge name={participant.displayName} avatarUrl={participant.avatarUrl} size="sm" />
                    <div className="min-w-0 flex-1"><p className="truncate">{participant.displayName}</p><span>Invited · waiting to join</span></div>
                  </div>
                ))}
              </div>
            )}

            {panel === "chat" && (
              <>
                <div ref={messageListRef} className="call-meeting-chat-messages" aria-live="polite">
                  {callMessages.map((item) => (
                    <article className="call-meeting-chat-message" key={item.id}>
                      <div><strong>{item.senderName}</strong><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></div>
                      <p>{item.text}</p>
                    </article>
                  ))}
                  {callMessages.length === 0 && <p className="call-meeting-empty">Messages here are only visible to this call’s participants.</p>}
                </div>
                <form className="call-meeting-chat-form" onSubmit={(event) => void submitMessage(event)}>
                  <textarea aria-label="In-call message" value={message} onChange={(event) => setMessage(event.target.value)} maxLength={1000} rows={2} placeholder="Send a message" />
                  <button type="submit" className="call-meeting-send-button" aria-label="Send in-call message" disabled={sendingMessage || !message.trim()}>Send</button>
                </form>
              </>
            )}

            {panel === "details" && (
              <div className="call-meeting-details">
                <dl>
                  <div><dt>Call type</dt><dd>{call.callType === "VIDEO" ? "Video call" : "Audio call"}</dd></div>
                  <div><dt>Duration</dt><dd>{status === "CONNECTING" || status === "RECONNECTING" ? statusLabel : formatCallDuration(durationSeconds)}</dd></div>
                  <div><dt>Participants</dt><dd>{participantCount} of 4</dd></div>
                  <div><dt>Connection</dt><dd className="capitalize">{connectionQuality}</dd></div>
                  <div><dt>Call ID</dt><dd className="call-meeting-id">{call.callId}</dd></div>
                </dl>
                <label className="call-meeting-field call-meeting-notes">
                  <span>Private note</span>
                  <textarea aria-label="Private in-call note" value={notes} onChange={(event) => setNotes(event.target.value)} rows={4} placeholder="Only visible to you" />
                </label>
              </div>
            )}
          </aside>
        )}
      </main>

      {latestReaction && (
        <div key={`reaction-control-${latestReaction.id}`} className="call-meeting-reaction-floating" aria-hidden="true">
          {latestReaction.reaction}
        </div>
      )}

      {showReactions && (
        <div className="call-meeting-reaction-picker call-panel glass-panel" role="group" aria-label="Quick reactions">
          {REACTIONS.map((reaction) => (
            <button key={reaction} type="button" aria-label={`Send ${reaction} reaction`} title={`Send ${reaction}`} onClick={() => { void onSendReaction(reaction); setShowReactions(false); }}>
              {reaction}
            </button>
          ))}
        </div>
      )}

      <footer className="call-meeting-toolbar call-panel glass-panel pb-[max(0.55rem,env(safe-area-inset-bottom))]" aria-label="Call controls">
        <div className="call-meeting-toolbar-cluster">
          <button type="button" className="call-meeting-tool" aria-label="Participants" aria-pressed={panel === "participants"} title="Participants" onClick={() => togglePanel("participants")}>
            <Users size={20} /><span>{participantCount}</span>
          </button>
          <button type="button" className="call-meeting-tool" aria-label="In-call chat" aria-pressed={panel === "chat"} title="In-call chat" onClick={() => togglePanel("chat")}><MessageSquare size={20} /></button>
          <button type="button" className="call-meeting-tool call-meeting-add-member" aria-label="Add member to call" title={canInvite ? "Add member" : "Call has reached its four-person limit"} disabled={!canInvite} onClick={() => { setPanel(null); setShowAddPerson((visible) => !visible); }}><Users size={20} /><span className="call-meeting-tool-plus">+</span><span className="call-meeting-add-member-label">Add member</span></button>
        </div>

        <div className={`call-meeting-toolbar-cluster call-meeting-primary-tools ${call.callType === "AUDIO" && !cameraEnabled && !remoteCameraEnabled ? "call-audio-controls" : ""}`}>
          <button type="button" className={`call-meeting-tool call-meeting-primary min-w-12 min-h-12 ${micMuted ? "call-meeting-tool--muted" : ""}`} aria-label={micMuted ? "Unmute microphone" : "Mute microphone"} aria-pressed={micMuted} title={micMuted ? "Unmute microphone" : "Mute microphone"} onClick={onToggleMute}>
            {micMuted ? <MicOff size={20} /> : <Mic size={20} />}
          </button>
          <button type="button" className={`call-meeting-tool call-meeting-primary ${!cameraEnabled ? "call-meeting-tool--muted" : ""}`} aria-label={cameraEnabled ? "Turn off camera" : "Turn on camera"} aria-pressed={cameraEnabled} title={cameraEnabled ? "Turn off camera" : "Turn on camera"} onClick={onToggleCamera}>
            {cameraEnabled ? <Video size={20} /> : <VideoOff size={20} />}
          </button>
          <button type="button" className={`call-meeting-tool call-meeting-primary ${screenSharing ? "call-meeting-tool--active" : ""}`} aria-label={screenSharing ? "Stop sharing screen" : screenShareStarting ? "Starting screen share" : screenShareUnavailableReason ? "Screen sharing unavailable" : "Share screen"} aria-pressed={screenSharing} title={screenShareUnavailableReason ?? (screenSharing ? "Stop sharing screen" : "Share screen")} disabled={screenShareStarting || Boolean(screenShareUnavailableReason)} onClick={onToggleScreenShare}>
            <MonitorUp size={20} />
          </button>
          <button type="button" className={`call-meeting-tool call-meeting-primary ${localHandRaised ? "call-meeting-tool--active" : ""}`} aria-label={localHandRaised ? "Lower hand" : "Raise hand"} aria-pressed={localHandRaised} title={localHandRaised ? "Lower hand" : "Raise hand"} onClick={() => void onToggleHandRaise()}>
            <Hand size={20} />
          </button>
          <button type="button" className={`call-meeting-tool call-meeting-primary ${showReactions ? "call-meeting-tool--active" : ""}`} aria-label="Reactions" aria-pressed={showReactions} title="Reactions" onClick={() => { setShowReactions((value) => !value); setShowMore(false); }}>
            <span aria-hidden="true">☺</span>
          </button>
        </div>

        <div className="call-meeting-toolbar-cluster">
          <button type="button" className="call-meeting-tool" aria-label="Audio output settings" aria-pressed={showDevices} title="Audio and video settings" onClick={() => { setPanel(null); setShowDevices((value) => !value); }}><Settings2 size={20} /></button>
          <button type="button" className="call-meeting-tool" aria-label="Open in-call notes" title="Private notes" onClick={() => togglePanel("details")}><FileText size={20} /></button>
          <button type="button" className={`call-meeting-tool ${showMore ? "call-meeting-tool--active" : ""}`} aria-label="More options" aria-pressed={showMore} title="More options" onClick={() => { setShowMore((value) => !value); setShowDevices(false); }}><MoreHorizontal size={20} /></button>
          {call.callType === "AUDIO" && participantCount === 2 && (
            <button type="button" className={`call-meeting-tool ${call.heldBy ? "call-meeting-tool--muted" : ""}`} aria-label={isHeldByCurrentUser ? "Resume call" : call.heldBy ? `Call on hold by ${heldByName}` : "Put call on hold"} aria-pressed={Boolean(call.heldBy)} disabled={holdPending || status !== "CONNECTED" || Boolean(call.heldBy && !isHeldByCurrentUser)} title={isHeldByCurrentUser ? "Resume call" : "Put call on hold"} onClick={() => void toggleHold()}>
              {isHeldByCurrentUser ? <Play size={20} /> : <Pause size={20} />}
            </button>
          )}
          <button type="button" className="call-meeting-tool call-meeting-leave" aria-label="End call" title="Leave call" onClick={onEndCall}><PhoneOff size={20} /></button>
        </div>
      </footer>
    </div>
  );
}
