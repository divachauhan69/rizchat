import React, { useEffect, useState } from "react";
import { Check, Link2, LoaderCircle, Search, Users, X } from "lucide-react";
import toast from "react-hot-toast";
import type { ConversationSummary, PublicUser } from "@cipherchat/shared";
import { Avatar } from "./Avatar";
import { api, apiError } from "../lib/api";

export function GroupModal({
  initialSelectedIds = [],
  onClose,
  onCreated,
}: {
  initialSelectedIds?: string[];
  onClose: () => void;
  onCreated: (conversation: ConversationSummary) => void;
}) {
  const [mode, setMode] = useState<"create" | "join">("create");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [avatar, setAvatar] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<string[]>(initialSelectedIds);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      setLoadingUsers(true);
      api
        .get(`/users${filter.trim() ? `?query=${encodeURIComponent(filter.trim())}` : ""}`)
        .then((response) => {
          if (active) setUsers(response.data.users);
        })
        .catch((error) => {
          if (active) toast.error(apiError(error));
        })
        .finally(() => {
          if (active) setLoadingUsers(false);
        });
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [filter]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const toggleUser = (id: string) => {
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
  };

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !selected.length) return;
    setBusy(true);
    try {
      const response = await api.post("/conversations/group", {
        name: name.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(avatar.trim() ? { avatar: avatar.trim() } : {}),
        memberIds: selected,
      });
      onCreated(response.data.conversation);
      toast.success("Group created");
    } catch (error) {
      toast.error(apiError(error));
    } finally {
      setBusy(false);
    }
  };

  const joinByCode = async (event: React.FormEvent) => {
    event.preventDefault();
    const raw = inviteCode.trim();
    const code = raw.includes("/") ? raw.split("/").pop() ?? raw : raw;
    if (!code) return;
    setBusy(true);
    try {
      const res = await api.post(`/conversations/join/${encodeURIComponent(code)}`);
      if (res.data.pendingApproval) {
        toast.success("Join request sent to group admin");
        onClose();
      } else if (res.data.conversation) {
        toast.success("Joined group");
        onCreated(res.data.conversation);
      }
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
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
        aria-labelledby="group-title"
        className="surface-modal rounded-window w-full max-w-[480px] max-h-[90dvh] overflow-y-auto glass-scroll p-space-6 flex flex-col gap-space-4 modal-enter theme-fade"
      >
        <header className="flex items-center justify-between gap-space-4">
          <div className="flex items-center gap-space-2.5">
            <span className="w-9 h-9 rounded-pill bg-light-primary/15 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary inline-flex items-center justify-center">
              {mode === "create" ? <Users className="w-[18px] h-[18px]" aria-hidden="true" /> : <Link2 className="w-[18px] h-[18px]" aria-hidden="true" />}
            </span>
            <div>
              <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                Group conversations
              </p>
              <h2 id="group-title" className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                {mode === "create" ? "Create a group" : "Join via invite"}
              </h2>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close group creation"
            onClick={onClose}
            className="w-9 h-9 rounded-pill inline-flex items-center justify-center bg-light-primary/10 dark:bg-white/10 text-light-primary dark:text-dark-on-surface hover:bg-light-primary/20 dark:hover:bg-white/20 transition-transform duration-snappy active:scale-[0.96]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </header>

        <div className="grid grid-cols-2 gap-space-1 p-space-1 rounded-input surface-card">
          <button
            type="button"
            onClick={() => setMode("create")}
            className={`py-space-1.5 rounded-input text-secondary-md ${
              mode === "create"
                ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold"
                : "text-light-text-secondary dark:text-dark-text-secondary"
            }`}
          >
            New group
          </button>
          <button
            type="button"
            onClick={() => setMode("join")}
            className={`py-space-1.5 rounded-input text-secondary-md ${
              mode === "join"
                ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold"
                : "text-light-text-secondary dark:text-dark-text-secondary"
            }`}
          >
            Join by code
          </button>
        </div>

        {mode === "join" ? (
          <form onSubmit={joinByCode} className="flex flex-col gap-space-4">
            <label className="flex flex-col gap-space-1.5 text-secondary-md font-medium text-light-text-secondary dark:text-dark-text-secondary">
              <span>Invite code</span>
              <input
                autoFocus
                required
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="Paste group invite code…"
                className="w-full px-space-3 py-space-2.5 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/15 dark:border-white/15 text-body-md font-mono text-light-on-surface dark:text-dark-on-surface"
              />
            </label>
            <button
              type="submit"
              disabled={busy || !inviteCode.trim()}
              className="min-h-[44px] w-full px-space-4 py-space-2.5 rounded-input bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-secondary-md inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {busy && <LoaderCircle className="w-4 h-4 animate-spin" aria-hidden="true" />}
              <span>Join group</span>
            </button>
          </form>
        ) : (
          <>
            <form onSubmit={create} className="flex flex-col gap-space-3">
              <label className="flex flex-col gap-space-1 text-secondary-md font-medium text-light-text-secondary dark:text-dark-text-secondary">
                <span>Group name</span>
                <input
                  autoFocus
                  required
                  minLength={1}
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Project team"
                  className="w-full px-space-3 py-space-2 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/15 dark:border-white/15 text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
                />
              </label>

              <label className="flex flex-col gap-space-1 text-secondary-md font-medium text-light-text-secondary dark:text-dark-text-secondary">
                <span>
                  Description{" "}
                  <span className="text-caption-sm font-normal text-light-text-tertiary dark:text-dark-text-tertiary">
                    (optional)
                  </span>
                </span>
                <input
                  maxLength={300}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What is this group about?"
                  className="w-full px-space-3 py-space-2 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/15 dark:border-white/15 text-secondary-md text-light-on-surface dark:text-dark-on-surface"
                />
              </label>

              <label className="flex flex-col gap-space-1 text-secondary-md font-medium text-light-text-secondary dark:text-dark-text-secondary">
                <span>
                  Group image URL{" "}
                  <span className="text-caption-sm font-normal text-light-text-tertiary dark:text-dark-text-tertiary">
                    (optional)
                  </span>
                </span>
                <input
                  type="url"
                  value={avatar}
                  onChange={(e) => setAvatar(e.target.value)}
                  placeholder="https://…"
                  className="w-full px-space-3 py-space-2 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/15 dark:border-white/15 text-secondary-md text-light-on-surface dark:text-dark-on-surface"
                />
              </label>

              <div className="flex flex-col gap-space-2">
                <div className="flex items-center justify-between">
                  <span className="text-secondary-md font-medium text-light-text-secondary dark:text-dark-text-secondary">
                    Choose members
                  </span>
                  <span className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                    {selected.length} selected
                  </span>
                </div>

                <label className="relative flex items-center">
                  <Search
                    className="w-4 h-4 text-light-text-tertiary dark:text-dark-text-tertiary absolute left-space-3 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder="Filter people…"
                    className="w-full pl-9 pr-space-3 py-space-2 rounded-input bg-light-surface/65 dark:bg-white/10 border border-ink-black/10 dark:border-white/10 text-secondary-md text-light-on-surface dark:text-dark-on-surface"
                  />
                </label>

                <fieldset className="surface-card rounded-bubble p-space-2 max-h-44 overflow-y-auto glass-scroll flex flex-col gap-space-1">
                  <legend className="sr-only">Choose members</legend>
                  {loadingUsers ? (
                    <div className="py-space-6 flex items-center justify-center gap-space-2 text-secondary-md text-light-text-tertiary dark:text-dark-text-tertiary">
                      <LoaderCircle className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Loading people…</span>
                    </div>
                  ) : users.length > 0 ? (
                    users.map((member) => {
                      const checked = selected.includes(member.id);
                      return (
                        <label
                          key={member.id}
                          className={`flex items-center gap-space-3 px-space-2.5 py-space-2 rounded-input cursor-pointer transition-colors duration-snappy ${
                            checked ? "row-selected" : "row-hover"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleUser(member.id)}
                            className="sr-only"
                          />
                          <Avatar name={member.username} src={member.avatar} size="xs" />
                          <span className="text-secondary-md font-medium text-light-on-surface dark:text-dark-on-surface truncate flex-1">
                            {member.username}
                          </span>
                          <span
                            className={`w-5 h-5 rounded-pill inline-flex items-center justify-center border ${
                              checked
                                ? "bg-light-primary dark:bg-dark-primary border-transparent text-light-on-primary dark:text-dark-on-primary"
                                : "border-ink-black/25 dark:border-white/25"
                            }`}
                            aria-hidden="true"
                          >
                            {checked && <Check className="w-3.5 h-3.5" />}
                          </span>
                        </label>
                      );
                    })
                  ) : (
                    <p className="py-space-4 text-center text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                      No matching users available.
                    </p>
                  )}
                </fieldset>
              </div>

              <button
                type="submit"
                disabled={busy || !name.trim() || !selected.length}
                className="min-h-[44px] w-full px-space-4 py-space-2.5 rounded-input bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-secondary-md inline-flex items-center justify-center gap-space-2 transition-transform duration-snappy active:scale-[0.98] disabled:opacity-50"
              >
                {busy && <LoaderCircle className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>{busy ? "Creating…" : `Create group (${selected.length})`}</span>
              </button>
            </form>

            <p className="text-caption-sm text-center text-light-text-tertiary dark:text-dark-text-tertiary">
              You will be added as the group admin automatically.
            </p>
          </>
        )}
      </section>
    </div>
  );
}
