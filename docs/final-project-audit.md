# CipherChat – Final Project Audit

Audit Date: 2026-12-05

## 1. Existing Architecture Overview

- **Monorepo**: npm workspaces (`shared`, `server`, `client`).
- **Frontend (`client/`)**: React 18 + Vite + Tailwind CSS + Lucide icons + `socket.io-client` + `axios`. Uses the Stitch GlassChat design system (`Poppins`, `DM Mono`, CSS tokens in `design-tokens.css`, glass surfaces in `styles.css`, centralized `ThemeProvider` supporting `system`, `light`, and `dark` themes).
- **Backend (`server/`)**: Express + Mongoose + Socket.IO + Zod + Helmet + CORS + `express-rate-limit` + `cookie-parser` + `bcryptjs` + `jsonwebtoken`.
- **Database**: MongoDB (`User`, `Conversation`, `Message` collections).

## 2. Audit Matrix

| Area / Feature | Current State | Gaps & Issues Identified |
|---|---|---|
| **Authentication (Register, Login, Logout, Profile, Password, Delete)** | **IMPLEMENTED** | Logout does not explicitly close user socket on client until unmount; `avatar` URL validation (`z.string().url()`) does not restrict protocol to `http:`/`https:`. |
| **User Search & Discovery** | **IMPLEMENTED** | Searches registered users by regex-escaped username; conversation list lacks client-side filtering/search of existing chats. |
| **One-to-One Messaging & Pagination** | **IMPLEMENTED** | Missing edit message, delete for self / delete for everyone, sent/delivered/read status tracking, typing indicators, unread counts, and online/offline presence. |
| **Online Presence** | **PARTIALLY_IMPLEMENTED** | UI renders green online dots statically (`presence={true}`) regardless of actual Socket.IO connection state. No server-side multi-tab presence tracking. |
| **Group Creation & Group Chat** | **PARTIALLY_IMPLEMENTED** | Group creation (`POST /conversations/group`) and group messaging work, but there is no group administration (rename, update avatar, add/remove members, leave group, delete group) and no socket room eviction on member removal. |
| **Ghost Mode** | **IMPLEMENTED** | Atomic one-time claim & consume work properly; needs full automated concurrency, expiry, and unauthorized-access integration tests, plus ensuring `lastMessage` never leaks deleted or Ghost content. |
| **Notifications** | **PARTIALLY_IMPLEMENTED** | Browser Notification API is wired for unfocused tab only; no in-app toast notification for incoming messages in non-selected conversations. |
| **Conversation Management** | **NOT_IMPLEMENTED** | No pin/favorite, archive/unarchive, or hide-for-self conversation management. |
| **UI Interactive Controls** | **PARTIALLY_IMPLEMENTED** | Video call and voice call header buttons are placeholder actions showing an unavailable toast rather than working controls. |
| **Automated Backend & E2E Tests** | **PARTIALLY_IMPLEMENTED** | Only 2 basic server unit/health tests, 1 client smoke test, and basic Playwright shell tests exist. Missing comprehensive integration tests for auth, groups, permissions, message edit/delete, unread counts, Socket.IO, and Ghost Mode concurrency/security. |
| **Security Controls** | **IMPLEMENTED (with minor gaps)** | `avatar` URL schema allows non-HTTP(S) URLs (`javascript:`/`data:`); `deletedAt` message sanitization must be enforced consistently across `safeMessage`. |

## 3. Remediation Plan

1. Extend `@cipherchat/shared` DTOs for `online`, `unreadCount`, `editedAt`, `deletedAt`, `deliveredTo`, `readBy`, `pinnedBy`, `archivedBy`, and group `avatar`.
2. Update Mongoose models (`ConversationModel`, `MessageModel`) with additive, backward-compatible fields and indexes.
3. Implement backend routes and Socket.IO handlers for:
   - Multi-session presence (`onlineUsers` map, `presence:list`, `presence:update`)
   - Typing indicators (`typing:start`, `typing:stop`, `typing:update`)
   - Delivery & read receipts (`POST /conversations/:id/read`, `conversation:read`, `messages:read`) and unread counts
   - Message edit (`PATCH /messages/:id`) and delete (`DELETE /messages/:id?scope=self|everyone`)
   - Group administration (`PATCH /conversations/:id/group`, `POST /conversations/:id/participants`, `DELETE /conversations/:id/participants/:userId`, `DELETE /conversations/:id`) with strict backend authorization and Socket.IO room eviction
   - Conversation management (`PATCH /conversations/:id/pin`, `PATCH /conversations/:id/archive`)
   - Strict `http:`/`https:` URL validation on user & group avatars
4. Update the Stitch GlassChat frontend components without altering the visual language: real presence dots, typing indicator, unread badges, pin/archive filters, in-app message search, message edit/delete controls, read receipts (`Check`/`CheckCheck`), group management panel inside `InfoPanel`, and removal of placeholder call buttons in favor of working `"Search in chat"` and `"Pin conversation"` header actions.
5. Expand Vitest + Supertest integration tests and Playwright E2E tests across 3 real users (`User A`, `User B`, `User C`), run full verification, and produce all Phase 16 reports.
