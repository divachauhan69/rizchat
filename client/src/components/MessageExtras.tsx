import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  Download,
  FileText,
  Forward,
  Info,
  LoaderCircle,
  Pencil,
  Pin,
  Reply,
  Flag,
  Trash2,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import type { AttachmentMeta, ConversationSummary, MessageDto, PublicUser } from "@cipherchat/shared";
import { Avatar } from "./Avatar";
import { api, apiError, formatFileSize, formatMessageTime, resolveAttachmentUrl } from "../lib/api";

export const QUICK_REACTION_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

export function AttachmentView({
  attachment,
  onPreviewImage,
}: {
  attachment: AttachmentMeta;
  onPreviewImage: (url: string, name: string) => void;
}) {
  const url = resolveAttachmentUrl(attachment.url);
  const downloadUrl = resolveAttachmentUrl(attachment.url, true);

  if (attachment.category === "image") {
    return (
      <div className="relative group/img rounded-input overflow-hidden border border-ink-black/10 dark:border-white/15 max-w-[280px]">
        <button
          type="button"
          onClick={() => onPreviewImage(url, attachment.originalName)}
          className="block w-full focus-visible:outline-none"
          aria-label={`View image ${attachment.originalName}`}
        >
          <img
            src={url}
            alt={attachment.originalName}
            loading="lazy"
            className="w-full max-h-60 object-cover block"
          />
        </button>
        <a
          href={downloadUrl}
          download={attachment.originalName}
          aria-label={`Download ${attachment.originalName}`}
          className="opacity-0 group-hover/img:opacity-100 focus:opacity-100 absolute top-2 right-2 w-8 h-8 rounded-pill bg-ink-black/70 text-white inline-flex items-center justify-center transition-opacity duration-snappy"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
        </a>
      </div>
    );
  }

  if (attachment.category === "video") {
    return (
      <div className="rounded-input overflow-hidden border border-ink-black/10 dark:border-white/15 max-w-[300px] bg-black/20">
        <video controls preload="metadata" src={url} className="w-full max-h-56 block" />
        <div className="px-space-2.5 py-space-1.5 flex items-center justify-between gap-space-2 text-caption-sm">
          <span className="truncate">{attachment.originalName}</span>
          <a
            href={downloadUrl}
            download={attachment.originalName}
            aria-label={`Download ${attachment.originalName}`}
            className="shrink-0 hover:underline inline-flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    );
  }

  if (attachment.category === "audio") {
    return (
      <div className="rounded-input p-space-2 bg-black/10 dark:bg-white/10 border border-ink-black/10 dark:border-white/15 flex flex-col gap-space-1.5 min-w-[230px]">
        <div className="flex items-center justify-between gap-space-2 text-caption-sm">
          <span className="truncate font-medium">{attachment.originalName}</span>
          <span className="opacity-75 tabular-nums shrink-0">{formatFileSize(attachment.size)}</span>
        </div>
        <audio controls preload="metadata" src={url} className="w-full h-8" />
      </div>
    );
  }

  return (
    <div className="rounded-input p-space-3 bg-black/10 dark:bg-white/10 border border-ink-black/10 dark:border-white/15 flex items-center justify-between gap-space-3 min-w-[230px] max-w-[300px]">
      <div className="flex items-center gap-space-2.5 min-w-0 flex-1">
        <span className="w-10 h-10 rounded-input bg-light-primary/15 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary inline-flex items-center justify-center shrink-0">
          <FileText className="w-[18px] h-[18px]" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-caption-sm font-semibold truncate">{attachment.originalName}</p>
          <p className="text-[11px] opacity-80 tabular-nums mt-space-0.5">
            {attachment.mimeType === "application/pdf" ? "PDF" : "Document"} · {formatFileSize(attachment.size)}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-space-1.5 shrink-0">
        {attachment.mimeType === "application/pdf" && (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="px-space-2.5 py-space-1 rounded-input bg-black/15 dark:bg-white/15 text-[11px] font-semibold hover:bg-black/25 dark:hover:bg-white/20"
          >
            View
          </a>
        )}
        <a
          href={downloadUrl}
          download={attachment.originalName}
          aria-label={`Download ${attachment.originalName}`}
          className="ui-icon-btn-sm hover:bg-black/10 dark:hover:bg-white/15"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}

export function MessageContextMenu({
  message,
  own,
  x,
  y,
  participants,
  onClose,
  onReact,
  onReply,
  onCopy,
  onForward,
  onEdit,
  onTogglePin,
  canPin,
  isPinned,
  onReport,
  onDeleteSelf,
  onDeleteEveryone,
}: {
  message: MessageDto;
  own: boolean;
  x: number;
  y: number;
  participants: PublicUser[];
  onClose: () => void;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onCopy: () => void;
  onForward: () => void;
  onEdit: () => void;
  onTogglePin?: () => void;
  canPin?: boolean;
  isPinned?: boolean;
  onReport?: () => void;
  onDeleteSelf: () => void;
  onDeleteEveryone: () => void;
}) {
  const [showInfo, setShowInfo] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onClick = () => onClose();
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onClick);
    };
  }, [onClose]);

  const left = Math.max(12, Math.min(x, (typeof window !== "undefined" ? window.innerWidth : 1000) - 240));
  const top = Math.max(12, Math.min(y, (typeof window !== "undefined" ? window.innerHeight : 800) - 340));
  const isDeleted = Boolean(message.deletedAt);
  const isGhost = message.kind === "ghost";

  return (
    <div
      role="menu"
      aria-label="Message actions"
      style={{ left, top }}
      onMouseDown={(e) => e.stopPropagation()}
      className="fixed z-50 glass-card rounded-bubble p-space-2.5 w-[236px] shadow-2xl modal-enter flex flex-col gap-space-1"
    >
      {!isDeleted && !isGhost && (
        <div className="flex items-center justify-between gap-space-1 px-space-1 pb-space-2 border-b border-ink-black/10 dark:border-white/10">
          {QUICK_REACTION_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              role="menuitem"
              aria-label={`React with ${emoji}`}
              onClick={() => {
                onReact(emoji);
                onClose();
              }}
              className="w-8 h-8 rounded-pill hover:bg-black/10 dark:hover:bg-white/15 flex items-center justify-center text-base transition-transform duration-snappy active:scale-90"
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {!isDeleted && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onReply();
            onClose();
          }}
          className="min-h-[36px] px-space-3 py-space-1.5 rounded-input text-left text-secondary-md flex items-center gap-space-2.5 hover:bg-black/5 dark:hover:bg-white/10"
        >
          <Reply className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Reply</span>
        </button>
      )}

      {message.body && !isDeleted && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onCopy();
            onClose();
          }}
          className="min-h-[36px] px-space-3 py-space-1.5 rounded-input text-left text-secondary-md flex items-center gap-space-2.5 hover:bg-black/5 dark:hover:bg-white/10"
        >
          <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Copy text</span>
        </button>
      )}

      {!isDeleted && !isGhost && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onForward();
            onClose();
          }}
          className="min-h-[36px] px-space-3 py-space-1.5 rounded-input text-left text-secondary-md flex items-center gap-space-2.5 hover:bg-black/5 dark:hover:bg-white/10"
        >
          <Forward className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Forward</span>
        </button>
      )}

      {own && message.kind === "text" && !isDeleted && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onEdit();
            onClose();
          }}
          className="min-h-[36px] px-space-3 py-space-1.5 rounded-input text-left text-secondary-md flex items-center gap-space-2.5 hover:bg-black/5 dark:hover:bg-white/10"
        >
          <Pencil className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Edit</span>
        </button>
      )}

      {canPin && !isDeleted && !isGhost && onTogglePin && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onTogglePin();
            onClose();
          }}
          className="min-h-[36px] px-space-3 py-space-1.5 rounded-input text-left text-secondary-md flex items-center gap-space-2.5 hover:bg-black/5 dark:hover:bg-white/10"
        >
          <Pin className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{isPinned ? "Unpin message" : "Pin message"}</span>
        </button>
      )}

      {!own && !isDeleted && onReport && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onReport();
            onClose();
          }}
          className="min-h-[36px] px-space-3 py-space-1.5 rounded-input text-left text-secondary-md flex items-center gap-space-2.5 hover:bg-black/5 dark:hover:bg-white/10"
        >
          <Flag className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Report message</span>
        </button>
      )}

      <button
        type="button"
        role="menuitem"
        onClick={() => setShowInfo((v) => !v)}
        className="min-h-[36px] px-space-3 py-space-1.5 rounded-input text-left text-secondary-md flex items-center gap-space-2.5 hover:bg-black/5 dark:hover:bg-white/10"
      >
        <Info className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Message info</span>
      </button>

      {showInfo && (
        <div className="surface-card rounded-input p-space-2.5 text-[11px] text-light-text-tertiary dark:text-dark-text-tertiary flex flex-col gap-space-1">
          <span>Sent: {formatMessageTime(message.createdAt)}</span>
          {message.editedAt && <span>Edited: {formatMessageTime(message.editedAt)}</span>}
          <span>
            Delivered:{" "}
            {Math.max(0, (message.deliveredTo?.length ?? 1) - 1)} / {Math.max(1, participants.length - 1)}
          </span>
          <span>
            Read:{" "}
            {Math.max(0, (message.readBy?.length ?? 1) - 1)} / {Math.max(1, participants.length - 1)}
          </span>
        </div>
      )}

      <div className="my-space-1 border-t border-ink-black/10 dark:border-white/10" />

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onDeleteSelf();
          onClose();
        }}
        className="min-h-[36px] px-space-3 py-space-1.5 rounded-input text-left text-secondary-md flex items-center gap-space-2.5 hover:bg-danger/15 text-danger"
      >
        <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Delete for me</span>
      </button>

      {own && !isDeleted && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onDeleteEveryone();
            onClose();
          }}
          className="min-h-[36px] px-space-3 py-space-1.5 rounded-input text-left text-secondary-md font-medium flex items-center gap-space-2.5 hover:bg-danger/15 text-danger"
        >
          <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Delete for everyone</span>
        </button>
      )}
    </div>
  );
}

export function ForwardModal({
  message,
  conversations,
  onClose,
}: {
  message: MessageDto;
  conversations: ConversationSummary[];
  onClose: () => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<string[]>([]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const forwardTo = async (conversationId: string) => {
    setBusyId(conversationId);
    try {
      await api.post(`/messages/${message.id}/forward`, { targetConversationId: conversationId });
      setSentIds((prev) => [...prev, conversationId]);
      toast.success("Message forwarded");
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="modal-scrim fixed inset-0 z-50 flex items-center justify-center p-space-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="forward-title"
        className="surface-modal rounded-window w-full max-w-[400px] max-h-[80dvh] p-space-5 flex flex-col gap-space-4 modal-enter"
      >
        <header className="flex items-center justify-between gap-space-3">
          <h2 id="forward-title" className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
            Forward message
          </h2>
          <button
            type="button"
            aria-label="Close forward modal"
            onClick={onClose}
            className="w-8 h-8 rounded-pill inline-flex items-center justify-center bg-black/5 dark:bg-white/10"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        <div className="flex flex-col gap-space-1.5 overflow-y-auto glass-scroll max-h-64">
          {conversations.map((c) => {
            const label = c.type === "group" ? c.name ?? "Group" : c.participant.username;
            const sent = sentIds.includes(c.id);
            return (
              <div
                key={c.id}
                className="flex items-center justify-between gap-space-3 p-space-2 rounded-input row-hover"
              >
                <div className="flex items-center gap-space-2.5 min-w-0">
                  <Avatar
                    name={label}
                    src={c.type === "group" ? c.avatar : c.participant.avatar}
                    size="sm"
                    isGroup={c.type === "group" && !c.avatar}
                  />
                  <span className="text-secondary-md font-medium truncate">{label}</span>
                </div>
                <button
                  type="button"
                  disabled={sent || busyId === c.id}
                  onClick={() => void forwardTo(c.id)}
                  className="px-space-3 py-1 rounded-input bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-caption-sm font-semibold disabled:opacity-55 inline-flex items-center gap-1"
                >
                  {busyId === c.id ? (
                    <LoaderCircle className="w-3.5 h-3.5 animate-spin" />
                  ) : sent ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Sent
                    </>
                  ) : (
                    "Send"
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

export function ImageLightbox({
  url,
  name,
  onClose,
}: {
  url: string;
  name: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Image preview: ${name}`}
      className="modal-scrim fixed inset-0 z-50 flex flex-col items-center justify-center p-space-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex items-center justify-between w-full max-w-3xl mb-space-2 text-white">
        <span className="text-secondary-md font-medium truncate">{name}</span>
        <button
          type="button"
          aria-label="Close image preview"
          onClick={onClose}
          className="w-9 h-9 rounded-pill bg-white/15 hover:bg-white/25 inline-flex items-center justify-center"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>
      <img
        src={url}
        alt={name}
        className="max-w-full max-h-[82dvh] rounded-bubble object-contain shadow-2xl"
      />
    </div>
  );
}
