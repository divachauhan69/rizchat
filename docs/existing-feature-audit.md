# CipherChat – Existing Feature Audit

Audit Date: 2026-12-05

## 1. Feature Classification Inventory

| Feature | Status | Existing Implementation (Frontend / Backend / DB / Socket) | Problems & Improvements Required | New Implementation Needed? |
|---|---|---|---|---|
| **Registration & Login** | `IMPLEMENTED_AND_WORKING` | `AuthScreen.tsx`; `POST /api/auth/register`, `/login`; `UserModel`; `bcryptjs(12)` + JWT `httpOnly` cookie | Preserve; add optional `emailVerified` status & 2FA challenge support | Minor extension |
| **Logout & Protected Routes** | `IMPLEMENTED_AND_WORKING` | `main.tsx` (`logout`); `POST /api/auth/logout`, `requireAuth`, `io.use` | Preserve; ensure logout-all-devices also bumps `tokenVersion` & disconnects all sockets | Minor extension |
| **Password Change & Account Deletion** | `IMPLEMENTED_AND_WORKING` | `SettingsModal.tsx`; `POST /api/auth/password`, `DELETE /api/auth/me` | Working; increments `tokenVersion` on password change | Preserve |
| **Email Verification & Password Reset** | `NOT_IMPLEMENTED` | None | Missing verification token & expiring password reset token endpoints/UI | Yes |
| **Session Management & Logout All Devices** | `PARTIALLY_IMPLEMENTED` | `tokenVersion` invalidates on password change; no session list or `logout-all` endpoint | Add `SessionModel` with `sessionId` in JWT, list/revoke active devices, and `POST /api/auth/logout-all` | Yes |
| **Two-Factor Authentication (2FA)** | `NOT_IMPLEMENTED` | None | Implement RFC 6238 TOTP (`node:crypto`) + hashed recovery codes + Settings toggle | Yes |
| **User Discovery & Search** | `IMPLEMENTED_AND_WORKING` | `Sidebar.tsx`; `GET /api/users?query=`; `UserModel` | Working; should respect blocked users & privacy settings | Minor extension |
| **One-to-One Messaging & Pagination** | `IMPLEMENTED_AND_WORKING` | `ChatPane.tsx`; `GET/POST /api/conversations/:id/messages`; `MessageModel`; `message:new` | Preserve | Preserve |
| **Message Edit, Delete, Forward, Reply, Reactions** | `IMPLEMENTED_AND_WORKING` | `ChatPane.tsx`, `MessageExtras.tsx`; `PATCH/DELETE /api/messages/:id`, `forward`, `reactions`; `message:updated` | Preserve | Preserve |
| **Receipts, Typing Indicators, Multi-Tab Presence, Unread Counts** | `IMPLEMENTED_AND_WORKING` | `ChatPane.tsx`, `Sidebar.tsx`, `main.tsx`; `onlineUsers`, `typing:start/stop`, `conversation:read` | Respect user privacy preferences (online visibility & read receipts) | Minor extension |
| **Global Message Search** | `PARTIALLY_IMPLEMENTED` | Only filters already-loaded messages in active `ChatPane`; no backend search | Add `GET /api/messages/search?q=` excluding deleted and Ghost messages, plus UI jump | Yes |
| **Group Creation, Messaging & Admin** | `IMPLEMENTED_AND_WORKING` | `GroupModal.tsx`, `InfoPanel.tsx`; `POST /conversations/group`, `PATCH /group`, `participants` CRUD, `DELETE /conversations/:id` | Preserve; add group description, pinned messages, invite links with expiry/revocation & optional join approval | Minor extension |
| **Emoji, GIFs, Stickers, Attachments, @Mentions, Drag-to-Reply** | `IMPLEMENTED_AND_WORKING` | `EmojiPicker.tsx`, `GifPicker.tsx`, `StickerPicker.tsx`, `storage.ts`, `gifs.ts`, `stickers.ts`, `ChatPane.tsx` | Preserve | Preserve |
| **Ghost Mode (1-to-1 Text)** | `IMPLEMENTED_AND_WORKING` | `ChatPane.tsx`; `POST /conversations/:id/ghost`, `POST /ghost/:id/claim`, `/consume`; `MessageModel.ghost` | Needs Ghost images/documents, `1m/10m/1h/24h/7d` expiry options, sender revocation, retrieval receipts, and per-recipient Group Ghost Mode | Yes (significant enhancement) |
| **Privacy Settings (Visibility, Receipts, Contact Rules)** | `NOT_IMPLEMENTED` | Only notification toggle exists | Add `privacy` schema on `UserModel`, enforce in APIs/sockets, expose in `SettingsModal` | Yes |
| **Blocking & Reporting** | `NOT_IMPLEMENTED` | None | Add `blockedUsers` on `UserModel`, `ReportModel`, enforcement on DM/message/group routes, UI controls | Yes |
| **App Lock (PIN)** | `NOT_IMPLEMENTED` | None | Add hashed PIN (`appLockPinHash`), verify endpoint, inactivity lock overlay & manual lock | Yes |
| **Conversation Mute & Notification Privacy** | `PARTIALLY_IMPLEMENTED` | In-app/desktop notifications exist; no per-conversation mute or preview-hiding toggle | Add `mutedBy` on `ConversationModel` + `privacy.notificationPreviews` | Yes |
| **End-to-End Encryption (E2EE) & Encrypted Backups** | `NOT_IMPLEMENTED` | Transport relies on TLS/HTTPS + server-side auth; no Signal/X3DH device key exchange | Major cryptographic milestone; do not invent custom crypto. Document architecture & mark `NOT_IMPLEMENTED` | Roadmap documented |
| **Light/Dark Stitch Glassmorphism UI & Responsive Shell** | `IMPLEMENTED_AND_WORKING` | `ThemeContext.tsx`, `design-tokens.css`, `styles.css`, `Sidebar`, `ChatPane`, `InfoPanel`, `SettingsModal`, `AuthScreen` | Preserve intact; extend smoothly for new controls | Preserve |
