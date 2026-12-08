import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  EyeOff,
  FileText,
  Ghost,
  Image as ImageIcon,
  Info,
  LoaderCircle,
  Lock,
  MoreVertical,
  Paperclip,
  Phone,
  PhoneCall,
  Pin,
  RefreshCw,
  Reply,
  Search,
  Send,
  Shield,
  Smile,
  Sparkles,
  Upload,
  Wifi,
  WifiOff,
  Video,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import type { Socket } from "socket.io-client";
import { useCalling } from "@cipherchat-calling/client";
import type {
  AttachmentMeta,
  CallActivityDto,
  ConversationSummary,
  GifMeta,
  MentionMeta,
  MessageDto,
  PublicUser,
  StickerMeta,
} from "@cipherchat/shared";
import { Avatar } from "./Avatar";
import { CallActivityCard } from "./CallActivityCard";
import { EmojiPicker } from "./EmojiPicker";
import { GifPicker } from "./GifPicker";
import { StickerPicker } from "./StickerPicker";
import {
  AttachmentView,
  ForwardModal,
  ImageLightbox,
  MessageContextMenu,
} from "./MessageExtras";
import {
  api,
  apiError,
  dayKey,
  formatDateDivider,
  formatFileSize,
  formatMessageTime,
  newRequestId,
  resolveAttachmentUrl,
} from "../lib/api";

type StagedFile = {
  localId: string;
  file: File;
  previewUrl?: string;
  status: "uploading" | "uploaded" | "error";
  progress: number;
  uploaded?: AttachmentMeta;
  error?: string;
};

type ActivePicker = "none" | "emoji" | "gif" | "sticker";

export function ChatPane({
  conversation,
  conversations,
  messages,
  setMessages,
  user,
  socket,
  onlineUserIds,
  typingUserIds,
  loading,
  nextCursor,
  loadingOlder,
  onLoadOlder,
  onOpenSidebar,
  onOpenInfo,
  onConversationUpdated,
  highlightMessageId,
}: {
  conversation: ConversationSummary;
  conversations: ConversationSummary[];
  messages: MessageDto[];
  setMessages: React.Dispatch<React.SetStateAction<MessageDto[]>>;
  user: PublicUser;
  socket: Socket | null;
  onlineUserIds: Set<string>;
  typingUserIds: string[];
  loading: boolean;
  nextCursor: string | null;
  loadingOlder: boolean;
  onLoadOlder: () => Promise<void>;
  onOpenSidebar: () => void;
  onOpenInfo: () => void;
  onConversationUpdated: () => Promise<void>;
  highlightMessageId?: string | null;
}) {
  const [text, setText] = useState("");
  const [ghost, setGhost] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failedText, setFailedText] = useState("");
  const [seconds, setSeconds] = useState(3600);
  const [view, setView] = useState(10);
  const [activePicker, setActivePicker] = useState<ActivePicker>("none");

  const [replyTarget, setReplyTarget] = useState<{
    messageId: string;
    senderName: string;
    preview: string;
  } | null>(null);
  const [selectedMentions, setSelectedMentions] = useState<MentionMeta[]>([]);
  const [mentionQuery, setMentionQuery] = useState<{ start: number; query: string } | null>(null);
  const [mentionIdx, setMentionIdx] = useState(0);

  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
  const [pendingGif, setPendingGif] = useState<GifMeta | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState("");
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [callActivities, setCallActivities] = useState<CallActivityDto[]>([]);

  const [contextMenu, setContextMenu] = useState<{
    message: MessageDto;
    own: boolean;
    x: number;
    y: number;
  } | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [forwardMsg, setForwardMsg] = useState<MessageDto | null>(null);
  const [lightbox, setLightbox] = useState<{ url: string; name: string } | null>(null);

  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pickerContainerRef = useRef<HTMLDivElement>(null);
  const skipAutoScrollRef = useRef(false);
  const lastTypingSentRef = useRef<number>(0);
  const typingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messageNodeRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const isGroup = conversation.type === "group";
  const other = conversation.participant;
  const { callState, startAudioCall, startVideoCall, groupCallManager, groupCall } = useCalling();
  const callInProgress = callState !== "IDLE";
  const groupCallInProgress = Boolean(groupCall.call || groupCall.invite);
  const incomingGroupInvite = groupCall.invite?.conversationId === conversation.id ? groupCall.invite : null;
  const headerName = isGroup ? conversation.name ?? "Group Chat" : other.username;
  const participants = conversation.participants ?? [other, user];
  const memberCount = participants.length;
  const isOtherOnline = !isGroup && (onlineUserIds.has(other.id) || Boolean(other.online));

  const mentionCandidates = useMemo(() => {
    const others = participants.filter((p) => p.id !== user.id);
    if (!mentionQuery) return [];
    const q = mentionQuery.query.toLowerCase();
    return others.filter((p) => p.username.toLowerCase().includes(q));
  }, [participants, user.id, mentionQuery]);

  const typingNames = typingUserIds
    .filter((id) => id !== user.id)
    .map((id) => participants.find((p) => p.id === id)?.username ?? other.username);

  useEffect(() => {
    socket?.emit("conversation:join", conversation.id);
  }, [socket, conversation.id]);

  useEffect(() => {
    setCallActivities([]);
  }, [conversation.id]);

  useEffect(() => {
    let active = true;
    if (isGroup) {
      setCallActivities([]);
      return () => {
        active = false;
      };
    }
    if (
      callState !== "IDLE" &&
      !["REJECTED", "BUSY", "MISSED", "CANCELLED", "ENDED", "FAILED"].includes(callState)
    ) {
      return;
    }
    setCallActivities([]);

    void api
      .get<{ activities: CallActivityDto[] }>(`/conversations/${conversation.id}/call-activities`)
      .then(({ data }) => {
        if (active) setCallActivities(data.activities);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setCallActivities([]);
        toast.error(apiError(error));
      });

    return () => {
      active = false;
    };
  }, [conversation.id, isGroup, callState]);

  useEffect(() => {
    if (isGroup) void groupCallManager.findActive(conversation.id);
  }, [conversation.id, groupCallManager, isGroup]);

  useEffect(() => {
    setGhost(false);
    setActivePicker("none");
    setReplyTarget(null);
    setSelectedMentions([]);
    setMentionQuery(null);
    setPendingGif(null);
    setStagedFiles((prev) => {
      prev.forEach((f) => {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      });
      return [];
    });
    setFailedText("");
    setChatSearchOpen(false);
    setChatSearchQuery("");
    setContextMenu(null);
    setEditingMessageId(null);
  }, [conversation.id]);

  useEffect(() => {
    if (activePicker === "none") return;
    const closeOnOutside = (e: MouseEvent) => {
      if (pickerContainerRef.current && !pickerContainerRef.current.contains(e.target as Node)) {
        setActivePicker("none");
      }
    };
    document.addEventListener("mousedown", closeOnOutside);
    return () => document.removeEventListener("mousedown", closeOnOutside);
  }, [activePicker]);

  useEffect(() => {
    if (!highlightMessageId) return;
    const node = messageNodeRefs.current.get(highlightMessageId);
    if (!node) return;
    node.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedMsgId(highlightMessageId);
    const timer = setTimeout(() => {
      setHighlightedMsgId((curr) => (curr === highlightMessageId ? null : curr));
    }, 2000);
    return () => clearTimeout(timer);
  }, [highlightMessageId, messages.length]);

  useEffect(() => {
    if (skipAutoScrollRef.current) {
      skipAutoScrollRef.current = false;
      return;
    }
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, callActivities.length, conversation.id, typingNames.length]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [text]);

  useEffect(() => {
    return () => {
      if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
    };
  }, []);

  const emitTypingStop = () => {
    if (typingStopTimerRef.current) {
      clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }
    if (lastTypingSentRef.current > 0) {
      lastTypingSentRef.current = 0;
      socket?.emit("typing:stop", { conversationId: conversation.id });
    }
  };

  const detectMentionQuery = (value: string, cursorPos: number | null) => {
    const pos = cursorPos ?? value.length;
    const beforeCursor = value.slice(0, pos);
    const match = beforeCursor.match(/(?:^|\s)@([^\s@]{0,32})$/);
    if (match) {
      const start = pos - match[1].length - 1;
      setMentionQuery({ start, query: match[1] });
      setMentionIdx(0);
    } else {
      setMentionQuery(null);
    }
  };

  const handleComposerChange = (value: string, cursorPos?: number | null) => {
    setText(value);
    detectMentionQuery(value, cursorPos ?? value.length);

    if (!socket?.connected) return;
    if (!value.trim()) {
      emitTypingStop();
      return;
    }
    const now = Date.now();
    if (now - lastTypingSentRef.current > 1500) {
      lastTypingSentRef.current = now;
      socket.emit("typing:start", { conversationId: conversation.id });
    }
    if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
    typingStopTimerRef.current = setTimeout(emitTypingStop, 2200);
  };

  const insertEmojiAtCursor = (emoji: string) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = `${text.slice(0, start)}${emoji}${text.slice(end)}`;
    const nextCursor = start + emoji.length;
    handleComposerChange(next, nextCursor);
    requestAnimationFrame(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const applyMentionSelection = (target: PublicUser) => {
    if (!mentionQuery) return;
    const el = inputRef.current;
    const cursor = el?.selectionStart ?? text.length;
    const insertion = `@${target.username} `;
    const next = `${text.slice(0, mentionQuery.start)}${insertion}${text.slice(cursor)}`;
    const nextCursor = mentionQuery.start + insertion.length;

    setSelectedMentions((prev) =>
      prev.some((m) => m.userId === target.id)
        ? prev
        : [...prev, { userId: target.id, username: target.username }]
    );
    setMentionQuery(null);
    setText(next);
    requestAnimationFrame(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const uploadSingleFile = async (staged: StagedFile) => {
    const formData = new FormData();
    formData.append("files", staged.file, staged.file.name);
    setStagedFiles((curr) =>
      curr.map((f) =>
        f.localId === staged.localId ? { ...f, status: "uploading", progress: 0, error: undefined } : f
      )
    );

    try {
      const res = await api.post(`/conversations/${conversation.id}/attachments`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: (evt) => {
          const pct = evt.total ? Math.round((evt.loaded / evt.total) * 100) : 50;
          setStagedFiles((curr) =>
            curr.map((f) => (f.localId === staged.localId ? { ...f, progress: pct } : f))
          );
        },
      });
      const uploaded = res.data.attachments?.[0] as AttachmentMeta | undefined;
      setStagedFiles((curr) =>
        curr.map((f) =>
          f.localId === staged.localId
            ? { ...f, status: "uploaded", progress: 100, uploaded }
            : f
        )
      );
    } catch (err) {
      const msg = apiError(err);
      setStagedFiles((curr) =>
        curr.map((f) =>
          f.localId === staged.localId ? { ...f, status: "error", error: msg } : f
        )
      );
      toast.error(msg);
    }
  };

  const stageAndUploadFiles = (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    const limit = ghost ? 1 : 5;
    const availableSlots = Math.max(0, limit - stagedFiles.length);
    if (availableSlots === 0) {
      toast.error(ghost ? "Ghost Mode supports 1 attachment per message." : "Up to 5 attachments per message.");
      return;
    }
    const chosen = list.slice(0, availableSlots);
    if (list.length > availableSlots) {
      toast.error(ghost ? "Ghost Mode supports 1 attachment per message." : "Up to 5 attachments per message.");
    }
    const newItems: StagedFile[] = chosen.map((file) => ({
      localId: newRequestId(),
      file,
      previewUrl: file.type.startsWith("image/") || file.type.startsWith("video/")
        ? URL.createObjectURL(file)
        : undefined,
      status: "uploading",
      progress: 0,
    }));
    setStagedFiles((prev) => [...prev, ...newItems]);
    for (const item of newItems) {
      void uploadSingleFile(item);
    }
  };

  const removeStagedFile = (localId: string) => {
    setStagedFiles((prev) => {
      const target = prev.find((f) => f.localId === localId);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.localId !== localId);
    });
  };

  const uploadedAttachmentIds = stagedFiles
    .filter((f) => f.status === "uploaded" && f.uploaded)
    .map((f) => f.uploaded!.id);
  const anyUploading = stagedFiles.some((f) => f.status === "uploading");
  const canSend =
    !busy &&
    !anyUploading &&
    (text.trim().length > 0 || uploadedAttachmentIds.length > 0 || pendingGif !== null);

  const send = async () => {
    const trimmed = text.trim();
    if (!canSend) return;
    if (ghost && !trimmed && uploadedAttachmentIds.length === 0) return;

    emitTypingStop();
    setBusy(true);
    const id = newRequestId();
    const activeMentions = selectedMentions
      .filter((m) => trimmed.includes(`@${m.username}`))
      .map((m) => m.userId);

    try {
      const path = ghost
        ? `/conversations/${conversation.id}/ghost`
        : `/conversations/${conversation.id}/messages`;
      const payload = ghost
        ? {
            ...(trimmed ? { text: trimmed } : {}),
            ...(uploadedAttachmentIds[0] ? { attachmentId: uploadedAttachmentIds[0] } : {}),
            expiresInSeconds: seconds,
            viewDurationSeconds: view,
          }
        : {
            ...(trimmed ? { text: trimmed } : {}),
            ...(uploadedAttachmentIds.length ? { attachmentIds: uploadedAttachmentIds } : {}),
            ...(pendingGif ? { gif: pendingGif } : {}),
            ...(replyTarget ? { replyToId: replyTarget.messageId } : {}),
            ...(activeMentions.length ? { mentionUserIds: activeMentions } : {}),
            requestId: id,
          };

      const response = await api.post(path, payload);
      setMessages((current) =>
        current.some((item) => item.id === response.data.message.id)
          ? current
          : [...current, response.data.message]
      );
      setText("");
      setFailedText("");
      setGhost(false);
      setReplyTarget(null);
      setSelectedMentions([]);
      setMentionQuery(null);
      setPendingGif(null);
      setStagedFiles((prev) => {
        prev.forEach((f) => {
          if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
        });
        return [];
      });
      navigator.vibrate?.(8);
    } catch (error) {
      if (trimmed) setFailedText(trimmed);
      toast.error(apiError(error));
    } finally {
      setBusy(false);
    }
  };

  const sendSticker = async (sticker: StickerMeta) => {
    if (busy) return;
    setActivePicker("none");
    setBusy(true);
    try {
      const response = await api.post(`/conversations/${conversation.id}/messages`, {
        stickerId: sticker.id,
        ...(replyTarget ? { replyToId: replyTarget.messageId } : {}),
        requestId: newRequestId(),
      });
      setMessages((current) =>
        current.some((item) => item.id === response.data.message.id)
          ? current
          : [...current, response.data.message]
      );
      setReplyTarget(null);
    } catch (error) {
      toast.error(apiError(error));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleGhost = () => {
    if (!ghost && (stagedFiles.length > 1 || pendingGif)) {
      toast("Ghost Mode supports up to 1 image or document attachment (clear GIF or extra files first).");
      return;
    }
    setGhost((v) => !v);
    setActivePicker("none");
  };

  const handleTogglePin = async () => {
    try {
      await api.patch(`/conversations/${conversation.id}/pin`, { pinned: !conversation.pinned });
      await onConversationUpdated();
      toast.success(conversation.pinned ? "Unpinned conversation" : "Pinned conversation");
    } catch (err) {
      toast.error(apiError(err));
    }
  };

  const canPinMessages = !isGroup || conversation.creatorId === user.id;

  const toggleMessagePin = async (messageId: string, currentlyPinned: boolean) => {
    try {
      if (currentlyPinned) {
        await api.delete(`/conversations/${conversation.id}/pins/${messageId}`);
        toast.success("Message unpinned");
      } else {
        await api.post(`/conversations/${conversation.id}/pins/${messageId}`);
        toast.success("Message pinned");
      }
      await onConversationUpdated();
    } catch (err) {
      toast.error(apiError(err));
    }
  };

  const reportMessage = async (message: MessageDto) => {
    try {
      await api.post("/reports", {
        targetUserId: message.senderId,
        conversationId: conversation.id,
        messageId: message.id,
        reason: "Reported from conversation",
      });
      toast.success("Message reported for moderation review");
    } catch (err) {
      toast.error(apiError(err));
    }
  };

  const scrollToMessage = (targetId: string) => {
    const node = messageNodeRefs.current.get(targetId);
    if (!node) {
      toast("Original message is outside the loaded history.");
      return;
    }
    node.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedMsgId(targetId);
    setTimeout(() => {
      setHighlightedMsgId((curr) => (curr === targetId ? null : curr));
    }, 1800);
  };

  const triggerReplyFor = (message: MessageDto) => {
    const sender = participantLookup(message.senderId);
    const preview =
      message.body ??
      (message.kind === "ghost"
        ? "Ghost Message"
        : message.kind === "gif"
        ? "GIF"
        : message.kind === "sticker"
        ? `Sticker: ${message.sticker?.label ?? ""}`
        : message.attachments?.[0]?.originalName ?? message.kind);
    setReplyTarget({
      messageId: message.id,
      senderName: sender?.username ?? other.username,
      preview,
    });
    inputRef.current?.focus();
  };

  const toggleReaction = async (messageId: string, emoji: string) => {
    try {
      const res = await api.post(`/messages/${messageId}/reactions`, { emoji });
      setMessages((curr) => curr.map((m) => (m.id === messageId ? res.data.message : m)));
    } catch (err) {
      toast.error(apiError(err));
    }
  };

  const handleLoadOlder = async () => {
    skipAutoScrollRef.current = true;
    await onLoadOlder();
  };

  const participantLookup = (senderId: string): PublicUser | undefined => {
    if (senderId === user.id) return user;
    if (!isGroup && senderId === other.id) return other;
    return participants.find((p) => p.id === senderId);
  };

  const filteredMessages = chatSearchQuery.trim()
    ? messages.filter((m) =>
        (m.body ?? "").toLowerCase().includes(chatSearchQuery.trim().toLowerCase())
      )
    : messages;
  const timelineItems: Array<
    | { type: "message"; id: string; createdAt: string; message: MessageDto }
    | { type: "call"; id: string; createdAt: string; activity: CallActivityDto }
  > = [
    ...filteredMessages.map((message) => ({
      type: "message" as const,
      id: message.id,
      createdAt: message.createdAt,
      message,
    })),
    ...(!chatSearchQuery.trim() && !isGroup
      ? callActivities.map((activity) => ({
          type: "call" as const,
          id: activity.id,
          createdAt: activity.createdAt,
          activity,
        }))
      : []),
  ].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  return (
    <section
      aria-label="Active conversation"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragActive(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        if (e.dataTransfer.files?.length) {
          stageAndUploadFiles(e.dataTransfer.files);
        }
      }}
      className="glass-conversation flex flex-col justify-between p-space-3 sm:p-space-4 gap-space-3 sm:gap-space-4 relative theme-fade min-h-0 flex-1 overflow-hidden"
    >
      {/* Drag & drop overlay */}
      {dragActive && (
        <div className="absolute inset-3 z-30 rounded-window border-2 border-dashed border-light-primary dark:border-dark-primary bg-light-surface/85 dark:bg-dark-surface/85 backdrop-blur-md flex flex-col items-center justify-center gap-space-2 pointer-events-none">
          <Upload className="w-10 h-10 text-light-primary dark:text-dark-primary" aria-hidden="true" />
          <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
            Drop files to attach
          </p>
          <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
            Images, videos, audio, PDFs, and documents
          </p>
        </div>
      )}

      {/* Floating Glass Header Card */}
      <header className="glass-card rounded-bubble px-space-3 sm:px-space-4 py-space-3 flex items-center justify-between gap-space-3 z-10 shrink-0">
        <div className="flex items-center gap-space-3 min-w-0">
          <button
            type="button"
            aria-label="Open chats"
            onClick={onOpenSidebar}
            className="md:hidden ui-icon-btn bg-light-primary/10 dark:bg-white/10 text-light-primary dark:text-dark-on-surface"
          >
            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
          </button>

          <Avatar
            name={headerName}
            src={isGroup ? conversation.avatar : other.avatar}
            size="sm"
            presence={isOtherOnline}
            isGroup={isGroup && !conversation.avatar}
          />

          <div className="min-w-0">
            <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
              {headerName}
            </h2>
            <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary truncate">
              {typingNames.length > 0 ? (
                <span className="text-light-primary dark:text-dark-primary font-medium">
                  {typingNames.join(", ")} {typingNames.length === 1 ? "is" : "are"} typing…
                </span>
              ) : isGroup ? (
                `${memberCount} members · Group conversation`
              ) : isOtherOnline ? (
                "Active now"
              ) : (
                "Offline"
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-space-1.5 sm:gap-space-2 shrink-0">
          <span
            aria-live="polite"
            className={`hidden sm:inline-flex items-center gap-space-1.5 px-space-3 py-space-1.5 rounded-pill text-caption-sm font-mono uppercase ${
              socket?.connected
                ? "bg-online/15 text-[#147a32] dark:text-[#7ef09e]"
                : "bg-warning/15 text-[#9a5c00] dark:text-[#ffd28a]"
            }`}
          >
            {socket?.connected ? (
              <Wifi className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{socket?.connected ? "Live" : "Offline"}</span>
          </span>

          {isGroup ? (
            incomingGroupInvite ? (
              <button
                type="button"
                aria-label="Join group call"
                title="Join group call"
                disabled={callInProgress || Boolean(groupCall.call)}
                onClick={() => void groupCallManager.join(incomingGroupInvite.callId, incomingGroupInvite.callType)}
                className="ui-icon-btn bg-light-primary/10 dark:bg-white/10 text-light-primary dark:text-dark-on-surface disabled:opacity-40"
              >
                <PhoneCall className="w-[18px] h-[18px]" aria-hidden="true" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  aria-label={`Start audio group call in ${headerName}`}
                  title="Start audio group call"
                  disabled={callInProgress || groupCallInProgress}
                  onClick={() => void groupCallManager.start(conversation.id, "AUDIO").then((ok) => {
                    if (!ok) toast.error(groupCallManager.getSnapshot().error ?? "Could not start group call");
                  })}
                  className="ui-icon-btn bg-light-primary/10 dark:bg-white/10 text-light-primary dark:text-dark-on-surface disabled:opacity-40"
                >
                  <Phone className="w-[18px] h-[18px]" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`Start video group call in ${headerName}`}
                  title="Start video group call"
                  disabled={callInProgress || groupCallInProgress}
                  onClick={() => void groupCallManager.start(conversation.id, "VIDEO").then((ok) => {
                    if (!ok) toast.error(groupCallManager.getSnapshot().error ?? "Could not start group call");
                  })}
                  className="ui-icon-btn bg-light-primary/10 dark:bg-white/10 text-light-primary dark:text-dark-on-surface disabled:opacity-40"
                >
                  <Video className="w-[18px] h-[18px]" aria-hidden="true" />
                </button>
              </>
            )
          ) : (
            <>
              <button
                type="button"
                aria-label={`Audio call ${other.username}`}
                title={`Audio call ${other.username}`}
                disabled={callInProgress}
                onClick={() =>
                  void startAudioCall({
                    id: other.id,
                    displayName: other.username,
                    avatarUrl: other.avatar ?? null,
                  })
                }
                className="ui-icon-btn bg-light-primary/10 dark:bg-white/10 text-light-primary dark:text-dark-on-surface hover:bg-light-primary/20 dark:hover:bg-white/20 disabled:opacity-40"
              >
                <Phone className="w-[18px] h-[18px]" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={`Video call ${other.username}`}
                title={`Video call ${other.username}`}
                disabled={callInProgress}
                onClick={() =>
                  void startVideoCall({
                    id: other.id,
                    displayName: other.username,
                    avatarUrl: other.avatar ?? null,
                  })
                }
                className="ui-icon-btn bg-light-primary/10 dark:bg-white/10 text-light-primary dark:text-dark-on-surface hover:bg-light-primary/20 dark:hover:bg-white/20 disabled:opacity-40"
              >
                <Video className="w-[18px] h-[18px]" aria-hidden="true" />
              </button>
            </>
          )}

          <button
            type="button"
            aria-label="Search in conversation"
            aria-pressed={chatSearchOpen}
            title="Search messages"
            onClick={() => setChatSearchOpen((v) => !v)}
            className={`hidden sm:inline-flex ui-icon-btn ${
              chatSearchOpen
                ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                : "bg-light-primary/10 dark:bg-white/10 text-light-primary dark:text-dark-on-surface hover:bg-light-primary/20 dark:hover:bg-white/20"
            }`}
          >
            <Search className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-label={conversation.pinned ? "Unpin conversation" : "Pin conversation"}
            aria-pressed={Boolean(conversation.pinned)}
            title={conversation.pinned ? "Unpin chat" : "Pin chat"}
            onClick={() => void handleTogglePin()}
            className={`hidden sm:inline-flex ui-icon-btn ${
              conversation.pinned
                ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                : "bg-light-primary/10 dark:bg-white/10 text-light-primary dark:text-dark-on-surface hover:bg-light-primary/20 dark:hover:bg-white/20"
            }`}
          >
            <Pin className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-label="Show contact details"
            title="Conversation details"
            onClick={onOpenInfo}
            className="ui-icon-btn bg-light-primary/10 dark:bg-white/10 text-light-primary dark:text-dark-on-surface hover:bg-light-primary/20 dark:hover:bg-white/20"
          >
            <Info className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* In-chat message search bar */}
      {chatSearchOpen && (
        <div className="glass-card rounded-input px-space-3 py-space-2 flex items-center gap-space-2 shrink-0 modal-enter">
          <Search className="w-4 h-4 text-light-text-tertiary dark:text-dark-text-tertiary shrink-0" aria-hidden="true" />
          <input
            type="search"
            autoFocus
            value={chatSearchQuery}
            onChange={(e) => setChatSearchQuery(e.target.value)}
            placeholder="Filter loaded messages…"
            className="flex-1 bg-transparent border-0 text-secondary-md text-light-on-surface dark:text-dark-on-surface focus:outline-none"
          />
          <button
            type="button"
            aria-label="Close message search"
            onClick={() => {
              setChatSearchOpen(false);
              setChatSearchQuery("");
            }}
            className="w-6 h-6 rounded-pill inline-flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Pinned messages banner */}
      {conversation.pinnedMessageIds && conversation.pinnedMessageIds.length > 0 && (() => {
        const pinnedId = conversation.pinnedMessageIds[conversation.pinnedMessageIds.length - 1];
        const pinnedMsg = messages.find((m) => m.id === pinnedId);
        const preview =
          pinnedMsg?.body ??
          (pinnedMsg?.kind === "ghost"
            ? "Ghost Message"
            : pinnedMsg?.attachments?.[0]?.originalName ?? "Pinned message");
        return (
          <div className="glass-card rounded-input px-space-3 py-space-1.5 flex items-center justify-between gap-space-2 shrink-0 border-l-4 border-l-light-primary dark:border-l-dark-primary">
            <button
              type="button"
              onClick={() => scrollToMessage(pinnedId)}
              className="flex items-center gap-space-2 min-w-0 text-left flex-1"
            >
              <Pin className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
              <span className="text-caption-sm font-semibold text-light-primary dark:text-dark-primary shrink-0">
                Pinned{conversation.pinnedMessageIds.length > 1 ? ` (${conversation.pinnedMessageIds.length})` : ""}:
              </span>
              <span className="text-caption-sm text-light-on-surface dark:text-dark-on-surface truncate">
                {preview}
              </span>
            </button>
            {canPinMessages && (
              <button
                type="button"
                aria-label="Unpin message"
                onClick={() => void toggleMessagePin(pinnedId, true)}
                className="w-6 h-6 rounded-pill inline-flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        );
      })()}

      {/* Message Thread */}
      <div
        ref={threadRef}
        aria-live="polite"
        className="flex-1 min-h-0 flex flex-col gap-space-3 overflow-y-auto glass-scroll px-space-1 sm:px-space-3 py-space-2"
      >
        {nextCursor && !chatSearchQuery.trim() && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={handleLoadOlder}
              disabled={loadingOlder}
              className="glass-card px-space-3 py-space-1.5 rounded-pill inline-flex items-center gap-space-1.5 text-caption-sm font-medium text-light-text-secondary dark:text-dark-text-secondary hover:bg-black/5 dark:hover:bg-white/10"
            >
              {loadingOlder ? (
                <LoaderCircle className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{loadingOlder ? "Loading…" : "Load older messages"}</span>
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-space-2 text-secondary-md text-light-text-tertiary dark:text-dark-text-tertiary">
            <LoaderCircle className="w-7 h-7 animate-spin text-light-primary dark:text-dark-primary" aria-hidden="true" />
            <span>Loading conversation…</span>
          </div>
        ) : timelineItems.length > 0 ? (
          <>
            {timelineItems.map((item, index) => {
              const previous = index > 0 ? timelineItems[index - 1] : null;
              const showDate = !previous || dayKey(previous.createdAt) !== dayKey(item.createdAt);

              return (
                <React.Fragment key={`${item.type}:${item.id}`}>
                  {showDate && (
                    <div className="flex justify-center my-space-1">
                      <span className="glass-card px-space-3 py-space-1 rounded-pill text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                        {formatDateDivider(item.createdAt)}
                      </span>
                    </div>
                  )}
                  {item.type === "call" ? (
                    <CallActivityCard
                      activity={item.activity}
                      onCallback={() => {
                        const recipient = {
                          id: other.id,
                          displayName: other.username,
                          avatarUrl: other.avatar ?? null,
                        };
                        if (item.activity.callType === "VIDEO") void startVideoCall(recipient);
                        else void startAudioCall(recipient);
                      }}
                    />
                  ) : (() => {
                      const message = item.message;
                      const sender = participantLookup(message.senderId);
                      const own = message.senderId === user.id;
                      return (
                        <div
                          ref={(node) => {
                            if (node) messageNodeRefs.current.set(message.id, node);
                            else messageNodeRefs.current.delete(message.id);
                          }}
                          className={`flex flex-col transition-all duration-default rounded-bubble ${
                            highlightedMsgId === message.id
                              ? "ring-2 ring-light-primary dark:ring-dark-primary bg-light-primary/10 dark:bg-dark-primary/15 p-1"
                              : ""
                          }`}
                        >
                          <MessageItem
                            message={message}
                            own={own}
                            isGroup={isGroup}
                            senderName={sender?.username ?? other.username}
                            senderAvatar={sender?.avatar}
                            currentUserId={user.id}
                            participants={participants}
                            editing={editingMessageId === message.id}
                            onStartEdit={() => setEditingMessageId(message.id)}
                            onStopEdit={() => setEditingMessageId(null)}
                            onUpdateMessage={(updated) =>
                              setMessages((curr) => curr.map((m) => (m.id === updated.id ? updated : m)))
                            }
                            onRemoveMessage={(id) =>
                              setMessages((curr) => curr.filter((m) => m.id !== id))
                            }
                            onTriggerReply={() => triggerReplyFor(message)}
                            onScrollToQuote={scrollToMessage}
                            onToggleReaction={(emoji) => void toggleReaction(message.id, emoji)}
                            onPreviewImage={(url, name) => setLightbox({ url, name })}
                            onOpenContextMenu={(x, y) => setContextMenu({ message, own, x, y })}
                          />
                        </div>
                      );
                    })()}
                </React.Fragment>
              );
            })}

            {typingNames.length > 0 && (
              <div className="flex items-center gap-space-2 px-space-2 text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                <span className="glass-card px-space-3 py-space-1.5 rounded-pill inline-flex items-center gap-space-1.5">
                  <span className="w-1.5 h-1.5 rounded-pill bg-light-primary dark:bg-dark-primary animate-pulse" />
                  <span>{typingNames.join(", ")} typing…</span>
                </span>
              </div>
            )}
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-space-3 px-space-4">
            <Avatar
              name={headerName}
              src={isGroup ? conversation.avatar : other.avatar}
              size="xl"
              isGroup={isGroup && !conversation.avatar}
              glow
            />
            <div>
              <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                {chatSearchQuery.trim() ? "No matching messages" : `Say hello to ${headerName}`}
              </h3>
              <p className="text-secondary-md text-light-text-tertiary dark:text-dark-text-tertiary mt-space-1">
                {chatSearchQuery.trim()
                  ? "Try a different search phrase."
                  : isGroup
                  ? "This is the beginning of your group conversation."
                  : "This is the beginning of your private conversation."}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Pinned Bottom Composer + Previews + Pickers */}
      <div className="flex flex-col gap-space-2 shrink-0 relative" ref={pickerContainerRef}>
        {/* Floating Pickers */}
        {activePicker === "emoji" && (
          <div className="absolute bottom-full left-0 mb-space-2 z-30">
            <EmojiPicker
              onSelect={insertEmojiAtCursor}
              onClose={() => setActivePicker("none")}
            />
          </div>
        )}

        {activePicker === "gif" && (
          <div className="absolute bottom-full left-0 mb-space-2 z-30">
            <GifPicker
              onSelect={(gif) => {
                setPendingGif(gif);
                setActivePicker("none");
                inputRef.current?.focus();
              }}
              onClose={() => setActivePicker("none")}
            />
          </div>
        )}

        {activePicker === "sticker" && (
          <div className="absolute bottom-full left-0 mb-space-2 z-30">
            <StickerPicker
              onSelect={(sticker) => void sendSticker(sticker)}
              onClose={() => setActivePicker("none")}
            />
          </div>
        )}

        {/* @Mention Suggestions Popup */}
        {mentionQuery && mentionCandidates.length > 0 && (
          <div
            role="listbox"
            aria-label="Mention suggestions"
            className="glass-card rounded-bubble p-space-1.5 max-h-48 overflow-y-auto glass-scroll shadow-2xl modal-enter"
          >
            {mentionCandidates.map((candidate, idx) => (
              <button
                key={candidate.id}
                type="button"
                role="option"
                aria-selected={idx === mentionIdx}
                onClick={() => applyMentionSelection(candidate)}
                className={`w-full flex items-center gap-space-2.5 px-space-2.5 py-space-1.5 rounded-input text-left transition-colors ${
                  idx === mentionIdx ? "row-selected" : "row-hover"
                }`}
              >
                <Avatar
                  name={candidate.username}
                  src={candidate.avatar}
                  size="xs"
                  presence={onlineUserIds.has(candidate.id) || Boolean(candidate.online)}
                />
                <span className="text-secondary-md font-medium text-light-on-surface dark:text-dark-on-surface truncate">
                  @{candidate.username}
                </span>
              </button>
            ))}
          </div>
        )}

        {failedText && (
          <div
            role="alert"
            className="px-space-3 py-space-2 rounded-input bg-danger/15 border border-danger/30 text-caption-sm text-light-on-surface dark:text-dark-on-surface flex items-center justify-between gap-space-2"
          >
            <span>Message not sent. Check your connection.</span>
            <button
              type="button"
              onClick={() => {
                setText(failedText);
                setFailedText("");
                inputRef.current?.focus();
              }}
              className="font-semibold underline text-danger"
            >
              Retry
            </button>
          </div>
        )}

        {/* Staged Reply Preview */}
        {replyTarget && (
          <div className="glass-card rounded-input px-space-3 py-space-2 flex items-center justify-between gap-space-2 border-l-4 border-l-light-primary dark:border-l-dark-primary">
            <div className="min-w-0 flex flex-col">
              <span className="text-caption-sm font-semibold text-light-primary dark:text-dark-primary flex items-center gap-1">
                <Reply className="w-3.5 h-3.5" aria-hidden="true" />
                Replying to {replyTarget.senderName}
              </span>
              <span className="text-caption-sm truncate text-light-text-tertiary dark:text-dark-text-tertiary">
                {replyTarget.preview}
              </span>
            </div>
            <button
              type="button"
              aria-label="Cancel reply"
              onClick={() => setReplyTarget(null)}
              className="w-6 h-6 rounded-pill inline-flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Staged GIF Preview */}
        {pendingGif && (
          <div className="glass-card rounded-bubble p-space-2 flex items-center justify-between gap-space-3">
            <div className="flex items-center gap-space-2.5 min-w-0">
              <img
                src={pendingGif.previewUrl}
                alt={pendingGif.title ?? "Selected GIF"}
                className="w-16 h-12 rounded-input object-cover shrink-0"
              />
              <div className="min-w-0">
                <p className="text-caption-sm font-semibold truncate">GIF ready to send</p>
                <p className="text-[11px] text-light-text-tertiary dark:text-dark-text-tertiary truncate">
                  {pendingGif.title || pendingGif.provider.toUpperCase()}
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Remove GIF"
              onClick={() => setPendingGif(null)}
              className="w-7 h-7 rounded-pill inline-flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/15 shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Staged File Attachments Preview */}
        {stagedFiles.length > 0 && (
          <div className="flex flex-wrap gap-space-2">
            {stagedFiles.map((item) => (
              <div
                key={item.localId}
                className="glass-card rounded-input p-space-2 flex items-center gap-space-2 max-w-[240px]"
              >
                {item.previewUrl && item.file.type.startsWith("image/") ? (
                  <img
                    src={item.previewUrl}
                    alt={item.file.name}
                    className="w-10 h-10 rounded-input object-cover shrink-0"
                  />
                ) : (
                  <span className="w-10 h-10 rounded-input bg-light-primary/15 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary inline-flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" aria-hidden="true" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-caption-sm font-medium truncate">{item.file.name}</p>
                  {item.status === "uploading" ? (
                    <div className="mt-1 flex items-center gap-1.5">
                      <div className="flex-1 h-1 rounded-pill bg-black/15 dark:bg-white/15 overflow-hidden">
                        <div
                          className="h-full bg-light-primary dark:bg-dark-primary transition-all"
                          style={{ width: `${item.progress}%` }}
                        />
                      </div>
                      <span className="text-[10px] tabular-nums">{item.progress}%</span>
                    </div>
                  ) : item.status === "error" ? (
                    <div className="flex items-center gap-1.5 text-[11px] text-danger">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      <button
                        type="button"
                        onClick={() => void uploadSingleFile(item)}
                        className="underline font-semibold inline-flex items-center gap-0.5"
                      >
                        <RefreshCw className="w-2.5 h-2.5" /> Retry
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-online font-medium tabular-nums">
                      Ready · {formatFileSize(item.file.size)}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${item.file.name}`}
                  onClick={() => removeStagedFile(item.localId)}
                  className="w-6 h-6 rounded-pill inline-flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/15 shrink-0"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Ghost Settings Bar */}
        {ghost && (
          <div className="ghost-settings ghost-card-surface rounded-bubble px-space-4 py-space-2.5 flex flex-wrap items-center gap-space-3">
            <div className="flex items-center gap-space-2 mr-auto">
              <Ghost className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="text-secondary-md font-semibold">Ghost Mode</span>
              <span className="text-caption-sm opacity-80">One-time view</span>
            </div>
            <label className="flex items-center gap-space-2 text-caption-sm">
              <span>Expires in</span>
              <select
                value={seconds}
                onChange={(e) => setSeconds(Number(e.target.value))}
                className="ui-select"
              >
                <option value={60}>1 minute</option>
                <option value={600}>10 minutes</option>
                <option value={3600}>1 hour</option>
                <option value={86400}>24 hours</option>
                <option value={604800}>7 days</option>
              </select>
            </label>
            <label className="flex items-center gap-space-2 text-caption-sm">
              <span>View time</span>
              <select
                value={view}
                onChange={(e) => setView(Number(e.target.value))}
                className="ui-select"
              >
                <option value={5}>5 seconds</option>
                <option value={10}>10 seconds</option>
                <option value={30}>30 seconds</option>
              </select>
            </label>
          </div>
        )}

        {/* Hidden multi-file input */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".png,.jpg,.jpeg,.webp,.gif,.mp4,.webm,.mp3,.wav,.ogg,.m4a,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.txt"
          className="sr-only"
          onChange={(e) => {
            if (e.target.files?.length) stageAndUploadFiles(e.target.files);
            e.target.value = "";
          }}
        />

        {/* Composer Bar */}
        <footer className="glass-card rounded-bubble px-space-2.5 sm:px-space-3 py-space-2 flex items-end gap-space-1.5 sm:gap-space-2 relative">
          <div className="flex items-center gap-space-1 shrink-0 pb-space-0.5">
            <button
              type="button"
              aria-label="Add emoji"
              aria-expanded={activePicker === "emoji"}
              title="Emoji"
              onClick={() => setActivePicker((p) => (p === "emoji" ? "none" : "emoji"))}
              className={`ui-icon-btn ${
                activePicker === "emoji"
                  ? "bg-light-primary/15 dark:bg-dark-primary/25 text-light-primary dark:text-dark-primary"
                  : "text-light-text-secondary dark:text-dark-text-secondary hover:bg-black/5 dark:hover:bg-white/10"
              }`}
            >
              <Smile className="w-5 h-5" aria-hidden="true" />
            </button>

            {!ghost && (
              <>
                <button
                  type="button"
                  aria-label="Send GIF"
                  aria-expanded={activePicker === "gif"}
                  title="GIFs"
                  onClick={() => setActivePicker((p) => (p === "gif" ? "none" : "gif"))}
                  className={`ui-icon-btn ${
                    activePicker === "gif"
                      ? "bg-light-primary/15 dark:bg-dark-primary/25 text-light-primary dark:text-dark-primary"
                      : "text-light-text-secondary dark:text-dark-text-secondary hover:bg-black/5 dark:hover:bg-white/10"
                  }`}
                >
                  <ImageIcon className="w-[18px] h-[18px]" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  aria-label="Send sticker"
                  aria-expanded={activePicker === "sticker"}
                  title="Stickers"
                  onClick={() => setActivePicker((p) => (p === "sticker" ? "none" : "sticker"))}
                  className={`ui-icon-btn ${
                    activePicker === "sticker"
                      ? "bg-light-primary/15 dark:bg-dark-primary/25 text-light-primary dark:text-dark-primary"
                      : "text-light-text-secondary dark:text-dark-text-secondary hover:bg-black/5 dark:hover:bg-white/10"
                  }`}
                >
                  <Sparkles className="w-[18px] h-[18px]" aria-hidden="true" />
                </button>
              </>
            )}

            <button
              type="button"
              aria-label="Attach files"
              title={ghost ? "Attach Ghost image or document (one-time view)" : "Attach files or media"}
              onClick={() => fileInputRef.current?.click()}
              className="ui-icon-btn text-light-text-secondary dark:text-dark-text-secondary hover:bg-black/5 dark:hover:bg-white/10"
            >
              <Paperclip className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>
          </div>

          <label className="flex-1 min-w-0 flex items-center">
            <span className="sr-only">Type a message</span>
            <textarea
              ref={inputRef}
              id="composer-input"
              rows={1}
              aria-label="Type a message"
              value={text}
              onChange={(e) => handleComposerChange(e.target.value, e.target.selectionStart)}
              onBlur={emitTypingStop}
              onPaste={(e) => {
                const files = Array.from(e.clipboardData?.files ?? []);
                if (files.length > 0) {
                  e.preventDefault();
                  stageAndUploadFiles(files);
                }
              }}
              onKeyDown={(e) => {
                if (mentionQuery && mentionCandidates.length > 0) {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setMentionIdx((i) => (i + 1) % mentionCandidates.length);
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setMentionIdx((i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length);
                    return;
                  }
                  if (e.key === "Enter" || e.key === "Tab") {
                    e.preventDefault();
                    applyMentionSelection(mentionCandidates[mentionIdx]);
                    return;
                  }
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setMentionQuery(null);
                    return;
                  }
                }
                if (e.key === "Escape") {
                  if (activePicker !== "none") {
                    e.preventDefault();
                    setActivePicker("none");
                    return;
                  }
                  if (replyTarget) {
                    e.preventDefault();
                    setReplyTarget(null);
                    return;
                  }
                }
                if (e.key === "ArrowUp" && !text && !ghost) {
                  const lastOwnText = [...messages]
                    .reverse()
                    .find((m) => m.senderId === user.id && m.kind === "text" && !m.deletedAt);
                  if (lastOwnText) {
                    e.preventDefault();
                    setEditingMessageId(lastOwnText.id);
                    return;
                  }
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder={ghost ? "Write a disappearing message…" : "Type a message"}
              className="w-full max-h-[120px] resize-none bg-transparent border-0 text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-text-tertiary dark:placeholder:text-dark-text-tertiary focus:ring-0 focus:outline-none px-space-2 py-space-2"
            />
          </label>

          <div className="flex items-center gap-space-1.5 shrink-0 pb-space-0.5">
            <button
              type="button"
              onClick={handleToggleGhost}
              aria-pressed={ghost}
              aria-label="Toggle Ghost Mode"
              title="Toggle Ghost Mode"
              className={`ui-icon-btn ${
                ghost
                  ? "ghost-card-surface font-semibold"
                  : "text-light-text-secondary dark:text-dark-text-secondary hover:bg-black/5 dark:hover:bg-white/10"
              }`}
            >
              <Ghost className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => void send()}
              disabled={!canSend}
              aria-label="Send message"
              className="ui-icon-btn bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary disabled:opacity-40"
            >
              {busy || anyUploading ? (
                <LoaderCircle className="w-[18px] h-[18px] animate-spin" aria-hidden="true" />
              ) : (
                <Send className="w-[18px] h-[18px]" aria-hidden="true" />
              )}
            </button>
          </div>
        </footer>

        {ghost && (
          <p className="flex items-center gap-space-1.5 px-space-2 text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
            <Shield className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>The recipient can open this once. Screenshots and copying cannot be prevented.</span>
          </p>
        )}
      </div>

      {/* Context menu, Forward modal, Lightbox */}
      {contextMenu && (
        <MessageContextMenu
          message={contextMenu.message}
          own={contextMenu.own}
          x={contextMenu.x}
          y={contextMenu.y}
          participants={participants}
          onClose={() => setContextMenu(null)}
          onReact={(emoji) => void toggleReaction(contextMenu.message.id, emoji)}
          onReply={() => triggerReplyFor(contextMenu.message)}
          onCopy={() => {
            void navigator.clipboard?.writeText(contextMenu.message.body ?? "");
            toast.success("Copied to clipboard");
          }}
          onForward={() => setForwardMsg(contextMenu.message)}
          onEdit={() => setEditingMessageId(contextMenu.message.id)}
          canPin={canPinMessages}
          isPinned={Boolean(conversation.pinnedMessageIds?.includes(contextMenu.message.id))}
          onTogglePin={() =>
            void toggleMessagePin(
              contextMenu.message.id,
              Boolean(conversation.pinnedMessageIds?.includes(contextMenu.message.id))
            )
          }
          onReport={!contextMenu.own ? () => void reportMessage(contextMenu.message) : undefined}
          onDeleteSelf={() => {
            void api
              .delete(`/messages/${contextMenu.message.id}?scope=self`)
              .then(() => {
                setMessages((curr) => curr.filter((m) => m.id !== contextMenu.message.id));
                toast.success("Deleted for you");
              })
              .catch((err) => toast.error(apiError(err)));
          }}
          onDeleteEveryone={() => {
            void api
              .delete(`/messages/${contextMenu.message.id}?scope=everyone`)
              .then((res) => {
                if (res.data.message) {
                  setMessages((curr) =>
                    curr.map((m) => (m.id === contextMenu.message.id ? res.data.message : m))
                  );
                }
                toast.success("Deleted for everyone");
              })
              .catch((err) => toast.error(apiError(err)));
          }}
        />
      )}

      {forwardMsg && (
        <ForwardModal
          message={forwardMsg}
          conversations={conversations}
          onClose={() => setForwardMsg(null)}
        />
      )}

      {lightbox && (
        <ImageLightbox
          url={lightbox.url}
          name={lightbox.name}
          onClose={() => setLightbox(null)}
        />
      )}
    </section>
  );
}

function renderTextWithMentions(body: string, mentions?: MentionMeta[], own?: boolean) {
  if (!mentions?.length) return body;
  const escaped = mentions.map((m) => m.username.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regex = new RegExp(`(@(?:${escaped.join("|")}))(?=\\s|$|[.,!?;:])`, "g");
  const parts = body.split(regex);
  return parts.map((part, i) => {
    if (part.startsWith("@") && mentions.some((m) => `@${m.username}` === part)) {
      return (
        <span
          key={i}
          className={`px-1 py-0.5 rounded font-semibold ${
            own
              ? "bg-white/20 text-white"
              : "bg-light-primary/20 dark:bg-dark-primary/25 text-light-primary dark:text-dark-primary"
          }`}
        >
          {part}
        </span>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function MessageItem({
  message,
  own,
  isGroup,
  senderName,
  senderAvatar,
  currentUserId,
  participants,
  editing,
  onStartEdit,
  onStopEdit,
  onUpdateMessage,
  onRemoveMessage,
  onTriggerReply,
  onScrollToQuote,
  onToggleReaction,
  onPreviewImage,
  onOpenContextMenu,
}: {
  message: MessageDto;
  own: boolean;
  isGroup: boolean;
  senderName: string;
  senderAvatar?: string;
  currentUserId: string;
  participants: PublicUser[];
  editing: boolean;
  onStartEdit: () => void;
  onStopEdit: () => void;
  onUpdateMessage: (updated: MessageDto) => void;
  onRemoveMessage: (id: string) => void;
  onTriggerReply: () => void;
  onScrollToQuote: (messageId: string) => void;
  onToggleReaction: (emoji: string) => void;
  onPreviewImage: (url: string, name: string) => void;
  onOpenContextMenu: (x: number, y: number) => void;
}) {
  const [opened, setOpened] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [secret, setSecret] = useState("");
  const [claimedAttachment, setClaimedAttachment] = useState<{
    id: string;
    originalName: string;
    mimeType: string;
    category: string;
    url: string;
  } | null>(null);
  const [left, setLeft] = useState(0);
  const [editText, setEditText] = useState(message.body ?? "");
  const [dragOffset, setDragOffset] = useState(0);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; active: boolean; lockedScroll: boolean } | null>(null);
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setEditText(message.body ?? "");
  }, [message.body]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (longPressRef.current) clearTimeout(longPressRef.current);
    };
  }, []);

  const consumeNow = async () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setSecret("");
    setClaimedAttachment(null);
    setLeft(0);
    await api.post(`/ghost/${message.id}/consume`).catch(() => {});
    if (message.ghost) {
      onUpdateMessage({
        ...message,
        ghost: { ...message.ghost, status: "consumed" },
      });
    }
  };

  const revokeGhost = async () => {
    if (revoking) return;
    setRevoking(true);
    try {
      const res = await api.post(`/ghost/${message.id}/revoke`);
      onUpdateMessage(res.data.message);
      toast.success("Ghost message revoked");
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setRevoking(false);
    }
  };

  const claim = async () => {
    if (claiming) return;
    setClaiming(true);
    try {
      const response = await api.post(`/ghost/${message.id}/claim`);
      const duration = Number(response.data.viewDurationSeconds ?? 10);
      setSecret(response.data.text ?? "");
      setClaimedAttachment(response.data.attachment ?? null);
      setOpened(true);
      setLeft(duration);
      timerRef.current = setInterval(() => {
        setLeft((value) => {
          if (value <= 1) {
            void consumeNow();
            return 0;
          }
          return value - 1;
        });
      }, 1000);
    } catch (error) {
      toast.error(apiError(error));
      if (message.ghost) {
        onUpdateMessage({
          ...message,
          ghost: { ...message.ghost, status: "expired" },
        });
      }
    } finally {
      setClaiming(false);
    }
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editText.trim()) return;
    try {
      const res = await api.patch(`/messages/${message.id}`, { text: editText.trim() });
      onUpdateMessage(res.data.message);
      onStopEdit();
      toast.success("Message edited");
    } catch (err) {
      toast.error(apiError(err));
    }
  };

  const isGhost = message.kind === "ghost";
  const isDeleted = Boolean(message.deletedAt);
  const isSticker = message.kind === "sticker" && Boolean(message.sticker?.url);
  const ghostStatus = message.ghost?.status ?? "available";
  const timeExpired = message.ghost ? new Date(message.ghost.expiresAt) <= new Date() : false;
  const unavailable =
    ghostStatus === "consumed" ||
    ghostStatus === "expired" ||
    ghostStatus === "revoked" ||
    (ghostStatus === "available" && timeExpired);
  const totalView = message.ghost?.viewDurationSeconds ?? 10;

  const isReadByOther = (message.readBy ?? []).some((id) => id !== currentUserId);
  const isDeliveredToOther = (message.deliveredTo ?? []).some((id) => id !== currentUserId);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDeleted || editing) return;
    if ((e.target as HTMLElement).closest("button, a, input, textarea, video, audio")) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY, active: false, lockedScroll: false };
    if (e.pointerType === "touch") {
      longPressRef.current = setTimeout(() => {
        onOpenContextMenu(e.clientX, e.clientY);
        dragStartRef.current = null;
      }, 480);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start || start.lockedScroll) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (!start.active) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        start.lockedScroll = true;
        if (longPressRef.current) clearTimeout(longPressRef.current);
        return;
      }
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        start.active = true;
        if (longPressRef.current) clearTimeout(longPressRef.current);
      } else {
        return;
      }
    }

    const signed = own ? -dx : dx;
    const clamped = Math.max(0, Math.min(56, signed));
    setDragOffset(clamped);
  };

  const handlePointerEnd = () => {
    if (longPressRef.current) {
      clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
    if (dragOffset >= 42) {
      onTriggerReply();
    }
    dragStartRef.current = null;
    setDragOffset(0);
  };

  const renderReactions = () => {
    if (!message.reactions?.length || isDeleted) return null;
    return (
      <div className={`flex flex-wrap gap-1 ${own ? "justify-end" : "justify-start"} px-space-1`}>
        {message.reactions.map((r) => {
          const reacted = r.userIds.includes(currentUserId);
          const names = r.userIds
            .map((uid) => (uid === currentUserId ? "You" : participants.find((p) => p.id === uid)?.username ?? "Member"))
            .join(", ");
          return (
            <button
              key={r.emoji}
              type="button"
              title={names}
              onClick={() => onToggleReaction(r.emoji)}
              className={`px-space-2 py-0.5 rounded-pill text-caption-sm inline-flex items-center gap-1 border transition-transform duration-snappy active:scale-90 ${
                reacted
                  ? "bg-light-primary/15 dark:bg-dark-primary/25 border-light-primary/40 dark:border-dark-primary/50 font-semibold"
                  : "glass-card border-ink-black/10 dark:border-white/15"
              }`}
            >
              <span>{r.emoji}</span>
              <span className="text-[11px] tabular-nums">{r.userIds.length}</span>
            </button>
          );
        })}
      </div>
    );
  };

  const renderQuote = () => {
    if (!message.replyTo || isDeleted) return null;
    return (
      <button
        type="button"
        onClick={() => onScrollToQuote(message.replyTo!.messageId)}
        className={`w-full text-left mb-space-1.5 px-space-3 py-space-2 rounded-input border-l-[3px] flex flex-col gap-space-0.5 text-caption-sm transition-colors ${
          own
            ? "bg-white/15 border-white/75 text-light-on-primary/95 dark:text-dark-on-surface"
            : "bg-black/10 dark:bg-white/10 border-light-primary dark:border-dark-primary"
        }`}
      >
        <p className="font-semibold truncate text-[11px] leading-4">{message.replyTo.senderName}</p>
        <p className={`truncate text-[11px] leading-4 ${message.replyTo.deleted ? "italic opacity-75" : "opacity-85"}`}>
          {message.replyTo.previewText ?? message.replyTo.kind}
        </p>
      </button>
    );
  };

  const renderBody = () => {
    if (isDeleted) {
      return (
        <div
          className={`${
            own ? "bubble-sent text-light-on-primary/85 dark:text-dark-text-tertiary" : "bubble-received text-light-text-tertiary dark:text-dark-text-tertiary"
          } opacity-70 px-space-4 py-space-2.5 rounded-bubble text-secondary-md italic`}
        >
          This message was deleted
        </div>
      );
    }

    if (isGhost && own) {
      const groupSummary =
        message.ghost?.recipientCount && message.ghost.recipientCount > 1
          ? ` · Opened by ${message.ghost.claimedCount ?? 0}/${message.ghost.recipientCount}`
          : "";
      return (
        <div className="ghost-card-surface px-space-4 py-space-3 rounded-bubble flex items-center gap-space-3 min-w-[230px]">
          <Ghost className="w-5 h-5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-secondary-md font-semibold">Ghost Message sent</p>
            <p className="text-caption-sm opacity-80">
              {ghostStatus === "revoked"
                ? "Revoked by you"
                : unavailable
                ? ghostStatus === "consumed"
                  ? "Opened by recipient"
                  : "Expired"
                : ghostStatus === "claimed"
                ? `Viewing now${groupSummary}`
                : `${message.ghost?.hasAttachment ? `${message.ghost.attachmentName ?? "Attachment"} · ` : ""}One-time view${groupSummary}`}
            </p>
          </div>
          {!unavailable && (
            <button
              type="button"
              disabled={revoking}
              onClick={() => void revokeGhost()}
              className="px-space-2.5 py-space-1 rounded-pill bg-black/15 dark:bg-white/15 hover:bg-black/25 dark:hover:bg-white/25 text-caption-sm font-semibold shrink-0 disabled:opacity-50"
            >
              {revoking ? "…" : "Revoke"}
            </button>
          )}
        </div>
      );
    }

    if (isGhost && !own) {
      return opened && (secret || claimedAttachment) ? (
        <div className="ghost-card-surface px-space-4 py-space-3 rounded-bubble flex flex-col gap-space-2 min-w-[230px]">
          <div className="flex items-center justify-between gap-space-3">
            <span className="font-mono text-caption-sm font-semibold">VISIBLE FOR {left}s</span>
            <button
              type="button"
              onClick={() => void consumeNow()}
              className="inline-flex items-center gap-1 text-caption-sm font-semibold underline opacity-85 hover:opacity-100"
            >
              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Hide</span>
            </button>
          </div>
          <div className="w-full h-1 rounded-pill bg-black/15 dark:bg-white/15 overflow-hidden">
            <div
              className="h-full bg-light-primary dark:bg-dark-primary transition-all duration-1000 ease-linear"
              style={{ width: `${Math.max(0, Math.min(100, (left / totalView) * 100))}%` }}
            />
          </div>
          {claimedAttachment && (
            claimedAttachment.category === "image" ? (
              <img
                src={resolveAttachmentUrl(claimedAttachment.url)}
                alt={claimedAttachment.originalName}
                className="max-h-60 rounded-input object-contain border border-white/20 select-none"
              />
            ) : (
              <a
                href={resolveAttachmentUrl(claimedAttachment.url, true)}
                target="_blank"
                rel="noreferrer"
                className="px-space-3 py-space-2 rounded-input bg-black/15 dark:bg-white/15 text-caption-sm font-medium flex items-center gap-space-2 underline"
              >
                <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{claimedAttachment.originalName}</span>
              </a>
            )
          )}
          {secret && (
            <p className="text-body-md whitespace-pre-wrap break-words pt-space-1">{secret}</p>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={claim}
          disabled={unavailable || claiming || opened}
          className="ghost-card-surface px-space-4 py-space-3 rounded-bubble flex items-center gap-space-3 text-left min-w-[230px] transition-transform duration-snappy active:scale-[0.98] disabled:opacity-65"
        >
          {claiming ? (
            <LoaderCircle className="w-5 h-5 animate-spin shrink-0" aria-hidden="true" />
          ) : unavailable || opened ? (
            <Lock className="w-5 h-5 shrink-0 opacity-75" aria-hidden="true" />
          ) : (
            <Ghost className="w-5 h-5 shrink-0" aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-secondary-md font-semibold">Ghost Message</p>
            <p className="text-caption-sm opacity-80">
              {ghostStatus === "revoked"
                ? "Revoked by sender"
                : opened || ghostStatus === "consumed"
                ? "Already opened"
                : unavailable
                ? "This secret has expired"
                : `${message.ghost?.hasAttachment ? `${message.ghost.attachmentName ?? "Attachment"} · ` : ""}Tap to reveal once · ${totalView}s`}
            </p>
          </div>
          <span className="font-mono text-caption-sm font-semibold shrink-0">
            {ghostStatus === "revoked"
              ? "Revoked"
              : opened || ghostStatus === "consumed"
              ? "Opened"
              : unavailable
              ? "Expired"
              : "Open ↗"}
          </span>
        </button>
      );
    }

    if (isSticker) {
      return (
        <div className="flex flex-col gap-space-1">
          {renderQuote()}
          <img
            src={message.sticker!.url}
            alt={message.sticker!.label}
            className="w-32 h-32 object-contain drop-shadow-md select-none"
          />
        </div>
      );
    }

    if (editing) {
      return (
        <form onSubmit={saveEdit} className="glass-card rounded-bubble p-space-2.5 flex items-center gap-space-2">
          <input
            autoFocus
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            aria-label="Edit message"
            className="ui-input-sm min-w-[180px]"
          />
          <button
            type="submit"
            className="ui-btn-compact bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shrink-0"
          >
            Save
          </button>
          <button
            type="button"
            onClick={onStopEdit}
            className="ui-btn-compact bg-black/10 dark:bg-white/10 text-light-on-surface dark:text-dark-on-surface shrink-0"
          >
            Cancel
          </button>
        </form>
      );
    }

    return (
      <div
        className={`${
          own
            ? "bubble-sent text-light-on-primary dark:text-dark-on-surface"
            : "bubble-received text-light-on-surface-container dark:text-dark-on-surface"
        } px-space-4 py-space-2.5 rounded-bubble text-body-md flex flex-col gap-space-2 max-w-full overflow-hidden`}
      >
        {renderQuote()}

        {message.gif?.url && (
          <div className="relative rounded-input overflow-hidden border border-ink-black/10 dark:border-white/15 max-w-[280px]">
            <img
              src={message.gif.url}
              alt={message.gif.title ?? "GIF"}
              loading="lazy"
              className="w-full max-h-56 object-cover block"
            />
            <span className="absolute bottom-space-2 left-space-2 px-space-1.5 py-space-0.5 rounded bg-ink-black/75 text-white text-[11px] font-semibold">
              GIF
            </span>
          </div>
        )}

        {message.attachments && message.attachments.length > 0 && (
          <div className="flex flex-col gap-space-2">
            {message.attachments.map((att) => (
              <AttachmentView key={att.id} attachment={att} onPreviewImage={onPreviewImage} />
            ))}
          </div>
        )}

        {message.body && (
          <p className="whitespace-pre-wrap break-words leading-relaxed">
            {renderTextWithMentions(message.body, message.mentions, own)}
          </p>
        )}
      </div>
    );
  };

  return (
    <div
      data-message-id={message.id}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onContextMenu={(e) => {
        if (isDeleted) return;
        e.preventDefault();
        onOpenContextMenu(e.clientX, e.clientY);
      }}
      style={{
        touchAction: "pan-y",
        transform: dragOffset ? `translateX(${own ? -dragOffset : dragOffset}px)` : undefined,
      }}
      className={`relative flex ${own ? "justify-end" : "items-end gap-space-2"} msg-enter transition-transform ${
        dragOffset === 0 ? "duration-snappy" : "duration-0"
      }`}
    >
      {/* Drag-to-reply visual cue */}
      {dragOffset > 8 && (
        <span
          aria-hidden="true"
          className={`absolute top-1/2 -translate-y-1/2 ${
            own ? "-right-8" : "-left-8"
          } w-7 h-7 rounded-pill glass-card inline-flex items-center justify-center text-light-primary dark:text-dark-primary`}
          style={{ opacity: Math.min(1, dragOffset / 42) }}
        >
          <Reply className="w-4 h-4" />
        </span>
      )}

      {!own && <Avatar name={senderName} src={senderAvatar} size="xs" />}

      <div
        className={`flex flex-col ${own ? "items-end" : "items-start"} gap-space-1 max-w-[85%] sm:max-w-[75%] min-w-0`}
      >
        {!own && isGroup && (
          <span className="text-caption-sm font-medium text-light-text-secondary dark:text-dark-text-secondary px-space-2">
            {senderName}
          </span>
        )}

        <div className="group flex items-center gap-space-1.5 max-w-full">
          {own && !isDeleted && !editing && (
            <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 flex items-center gap-1 transition-opacity duration-snappy shrink-0">
              <button
                type="button"
                aria-label="Message actions"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  onOpenContextMenu(rect.left, rect.bottom + 4);
                }}
                className="w-7 h-7 rounded-pill glass-card inline-flex items-center justify-center text-light-text-secondary dark:text-dark-text-secondary"
              >
                <MoreVertical className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {renderBody()}

          {!own && !isDeleted && (
            <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 flex items-center gap-1 transition-opacity duration-snappy shrink-0">
              <button
                type="button"
                aria-label="Reply to message"
                onClick={onTriggerReply}
                className="w-7 h-7 rounded-pill glass-card inline-flex items-center justify-center text-light-text-secondary dark:text-dark-text-secondary"
              >
                <Reply className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Message actions"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  onOpenContextMenu(rect.left, rect.bottom + 4);
                }}
                className="w-7 h-7 rounded-pill glass-card inline-flex items-center justify-center text-light-text-secondary dark:text-dark-text-secondary"
              >
                <MoreVertical className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {renderReactions()}

        <div className="flex items-center gap-space-1 px-space-2">
          {message.editedAt && !isDeleted && (
            <span className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
              (edited)
            </span>
          )}
          <time
            dateTime={message.createdAt}
            className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary tabular-nums"
          >
            {formatMessageTime(message.createdAt)}
          </time>
          {own && !isGhost && !isDeleted && (
            isReadByOther ? (
              <CheckCheck className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary" aria-label="Read" />
            ) : isDeliveredToOther ? (
              <CheckCheck className="w-3.5 h-3.5 text-light-text-tertiary dark:text-dark-text-tertiary" aria-label="Delivered" />
            ) : (
              <Check className="w-3.5 h-3.5 text-light-text-tertiary dark:text-dark-text-tertiary" aria-label="Sent" />
            )
          )}
        </div>
      </div>
    </div>
  );
}
