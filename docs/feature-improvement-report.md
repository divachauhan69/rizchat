# CipherChat – Feature Improvement Report

Date: 2026-12-05

## 1. Preserved Existing Capabilities
- **Core Real-Time Messaging**: 1-to-1 & Group messaging, cursor pagination, optimistic/idempotent `requestId` delivery, typing indicators, multi-tab Socket.IO presence, read/delivery receipts, edit, delete (`scope=self|everyone`), pin/archive conversation, and unread counters.
- **Rich Messaging**: Cursor-preserving `EmojiPicker`, backend GIF proxy (`server/src/gifs.ts`), local SVG `StickerPicker` (`server/src/stickers.ts`), magic-byte validated multipart file uploads (`server/src/storage.ts`), `@mentions` + `mention:notify`, replies with quote jumping, WhatsApp-style drag-to-reply, reactions, and forwarding.
- **Stitch Glassmorphism UI**: `design-tokens.css`, `styles.css`, `ThemeContext.tsx` (System / Light / Dark + Reduce Motion + Desktop Notifications), `Sidebar.tsx`, `ChatPane.tsx`, `InfoPanel.tsx`, `SettingsModal.tsx`, `GroupModal.tsx`, and `AuthScreen.tsx`.

## 2. Newly Implemented & Enhanced Features

### Authentication, Sessions & Security
- **Session Tracking & Multi-Device Control (`server/src/models.ts`, `server/src/auth.ts`, `server/src/routes/account.ts`)**: `SessionModel` records per-login `userAgent`, `ip`, `lastActiveAt`, `expiresAt`, and `revokedAt`. JWTs carry `sid`, allowing users to inspect active sessions, revoke individual devices (`DELETE /api/auth/sessions/:id`), or sign out all sessions (`POST /api/auth/logout-all`, bumping `tokenVersion` and disconnecting Socket.IO rooms).
- **Email Verification & Password Reset (`server/src/routes/account.ts`, `AuthScreen.tsx`, `SettingsModal.tsx`)**: Expiring SHA-256 hashed opaque tokens (`devVerificationToken` / `devResetToken` surfaced in non-production environments) via `POST /api/auth/verify-email`, `resend-verification`, `forgot-password`, and `reset-password`.
- **Two-Factor Authentication (`server/src/security.ts`, `SettingsModal.tsx`, `AuthScreen.tsx`)**: RFC 6238 TOTP (Base32 secret, `otpauth://` URI, HMAC-SHA1 6-digit verification) plus 6 hashed single-use recovery codes and two-step challenge flow (`POST /api/auth/2fa/login`).
- **App Lock PIN (`AppLockOverlay.tsx`, `main.tsx`, `SettingsModal.tsx`)**: Salted bcrypt-hashed 4–8 digit PIN (`POST /api/auth/pin`, `/pin/verify`), manual `"Lock now"` control, and configurable client inactivity timer (`1 / 5 / 15` min idle).
- **Security Activity Log (`GET /api/auth/security-logs`)**: Records recent authentication/security events on `UserModel.securityLogs`.

### Upgraded Ghost Mode
- **Ghost Images & Documents**: Up to 1 image or document per Ghost message (`AttachmentModel.isGhost = true`), forbidden on standard `/api/attachments/:id`, served solely during an active claimed window via `GET /api/ghost/:id/attachment`, and deleted from disk + DB on consume or revoke.
- **Expanded Expiry Presets**: `1 minute`, `10 minutes`, `1 hour`, `24 hours`, and `7 days` (`expiresInSeconds`: `60`–`604800`).
- **Sender Revocation & Retrieval Receipts**: `POST /api/ghost/:id/revoke` deletes unconsumed payload/attachment immediately and broadcasts `message:updated` + `ghost:receipt`.
- **Per-Recipient Group Ghost Mode**: `ghost.recipients[]` tracks `{ userId, status, claimedAt, claimDeadline, consumedAt }` so each group recipient independently claims once and consumes once (`Opened by X/Y` summary shown to sender).

### Privacy, Moderation, Search & Groups
- **Enforced Privacy Controls (`PATCH /api/auth/privacy`, `SettingsModal.tsx`)**: `profilePhotoVisibility`, `onlineStatusVisibility`, `readReceipts`, `allowDirectMessages`, `allowGroupAdds`, and `notificationPreviews`.
- **Blocking & Reporting**: `POST/DELETE /api/users/:id/block`, `GET /api/users/blocked`, and `POST /api/reports` (`ReportModel`).
- **Global Message Search (`GET /api/messages/search?q=`, `Sidebar.tsx`)**: Searches non-deleted messages across member conversations and strictly excludes `kind: "ghost"`.
- **Group Description, Invite Links, Join Approval, Message Pinning & Muting**: `PATCH /api/conversations/:id/group`, `POST/DELETE /api/conversations/:id/invite`, `POST /api/conversations/join/:inviteCode`, `POST /api/conversations/:id/requests/:userId`, `POST/DELETE /api/conversations/:id/pins/:messageId`, and `PATCH /api/conversations/:id/mute`.

## 3. Honest Non-Implemented Scope
- **End-to-End Encryption (E2EE)** and **Encrypted Cloud Backups** remain **`NOT_IMPLEMENTED`** (documented in `docs/security-audit.md` and `docs/backup-and-recovery.md`) because genuine client-side X3DH/Double Ratchet key management should not be simulated.
