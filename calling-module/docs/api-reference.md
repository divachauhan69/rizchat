# REST API Reference

Base URL (standalone default): `http://localhost:4100/api`

## Health
- `GET /api/health` -> `200 { ok: true, service: "cipherchat-calling-module" }`

## Standalone Auth & Directory Routes
*(Only mounted when `enableStandaloneAuthRoutes !== false`. Disabled cleanly when integrating into CipherChat.)*

| Method & Path | Body / Query | Auth | Response |
|---|---|---|---|
| `POST /api/auth/register` | `{ username, email, displayName?, password, avatarUrl? }` | Public (rate-limited) | `201 { user, token }` + `calling_token` cookie |
| `POST /api/auth/login` | `{ email, password }` | Public (rate-limited) | `200 { user, token }` + `calling_token` cookie |
| `POST /api/auth/logout` | — | Cookie | `200 { ok: true }` |
| `GET /api/auth/me` | — | Bearer / Cookie | `200 { user }` |
| `GET /api/users` | `?query=<text>` | Bearer / Cookie | `200 { users: CallParticipantProfile[] }` |

## Core Calling Endpoints
*(Protected by `CallingAuthAdapter` + `callsHttpLimiter`)*

| Method & Path | Query / Params | Description |
|---|---|---|
| `GET /api/calls/ice-config` | — | Returns `{ iceServers, iceTransportPolicy, ttlSeconds }` with STUN URLs and time-limited or static TURN credentials |
| `GET /api/calls/active` | — | Returns `{ call: CallRecord \| null }` for reconnecting tabs |
| `GET /api/calls/history` | `?page=1&limit=20&callType=AUDIO\|VIDEO&status=...` | Returns paginated `{ calls, page, limit, total, hasMore }` strictly scoped to `callerId === user.id \|\| receiverId === user.id` |
| `GET /api/calls/:callId` | `:callId` (UUID) | Returns `{ call }` only if requester is caller or receiver (`403` otherwise, `400` on invalid UUID) |
