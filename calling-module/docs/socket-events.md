# Socket.IO Signalling Event Contract

Defined strictly in `shared/src/events/socketEvents.ts` (`SOCKET_EVENTS`). Every client socket connection must authenticate in the Socket.IO handshake (`auth.token`, `Authorization: Bearer`, or cookie).

## Client -> Server Events

| Event | Payload | Ack Response | Server Authorization & Behavior |
|---|---|---|---|
| `call:initiate` | `{ receiverId, callType: "AUDIO" \| "VIDEO", clientRequestId? }` | `{ ok, call?, code?, error? }` | Checks rate limit, validates receiver exists, enforces 1-active-call rule (returns `BUSY`), creates `RINGING` record, emits `call:incoming` |
| `call:accept` | `{ callId }` | `{ ok, call?, error? }` | Receiver-only. Requires `RINGING \| INCOMING \| ACCEPTING`; clears ring timeout; transitions to `CONNECTING` |
| `call:reject` | `{ callId, reason? }` | `{ ok, call?, error? }` | Receiver-only. Transitions to `REJECTED` (`duration: 0`), emits `call:reject` + `call:state` |
| `call:cancel` | `{ callId }` | `{ ok, call?, error? }` | Caller-only while `INITIATING \| RINGING \| INCOMING`. Transitions to `CANCELLED` |
| `call:end` | `{ callId, reason? }` | `{ ok, call?, error? }` | Participant-only (`callerId` or `receiverId`). Computes `duration` if `acceptedAt` exists; transitions to `ENDED` / `FAILED` |
| `call:hold` | `{ callId }` | `{ ok, call?, error? }` | Participant-only; connected audio calls only. Atomically records `heldBy` and broadcasts the authoritative held call |
| `call:resume` | `{ callId }` | `{ ok, call?, error? }` | Only the participant in `heldBy` may resume; clears persisted hold state and broadcasts the authoritative call |
| `call:offer` | `{ callId, targetUserId, sdp, iceRestart? }` | `{ ok, error? }` | Validates caller<->receiver pair & non-terminal call; relays to `user:<targetUserId>` |
| `call:answer` | `{ callId, targetUserId, sdp }` | `{ ok, error? }` | Validates caller<->receiver pair & non-terminal call; relays to `user:<targetUserId>` |
| `call:ice-candidate` | `{ callId, targetUserId, candidate }` | `{ ok, error? }` | Validates caller<->receiver pair & non-terminal call; relays to `user:<targetUserId>` |
| `call:connected` | `{ callId }` | `{ ok, call?, error? }` | Participant-only. Transitions `CONNECTING \| RECONNECTING -> CONNECTED` |
| `call:media-state` | `{ callId, micMuted, cameraEnabled }` | — | Relays mute/camera toggle badges to remote participant |
| `group-call:start` | `{ conversationId, callType }` | `{ ok, call?, code?, error? }` | Requires current conversation membership; creates a mesh call with caller as participant |
| `group-call:find-active` | `{ conversationId }` | `{ ok, call?, code?, error? }` | Requires current conversation membership; nonparticipants receive room metadata with in-call messages omitted |
| `group-call:join` | `{ callId }` | `{ ok, call?, code?, error? }` | Requires current conversation membership; atomically enforces 4 total participants (caller included), otherwise returns `ROOM_FULL` |
| `group-call:leave` | `{ callId }` | — | Active participant leaves; no participant has host/forced-end privileges |
| `group-call:hand-raise` | `{ callId, handRaised }` | — | Current conversation member and active participant only |
| `group-call:reaction` | `{ callId, reaction }` | — | Current participant only; allowlisted quick reactions are delivered to authorized participants |
| `group-call:message` | `{ callId, text }` | `{ ok, call?, code?, error? }` | Current participant only; saved only with the call record and delivered only to authorized participants |
| `group-call:offer` / `group-call:answer` | `{ callId, targetUserId, sdp }` | `{ ok, code?, error? }` | Both sender and target must be active call participants and current conversation members |
| `group-call:ice-candidate` | `{ callId, targetUserId, candidate }` | `{ ok, code?, error? }` | Same participant and current membership checks as SDP relay |

## Server -> Client Events

| Event | Payload | Description |
|---|---|---|
| `call:incoming` | `{ call, caller }` | Delivered to all active sockets of `receiverId` |
| `call:accept` | `{ callId, acceptedBy, call }` | Delivered to caller & receiver when call accepted |
| `call:reject` | `{ callId, rejectedBy, call }` | Delivered to both participants on rejection |
| `call:cancel` | `{ callId, cancelledBy, call }` | Delivered to both participants when caller cancels |
| `call:busy` | `{ callId?, receiverId, call? }` | Sent to caller if recipient (or caller) already has an active call |
| `call:timeout` | `{ callId, call }` | Fired when `CALL_RING_TIMEOUT_MS` expires (`status: "MISSED"`) |
| `call:end` | `{ callId, endedBy, reason, call }` | Delivered on hangup or disconnect grace expiry |
| `call:hold` | `{ callId, call, heldBy }` | Delivered to both call participants when an audio call is held |
| `call:resume` | `{ callId, call, resumedBy }` | Delivered to both call participants when the holder resumes |
| `call:state` | `{ callId, status, previousStatus?, call, timestamp }` | Authoritative FSM transition broadcast (also sent on socket reconnect if an active call exists) |
| `call:offer` | `{ callId, fromUserId, sdp, iceRestart? }` | Relayed WebRTC SDP offer |
| `call:answer` | `{ callId, fromUserId, sdp }` | Relayed WebRTC SDP answer |
| `call:ice-candidate` | `{ callId, fromUserId, candidate }` | Relayed ICE candidate |
| `call:media-state` | `{ callId, userId, micMuted, cameraEnabled }` | Remote peer mic/camera UI badge sync |
| `presence:list` / `presence:update` | `{ onlineUserIds }` / `{ userId, online }` | Standalone/namespace user reachability status |
| `group-call:invite` | `{ callId, conversationId, caller, callType }` | Sent to current group members when a call starts |
| `group-call:updated` | `{ call }` | Server-authoritative participant and raised-hand state; sent only to joined participants still in the group |
| `group-call:ended` | `{ callId, conversationId }` | Sent when an empty room transitions to ended |
| `group-call:reaction` | `{ callId, userId, reaction }` | Ephemeral quick reaction; sent only to current participants |
| `group-call:message` | `{ callId, message }` | In-call chat item; sent only to current participants |
| `group-call:offer` / `group-call:answer` / `group-call:ice-candidate` | `{ callId, fromUserId, sdp \| candidate }` | Mesh negotiation relayed only to an authorized active participant |

Group mesh is an MVP for **at most four total participants** because every peer connects to every other peer; it is not a production-scale conferencing design.
