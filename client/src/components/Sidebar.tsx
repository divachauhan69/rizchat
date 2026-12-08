import React, { useEffect, useRef, useState } from "react";
import {
  Archive,
  BellOff,
  Check,
  Ghost,
  LoaderCircle,
  MessageSquare,
  MoreHorizontal,
  Pin,
  Phone,
  Plus,
  Search,
  Settings,
  SquarePen,
  Users,
  X,
} from "lucide-react";
import type { ConversationSummary, PublicUser, SearchMessageResult } from "@cipherchat/shared";
import { Avatar } from "./Avatar";
import { useTheme, type ThemeChoice } from "../context/ThemeContext";
import type { AppSection } from "./MobileBottomNav";
import { api, formatConversationTimestamp } from "../lib/api";

export type ConnectionStatus = "connecting" | "connected" | "offline";

export function Sidebar({
  user,
  conversations,
  selectedId,
  loadingConversations,
  connection,
  onlineUserIds,
  typingByConvo,
  mentionedConvoIds,
  query,
  onQueryChange,
  users,
  searchLoading,
  searchError,
  mobileOpen,
  onCloseMobile,
  onSelectConversation,
  onOpenUser,
  onJumpToMessage,
  onOpenGroupModal,
  onOpenSettings,
  section,
  onSelectSection,
  searchRef,
}: {
  user: PublicUser;
  conversations: ConversationSummary[];
  selectedId?: string;
  loadingConversations: boolean;
  connection: ConnectionStatus;
  onlineUserIds: Set<string>;
  typingByConvo: Record<string, string[]>;
  mentionedConvoIds: Set<string>;
  query: string;
  onQueryChange: (value: string) => void;
  users: PublicUser[];
  searchLoading: boolean;
  searchError: string;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectConversation: (conversation: ConversationSummary) => void;
  onOpenUser: (user: PublicUser) => void;
  onJumpToMessage?: (conversationId: string, messageId: string) => void;
  onOpenGroupModal: () => void;
  onOpenSettings: () => void;
  section: AppSection;
  onSelectSection: (section: AppSection) => void;
  searchRef: React.RefObject<HTMLInputElement>;
}) {
  const { themeChoice, setThemeChoice } = useTheme();
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [messageResults, setMessageResults] = useState<SearchMessageResult[]>([]);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setMessageResults([]);
      return;
    }
    const timer = setTimeout(() => {
      api
        .get(`/messages/search?q=${encodeURIComponent(trimmed)}`)
        .then((res) => setMessageResults(res.data.results ?? []))
        .catch(() => setMessageResults([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!popoverOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setPopoverOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPopoverOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [popoverOpen]);

  const themeLabels: Record<ThemeChoice, string> = {
    system: "System",
    light: "Light",
    dark: "Dark",
  };

  const archivedCount = conversations.filter((c) => c.archived).length;
  const visibleConversations = conversations.filter((c) => {
    const matchesArchive = showArchived ? Boolean(c.archived) : !c.archived;
    if (!matchesArchive) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const label = (c.type === "group" ? c.name ?? "Group" : c.participant.username).toLowerCase();
    return label.includes(q);
  });

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-ink-black/45 backdrop-blur-sm md:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Chats sidebar"
        className={`sidebar-drawer ${
          mobileOpen ? "mobile-open" : ""
        } glass-sidebar border-r border-ink-black/10 dark:border-white/10 flex flex-col justify-between p-space-4 gap-space-4 theme-fade min-h-0 h-full overflow-hidden`}
      >
        <div className="flex flex-col gap-space-3 min-h-0 flex-1">
          {/* Sidebar Header */}
          <header className="flex items-center justify-between gap-space-2 shrink-0">
            <div className="flex items-center gap-space-2 min-w-0">
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label={`Your profile (${user.username}) — open settings`}
                title={`${user.username} — Settings`}
                className="relative rounded-pill ring-2 ring-ink-black/10 dark:ring-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary transition-transform duration-snappy active:scale-[0.96] shrink-0"
              >
                <Avatar
                  name={user.username}
                  src={user.avatar}
                  size="sm"
                  className="!w-9 !h-9"
                  presence={connection === "connected"}
                />
              </button>
              <h1 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface shrink-0">
                Chats
              </h1>
            </div>

            <div className="flex items-center gap-space-1.5 relative shrink-0" ref={popoverRef}>
              <button
                type="button"
                aria-label="New conversation"
                title="New conversation (Ctrl/Cmd+K)"
                onClick={() => searchRef.current?.focus()}
                className="ui-icon-btn w-8 h-8 bg-light-primary/10 dark:bg-white/10 text-light-primary dark:text-dark-on-surface hover:bg-light-primary/20 dark:hover:bg-white/20"
              >
                <SquarePen className="w-[17px] h-[17px]" aria-hidden="true" />
              </button>

              <button
                type="button"
                aria-label="Create group"
                title="Create group"
                onClick={onOpenGroupModal}
                className="ui-icon-btn w-8 h-8 bg-light-primary/10 dark:bg-white/10 text-light-primary dark:text-dark-on-surface hover:bg-light-primary/20 dark:hover:bg-white/20"
              >
                <Users className="w-[17px] h-[17px]" aria-hidden="true" />
              </button>

              <button
                type="button"
                aria-label="Menu and appearance settings"
                aria-expanded={popoverOpen}
                aria-controls="theme-popover"
                title="Appearance & settings"
                onClick={() => setPopoverOpen((prev) => !prev)}
                className="ui-icon-btn w-8 h-8 bg-light-primary/10 dark:bg-white/10 text-light-primary dark:text-dark-on-surface hover:bg-light-primary/20 dark:hover:bg-white/20"
              >
                <MoreHorizontal className="w-[17px] h-[17px]" aria-hidden="true" />
              </button>

              {mobileOpen && (
                <button
                  type="button"
                  aria-label="Close chats sidebar"
                  onClick={onCloseMobile}
                  className="md:hidden ui-icon-btn w-8 h-8 bg-light-primary/10 dark:bg-white/10 text-light-primary dark:text-dark-on-surface"
                >
                  <X className="w-[17px] h-[17px]" aria-hidden="true" />
                </button>
              )}

              {popoverOpen && (
                <div
                  id="theme-popover"
                  role="dialog"
                  aria-label="Appearance settings"
                  className="glass-card rounded-bubble p-space-3 w-52 absolute right-0 top-11 z-40 shadow-2xl modal-enter"
                >
                  <p className="text-caption-sm font-semibold text-light-text-secondary dark:text-dark-text-secondary mb-space-2">
                    Appearance
                  </p>
                  <div role="radiogroup" aria-label="Color theme" className="flex flex-col gap-space-1">
                    {(["system", "light", "dark"] as ThemeChoice[]).map((choice) => {
                      const active = themeChoice === choice;
                      return (
                        <button
                          key={choice}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => {
                            setThemeChoice(choice);
                            setPopoverOpen(false);
                          }}
                          className={`flex items-center justify-between px-space-3 py-space-2 rounded-input text-secondary-md text-light-on-surface dark:text-dark-on-surface transition-colors duration-snappy ${
                            active
                              ? "bg-black/10 dark:bg-white/15 font-semibold"
                              : "hover:bg-black/5 dark:hover:bg-white/10"
                          }`}
                        >
                          <span>{themeLabels[choice]}</span>
                          {active && (
                            <Check
                              className="w-4 h-4 text-light-primary dark:text-dark-primary"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <div className="my-space-2 border-t border-ink-black/10 dark:border-white/10" />
                  <button
                    type="button"
                    onClick={() => {
                      setPopoverOpen(false);
                      onOpenSettings();
                    }}
                    className="w-full flex items-center gap-space-2 px-space-3 py-space-2 rounded-input text-secondary-md text-light-on-surface dark:text-dark-on-surface hover:bg-black/5 dark:hover:bg-white/10 transition-colors duration-snappy"
                  >
                    <Settings className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                    <span>All Settings…</span>
                  </button>
                </div>
              )}
            </div>
          </header>

          <nav
            aria-label="Workspace sections"
            className="hidden md:grid grid-cols-2 gap-1 rounded-input bg-black/5 dark:bg-white/5 p-1 shrink-0"
          >
            {(["chats", "calls"] as const).map((item) => {
              const active = section === item;
              const Icon = item === "chats" ? MessageSquare : Phone;
              return (
                <button
                  key={item}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => onSelectSection(item)}
                  className={`min-h-[38px] rounded-input inline-flex items-center justify-center gap-space-2 text-secondary-md font-medium transition-colors ${
                    active
                      ? "bg-light-surface dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface shadow-sm"
                      : "text-light-text-tertiary dark:text-dark-text-tertiary hover:bg-black/5 dark:hover:bg-white/5"
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  <span>{item === "chats" ? "Chats" : "Calls"}</span>
                </button>
              );
            })}
          </nav>

          {/* Search Field (Cmd/Ctrl + K) */}
          <div className="relative shrink-0">
            <label className="relative flex items-center">
              <span className="sr-only">Search people</span>
              <Search
                aria-hidden="true"
                className="w-[18px] h-[18px] text-light-text-tertiary dark:text-dark-text-tertiary absolute left-space-3 pointer-events-none"
              />
              <input
                ref={searchRef}
                id="chat-search"
                type="search"
                aria-label="Search people"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                placeholder="Search"
                className="w-full min-h-[40px] pl-10 pr-9 py-space-2 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/10 dark:border-white/10 text-secondary-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-text-tertiary dark:placeholder:text-dark-text-tertiary focus:outline-none focus:border-light-primary dark:focus:border-dark-primary focus:ring-2 focus:ring-light-primary/30 dark:focus:ring-dark-primary/40 theme-fade"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => onQueryChange("")}
                  className="absolute right-space-2 w-6 h-6 rounded-pill inline-flex items-center justify-center text-light-text-tertiary dark:text-dark-text-tertiary hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </label>

            {query.trim().length > 0 && (
              <div
                role="listbox"
                aria-label="People search results"
                className="glass-card rounded-bubble mt-space-2 p-space-1 max-h-60 overflow-y-auto glass-scroll shadow-xl z-20 absolute left-0 right-0"
              >
                {searchLoading ? (
                  <div className="flex items-center justify-center gap-space-2 py-space-4 text-secondary-md text-light-text-secondary dark:text-dark-text-secondary">
                    <LoaderCircle className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Searching…</span>
                  </div>
                ) : searchError ? (
                  <div className="px-space-3 py-space-3 text-secondary-md text-danger text-center">
                    {searchError}
                  </div>
                ) : users.length > 0 || messageResults.length > 0 ? (
                  <div className="flex flex-col gap-space-1">
                    {users.map((discovered) => (
                      <button
                        key={discovered.id}
                        role="option"
                        aria-selected="false"
                        type="button"
                        onClick={() => onOpenUser(discovered)}
                        className="w-full flex items-center gap-space-3 px-space-2 py-space-2 rounded-input text-left row-hover transition-colors duration-snappy"
                      >
                        <Avatar
                          name={discovered.username}
                          src={discovered.avatar}
                          size="sm"
                          presence={onlineUserIds.has(discovered.id) || discovered.online}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-secondary-md font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                            {discovered.username}
                          </p>
                          <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary truncate">
                            Start a conversation
                          </p>
                        </div>
                        <Plus className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
                      </button>
                    ))}
                    {messageResults.length > 0 && (
                      <>
                        <p className="px-space-2 pt-space-1 text-[11px] font-semibold uppercase tracking-wide text-light-text-tertiary dark:text-dark-text-tertiary">
                          Messages
                        </p>
                        {messageResults.map((hit) => (
                          <button
                            key={hit.id}
                            type="button"
                            onClick={() => {
                              onJumpToMessage?.(hit.conversationId, hit.id);
                              onQueryChange("");
                            }}
                            className="w-full flex items-center gap-space-2.5 px-space-2 py-space-1.5 rounded-input text-left row-hover transition-colors duration-snappy"
                          >
                            <MessageSquare className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
                            <div className="min-w-0 flex-1">
                              <p className="text-caption-sm font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                                {hit.conversationName} · {hit.senderName}
                              </p>
                              <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary truncate">
                                {hit.body}
                              </p>
                            </div>
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                ) : (
                  <div className="px-space-3 py-space-4 text-secondary-md text-light-text-tertiary dark:text-dark-text-tertiary text-center">
                    No people or messages found
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Archive Switch (only shown if archived conversations exist or active) */}
          {(archivedCount > 0 || showArchived) && (
            <div className="flex items-center gap-space-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowArchived(false)}
                className={`flex-1 py-space-1.5 px-space-2 rounded-input text-caption-sm font-medium transition-colors duration-snappy ${
                  !showArchived
                    ? "row-selected text-light-on-surface dark:text-dark-on-surface font-semibold"
                    : "text-light-text-tertiary dark:text-dark-text-tertiary row-hover"
                }`}
              >
                Inbox
              </button>
              <button
                type="button"
                onClick={() => setShowArchived(true)}
                className={`flex-1 py-space-1.5 px-space-2 rounded-input text-caption-sm font-medium inline-flex items-center justify-center gap-1 transition-colors duration-snappy ${
                  showArchived
                    ? "row-selected text-light-on-surface dark:text-dark-on-surface font-semibold"
                    : "text-light-text-tertiary dark:text-dark-text-tertiary row-hover"
                }`}
              >
                <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Archived ({archivedCount})</span>
              </button>
            </div>
          )}

          {/* Conversation List */}
          <nav
            aria-label="Chat list"
            className="flex-1 min-h-0 overflow-y-auto glass-scroll flex flex-col divide-y divide-ink-black/10 dark:divide-white/10 pr-0.5"
          >
            {loadingConversations ? (
              <div className="flex flex-col items-center justify-center gap-space-2 py-space-8 text-secondary-md text-light-text-tertiary dark:text-dark-text-tertiary">
                <LoaderCircle className="w-5 h-5 animate-spin text-light-primary dark:text-dark-primary" aria-hidden="true" />
                <span>Loading conversations…</span>
              </div>
            ) : visibleConversations.length > 0 ? (
              visibleConversations.map((conversation) => {
                const isSelected = selectedId === conversation.id;
                const isGroup = conversation.type === "group";
                const label = isGroup
                  ? conversation.name ?? "Group"
                  : conversation.participant.username;
                const isGhostLast = conversation.lastMessage?.kind === "ghost";
                const isDeletedLast = Boolean(conversation.lastMessage?.deletedAt);
                const lastKind = conversation.lastMessage?.kind;
                const typingIds = typingByConvo[conversation.id] ?? [];
                const isTyping = typingIds.length > 0;
                const unread = isSelected ? 0 : conversation.unreadCount ?? 0;
                const hasMention = !isSelected && mentionedConvoIds.has(conversation.id);

                const preview = isTyping
                  ? "Typing…"
                  : isDeletedLast
                  ? "Message deleted"
                  : isGhostLast
                  ? "Ghost Message"
                  : conversation.lastMessage?.body
                  ? conversation.lastMessage.body
                  : lastKind === "gif"
                  ? "GIF"
                  : lastKind === "sticker"
                  ? `Sticker${conversation.lastMessage?.sticker?.label ? `: ${conversation.lastMessage.sticker.label}` : ""}`
                  : lastKind === "image"
                  ? "Photo"
                  : lastKind === "video"
                  ? "Video"
                  : lastKind === "audio"
                  ? "Audio"
                  : lastKind === "document"
                  ? conversation.lastMessage?.attachments?.[0]?.originalName ?? "Document"
                  : isGroup
                  ? `${conversation.participants?.length ?? 2} members`
                  : "Start a conversation";
                const timestamp = formatConversationTimestamp(
                  conversation.lastMessage?.createdAt ?? conversation.updatedAt
                );
                const isOnline =
                  !isGroup &&
                  (onlineUserIds.has(conversation.participant.id) || Boolean(conversation.participant.online));

                return (
                  <button
                    key={conversation.id}
                    type="button"
                    onClick={() => onSelectConversation(conversation)}
                    aria-current={isSelected ? "page" : undefined}
                    className={`w-full flex items-center gap-space-3 px-space-3 py-space-2.5 rounded-input min-h-[68px] text-left transition-transform duration-snappy ease-snappy active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary ${
                      isSelected ? "row-selected" : "row-hover"
                    }`}
                  >
                    <Avatar
                      name={label}
                      src={isGroup ? conversation.avatar : conversation.participant.avatar}
                      size="md"
                      presence={isOnline}
                      isGroup={isGroup && !conversation.avatar}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-space-2">
                        <span className="text-body-md font-semibold text-light-on-surface dark:text-dark-on-surface truncate flex items-center gap-space-1.5">
                          {conversation.pinned && (
                            <Pin className="w-3 h-3 text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
                          )}
                          {conversation.muted && (
                            <BellOff className="w-3 h-3 text-light-text-tertiary dark:text-dark-text-tertiary shrink-0" aria-label="Muted" />
                          )}
                          <span className="truncate">{label}</span>
                        </span>
                        <span className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary tabular-nums shrink-0">
                          {timestamp}
                        </span>
                      </div>
                      <p
                        className={`text-secondary-md truncate flex items-center gap-1 ${
                          isTyping
                            ? "text-light-primary dark:text-dark-primary font-medium"
                            : isDeletedLast
                            ? "text-light-text-tertiary dark:text-dark-text-tertiary italic"
                            : "text-light-text-secondary dark:text-dark-text-secondary"
                        }`}
                      >
                        {isGhostLast && !isDeletedLast && !isTyping && (
                          <Ghost className="w-3.5 h-3.5 shrink-0 opacity-80" aria-hidden="true" />
                        )}
                        <span className="truncate">{preview}</span>
                      </p>
                    </div>
                    {unread > 0 ? (
                      <div className="flex items-center gap-1 shrink-0">
                        {hasMention && (
                          <span
                            aria-label="You were mentioned"
                            className="w-5 h-5 rounded-pill bg-warning/20 text-warning text-[11px] font-bold inline-flex items-center justify-center"
                          >
                            @
                          </span>
                        )}
                        <span
                          aria-label={`${unread} unread messages`}
                          className="min-w-[20px] h-5 px-1.5 rounded-pill bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-[11px] font-semibold inline-flex items-center justify-center tabular-nums"
                        >
                          {unread > 99 ? "99+" : unread}
                        </span>
                      </div>
                    ) : (
                      isSelected && (
                        <span
                          aria-label="Selected conversation"
                          className="w-2.5 h-2.5 rounded-pill bg-light-primary dark:bg-dark-primary shrink-0"
                        />
                      )
                    )}
                  </button>
                );
              })
            ) : (
              <div className="flex flex-col items-center justify-center text-center py-space-8 px-space-3 gap-space-2">
                <p className="text-secondary-md font-medium text-light-text-secondary dark:text-dark-text-secondary">
                  {showArchived
                    ? "No archived conversations"
                    : query.trim()
                    ? "No matching chats"
                    : "No conversations yet"}
                </p>
                <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                  {showArchived
                    ? "Archived conversations will appear here."
                    : "Search for someone above or create a group."}
                </p>
              </div>
            )}
          </nav>
        </div>

        {/* Bottom Status Bar */}
        <button
          type="button"
          onClick={onOpenSettings}
          className="w-full min-h-[42px] px-space-3.5 py-space-2.5 rounded-input bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-between gap-space-2 transition-colors duration-snappy shrink-0 text-left"
        >
          <span className="flex items-center gap-space-2 text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
            <span
              className={`w-2 h-2 rounded-pill ${
                connection === "connected"
                  ? "bg-online"
                  : connection === "connecting"
                  ? "bg-warning"
                  : "bg-danger"
              }`}
              aria-hidden="true"
            />
            <span>Theme mode</span>
          </span>
          <span className="text-caption-sm font-semibold text-light-primary dark:text-dark-on-surface">
            {themeLabels[themeChoice]}
          </span>
        </button>
      </aside>
    </>
  );
}
