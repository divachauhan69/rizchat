# Database Schema (`server/src/models/`)

## 1. CallingRecord (`CallModel` in `server/src/models/Call.ts`)
Stores call signaling/history metadata only. Audio and video streams never pass through or get persisted in MongoDB.

| Field | Type | Description |
|---|---|---|
| `callId` | `String` (UUID, unique) | Authoritative external call identifier |
| `callerId` | `String` | Host-agnostic caller identity string |
| `receiverId` | `String` | Host-agnostic recipient identity string |
| `callType` | `"AUDIO" \| "VIDEO"` | Media call mode |
| `status` | `CallStatus` (14 states) | Current or terminal FSM status |
| `startedAt` | `Date` | Initiation timestamp |
| `acceptedAt` | `Date` (optional) | Timestamp when recipient accepted |
| `endedAt` | `Date` (optional) | Terminal timestamp |
| `duration` | `Number` (seconds, default `0`) | Computed from `endedAt - acceptedAt` when call was answered |
| `endedBy` | `String` (optional) | User ID that ended, rejected, or cancelled |
| `heldBy` | `String` (optional) | Participant who placed a connected audio call on hold; removed on resume/end |
| `endReason` | `CallEndReason` (optional) | `completed \| rejected \| busy \| missed \| timeout \| cancelled \| disconnect \| error` |
| `callerSnapshot` | `{ id, displayName, avatarUrl? }` | Snapshot display metadata so call history works cleanly even with external auth adapters |
| `receiverSnapshot` | `{ id, displayName, avatarUrl? }` | Snapshot recipient metadata |
| `createdAt` / `updatedAt` | `Date` | Mongoose timestamps |

### Indexes
- `{ callId: 1 }` (`unique: true`)
- `{ callerId: 1, createdAt: -1 }` (caller paginated history)
- `{ receiverId: 1, createdAt: -1 }` (recipient paginated history)
- `{ status: 1, callerId: 1 }` and `{ status: 1, receiverId: 1 }` (fast busy/active-call lookup)
- `{ createdAt: -1 }` (recent calls)

## 2. GroupCall (`GroupCallModel` in `server/src/models/GroupCall.ts`)
Stores one group mesh session and its bounded call-only chat. Current conversation membership is checked by the host adapter on all group-call actions. Call messages are not copied into ordinary conversation history.

| Field | Type | Description |
|---|---|---|
| `callId` | `String` (UUID, unique) | Group-call identifier |
| `conversationId` | `String` | Existing host group conversation |
| `callerId` | `String` | Initial participant; no elevated permissions |
| `callType` | `"AUDIO" \| "VIDEO"` | Media mode |
| `status` | `"ACTIVE" \| "ENDED"` | Room state |
| `participants` | profile snapshots with `handRaised` | Server-authoritative joined participants; max 4 total including caller |
| `messages` | last 100 `{ id, senderId, senderName, text, createdAt }` | Call-scoped chat, visible to joined authorized participants |
| `createdAt` / `endedAt` | `Date` | Session timestamps |

The room-size bound is enforced atomically in MongoDB when adding participants. A partial unique index allows only one active group call per conversation.

## 3. DemoCallingUser (`DemoUserModel` in `server/src/models/User.ts`)
Used **exclusively** for standalone testing (`alice@calling.test`, `bob@calling.test`, `charlie@calling.test`). Excluded automatically when integrated via a custom `CallingAuthAdapter`.
