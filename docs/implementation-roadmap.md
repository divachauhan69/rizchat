# CipherChat – Implementation Roadmap

Date: 2026-12-05

## Phase Order & Scope

### Priority 1: Core Security, Sessions & Ghost Mode Signature Enhancements
1. **Sessions, Auth & Security (`server/src/models.ts`, `server/src/auth.ts`, `server/src/index.ts`)**:
   - Add `SessionModel` (`userId`, `userAgent`, `ip`, `lastActiveAt`, `revokedAt`) and embed `sid` in JWT cookies so users can list active devices, revoke individual sessions, and click **Logout from all devices** (`tokenVersion` increment + socket disconnect).
   - Add **Forgot Password / Password Reset** (`POST /api/auth/forgot-password`, `POST /api/auth/reset-password`) with crypto-hashed expiring tokens (`15m`).
   - Add **Email Verification** (`emailVerified`, `POST /api/auth/verify-email`, `POST /api/auth/resend-verification`).
   - Add **Two-Factor Authentication (TOTP)** using Node built-in `crypto` (RFC 6238 base32 secret, `otpauth://` URI, hashed recovery codes, 2FA challenge on login).
   - Add **App Lock PIN** (`appLockPinHash`, `autoLockMinutes`, `POST /api/auth/pin`, `POST /api/auth/pin/verify`).
2. **Ghost Mode Expansion**:
   - Add **Ghost Images & Ghost Documents** (`attachmentIds` on `POST /api/conversations/:id/ghost`, authorized exclusively via `GET /api/ghost/:id/attachment` during active `claimed` window, deleted on consume/revoke/expiry).
   - Add **Sender Revocation** (`POST /api/ghost/:id/revoke`) and **Retrieval Receipts** (`ghost:receipt` socket event + UI indicators).
   - Add **Per-Recipient Group Ghost Mode** (`ghost.recipients[]` with atomic conditional claim/consume per recipient so one group member opening does not consume others' access).
   - Add `1 minute` and `10 minutes` expiry options alongside `1 hour`, `24 hours`, `7 days`.

### Priority 2: Privacy, Blocking, Reporting, Search & Group Enhancements
3. **Privacy Settings & Blocking/Reporting**:
   - Add `privacy` preferences (`profilePhotoVisibility`, `onlineStatusVisibility`, `readReceipts`, `allowDirectMessages`, `allowGroupAdds`, `notificationPreviews`) enforced on server APIs & Socket.IO presence/receipts.
   - Add `blockedUsers` & `ReportModel` (`POST/DELETE /api/users/:id/block`, `GET /api/users/blocked`, `POST /api/reports`).
4. **Global Search, Mute & Group Features**:
   - Add `GET /api/messages/search?q=` (membership-checked, excludes deleted & Ghost messages).
   - Add `mutedBy` (`PATCH /api/conversations/:id/mute`) and `pinnedMessages` (`POST/DELETE /api/conversations/:id/pins/:messageId`).
   - Add Group `description`, **Invite Links** (`inviteCode`, `inviteExpiresAt`, `inviteJoinApproval`, join/approve/reject/revoke endpoints).

### Priority 3: Frontend Integration (Preserving Stitch Glassmorphism)
5. Update `AuthScreen.tsx` (Forgot/Reset password, 2FA OTP login prompt, Email verification notice), `SettingsModal.tsx` (Security & Privacy tabs: Sessions, 2FA, App Lock PIN, Privacy toggles, Blocked Users, Email verification), `ChatPane.tsx` (Ghost attachments, Ghost revoke, 1m/10m expiry, Pinned message bar, Report action), `InfoPanel.tsx` (Block/Report user, Mute toggle, Group description, Invite links & join requests), `Sidebar.tsx` (Global message search results, Mute indicator, Join group by code), and `AppLockOverlay.tsx`.

### Priority 4: Automated Testing, Regression & Final Reports
6. Expand `server/tests/integration.test.ts` and Playwright E2E tests (`e2e/`), verify all builds/tests, document architecture/security/performance/backups, and produce final Stage 5 verification reports.

### Architectural Boundaries (Honest Scope)
- **End-to-End Encryption (E2EE)** and **Encrypted Cloud Backups** require dedicated client-side device key management (Signal/X3DH) and are explicitly scoped as `NOT_IMPLEMENTED` in this release with architecture/roadmap documented.
