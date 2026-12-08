import React, { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { LoaderCircle } from "lucide-react";
import toast, { Toaster } from "react-hot-toast";
import { io, type Socket } from "socket.io-client";
import { CallingProvider } from "@cipherchat-calling/client";
import type { ConversationSummary, MessageDto, PublicUser } from "@cipherchat/shared";
import "../../calling-module/client/src/call-overlay.css";
import "./design-tokens.css";
import "./styles.css";
import { api, apiBaseUrl, apiError, socketUrl } from "./lib/api";
import { ThemeProvider, useTheme } from "./context/ThemeContext";
import { AuthScreen } from "./components/AuthScreen";
import { Sidebar, type ConnectionStatus } from "./components/Sidebar";
import { ChatPane } from "./components/ChatPane";
import { WelcomePane } from "./components/WelcomePane";
import { InfoPanel } from "./components/InfoPanel";
import { MobileBottomNav, type AppSection } from "./components/MobileBottomNav";
import { GroupModal } from "./components/GroupModal";
import { SettingsModal } from "./components/SettingsModal";
import { AppLockOverlay } from "./components/AppLockOverlay";
import { CallHistoryView } from "../../calling-module/client/src/components/CallHistoryView";

function App() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    api
      .get("/auth/me")
      .then((response) => setUser(response.data.user))
      .catch(() => {})
      .finally(() => setChecking(false));
  }, []);

  return (
    <ThemeProvider>
      <ThemedToaster />
      {checking ? (
        <div className="min-h-[100dvh] flex flex-col items-center justify-center gap-space-3 text-light-text-secondary dark:text-dark-text-secondary">
          <LoaderCircle className="w-5 h-5 animate-spin text-light-primary dark:text-dark-primary" aria-hidden="true" />
          <span className="text-secondary-md font-medium">Checking your session…</span>
        </div>
      ) : user ? (
        <CallingProvider
          authAdapter={{
            user: { id: user.id, displayName: user.username, avatarUrl: user.avatar ?? null },
            apiBaseUrl,
            socketUrl,
            socketNamespace: "/calling",
            withCredentials: true,
            onAuthError: () => setUser(null),
          }}
        >
          <ChatApp
            user={user}
            onLogout={() => setUser(null)}
            onUserUpdated={setUser}
          />
        </CallingProvider>
      ) : (
        <AuthScreen onAuthenticated={setUser} />
      )}
    </ThemeProvider>
  );
}

function ThemedToaster() {
  const { resolvedTheme } = useTheme();
  return (
    <Toaster
      position="bottom-right"
      toastOptions={{
        style:
          resolvedTheme === "dark"
            ? {
                background: "#1E2023",
                color: "#F2F4F8",
                border: "1px solid rgba(255,255,255,0.14)",
                borderRadius: "14px",
              }
            : {
                background: "#EFF6E0",
                color: "#01161E",
                border: "1px solid rgba(1,22,30,0.14)",
                borderRadius: "14px",
              },
      }}
    />
  );
}

function ChatApp({
  user: initialUser,
  onLogout,
  onUserUpdated,
}: {
  user: PublicUser;
  onLogout: () => void;
  onUserUpdated: (user: PublicUser) => void;
}) {
  const [user, setUser] = useState(initialUser);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [selected, setSelected] = useState<ConversationSummary | null>(null);
  const [messages, setMessages] = useState<MessageDto[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(() => new Set([initialUser.id]));
  const [typingByConvo, setTypingByConvo] = useState<Record<string, string[]>>({});
  const [mentionedConvoIds, setMentionedConvoIds] = useState<Set<string>>(() => new Set());
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [groupPreselect, setGroupPreselect] = useState<string[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [connection, setConnection] = useState<ConnectionStatus>("connecting");
  const [section, setSection] = useState<AppSection>("chats");
  const [appLocked, setAppLocked] = useState(false);
  const [highlightMessageId, setHighlightMessageId] = useState<string | null>(null);

  const userRef = useRef(user);
  userRef.current = user;

  const { notificationsEnabled } = useTheme();
  const notificationsRef = useRef(notificationsEnabled);
  notificationsRef.current = notificationsEnabled;

  const selectedRef = useRef<ConversationSummary | null>(null);
  selectedRef.current = selected;

  const conversationsRef = useRef<ConversationSummary[]>([]);
  conversationsRef.current = conversations;

  const socketRef = useRef<Socket | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const signedOutRef = useRef(false);

  const loadConversations = useCallback(async () => {
    if (signedOutRef.current) return;
    const response = await api.get("/conversations");
    if (signedOutRef.current) return;
    const list: ConversationSummary[] = response.data.conversations;
    setConversations(list);
    if (selectedRef.current) {
      const updatedSelected = list.find((c) => c.id === selectedRef.current?.id);
      if (updatedSelected) setSelected(updatedSelected);
    } else if (list[0]) {
      setSelected(list[0]);
    }
  }, []);

  const loadMessages = useCallback(async (conversationId: string, before?: string) => {
    const response = await api.get(`/conversations/${conversationId}/messages`, {
      params: { limit: 50, ...(before ? { before } : {}) },
    });
    if (before) {
      setMessages((current) => [...response.data.messages, ...current]);
    } else {
      setMessages(response.data.messages);
    }
    setNextCursor(response.data.nextCursor);
  }, []);

  useEffect(() => {
    loadConversations()
      .catch((error) => toast.error(apiError(error)))
      .finally(() => setLoadingConversations(false));
  }, [loadConversations]);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    setLoadingMessages(true);
    setNextCursor(null);
    loadMessages(selected.id)
      .then(() => {
        if (cancelled || signedOutRef.current) return;
        return api.post(`/conversations/${selected.id}/read`).catch(() => {});
      })
      .catch((error) => {
        if (!cancelled && !signedOutRef.current) toast.error(apiError(error));
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selected?.id, loadMessages]);

  useEffect(() => {
    const socket = io(socketUrl, {
      withCredentials: true,
      reconnection: true,
      reconnectionAttempts: 8,
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      setConnection("connected");
      if (selectedRef.current) {
        socket.emit("conversation:join", selectedRef.current.id);
        loadMessages(selectedRef.current.id).catch(() => {});
      }
      loadConversations().catch(() => {});
    });
    socket.on("disconnect", () => setConnection("offline"));
    socket.on("connect_error", () => setConnection("offline"));

    socket.on("presence:list", (payload: { onlineUserIds: string[] }) => {
      setOnlineUserIds(new Set(payload.onlineUserIds));
    });

    socket.on("presence:update", (payload: { userId: string; online: boolean }) => {
      setOnlineUserIds((prev) => {
        const next = new Set(prev);
        if (payload.online) next.add(payload.userId);
        else next.delete(payload.userId);
        return next;
      });
    });

    socket.on("typing:update", (payload: { conversationId: string; userId: string; typing: boolean }) => {
      setTypingByConvo((prev) => {
        const current = new Set(prev[payload.conversationId] ?? []);
        if (payload.typing) current.add(payload.userId);
        else current.delete(payload.userId);
        return { ...prev, [payload.conversationId]: Array.from(current) };
      });
    });

    socket.on("conversation:created", () => {
      loadConversations().catch(() => {});
    });

    socket.on("conversation:updated", () => {
      loadConversations().catch(() => {});
    });

    socket.on("conversation:removed", (payload: { conversationId: string }) => {
      setConversations((prev) => prev.filter((c) => c.id !== payload.conversationId));
      if (selectedRef.current?.id === payload.conversationId) {
        setSelected(null);
        setMessages([]);
        setInfoOpen(false);
        toast("Conversation is no longer available");
      }
    });

    socket.on("messages:read", (payload: { conversationId: string; readerId: string; messageIds: string[] }) => {
      if (payload.conversationId === selectedRef.current?.id) {
        const idSet = new Set(payload.messageIds);
        setMessages((curr) =>
          curr.map((m) =>
            idSet.has(m.id)
              ? {
                  ...m,
                  readBy: Array.from(new Set([...(m.readBy ?? []), payload.readerId])),
                  deliveredTo: Array.from(new Set([...(m.deliveredTo ?? []), payload.readerId])),
                }
              : m
          )
        );
      }
      loadConversations().catch(() => {});
    });

    socket.on("messages:delivered", (payload: { conversationId: string; userId: string; messageIds: string[] }) => {
      if (payload.conversationId === selectedRef.current?.id) {
        const idSet = new Set(payload.messageIds);
        setMessages((curr) =>
          curr.map((m) =>
            idSet.has(m.id)
              ? { ...m, deliveredTo: Array.from(new Set([...(m.deliveredTo ?? []), payload.userId])) }
              : m
          )
        );
      }
    });

    socket.on("message:updated", (updated: MessageDto) => {
      if (updated.conversationId === selectedRef.current?.id) {
        setMessages((curr) => curr.map((m) => (m.id === updated.id ? updated : m)));
      }
      loadConversations().catch(() => {});
    });

    socket.on(
      "ghost:receipt",
      (payload: { messageId: string; status: string }) => {
        if (!notificationsRef.current) return;
        const label =
          payload.status === "claimed"
            ? "Ghost message opened"
            : payload.status === "revoked"
            ? "Ghost message revoked"
            : "Ghost message burned";
        toast(label, { id: `ghost-receipt-${payload.messageId}-${payload.status}`, duration: 2500 });
      }
    );

    socket.on(
      "mention:notify",
      (payload: { conversationId: string; messageId: string; senderId: string; senderName: string; preview: string }) => {
        if (payload.conversationId === selectedRef.current?.id) return;
        setMentionedConvoIds((prev) => new Set([...prev, payload.conversationId]));
        if (notificationsRef.current) {
          toast(
            (t) => (
              <button
                type="button"
                className="text-left text-secondary-md"
                onClick={() => {
                  toast.dismiss(t.id);
                  const target = conversationsRef.current.find((c) => c.id === payload.conversationId);
                  if (target) {
                    setSelected(target);
                    setMentionedConvoIds((curr) => {
                      const next = new Set(curr);
                      next.delete(payload.conversationId);
                      return next;
                    });
                  }
                }}
              >
                <span className="font-semibold">@{payload.senderName} mentioned you: </span>
                <span>{payload.preview}</span>
              </button>
            ),
            { id: `mention-${payload.messageId}`, duration: 5000 }
          );
        }
      }
    );

    socket.on("message:new", (message: MessageDto) => {
      const inActiveChat = message.conversationId === selectedRef.current?.id;
      const targetConvo = conversationsRef.current.find((c) => c.id === message.conversationId);
      const isMuted = Boolean(targetConvo?.muted);
      const showPreview = userRef.current.privacy?.notificationPreviews !== false;
      const previewBody = !showPreview
        ? "New message (preview hidden)"
        : message.kind === "ghost"
        ? "New Ghost Message"
        : message.body ?? "New message";

      if (inActiveChat) {
        setMessages((current) =>
          current.some((item) => item.id === message.id) ? current : [...current, message]
        );
        if (message.senderId !== user.id) {
          socket.emit("conversation:read", { conversationId: message.conversationId });
        }
      } else if (message.senderId !== user.id && notificationsRef.current && !isMuted) {
        toast(previewBody, {
          id: `msg-${message.id}`,
        });
      }

      if (
        message.senderId !== user.id &&
        notificationsRef.current &&
        !isMuted &&
        typeof document !== "undefined" &&
        document.hidden &&
        typeof window !== "undefined" &&
        "Notification" in window &&
        Notification.permission === "granted"
      ) {
        try {
          new Notification("CipherChat", {
            body: previewBody,
          });
        } catch {
          // Ignore browser notification errors
        }
      }

      loadConversations().catch(() => {});
    });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [loadConversations, loadMessages, user.id]);

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!query.trim()) {
        setUsers([]);
        setSearchError("");
        return;
      }
      setSearchLoading(true);
      setSearchError("");
      try {
        const response = await api.get(`/users?query=${encodeURIComponent(query)}`);
        setUsers(response.data.users);
      } catch (error) {
        setSearchError(apiError(error));
      } finally {
        setSearchLoading(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const minutes = user.autoLockMinutes ?? 0;
    if (!user.appLockEnabled || minutes <= 0 || appLocked) return;

    let timer: ReturnType<typeof setTimeout>;
    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setAppLocked(true), minutes * 60_000);
    };
    resetTimer();
    window.addEventListener("pointerdown", resetTimer);
    window.addEventListener("keydown", resetTimer);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", resetTimer);
      window.removeEventListener("keydown", resetTimer);
    };
  }, [user.appLockEnabled, user.autoLockMinutes, appLocked]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSettingsOpen(false);
        setGroupOpen(false);
        setInfoOpen(false);
        setMobileOpen(false);
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setMobileOpen(true);
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const selectConversation = (conversation: ConversationSummary) => {
    if (conversation.id !== selected?.id) {
      setMessages([]);
    }
    setMentionedConvoIds((prev) => {
      if (!prev.has(conversation.id)) return prev;
      const next = new Set(prev);
      next.delete(conversation.id);
      return next;
    });
    setSelected(conversation);
    setMobileOpen(false);
    setSection("chats");
  };

  const openUser = async (discovered: PublicUser) => {
    try {
      const response = await api.post("/conversations/direct", { userId: discovered.id });
      selectConversation(response.data.conversation);
      setQuery("");
      await loadConversations();
    } catch (error) {
      toast.error(apiError(error));
    }
  };

  const logout = async () => {
    signedOutRef.current = true;
    socketRef.current?.disconnect();
    try {
      await api.post("/auth/logout");
    } finally {
      onLogout();
    }
  };

  const logoutAll = async () => {
    signedOutRef.current = true;
    socketRef.current?.disconnect();
    try {
      await api.post("/auth/logout-all");
    } finally {
      onLogout();
    }
  };

  const jumpToMessage = (conversationId: string, messageId: string) => {
    const target = conversations.find((c) => c.id === conversationId);
    if (target) {
      selectConversation(target);
      setHighlightMessageId(messageId);
      setTimeout(() => setHighlightMessageId((curr) => (curr === messageId ? null : curr)), 2500);
    }
  };

  const saveProfile = async (changes: { username?: string; avatar?: string | null }) => {
    const response = await api.patch("/auth/me", changes);
    setUser(response.data.user);
    onUserUpdated(response.data.user);
    toast.success("Profile updated");
  };

  const deleteAccount = async (password: string) => {
    signedOutRef.current = true;
    socketRef.current?.disconnect();
    await api.delete("/auth/me", { data: { password } });
    onLogout();
  };

  const handleBottomSection = (next: AppSection) => {
    setSection(next);
    if (next === "chats") {
      setMobileOpen(true);
    } else if (next === "calls") {
      setMobileOpen(false);
    } else if (next === "contacts") {
      setMobileOpen(true);
      setTimeout(() => searchRef.current?.focus(), 60);
    } else if (next === "groups") {
      setGroupPreselect([]);
      setGroupOpen(true);
    } else if (next === "settings") {
      setSettingsOpen(true);
    }
  };

  const openGroupModalWith = (preselectId?: string) => {
    setGroupPreselect(preselectId ? [preselectId] : []);
    setGroupOpen(true);
  };

  const showInfoPanel = section === "chats" && Boolean(selected);

  return (
    <div className="min-h-[100dvh] w-full flex items-center justify-center md:p-space-3 xl:p-space-4">
      <div
        className={`glass-window w-full max-w-[1440px] h-[100dvh] md:h-[min(920px,calc(100dvh-24px))] md:rounded-window grid grid-cols-1 md:grid-cols-[276px_1fr] ${
          showInfoPanel ? "xl:grid-cols-[276px_1fr_296px]" : "xl:grid-cols-[276px_1fr]"
        } overflow-hidden relative theme-fade`}
      >
        <Sidebar
          user={user}
          conversations={conversations}
          selectedId={selected?.id}
          loadingConversations={loadingConversations}
          connection={connection}
          onlineUserIds={onlineUserIds}
          typingByConvo={typingByConvo}
          mentionedConvoIds={mentionedConvoIds}
          query={query}
          onQueryChange={setQuery}
          users={users}
          searchLoading={searchLoading}
          searchError={searchError}
          mobileOpen={mobileOpen}
          onCloseMobile={() => setMobileOpen(false)}
          onSelectConversation={selectConversation}
          onOpenUser={openUser}
          onJumpToMessage={jumpToMessage}
          onOpenGroupModal={() => openGroupModalWith()}
          onOpenSettings={() => setSettingsOpen(true)}
          section={section}
          onSelectSection={(next) => {
            setSection(next);
            setMobileOpen(false);
          }}
          searchRef={searchRef}
        />

        <main className="flex flex-col min-w-0 min-h-0 h-full overflow-hidden">
          {section === "calls" ? (
            <div className="flex-1 min-h-0 overflow-y-auto glass-scroll p-space-4 sm:p-space-6">
              <header className="max-w-3xl mx-auto mb-space-4 sm:mb-space-6">
                <h1 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">Calls</h1>
                <p className="text-secondary-md text-light-text-secondary dark:text-dark-text-secondary mt-space-1">
                  Recent incoming, outgoing, and missed calls.
                </p>
              </header>
              <div className="max-w-3xl mx-auto">
                <CallHistoryView />
              </div>
            </div>
          ) : selected ? (
            <ChatPane
              conversation={selected}
              conversations={conversations}
              messages={messages}
              setMessages={setMessages}
              user={user}
              socket={socketRef.current}
              onlineUserIds={onlineUserIds}
              typingUserIds={typingByConvo[selected.id] ?? []}
              loading={loadingMessages}
              nextCursor={nextCursor}
              loadingOlder={loadingOlder}
              onLoadOlder={async () => {
                if (!nextCursor) return;
                setLoadingOlder(true);
                try {
                  await loadMessages(selected.id, nextCursor);
                } catch (error) {
                  toast.error(apiError(error));
                } finally {
                  setLoadingOlder(false);
                }
              }}
              onOpenSidebar={() => setMobileOpen(true)}
              onOpenInfo={() => setInfoOpen(true)}
              onConversationUpdated={loadConversations}
              highlightMessageId={highlightMessageId}
            />
          ) : (
            <WelcomePane
              onSearch={() => {
                setMobileOpen(true);
                setTimeout(() => searchRef.current?.focus(), 60);
              }}
              onOpenSidebar={() => setMobileOpen(true)}
              onCreateGroup={() => openGroupModalWith()}
            />
          )}

          <MobileBottomNav section={section} onSelect={handleBottomSection} />
        </main>

        {showInfoPanel && selected && (
          <InfoPanel
            conversation={selected}
            currentUser={user}
            onlineUserIds={onlineUserIds}
            open={infoOpen}
            onClose={() => setInfoOpen(false)}
            onCreateGroup={(preId) => openGroupModalWith(preId)}
            onOpenSettings={() => setSettingsOpen(true)}
            onConversationUpdated={loadConversations}
            onConversationRemoved={(id) => {
              setConversations((prev) => prev.filter((c) => c.id !== id));
              setSelected(null);
              setMessages([]);
              setInfoOpen(false);
            }}
            onClearMessages={() => setMessages([])}
          />
        )}
      </div>

      {groupOpen && (
        <GroupModal
          initialSelectedIds={groupPreselect}
          onClose={() => setGroupOpen(false)}
          onCreated={(conversation) => {
            setGroupOpen(false);
            setConversations((current) => [
              conversation,
              ...current.filter((item) => item.id !== conversation.id),
            ]);
            selectConversation(conversation);
            loadConversations().catch(() => {});
          }}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          user={user}
          onUserUpdated={(updatedUser) => {
            setUser(updatedUser);
            onUserUpdated(updatedUser);
          }}
          onClose={() => setSettingsOpen(false)}
          onSaveProfile={saveProfile}
          onDeleteAccount={deleteAccount}
          onLogout={logout}
          onLogoutAll={logoutAll}
          onLockNow={() => {
            setSettingsOpen(false);
            setAppLocked(true);
          }}
        />
      )}

      {appLocked && (
        <AppLockOverlay
          username={user.username}
          onUnlocked={() => setAppLocked(false)}
          onLogout={logout}
        />
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
