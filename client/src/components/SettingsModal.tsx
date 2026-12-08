import React, { useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  Contrast,
  KeyRound,
  LoaderCircle,
  Lock,
  LogOut,
  MonitorSmartphone,
  Moon,
  ShieldCheck,
  Sun,
  Trash2,
  UserX,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import type { PrivacySettings, PublicUser, SecurityLogEntry, SessionInfo } from "@cipherchat/shared";
import { Avatar } from "./Avatar";
import { api, apiError, formatConversationTimestamp } from "../lib/api";
import { useTheme, type ThemeChoice } from "../context/ThemeContext";

type SettingsTab = "general" | "privacy" | "security";

export function SettingsModal({
  user,
  onUserUpdated,
  onClose,
  onSaveProfile,
  onDeleteAccount,
  onLogout,
  onLogoutAll,
  onLockNow,
}: {
  user: PublicUser;
  onUserUpdated: (user: PublicUser) => void;
  onClose: () => void;
  onSaveProfile: (changes: { username?: string; avatar?: string | null }) => Promise<void>;
  onDeleteAccount: (password: string) => Promise<void>;
  onLogout: () => Promise<void>;
  onLogoutAll: () => Promise<void>;
  onLockNow: () => void;
}) {
  const {
    themeChoice,
    setThemeChoice,
    reduceMotion,
    setReduceMotion,
    notificationsEnabled,
    setNotificationsEnabled,
  } = useTheme();

  const [tab, setTab] = useState<SettingsTab>("general");
  const [editingProfile, setEditingProfile] = useState(false);
  const [showDangerZone, setShowDangerZone] = useState(false);
  const [username, setUsername] = useState(user.username);
  const [avatar, setAvatar] = useState(user.avatar ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  // Privacy & Blocked state
  const [blockedUsers, setBlockedUsers] = useState<PublicUser[]>([]);

  // Security state: Sessions, 2FA, PIN, Email verify, Logs
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [securityLogs, setSecurityLogs] = useState<SecurityLogEntry[]>([]);
  const [showLogs, setShowLogs] = useState(false);
  const [twoFactorSetup, setTwoFactorSetup] = useState<{ secret: string; otpAuthUri: string } | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [disable2faPassword, setDisable2faPassword] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [autoLockMinutes, setAutoLockMinutes] = useState<number>(user.autoLockMinutes ?? 0);
  const [verifyTokenInput, setVerifyTokenInput] = useState("");

  useEffect(() => {
    setUsername(user.username);
    setAvatar(user.avatar ?? "");
    setAutoLockMinutes(user.autoLockMinutes ?? 0);
  }, [user]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (tab === "privacy") {
      api
        .get("/users/blocked")
        .then((res) => setBlockedUsers(res.data.blockedUsers ?? []))
        .catch(() => {});
    } else if (tab === "security") {
      api
        .get("/auth/sessions")
        .then((res) => setSessions(res.data.sessions ?? []))
        .catch(() => {});
      api
        .get("/auth/security-logs")
        .then((res) => setSecurityLogs(res.data.logs ?? []))
        .catch(() => {});
    }
  }, [tab]);

  const updateProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await onSaveProfile({ username: username.trim(), avatar: avatar.trim() || null });
      setEditingProfile(false);
    } catch (error) {
      toast.error(apiError(error));
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!currentPassword || newPassword.length < 8) {
      toast.error("Enter your current password and a new 8+ character password");
      return;
    }
    setBusy(true);
    try {
      const res = await api.post("/auth/password", { currentPassword, newPassword });
      onUserUpdated(res.data.user);
      setCurrentPassword("");
      setNewPassword("");
      toast.success("Password updated");
    } catch (error) {
      toast.error(apiError(error));
    } finally {
      setBusy(false);
    }
  };

  const removeAccount = async () => {
    if (!deletePassword) {
      toast.error("Enter your password to confirm account deletion");
      return;
    }
    setBusy(true);
    try {
      await onDeleteAccount(deletePassword);
    } catch (error) {
      toast.error(apiError(error));
      setBusy(false);
    }
  };

  const updatePrivacy = async (patch: Partial<PrivacySettings>) => {
    try {
      const res = await api.patch("/auth/privacy", patch);
      onUserUpdated(res.data.user);
      toast.success("Privacy preference saved");
    } catch (err) {
      toast.error(apiError(err));
    }
  };

  const unblockUser = async (targetId: string) => {
    try {
      await api.delete(`/users/${targetId}/block`);
      setBlockedUsers((curr) => curr.filter((u) => u.id !== targetId));
      toast.success("User unblocked");
    } catch (err) {
      toast.error(apiError(err));
    }
  };

  const start2faSetup = async () => {
    try {
      const res = await api.post("/auth/2fa/setup");
      setTwoFactorSetup(res.data);
    } catch (err) {
      toast.error(apiError(err));
    }
  };

  const enable2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.post("/auth/2fa/enable", { code: twoFactorCode.trim() });
      onUserUpdated(res.data.user);
      setRecoveryCodes(res.data.recoveryCodes ?? []);
      setTwoFactorSetup(null);
      setTwoFactorCode("");
      toast.success("Two-factor authentication enabled");
    } catch (err) {
      toast.error(apiError(err));
    }
  };

  const disable2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.post("/auth/2fa/disable", { password: disable2faPassword });
      onUserUpdated(res.data.user);
      setDisable2faPassword("");
      setRecoveryCodes(null);
      toast.success("Two-factor authentication disabled");
    } catch (err) {
      toast.error(apiError(err));
    }
  };

  const saveAppPin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.post("/auth/pin", {
        pin: pinInput.trim(),
        autoLockMinutes,
      });
      onUserUpdated(res.data.user);
      setPinInput("");
      toast.success("App Lock PIN enabled");
    } catch (err) {
      toast.error(apiError(err));
    }
  };

  const disableAppPin = async () => {
    try {
      const res = await api.post("/auth/pin", { pin: null });
      onUserUpdated(res.data.user);
      toast.success("App Lock disabled");
    } catch (err) {
      toast.error(apiError(err));
    }
  };

  const revokeSession = async (id: string) => {
    try {
      await api.delete(`/auth/sessions/${id}`);
      setSessions((curr) => curr.filter((s) => s.id !== id));
      toast.success("Session revoked");
    } catch (err) {
      toast.error(apiError(err));
    }
  };

  const verifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.post("/auth/verify-email", { token: verifyTokenInput });
      onUserUpdated(res.data.user);
      setVerifyTokenInput("");
      toast.success("Email verified");
    } catch (err) {
      toast.error(apiError(err));
    }
  };

  const resendVerification = async () => {
    try {
      const res = await api.post("/auth/resend-verification");
      if (res.data.devVerificationToken) setVerifyTokenInput(res.data.devVerificationToken);
      toast.success("Verification token generated");
    } catch (err) {
      toast.error(apiError(err));
    }
  };

  const themeOptions: Array<{ value: ThemeChoice; label: string; Icon: typeof Sun }> = [
    { value: "system", label: "System", Icon: Contrast },
    { value: "light", label: "Light", Icon: Sun },
    { value: "dark", label: "Dark", Icon: Moon },
  ];

  const activeModeLabel = themeChoice.charAt(0).toUpperCase() + themeChoice.slice(1);
  const privacy = user.privacy ?? {
    profilePhotoVisibility: "everyone",
    onlineStatusVisibility: "everyone",
    readReceipts: true,
    allowDirectMessages: "everyone",
    allowGroupAdds: "everyone",
    notificationPreviews: true,
  };

  return (
    <div
      className="modal-scrim fixed inset-0 z-40 flex items-center justify-center p-space-4 sm:p-space-6"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="surface-modal rounded-window w-full max-w-[540px] max-h-[92dvh] overflow-y-auto glass-scroll p-space-5 sm:p-space-6 shadow-2xl flex flex-col gap-space-4 modal-enter theme-fade"
      >
        {/* Modal Header */}
        <header className="flex items-center justify-between gap-space-4">
          <h1
            id="settings-title"
            className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface"
          >
            Settings
          </h1>
          <button
            type="button"
            aria-label="Close settings"
            onClick={onClose}
            className="w-9 h-9 rounded-pill inline-flex items-center justify-center bg-light-primary/10 dark:bg-white/10 text-light-primary dark:text-dark-on-surface hover:bg-light-primary/20 dark:hover:bg-white/20 transition-transform duration-snappy active:scale-[0.96]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </header>

        {/* Section Tabs */}
        <div role="tablist" aria-label="Settings sections" className="grid grid-cols-3 gap-space-1.5 p-space-1.5 rounded-input surface-card">
          {(["general", "privacy", "security"] as SettingsTab[]).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`min-h-[36px] py-space-1.5 px-space-2 rounded-input text-secondary-md capitalize transition-colors duration-snappy ${
                tab === t
                  ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold"
                  : "text-light-text-secondary dark:text-dark-text-secondary hover:bg-black/5 dark:hover:bg-white/5"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {tab === "general" && (
          <>
            {/* Identity Block */}
            <div className="surface-card rounded-bubble p-space-4 flex flex-col gap-space-4">
              <div className="flex items-center justify-between gap-space-3 flex-wrap sm:flex-nowrap">
                <div className="flex items-center gap-space-3 min-w-0">
                  <Avatar name={user.username} src={user.avatar} size="lg" presence />
                  <div className="min-w-0">
                    <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                      {user.username}
                    </h2>
                    <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary truncate">
                      {user.email ? `${user.email} • Active now` : `@${user.username.toLowerCase()} • Active now`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-expanded={editingProfile}
                  onClick={() => setEditingProfile((v) => !v)}
                  className="min-h-[38px] px-space-3 py-space-2 rounded-input bg-light-primary/10 dark:bg-white/10 text-light-primary dark:text-dark-on-surface text-secondary-md font-medium hover:bg-light-primary/20 dark:hover:bg-white/20 transition-colors duration-snappy shrink-0"
                >
                  {editingProfile ? "Close Editor" : "Edit Profile"}
                </button>
              </div>

              {editingProfile && (
                <div className="pt-space-3 border-t border-ink-black/10 dark:border-white/10 flex flex-col gap-space-4">
                  <form onSubmit={updateProfile} className="flex flex-col gap-space-3">
                    <label className="flex flex-col gap-space-1 text-caption-sm font-medium text-light-text-secondary dark:text-dark-text-secondary">
                      <span>Username</span>
                      <input
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        minLength={2}
                        maxLength={32}
                        required
                        className="w-full px-space-3 py-space-2 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/15 dark:border-white/15 text-secondary-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
                      />
                    </label>

                    <label className="flex flex-col gap-space-1 text-caption-sm font-medium text-light-text-secondary dark:text-dark-text-secondary">
                      <span>
                        Avatar URL{" "}
                        <span className="text-light-text-tertiary dark:text-dark-text-tertiary font-normal">
                          (optional)
                        </span>
                      </span>
                      <input
                        type="url"
                        value={avatar}
                        onChange={(e) => setAvatar(e.target.value)}
                        placeholder="https://…"
                        className="w-full px-space-3 py-space-2 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/15 dark:border-white/15 text-secondary-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={busy}
                      className="min-h-[40px] px-space-4 py-space-2 rounded-input bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-secondary-md font-semibold inline-flex items-center justify-center gap-space-2 disabled:opacity-55"
                    >
                      {busy ? <LoaderCircle className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Check className="w-4 h-4" aria-hidden="true" />}
                      <span>Save profile</span>
                    </button>
                  </form>

                  <form
                    onSubmit={changePassword}
                    className="pt-space-3 border-t border-ink-black/10 dark:border-white/10 flex flex-col gap-space-2.5"
                  >
                    <p className="text-secondary-md font-semibold text-light-on-surface dark:text-dark-on-surface">
                      Change password
                    </p>
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Current password"
                      autoComplete="current-password"
                      className="w-full px-space-3 py-space-2 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/15 dark:border-white/15 text-secondary-md text-light-on-surface dark:text-dark-on-surface"
                    />
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password (8+ characters)"
                      autoComplete="new-password"
                      className="w-full px-space-3 py-space-2 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/15 dark:border-white/15 text-secondary-md text-light-on-surface dark:text-dark-on-surface"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="min-h-[40px] px-space-4 py-space-2 rounded-input bg-black/10 dark:bg-white/10 hover:bg-black/15 dark:hover:bg-white/15 text-secondary-md font-medium text-light-on-surface dark:text-dark-on-surface"
                    >
                      Update password
                    </button>
                  </form>

                  <div className="pt-space-3 border-t border-ink-black/10 dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => setShowDangerZone((v) => !v)}
                      className="w-full flex items-center justify-between text-caption-sm font-semibold text-danger"
                    >
                      <span>Account deletion</span>
                      <ChevronDown
                        className={`w-4 h-4 transition-transform duration-default ${showDangerZone ? "rotate-180" : ""}`}
                        aria-hidden="true"
                      />
                    </button>
                    {showDangerZone && (
                      <div className="mt-space-2 flex flex-col gap-space-2">
                        <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                          Permanently removes your account, conversations, and messages.
                        </p>
                        <input
                          type="password"
                          value={deletePassword}
                          onChange={(e) => setDeletePassword(e.target.value)}
                          placeholder="Confirm with password"
                          className="w-full px-space-3 py-space-2 rounded-input bg-light-surface/75 dark:bg-white/10 border border-danger/40 text-secondary-md text-light-on-surface dark:text-dark-on-surface"
                        />
                        {!confirmDelete ? (
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(true)}
                            disabled={!deletePassword || busy}
                            className="min-h-[40px] px-space-3 py-space-2 rounded-input bg-danger/15 hover:bg-danger/25 text-danger text-secondary-md font-semibold inline-flex items-center justify-center gap-space-2 disabled:opacity-50"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                            <span>Delete account</span>
                          </button>
                        ) : (
                          <div className="flex items-center gap-space-2">
                            <button
                              type="button"
                              onClick={() => void removeAccount()}
                              disabled={busy}
                              className="flex-1 min-h-[40px] px-space-3 py-space-2 rounded-input bg-danger text-white text-secondary-md font-semibold"
                            >
                              Confirm permanent deletion
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDelete(false)}
                              className="min-h-[40px] px-space-3 py-space-2 rounded-input bg-black/10 dark:bg-white/10 text-secondary-md"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Appearance & Three-Way Theme Switcher */}
            <div className="flex flex-col gap-space-3">
              <div className="flex items-center justify-between">
                <h3 className="text-body-md font-semibold text-light-on-surface dark:text-dark-on-surface">
                  Appearance
                </h3>
                <span
                  id="active-mode-badge"
                  className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary"
                >
                  Active: {activeModeLabel}
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label="Color theme"
                className="grid grid-cols-3 gap-space-2 p-space-1 rounded-input surface-card"
              >
                {themeOptions.map(({ value, label, Icon }) => {
                  const selected = themeChoice === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setThemeChoice(value)}
                      className={`min-h-[44px] px-space-3 py-space-2 rounded-input flex items-center justify-center gap-space-2 text-secondary-md transition-transform duration-snappy active:scale-[0.97] ${
                        selected
                          ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold shadow-sm"
                          : "text-light-text-secondary dark:text-dark-text-secondary hover:bg-black/5 dark:hover:bg-white/5"
                      }`}
                    >
                      <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="surface-card rounded-bubble divide-y divide-ink-black/10 dark:divide-white/10">
                <div className="px-space-4 py-space-3 flex items-center justify-between gap-space-3">
                  <div>
                    <p className="text-secondary-md font-medium text-light-on-surface dark:text-dark-on-surface">
                      Reduce motion
                    </p>
                    <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                      Replace spring physics with gentle fades
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={reduceMotion}
                    aria-label="Reduce motion"
                    onClick={() => setReduceMotion(!reduceMotion)}
                    className={`w-11 h-6 rounded-pill p-0.5 flex items-center transition-colors duration-snappy shrink-0 ${
                      reduceMotion
                        ? "justify-end bg-light-primary dark:bg-dark-primary"
                        : "justify-start bg-ink-black/20 dark:bg-white/20"
                    }`}
                  >
                    <span className="w-5 h-5 rounded-pill bg-white shadow transition-transform duration-snappy" />
                  </button>
                </div>

                <div className="px-space-4 py-space-3 flex items-center justify-between gap-space-3">
                  <div>
                    <p className="text-secondary-md font-medium text-light-on-surface dark:text-dark-on-surface">
                      Desktop notifications
                    </p>
                    <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                      Show message alerts when unfocused
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={notificationsEnabled}
                    aria-label="Desktop notifications"
                    onClick={() => void setNotificationsEnabled(!notificationsEnabled)}
                    className={`w-11 h-6 rounded-pill p-0.5 flex items-center transition-colors duration-snappy shrink-0 ${
                      notificationsEnabled
                        ? "justify-end bg-light-primary dark:bg-dark-primary"
                        : "justify-start bg-ink-black/20 dark:bg-white/20"
                    }`}
                  >
                    <span className="w-5 h-5 rounded-pill bg-white shadow transition-transform duration-snappy" />
                  </button>
                </div>
              </div>
            </div>

            {/* Keyboard Shortcuts */}
            <div className="surface-card rounded-bubble px-space-4 py-space-3 flex flex-wrap items-center justify-between gap-space-2">
              <span className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                Shortcuts
              </span>
              <div className="flex flex-wrap items-center gap-space-3 text-caption-sm text-light-text-secondary dark:text-dark-text-secondary">
                <span>Cmd/Ctrl + K Search</span>
                <span>Enter Send</span>
                <span>Esc Close</span>
              </div>
            </div>
          </>
        )}

        {tab === "privacy" && (
          <div className="flex flex-col gap-space-3">
            <div className="surface-card rounded-bubble divide-y divide-ink-black/10 dark:divide-white/10">
              <div className="px-space-4 py-space-3 flex items-center justify-between gap-space-3">
                <div>
                  <p className="text-secondary-md font-medium">Profile photo visibility</p>
                  <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                    Who can see your avatar
                  </p>
                </div>
                <select
                  aria-label="Profile photo visibility"
                  value={privacy.profilePhotoVisibility}
                  onChange={(e) =>
                    void updatePrivacy({ profilePhotoVisibility: e.target.value as "everyone" | "nobody" })
                  }
                  className="px-space-2 py-space-1 rounded-input bg-light-surface/80 dark:bg-dark-surface/80 border border-ink-black/15 dark:border-white/15 text-caption-sm"
                >
                  <option value="everyone">Everyone</option>
                  <option value="nobody">Nobody</option>
                </select>
              </div>

              <div className="px-space-4 py-space-3 flex items-center justify-between gap-space-3">
                <div>
                  <p className="text-secondary-md font-medium">Online status visibility</p>
                  <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                    Share active presence indicator
                  </p>
                </div>
                <select
                  aria-label="Online status visibility"
                  value={privacy.onlineStatusVisibility}
                  onChange={(e) =>
                    void updatePrivacy({ onlineStatusVisibility: e.target.value as "everyone" | "nobody" })
                  }
                  className="px-space-2 py-space-1 rounded-input bg-light-surface/80 dark:bg-dark-surface/80 border border-ink-black/15 dark:border-white/15 text-caption-sm"
                >
                  <option value="everyone">Everyone</option>
                  <option value="nobody">Nobody</option>
                </select>
              </div>

              <div className="px-space-4 py-space-3 flex items-center justify-between gap-space-3">
                <div>
                  <p className="text-secondary-md font-medium">Direct messages</p>
                  <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                    Who can start a new 1-on-1 chat
                  </p>
                </div>
                <select
                  aria-label="Direct message permissions"
                  value={privacy.allowDirectMessages}
                  onChange={(e) =>
                    void updatePrivacy({ allowDirectMessages: e.target.value as "everyone" | "shared_groups" })
                  }
                  className="px-space-2 py-space-1 rounded-input bg-light-surface/80 dark:bg-dark-surface/80 border border-ink-black/15 dark:border-white/15 text-caption-sm"
                >
                  <option value="everyone">Everyone</option>
                  <option value="shared_groups">Shared groups</option>
                </select>
              </div>

              <div className="px-space-4 py-space-3 flex items-center justify-between gap-space-3">
                <div>
                  <p className="text-secondary-md font-medium">Group invites</p>
                  <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                    Who can add you to groups
                  </p>
                </div>
                <select
                  aria-label="Group invite permissions"
                  value={privacy.allowGroupAdds}
                  onChange={(e) =>
                    void updatePrivacy({ allowGroupAdds: e.target.value as "everyone" | "contacts_or_dm" })
                  }
                  className="px-space-2 py-space-1 rounded-input bg-light-surface/80 dark:bg-dark-surface/80 border border-ink-black/15 dark:border-white/15 text-caption-sm"
                >
                  <option value="everyone">Everyone</option>
                  <option value="contacts_or_dm">DM contacts only</option>
                </select>
              </div>

              <div className="px-space-4 py-space-3 flex items-center justify-between gap-space-3">
                <div>
                  <p className="text-secondary-md font-medium">Read receipts</p>
                  <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                    Send blue read checkmarks
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={privacy.readReceipts}
                  aria-label="Read receipts"
                  onClick={() => void updatePrivacy({ readReceipts: !privacy.readReceipts })}
                  className={`w-11 h-6 rounded-pill p-0.5 flex items-center transition-colors shrink-0 ${
                    privacy.readReceipts
                      ? "justify-end bg-light-primary dark:bg-dark-primary"
                      : "justify-start bg-ink-black/20 dark:bg-white/20"
                  }`}
                >
                  <span className="w-5 h-5 rounded-pill bg-white shadow" />
                </button>
              </div>

              <div className="px-space-4 py-space-3 flex items-center justify-between gap-space-3">
                <div>
                  <p className="text-secondary-md font-medium">Notification previews</p>
                  <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                    Show text snippets in notifications
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={privacy.notificationPreviews}
                  aria-label="Notification previews"
                  onClick={() => void updatePrivacy({ notificationPreviews: !privacy.notificationPreviews })}
                  className={`w-11 h-6 rounded-pill p-0.5 flex items-center transition-colors shrink-0 ${
                    privacy.notificationPreviews
                      ? "justify-end bg-light-primary dark:bg-dark-primary"
                      : "justify-start bg-ink-black/20 dark:bg-white/20"
                  }`}
                >
                  <span className="w-5 h-5 rounded-pill bg-white shadow" />
                </button>
              </div>
            </div>

            {/* Blocked Users */}
            <div className="surface-card rounded-bubble p-space-4 flex flex-col gap-space-2">
              <div className="flex items-center gap-space-2">
                <UserX className="w-4 h-4 text-danger" aria-hidden="true" />
                <h3 className="text-secondary-md font-semibold">Blocked users ({blockedUsers.length})</h3>
              </div>
              {blockedUsers.length > 0 ? (
                <div className="flex flex-col gap-space-1.5">
                  {blockedUsers.map((bu) => (
                    <div key={bu.id} className="flex items-center justify-between gap-space-2 py-1">
                      <span className="text-secondary-md truncate">{bu.username}</span>
                      <button
                        type="button"
                        onClick={() => void unblockUser(bu.id)}
                        className="px-space-2.5 py-1 rounded-input bg-black/10 dark:bg-white/10 text-caption-sm font-medium"
                      >
                        Unblock
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                  No blocked users.
                </p>
              )}
            </div>
          </div>
        )}

        {tab === "security" && (
          <div className="flex flex-col gap-space-3">
            {/* Email verification */}
            <div className="surface-card rounded-bubble p-space-4 flex flex-col gap-space-2">
              <div className="flex items-center justify-between gap-space-2">
                <span className="text-secondary-md font-semibold">Email Verification</span>
                <span
                  className={`px-2 py-0.5 rounded-pill text-[11px] font-semibold ${
                    user.emailVerified ? "bg-online/20 text-online" : "bg-warning/20 text-warning"
                  }`}
                >
                  {user.emailVerified ? "Verified" : "Unverified"}
                </span>
              </div>
              {!user.emailVerified && (
                <form onSubmit={verifyEmail} className="flex items-center gap-space-2 pt-1">
                  <input
                    value={verifyTokenInput}
                    onChange={(e) => setVerifyTokenInput(e.target.value)}
                    placeholder="Verification token"
                    className="flex-1 px-space-2.5 py-space-1.5 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/15 dark:border-white/15 text-caption-sm font-mono"
                  />
                  <button
                    type="submit"
                    className="px-space-3 py-space-1.5 rounded-input bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-caption-sm font-semibold"
                  >
                    Verify
                  </button>
                  <button
                    type="button"
                    onClick={() => void resendVerification()}
                    className="px-space-2.5 py-space-1.5 rounded-input bg-black/10 dark:bg-white/10 text-caption-sm"
                  >
                    Resend
                  </button>
                </form>
              )}
            </div>

            {/* Two-Factor Authentication */}
            <div className="surface-card rounded-bubble p-space-4 flex flex-col gap-space-2.5">
              <div className="flex items-center justify-between gap-space-2">
                <div className="flex items-center gap-space-2">
                  <ShieldCheck className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                  <span className="text-secondary-md font-semibold">Two-Factor Auth (TOTP)</span>
                </div>
                <span className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                  {user.twoFactorEnabled ? "Enabled" : "Off"}
                </span>
              </div>

              {user.twoFactorEnabled ? (
                <form onSubmit={disable2fa} className="flex items-center gap-space-2">
                  <input
                    type="password"
                    required
                    value={disable2faPassword}
                    onChange={(e) => setDisable2faPassword(e.target.value)}
                    placeholder="Password to disable 2FA"
                    className="flex-1 px-space-2.5 py-space-1.5 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/15 dark:border-white/15 text-caption-sm"
                  />
                  <button
                    type="submit"
                    className="px-space-3 py-space-1.5 rounded-input bg-danger/15 text-danger text-caption-sm font-semibold"
                  >
                    Disable
                  </button>
                </form>
              ) : twoFactorSetup ? (
                <form onSubmit={enable2fa} className="flex flex-col gap-space-2">
                  <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                    Add secret to authenticator app: <code className="font-mono select-all">{twoFactorSetup.secret}</code>
                  </p>
                  <div className="flex items-center gap-space-2">
                    <input
                      required
                      maxLength={6}
                      value={twoFactorCode}
                      onChange={(e) => setTwoFactorCode(e.target.value)}
                      placeholder="6-digit code"
                      className="flex-1 px-space-2.5 py-space-1.5 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/15 dark:border-white/15 text-caption-sm font-mono"
                    />
                    <button
                      type="submit"
                      className="px-space-3 py-space-1.5 rounded-input bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-caption-sm font-semibold"
                    >
                      Confirm
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => void start2faSetup()}
                  className="self-start px-space-3 py-space-1.5 rounded-input bg-light-primary/15 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary text-caption-sm font-semibold inline-flex items-center gap-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Set up 2FA</span>
                </button>
              )}

              {recoveryCodes && (
                <div className="p-space-2.5 rounded-input bg-black/10 dark:bg-white/10 text-caption-sm">
                  <p className="font-semibold mb-1">Save these recovery codes once:</p>
                  <p className="font-mono text-[11px] break-all">{recoveryCodes.join("  ")}</p>
                </div>
              )}
            </div>

            {/* App Lock PIN */}
            <div className="surface-card rounded-bubble p-space-4 flex flex-col gap-space-2.5">
              <div className="flex items-center justify-between gap-space-2">
                <div className="flex items-center gap-space-2">
                  <Lock className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                  <span className="text-secondary-md font-semibold">App Lock (PIN)</span>
                </div>
                {user.appLockEnabled && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onLockNow();
                      }}
                      className="px-space-2.5 py-1 rounded-input bg-light-primary/15 dark:bg-dark-primary/25 text-light-primary dark:text-dark-primary text-caption-sm font-semibold"
                    >
                      Lock now
                    </button>
                    <button
                      type="button"
                      onClick={() => void disableAppPin()}
                      className="px-space-2.5 py-1 rounded-input bg-danger/15 text-danger text-caption-sm font-semibold"
                    >
                      Disable
                    </button>
                  </div>
                )}
              </div>
              <form onSubmit={saveAppPin} className="flex flex-wrap items-center gap-space-2">
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4,8}"
                  maxLength={8}
                  required
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder={user.appLockEnabled ? "New 4–8 digit PIN" : "Set 4–8 digit PIN"}
                  className="flex-1 min-w-[130px] px-space-2.5 py-space-1.5 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/15 dark:border-white/15 text-caption-sm"
                />
                <select
                  aria-label="Auto lock minutes"
                  value={autoLockMinutes}
                  onChange={(e) => setAutoLockMinutes(Number(e.target.value))}
                  className="px-space-2 py-space-1.5 rounded-input bg-light-surface/80 dark:bg-dark-surface/80 border border-ink-black/15 dark:border-white/15 text-caption-sm"
                >
                  <option value={0}>Manual lock</option>
                  <option value={1}>1 min idle</option>
                  <option value={5}>5 min idle</option>
                  <option value={15}>15 min idle</option>
                </select>
                <button
                  type="submit"
                  className="px-space-3 py-space-1.5 rounded-input bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-caption-sm font-semibold"
                >
                  Save PIN
                </button>
              </form>
            </div>

            {/* Active Sessions & Devices */}
            <div className="surface-card rounded-bubble p-space-4 flex flex-col gap-space-2.5">
              <div className="flex items-center justify-between gap-space-2">
                <div className="flex items-center gap-space-2">
                  <MonitorSmartphone className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                  <span className="text-secondary-md font-semibold">Active Sessions ({sessions.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => void onLogoutAll()}
                  className="text-caption-sm font-semibold text-danger hover:underline"
                >
                  Sign out all devices
                </button>
              </div>
              <div className="flex flex-col gap-space-1.5 max-h-32 overflow-y-auto glass-scroll">
                {sessions.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-space-2 text-caption-sm py-1">
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {s.current ? "Current session" : s.userAgent.slice(0, 40)}
                      </p>
                      <p className="text-[11px] text-light-text-tertiary dark:text-dark-text-tertiary">
                        {s.ip || "local"} · {formatConversationTimestamp(s.lastActiveAt)}
                      </p>
                    </div>
                    {!s.current && (
                      <button
                        type="button"
                        onClick={() => void revokeSession(s.id)}
                        className="px-2 py-0.5 rounded-input bg-danger/15 text-danger text-[11px] font-semibold shrink-0"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Security Activity History */}
            <div className="surface-card rounded-bubble p-space-3">
              <button
                type="button"
                onClick={() => setShowLogs((v) => !v)}
                className="w-full flex items-center justify-between text-caption-sm font-semibold"
              >
                <span>Security activity log ({securityLogs.length})</span>
                <ChevronDown className={`w-4 h-4 transition-transform ${showLogs ? "rotate-180" : ""}`} />
              </button>
              {showLogs && (
                <div className="mt-space-2 max-h-28 overflow-y-auto glass-scroll flex flex-col gap-1 text-[11px] text-light-text-tertiary dark:text-dark-text-tertiary">
                  {securityLogs.map((l, idx) => (
                    <div key={idx} className="flex justify-between gap-2">
                      <span className="font-mono">{l.action}</span>
                      <span className="tabular-nums shrink-0">{formatConversationTimestamp(l.createdAt)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Footer */}
        <footer className="pt-space-2 border-t border-ink-black/10 dark:border-white/10 flex items-center justify-between gap-space-3">
          <button
            type="button"
            onClick={() => void onLogout()}
            className="min-h-[42px] px-space-4 py-space-2 rounded-input bg-danger/15 text-light-on-surface dark:text-dark-on-surface hover:bg-danger/25 text-secondary-md font-semibold inline-flex items-center gap-space-2 transition-transform duration-snappy active:scale-[0.97]"
          >
            <LogOut className="w-4 h-4 text-danger" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-space-5 py-space-2 rounded-input bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-secondary-md font-semibold transition-transform duration-snappy active:scale-[0.97]"
          >
            Done
          </button>
        </footer>
      </section>
    </div>
  );
}
