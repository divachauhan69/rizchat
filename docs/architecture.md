# Architecture

RizChat is an npm-workspaces TypeScript monorepo (`shared`, `server`, `client`).

## 1. Workspaces

- **`shared/`**: Shared DTO contracts (`PublicUser`, `ConversationSummary`, `MessageDto`, `MessageKind`, `AuthResponse`).
- **`server/`**: Express REST API + Socket.IO real-time server + Mongoose ODM.
- **`client/`**: React 18 + Vite + Tailwind CSS SPA styled with the Stitch GlassChat Light/Dark design system.

## 2. Authentication & Session Architecture

- Passwords are hashed using `bcryptjs` (12 salt rounds).
- Sessions issue a signed JWT (`7d` expiry) stored in an `httpOnly`, `SameSite=Lax` cookie (`rizchat_token`), marked `Secure` in production.
- Each user stores a `tokenVersion` integer. Changing the password increments `tokenVersion`, immediately invalidating older cookies on both HTTP middleware (`requireAuth`) and Socket.IO handshakes.
- Logout disconnects active sockets matching the terminated token and clears the cookie.

## 3. Data Model (MongoDB / Mongoose)

- **`UserModel`**: `username` (unique), `email` (unique, lowercase), `passwordHash`, `avatar` (HTTP/HTTPS URL), `tokenVersion`.
- **`ConversationModel`**: `type` (`"direct" | "group"`), `name`, `avatar`, `creatorId` (initial group admin), `participants`, `participantKey` (sorted `"idA:idB"` for direct chats, `"group:<objectId>"` for groups), `lastMessage`, `pinnedBy`, `archivedBy`. Indexed on `{ participants: 1, updatedAt: -1 }`.
- **`MessageModel`**: `conversationId`, `senderId`, `kind` (`"text" | "ghost"`), `body`, `requestId` (partial unique index on `(senderId, requestId)` for idempotent retries), `editedAt`, `deletedAt`, `deletedFor`, `deliveredTo`, `readBy`, and private `ghost` subdocument (`ciphertext`, `recipientId`, `expiresAt`, `viewDurationSeconds`, `status`, `claimedAt`, `claimDeadline`, `consumedAt`). Indexed on `{ conversationId: 1, createdAt: 1 }`, `{ conversationId: 1, senderId: 1, readBy: 1 }`, and TTL on `ghost.expiresAt`.

## 4. Real-Time Architecture (Socket.IO)

- Connections authenticate via cookie handshake against `JWT_SECRET` and current `tokenVersion`.
- Each socket joins `user:${userId}` (for new DM/group discovery and room eviction) and joins `conversation:${id}` only after verifying `isMember`.
- `onlineUsers` tracks a `Set<string>` of socket IDs per `userId`, emitting `presence:update` only when the first tab connects or the last tab disconnects.
- Supports `typing:start` / `typing:stop` -> `typing:update`, `conversation:read` -> `messages:read`, `messages:delivered`, `message:new`, `message:updated`, `conversation:created`, `conversation:updated`, and `conversation:removed` (with `socketsLeave` eviction when removed from a group).

## 5. Frontend Design & State

- `ThemeProvider` (`client/src/context/ThemeContext.tsx`) coordinates `system` / `light` / `dark` themes, `reduceMotion`, and browser notification preferences via `localStorage` and CSS custom properties (`client/src/design-tokens.css`), preventing theme FOUC via an inline script in `client/index.html`.
- Modular UI views (`AuthScreen`, `Sidebar`, `ChatPane`, `WelcomePane`, `InfoPanel`, `GroupModal`, `SettingsModal`, `MobileBottomNav`) preserve the 3-pane Stitch glassmorphism layout (`260px | 1fr | 260px` on `xl+`, slide-over drawer on tablet, bottom navigation on mobile).
