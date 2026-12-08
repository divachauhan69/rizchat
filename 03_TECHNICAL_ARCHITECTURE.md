# 03 — Technical Architecture

## 1. Architecture
Use a TypeScript monorepo:
```text
rizchat/
  client/        # React + Vite + TypeScript
  server/        # Express + Socket.IO + TypeScript
  shared/        # shared DTOs and validation schemas (optional)
  docs/
  package.json   # npm workspaces
  README.md
  .env.example
```

## 2. Technology
- Client: React, Vite, TypeScript, Tailwind CSS, React Router, TanStack Query or a small typed API layer, Lucide React.
- Server: Node.js, Express, TypeScript, Socket.IO.
- Persistence: MongoDB, Mongoose.
- Validation: Zod.
- Auth: bcrypt password hashing; JWT in secure, httpOnly cookie preferred for browser app. If using bearer tokens for demo, keep access token short-lived and do not store long-lived secrets in localStorage.
- Tests: Vitest/React Testing Library for client; Vitest or Jest + Supertest for server; Socket.IO integration test where feasible.

## 3. Server modules
- `auth`: register, login, logout, current user.
- `users`: search/list users.
- `conversations`: create/find direct conversation, list conversations.
- `messages`: history and normal message creation.
- `ghost`: create, claim/reveal once, expiry enforcement.
- `realtime`: authenticated Socket.IO connection and room membership.
- `middleware`: auth, validation, error handling, rate limiting.

## 4. Data model (minimum)
### User
- `_id`
- `displayName`
- `email` (normalized, unique index)
- `passwordHash`
- `avatarUrl` (optional; do not require upload)
- `createdAt`, `updatedAt`

### Conversation
- `_id`
- `type: "direct"`
- `participantIds: ObjectId[]` (exactly two distinct users for MVP)
- `participantKey` (canonical sorted user IDs; unique index to prevent duplicate direct chats)
- `lastMessageAt`
- `createdAt`, `updatedAt`

### Message
- `_id`
- `conversationId`
- `senderId`
- `kind: "text" | "ghost"`
- `body` (normal text only; never include Ghost plaintext in standard conversation history)
- `createdAt`
- `readAt` (optional)
- `ghost`: only for kind ghost:
  - `ciphertext` or protected payload field
  - `recipientId`
  - `expiresAt`
  - `viewDurationSeconds`
  - `claimedAt` (null until claim)
  - `consumedAt` (null until consumed)
  - `status: "available" | "claimed" | "consumed" | "expired"`
Do not return internal fields or secret content in ordinary message-list responses.

## 5. Suggested API
- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/users?query=`
- `GET /api/conversations`
- `POST /api/conversations/direct` body `{ userId }`
- `GET /api/conversations/:id/messages`
- `POST /api/conversations/:id/messages` body `{ text }`
- `POST /api/conversations/:id/ghost` body `{ text, expiresInSeconds, viewDurationSeconds }`
- `POST /api/ghost/:messageId/claim` — authenticated recipient only; atomically claims and returns secret payload exactly once.
- `POST /api/ghost/:messageId/consume` — optional explicit completion; server enforces claim deadline regardless of client call.
- `GET /api/health`

Use consistent JSON response shape and centralized error handling. Never return stack traces in production responses.

## 6. Socket.IO events
Client → server:
- `conversation:join` with conversation ID (server verifies membership).
- `message:send` with client-generated request ID and text (server validates, persists, then broadcasts).
- `message:read` (server verifies membership).

Server → client:
- `message:new`
- `message:read`
- `presence:update` (optional P1)
- `connection:status`

Never trust a client-supplied sender ID. Derive identity from authenticated socket. Verify conversation membership before joining rooms or sending events. Persist before broadcast. Deduplicate by request ID where practical.

## 7. Ghost one-time retrieval design
The recipient must not receive plaintext before opening. Use a single atomic conditional database update that only succeeds when:
- message ID matches;
- authenticated user is the designated recipient;
- status is `available`;
- `expiresAt > now`;
- no prior claim/consumption exists.

The update changes state to `claimed` and records `claimedAt` plus a server-derived `claimDeadline`. Only the request that wins the atomic update receives the secret payload. A second simultaneous or later request receives a generic unavailable response. Do not implement “read then update” as two separate operations.

For a strict one-time-view MVP, treat claim as the one allowed retrieval. If the browser closes mid-view, the message remains unavailable. This is an intentional trade-off and must be documented. Server time is authoritative. Clear plaintext from client state at the viewing deadline. Client countdown is UX only; server remains authoritative.

TTL indexes are asynchronous cleanup, not access control. Every read/claim path must check expiry in application logic. If encrypted at rest, manage the key outside MongoDB and never commit it. For a classroom prototype, do not claim that database encryption alone is end-to-end encryption.

## 8. Environment variables
Provide `.env.example` with placeholders only:
- `PORT`
- `NODE_ENV`
- `MONGODB_URI`
- `JWT_SECRET`
- `CLIENT_ORIGIN`
- `GHOST_ENCRYPTION_KEY` (only if encryption is implemented)
No real secrets in repository.

## 9. Development scripts
Root scripts should include:
- `npm run dev`
- `npm run build`
- `npm run lint`
- `npm run typecheck`
- `npm test`
- `npm run test:server`
- `npm run test:client`

Document the exact commands that actually exist; do not leave fake scripts.
