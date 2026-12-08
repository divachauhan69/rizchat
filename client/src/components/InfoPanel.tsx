import React, { useEffect, useState } from "react";
import {
  Archive,
  Ban,
  Bell,
  BellOff,
  Check,
  ChevronDown,
  Copy,
  Eraser,
  Flag,
  Ghost,
  Link2,
  Lock,
  LogOut,
  Pencil,
  Pin,
  RefreshCw,
  Shield,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import type { ConversationSummary, PublicUser } from "@cipherchat/shared";
import { Avatar } from "./Avatar";
import { api, apiError } from "../lib/api";

export function InfoPanel({
  conversation,
  currentUser,
  onlineUserIds,
  open,
  onClose,
  onCreateGroup,
  onOpenSettings,
  onConversationUpdated,
  onConversationRemoved,
  onClearMessages,
}: {
  conversation: ConversationSummary;
  currentUser: PublicUser;
  onlineUserIds: Set<string>;
  open: boolean;
  onClose: () => void;
  onCreateGroup: (preselectedUserId?: string) => void;
  onOpenSettings: () => void;
  onConversationUpdated: () => Promise<void>;
  onConversationRemoved: (conversationId: string) => void;
  onClearMessages: () => void;
}) {
  const isGroup = conversation.type === "group";
  const isAdmin = isGroup && conversation.creatorId === currentUser.id;
  const displayName = isGroup
    ? conversation.name ?? "Group Chat"
    : conversation.participant.username;
  const members = conversation.participants ?? [conversation.participant, currentUser];
  const isDirectOnline =
    !isGroup &&
    (onlineUserIds.has(conversation.participant.id) || Boolean(conversation.participant.online));

  const [openSection, setOpenSection] = useState<string>(isGroup ? "members" : "privacy");
  const [editingGroup, setEditingGroup] = useState(false);
  const [groupName, setGroupName] = useState(conversation.name ?? "");
  const [groupDescription, setGroupDescription] = useState(conversation.description ?? "");
  const [groupAvatar, setGroupAvatar] = useState(conversation.avatar ?? "");
  const [inviteApproval, setInviteApproval] = useState(Boolean(conversation.inviteJoinApproval));
  const [blockedByMe, setBlockedByMe] = useState(false);
  const [addingMembers, setAddingMembers] = useState(false);
  const [availableUsers, setAvailableUsers] = useState<PublicUser[]>([]);
  const [selectedToAdd, setSelectedToAdd] = useState<string[]>([]);
  const [confirmAction, setConfirmAction] = useState<"leave" | "delete" | "clear" | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setOpenSection(isGroup ? "members" : "privacy");
    setGroupName(conversation.name ?? "");
    setGroupDescription(conversation.description ?? "");
    setGroupAvatar(conversation.avatar ?? "");
    setInviteApproval(Boolean(conversation.inviteJoinApproval));
    setEditingGroup(false);
    setAddingMembers(false);
    setSelectedToAdd([]);
    setConfirmAction(null);
  }, [
    conversation.id,
    conversation.name,
    conversation.description,
    conversation.avatar,
    conversation.inviteJoinApproval,
    isGroup,
  ]);

  useEffect(() => {
    if (isGroup) return;
    api
      .get("/users/blocked")
      .then((res) => {
        const list: PublicUser[] = res.data.blockedUsers ?? [];
        setBlockedByMe(list.some((u) => u.id === conversation.participant.id));
      })
      .catch(() => {});
  }, [isGroup, conversation.participant.id]);

  const toggle = (name: string) => setOpenSection((prev) => (prev === name ? "" : name));

  const openAddMembers = async () => {
    setAddingMembers((v) => !v);
    if (!addingMembers) {
      try {
        const res = await api.get("/users");
        const memberIds = new Set(members.map((m) => m.id));
        setAvailableUsers(res.data.users.filter((u: PublicUser) => !memberIds.has(u.id)));
      } catch (err) {
        toast.error(apiError(err));
      }
    }
  };

  const saveGroupInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    setBusy(true);
    try {
      await api.patch(`/conversations/${conversation.id}/group`, {
        name: groupName.trim(),
        description: groupDescription.trim() ? groupDescription.trim() : null,
        avatar: groupAvatar.trim() ? groupAvatar.trim() : null,
        inviteJoinApproval: inviteApproval,
      });
      toast.success("Group updated");
      setEditingGroup(false);
      await onConversationUpdated();
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAddParticipants = async () => {
    if (!selectedToAdd.length) return;
    setBusy(true);
    try {
      await api.post(`/conversations/${conversation.id}/participants`, {
        userIds: selectedToAdd,
      });
      toast.success("Members added");
      setAddingMembers(false);
      setSelectedToAdd([]);
      await onConversationUpdated();
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    setBusy(true);
    try {
      await api.delete(`/conversations/${conversation.id}/participants/${memberId}`);
      toast.success(memberId === currentUser.id ? "Left group" : "Member removed");
      if (memberId === currentUser.id) {
        onConversationRemoved(conversation.id);
      } else {
        await onConversationUpdated();
      }
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
      setConfirmAction(null);
    }
  };

  const handleDeleteGroup = async () => {
    setBusy(true);
    try {
      await api.delete(`/conversations/${conversation.id}`);
      toast.success("Group deleted");
      onConversationRemoved(conversation.id);
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
      setConfirmAction(null);
    }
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

  const handleToggleArchive = async () => {
    try {
      await api.patch(`/conversations/${conversation.id}/archive`, {
        archived: !conversation.archived,
      });
      await onConversationUpdated();
      toast.success(conversation.archived ? "Moved to Inbox" : "Conversation archived");
    } catch (err) {
      toast.error(apiError(err));
    }
  };

  const handleToggleMute = async () => {
    try {
      await api.patch(`/conversations/${conversation.id}/mute`, {
        muted: !conversation.muted,
      });
      await onConversationUpdated();
      toast.success(conversation.muted ? "Notifications unmuted" : "Conversation muted");
    } catch (err) {
      toast.error(apiError(err));
    }
  };

  const handleGenerateInvite = async () => {
    setBusy(true);
    try {
      await api.post(`/conversations/${conversation.id}/invite`, {});
      await onConversationUpdated();
      toast.success("Invite code generated");
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeInvite = async () => {
    setBusy(true);
    try {
      await api.delete(`/conversations/${conversation.id}/invite`);
      await onConversationUpdated();
      toast.success("Invite code revoked");
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleReviewJoinRequest = async (targetUserId: string, approve: boolean) => {
    setBusy(true);
    try {
      await api.post(`/conversations/${conversation.id}/requests/${targetUserId}`, { approve });
      await onConversationUpdated();
      toast.success(approve ? "Join request approved" : "Join request declined");
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBlock = async () => {
    if (isGroup) return;
    setBusy(true);
    try {
      if (blockedByMe) {
        await api.delete(`/users/${conversation.participant.id}/block`);
        setBlockedByMe(false);
        toast.success(`Unblocked ${conversation.participant.username}`);
      } else {
        await api.post(`/users/${conversation.participant.id}/block`);
        setBlockedByMe(true);
        toast.success(`Blocked ${conversation.participant.username}`);
      }
      await onConversationUpdated();
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleReportUser = async () => {
    if (isGroup) return;
    setBusy(true);
    try {
      await api.post("/reports", {
        targetUserId: conversation.participant.id,
        conversationId: conversation.id,
        reason: "Reported from conversation details",
      });
      toast.success("User reported");
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleClearForMe = async () => {
    setBusy(true);
    try {
      await api.post(`/conversations/${conversation.id}/clear`);
      onClearMessages();
      await onConversationUpdated();
      toast.success("Chat cleared for you");
      setConfirmAction(null);
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-20 bg-ink-black/35 backdrop-blur-sm xl:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Contact details"
        className={`info-panel ${
          open ? "open" : ""
        } hidden xl:flex ${open ? "!flex" : ""} glass-info border-l border-ink-black/10 dark:border-white/10 flex-col justify-between p-space-4 gap-space-3 theme-fade overflow-hidden min-h-0 h-full`}
      >
        <div className="flex-1 min-h-0 overflow-y-auto glass-scroll pr-space-1 flex flex-col gap-space-4">
          <div className="flex items-center justify-between xl:justify-end">
            <span className="xl:hidden text-secondary-md font-semibold text-light-on-surface dark:text-dark-on-surface">
              Details
            </span>
            <button
              type="button"
              aria-label="Close contact details"
              onClick={onClose}
              className={`${
                open ? "inline-flex" : "inline-flex xl:hidden"
              } w-9 h-9 rounded-pill items-center justify-center bg-light-primary/10 dark:bg-white/10 text-light-primary dark:text-dark-on-surface hover:bg-light-primary/20 dark:hover:bg-white/20 transition-transform duration-snappy active:scale-[0.96]`}
            >
              <X className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>
          </div>

          {/* Profile Header: 88px avatar with glowing ring */}
          <div className="flex flex-col items-center text-center gap-space-2 pt-space-1">
            <Avatar
              name={displayName}
              src={isGroup ? conversation.avatar : conversation.participant.avatar}
              size="xl"
              presence={isDirectOnline}
              isGroup={isGroup && !conversation.avatar}
              glow
            />
            <div className="min-w-0 w-full px-space-2">
              <div className="flex items-center justify-center gap-space-1.5">
                <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                  {displayName}
                </h2>
                {isAdmin && (
                  <button
                    type="button"
                    aria-label="Edit group settings"
                    title="Edit group info"
                    onClick={() => setEditingGroup((v) => !v)}
                    className="w-7 h-7 rounded-pill inline-flex items-center justify-center text-light-primary dark:text-dark-primary hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                {isGroup
                  ? `${members.length} members`
                  : isDirectOnline
                  ? "Active now"
                  : "Offline"}
              </p>
              {isGroup && conversation.description && (
                <p className="text-caption-sm text-light-text-secondary dark:text-dark-text-secondary mt-space-1 break-words">
                  {conversation.description}
                </p>
              )}
            </div>
          </div>

          {/* Admin Group Editor */}
          {isAdmin && editingGroup && (
            <form
              onSubmit={saveGroupInfo}
              className="surface-card rounded-bubble p-space-3 flex flex-col gap-space-2.5"
            >
              <input
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                required
                minLength={1}
                maxLength={100}
                aria-label="Group name"
                placeholder="Group name"
                className="ui-input-sm"
              />
              <input
                type="url"
                value={groupAvatar}
                onChange={(e) => setGroupAvatar(e.target.value)}
                aria-label="Group image URL"
                placeholder="Group image URL (optional)"
                className="ui-input-sm"
              />
              <textarea
                rows={2}
                maxLength={300}
                value={groupDescription}
                onChange={(e) => setGroupDescription(e.target.value)}
                aria-label="Group description"
                placeholder="Group description (optional)"
                className="ui-input-sm resize-none"
              />
              <label className="flex items-center gap-space-2 text-caption-sm text-light-text-secondary dark:text-dark-text-secondary cursor-pointer py-space-1">
                <input
                  type="checkbox"
                  checked={inviteApproval}
                  onChange={(e) => setInviteApproval(e.target.checked)}
                />
                <span>Approve invite joins</span>
              </label>
              <div className="flex items-center gap-space-2 pt-space-1">
                <button
                  type="submit"
                  disabled={busy}
                  className="ui-btn-compact flex-1 bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditingGroup(false)}
                  className="ui-btn-compact bg-black/10 dark:bg-white/10 text-light-on-surface dark:text-dark-on-surface"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* Progressive Disclosure Accordions */}
          <div className="flex flex-col divide-y divide-ink-black/10 dark:divide-white/10">
            {isGroup && (
              <AccordionRow
                title={`Members (${members.length})`}
                open={openSection === "members"}
                onToggle={() => toggle("members")}
              >
                <div className="flex flex-col gap-space-2 pt-space-2">
                  {members.map((member) => {
                    const memberOnline =
                      member.id === currentUser.id ||
                      onlineUserIds.has(member.id) ||
                      Boolean(member.online);
                    return (
                      <div
                        key={member.id}
                        className="flex items-center gap-space-2.5 px-space-3 py-space-2 rounded-input bg-black/5 dark:bg-white/5"
                      >
                        <Avatar
                          name={member.username}
                          src={member.avatar}
                          size="xs"
                          presence={memberOnline}
                        />
                        <span className="text-caption-sm font-medium text-light-on-surface dark:text-dark-on-surface truncate flex-1">
                          {member.username}
                          {member.id === currentUser.id ? " (You)" : ""}
                        </span>
                        {member.id === conversation.creatorId ? (
                          <span className="text-[11px] px-space-2 py-space-0.5 rounded-pill bg-light-primary/15 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary font-semibold shrink-0">
                            Admin
                          </span>
                        ) : (
                          isAdmin && (
                            <button
                              type="button"
                              aria-label={`Remove ${member.username}`}
                              title={`Remove ${member.username}`}
                              disabled={busy}
                              onClick={() => void handleRemoveMember(member.id)}
                              className="ui-icon-btn-sm text-danger hover:bg-danger/15"
                            >
                              <UserMinus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )
                        )}
                      </div>
                    );
                  })}

                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => void openAddMembers()}
                        className="ui-btn-ghost ui-btn-compact w-full mt-space-1"
                      >
                        <UserPlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{addingMembers ? "Close add members" : "Add members"}</span>
                      </button>

                      {addingMembers && (
                        <div className="surface-card rounded-input p-space-2.5 flex flex-col gap-space-2">
                          {availableUsers.length > 0 ? (
                            <>
                              <div className="max-h-32 overflow-y-auto glass-scroll flex flex-col gap-space-1">
                                {availableUsers.map((u) => {
                                  const checked = selectedToAdd.includes(u.id);
                                  return (
                                    <label
                                      key={u.id}
                                      className="flex items-center gap-space-2 px-space-2 py-space-1.5 rounded-input cursor-pointer row-hover text-caption-sm"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() =>
                                          setSelectedToAdd((curr) =>
                                            curr.includes(u.id)
                                              ? curr.filter((x) => x !== u.id)
                                              : [...curr, u.id]
                                          )
                                        }
                                        className="sr-only"
                                      />
                                      <span className="truncate flex-1">{u.username}</span>
                                      {checked && (
                                        <Check className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary" />
                                      )}
                                    </label>
                                  );
                                })}
                              </div>
                              <button
                                type="button"
                                disabled={!selectedToAdd.length || busy}
                                onClick={() => void handleAddParticipants()}
                                className="ui-btn-compact bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                              >
                                Add selected ({selectedToAdd.length})
                              </button>
                            </>
                          ) : (
                            <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary text-center py-space-2">
                              All users are already in this group.
                            </p>
                          )}
                        </div>
                      )}

                      {/* Group Invite Code & Join Requests */}
                      <div className="surface-card rounded-input p-space-3 flex flex-col gap-space-2">
                        <div className="flex items-center justify-between gap-space-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-light-text-tertiary dark:text-dark-text-tertiary flex items-center gap-space-1.5">
                            <Link2 className="w-3.5 h-3.5 shrink-0" /> Invite Code
                          </span>
                          {conversation.inviteCode ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRevokeInvite()}
                              className="text-[11px] text-danger font-medium hover:underline"
                            >
                              Revoke
                            </button>
                          ) : null}
                        </div>
                        {conversation.inviteCode ? (
                          <div className="flex items-center gap-space-1.5">
                            <code className="flex-1 text-caption-sm font-mono px-space-2.5 py-space-1.5 rounded-input bg-black/5 dark:bg-white/10 truncate">
                              {conversation.inviteCode}
                            </code>
                            <button
                              type="button"
                              aria-label="Copy invite code"
                              onClick={() => {
                                void navigator.clipboard?.writeText(conversation.inviteCode ?? "");
                                toast.success("Invite code copied");
                              }}
                              className="ui-icon-btn-sm bg-black/5 dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/15"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Rotate invite code"
                              disabled={busy}
                              onClick={() => void handleGenerateInvite()}
                              className="ui-icon-btn-sm bg-black/5 dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/15"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleGenerateInvite()}
                            className="ui-btn-compact w-full bg-black/5 dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/15 text-light-on-surface dark:text-dark-on-surface font-medium"
                          >
                            Generate invite link code
                          </button>
                        )}
                      </div>

                      {conversation.pendingJoinRequests && conversation.pendingJoinRequests.length > 0 && (
                        <div className="surface-card rounded-input p-space-3 flex flex-col gap-space-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-warning">
                            Pending Join Requests ({conversation.pendingJoinRequests.length})
                          </span>
                          {conversation.pendingJoinRequests.map((reqUser) => (
                            <div key={reqUser.id} className="flex items-center justify-between gap-space-2">
                              <span className="text-caption-sm truncate flex-1">{reqUser.username}</span>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleReviewJoinRequest(reqUser.id, true)}
                                className="px-space-2.5 py-space-1 rounded-input bg-online/20 text-[#147a32] dark:text-[#7ef09e] text-[11px] font-semibold"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleReviewJoinRequest(reqUser.id, false)}
                                className="px-space-2.5 py-space-1 rounded-input bg-danger/15 text-danger text-[11px] font-semibold"
                              >
                                Decline
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </AccordionRow>
            )}

            <AccordionRow
              title="Set up a chat"
              open={openSection === "setup"}
              onToggle={() => toggle("setup")}
            >
              <div className="pt-space-2.5 flex flex-col gap-space-2">
                <button
                  type="button"
                  onClick={() => void handleTogglePin()}
                  className="w-full min-h-[38px] px-space-3 py-space-2 rounded-input bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 text-caption-sm font-medium flex items-center gap-space-2.5 text-left"
                >
                  <Pin className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
                  <span>{conversation.pinned ? "Unpin conversation" : "Pin conversation"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleMute()}
                  className="w-full min-h-[38px] px-space-3 py-space-2 rounded-input bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 text-caption-sm font-medium flex items-center gap-space-2.5 text-left"
                >
                  {conversation.muted ? (
                    <Bell className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
                  ) : (
                    <BellOff className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
                  )}
                  <span>{conversation.muted ? "Unmute notifications" : "Mute notifications"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleArchive()}
                  className="w-full min-h-[38px] px-space-3 py-space-2 rounded-input bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 text-caption-sm font-medium flex items-center gap-space-2.5 text-left"
                >
                  <Archive className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
                  <span>{conversation.archived ? "Unarchive conversation" : "Archive conversation"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction("clear")}
                  className="w-full min-h-[38px] px-space-3 py-space-2 rounded-input bg-black/5 dark:bg-white/5 hover:bg-danger/15 text-caption-sm font-medium flex items-center gap-space-2.5 text-left text-danger"
                >
                  <Eraser className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Clear chat for me</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="self-start pt-space-1 text-caption-sm font-semibold text-light-primary dark:text-dark-primary hover:underline"
                >
                  Customize theme &amp; motion →
                </button>
              </div>
            </AccordionRow>

            <AccordionRow
              title="Privacy & Help"
              open={openSection === "privacy"}
              onToggle={() => toggle("privacy")}
            >
              <div className="pt-space-2.5 flex flex-col gap-space-2.5 text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                <p className="flex items-start gap-space-2.5">
                  <Shield className="w-4 h-4 shrink-0 mt-0.5 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                  <span>Session authenticated via httpOnly cookie.</span>
                </p>
                <p className="flex items-start gap-space-2.5">
                  <Ghost className="w-4 h-4 shrink-0 mt-0.5 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                  <span>Ghost messages wipe payload after one view per recipient. Screenshots cannot be blocked.</span>
                </p>
                {!isGroup && (
                  <div className="flex flex-col gap-space-2 pt-space-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleBlock()}
                      className="ui-btn-danger ui-btn-compact w-full justify-start"
                    >
                      <Ban className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{blockedByMe ? `Unblock ${displayName}` : `Block ${displayName}`}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReportUser()}
                      className="w-full min-h-[38px] px-space-3 py-space-2 rounded-input bg-black/5 dark:bg-white/5 hover:bg-danger/15 text-caption-sm font-medium flex items-center gap-space-2.5 text-left"
                    >
                      <Flag className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Report {displayName}</span>
                    </button>
                  </div>
                )}
              </div>
            </AccordionRow>

            <AccordionRow
              title="Shared Media"
              open={openSection === "files"}
              onToggle={() => toggle("files")}
            >
              <div className="pt-space-2 flex items-center gap-space-2 p-space-2 rounded-input bg-black/5 dark:bg-white/5 text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
                <Lock className="w-4 h-4 shrink-0 opacity-75" aria-hidden="true" />
                <span>Messages are stored without third-party cloud media hosting.</span>
              </div>
            </AccordionRow>
          </div>

          {confirmAction && (
            <div className="surface-card rounded-bubble p-space-3 flex flex-col gap-space-2 border border-danger/35">
              <p className="text-caption-sm font-medium text-light-on-surface dark:text-dark-on-surface">
                {confirmAction === "clear"
                  ? "Clear all messages for your account only?"
                  : confirmAction === "leave"
                  ? "Leave this group conversation?"
                  : "Permanently delete this group for all members?"}
              </p>
              <div className="flex items-center gap-space-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (confirmAction === "clear") void handleClearForMe();
                    else if (confirmAction === "leave") void handleRemoveMember(currentUser.id);
                    else void handleDeleteGroup();
                  }}
                  className="flex-1 py-space-1.5 rounded-input bg-danger text-white text-caption-sm font-semibold"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="py-space-1.5 px-space-2 rounded-input bg-black/10 dark:bg-white/10 text-caption-sm"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Actions — anchored cleanly outside scroll region so buttons never clip */}
        <div className="shrink-0 flex flex-col gap-space-2 pt-space-3 border-t border-ink-black/10 dark:border-white/10">
          {isGroup && (
            <div className="flex items-center gap-space-2">
              <button
                type="button"
                onClick={() => setConfirmAction("leave")}
                className="ui-btn-danger flex-1 text-caption-sm"
              >
                <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Leave group</span>
              </button>
              {isAdmin && (
                <button
                  type="button"
                  aria-label="Delete group"
                  title="Delete group"
                  onClick={() => setConfirmAction("delete")}
                  className="ui-btn-danger px-space-3.5"
                >
                  <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => onCreateGroup(isGroup ? undefined : conversation.participant.id)}
            className="glass-card w-full min-h-[42px] px-space-3.5 py-space-2.5 rounded-input flex items-center gap-space-2.5 text-secondary-md font-medium text-light-on-surface dark:text-dark-on-surface hover:bg-black/5 dark:hover:bg-white/10 transition-transform duration-snappy active:scale-[0.97]"
          >
            {isGroup ? (
              <Users className="w-[18px] h-[18px] text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
            ) : (
              <UserPlus className="w-[18px] h-[18px] text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">
              {isGroup ? "Create new group" : `Create a group with ${displayName}`}
            </span>
          </button>
        </div>
      </aside>
    </>
  );
}

function AccordionRow({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="py-space-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="w-full flex items-center justify-between text-left text-secondary-md font-semibold text-light-on-surface dark:text-dark-on-surface"
      >
        <span>{title}</span>
        <ChevronDown
          className={`w-[18px] h-[18px] text-light-text-secondary dark:text-dark-text-secondary transition-transform duration-default ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      </button>
      {open && <div>{children}</div>}
    </div>
  );
}
