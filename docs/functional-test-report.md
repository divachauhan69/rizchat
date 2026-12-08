# CipherChat – Functional Test Report

Date: 2026-12-05

## 1. Automated Verification Summary

| Suite | Command | Result | Coverage |
|---|---|---|---|
| TypeScript & Workspaces | `npm run typecheck` | **Passed** | `@cipherchat/shared`, `server`, `client` |
| Production Build | `npm run build` | **Passed** | Shared TS, Server TS, Client `tsc -b` + Vite (`4.75s`) |
| Client Unit Tests | `npm run test:client` | **1 / 1 Passed** | `client/src/main.test.tsx` (`1.77s`) |
| Backend Unit & Integration | `npm run test` | **11 / 11 Passed** | `health.test.ts` (2), `integration.test.ts` Suites A–I (9) |
| Playwright E2E Suite | `npm run test:e2e` | **9 Passed, 3 Skipped** | `smoke` (4), `chat-shell` (2), `redesign-qa`, `rich-messaging`, `security-ghost-advanced` |

*Note: On Playwright, the 3 `skipped` entries are the `mobile-chrome` project skips on the 3 multi-user desktop+mobile suites (`redesign-qa.spec.ts`, `rich-messaging.spec.ts`, `security-ghost-advanced.spec.ts`) which explicitly test desktop, tablet, and mobile viewports within Chromium.*

## 2. Backend Integration Suites Verified (`server/tests/integration.test.ts`)
- **Suite A**: Registration validation, duplicate email rejection (`409`), invalid login (`401`), session rotation, XSS avatar URL rejection, unauthenticated route protection.
- **Suite B**: 1-to-1 chat creation, duplicate DM prevention, unread counters, read receipts, message edit, delete for self / everyone, conversation pin/archive, non-member authorization checks.
- **Suite C & D**: Group creation, admin-only participant removal/update enforcement, leave group, delete group.
- **Suite E**: Ghost Mode atomic one-time claim concurrency (`Promise.all` -> strictly `[200, 410]`), expiry (`410`), non-member/sender claim rejection (`410`), history/summary non-leakage.
- **Socket.IO Suite**: Auth cookie enforcement, multi-tab presence, room membership checks, typing indicators, real-time delivery.
- **Suite F**: Multipart attachment upload with magic-byte verification, spoofing & executable rejection, authorized download streaming, cross-conversation blocking.
- **Suite G**: GIF URL validation, sticker delivery & persistence, `@mentions` + `mention:notify` socket event, reply quote hydration & deleted-quote fallback, reaction toggle, authorized forwarding.
- **Suite H (New)**: Email verification tokens, Forgot/Reset password invalidating old sessions, multi-device `SessionModel` listing & revocation, RFC 6238 TOTP 2FA setup/enable + login challenge + single-use recovery code, App Lock PIN set/verify, security logs, `logout-all`.
- **Suite I (New)**: Group `description`, `inviteJoinApproval` + invite link join + admin approve, pinned messages summary, Ghost image upload -> `/api/attachments/:id` (`403`) -> `/api/ghost/:id/attachment` (`403` before claim -> `200` while claimed -> consumed), per-recipient Group Ghost Mode across 3 users, global search excluding Ghost messages, Ghost revocation (`post /revoke` -> `410` claim), mute toggle, reporting (`201`), user blocking (`403` DM & search exclusion).

## 3. End-to-End Playwright Browser Coverage (`e2e/`)
- **Console / Page / HTTP Errors**: All passing desktop and mobile specs asserted `consoleErrors === []`, `pageErrors === []`, and `serverErrors === []`.
- **Verified Flows**: Registration/login UI, 1-on-1 & 3-user group messaging, typing, read receipts, edit/delete, emoji cursor insertion, GIF fallback, stickers, PNG + PDF uploads, `@mentions`, drag-to-reply, reactions, context menu, App Lock PIN lock/unlock, RFC 6238 TOTP 2FA setup + 2FA sign-in, group description + invite code + approval, pinned messages, global search excluding Ghost, per-recipient Group Ghost attachment reveal, Ghost revocation, Light/Dark theme persistence across reload, and mobile responsiveness (`375x812`, `390x844`, `768x1024`, `1366x768`, `1440x900`).
