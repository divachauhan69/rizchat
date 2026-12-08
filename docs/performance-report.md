# CipherChat – Performance & Build Report

Date: 2026-12-05

## 1. Measured Production Bundle Metrics (`npm run build`)
From `vite build` output (`client/dist`):
- `dist/index.html`: **2.00 kB** (`gzip: 0.85 kB`)
- `dist/assets/index-Tu9Dh1Q3.css`: **42.29 kB** (`gzip: 8.50 kB`)
- `dist/assets/index-NFcUorba.js`: **467.60 kB** (`gzip: 128.31 kB`)
- Transformed modules: **1,683** in **4.75s**

## 2. Database & Query Optimizations
- **Compound Indexes (`server/src/models.ts`)**:
  - `ConversationModel`: indexes on `participants` and `{ participants: 1, updatedAt: -1 }`.
  - `MessageModel`: index on `{ conversationId: 1, createdAt: -1 }` and sparse index on `requestId`.
  - `SessionModel`: indexes on `{ userId: 1, revokedAt: 1 }` and TTL index on `expiresAt` (`expireAfterSeconds: 0`).
  - `UserModel`: unique `email` and `username` indexes.
- **Cursor Pagination**: `GET /api/conversations/:id/messages` fetches bounded slices (`limit <= 100`, default `50`) ordered descending and reversed client-side, preventing full-history loads on large threads.
- **Debounced Typing & Search**: Sidebar user/message search and composer typing events debounce network/socket traffic (`250ms` search, `1500ms` typing heartbeat).
- **Buffered Image & Media Rendering**: Attachment downloads use Node read streams (`openUploadStream`), and GIF/image previews set `loading="lazy"`.

## 3. Observations & Future Scaling Path
- **Client Bundle Splitting**: `index.js` is `467.60 kB` raw (`128.31 kB` gzipped — well under Vite's 500 kB warning limit). Lazy-loading heavy pickers (`EmojiPicker`, `GifPicker`, `SettingsModal`) via `React.lazy` can reduce initial boot JS further as the app grows.
- **Horizontal Socket.IO Scaling**: Multi-instance deployments would add `@socket.io/redis-adapter` plus moving `onlineUsers` to Redis so presence & cross-node emissions stay consistent across replicas.
