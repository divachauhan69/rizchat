# CipherChat Audio & Video Calling Module

Self-contained WebRTC + Socket.IO + Express + MongoDB + React/TypeScript calling application and reusable integration module. It runs in standalone mode and is integrated into the parent **CipherChat** app using its existing session auth, API server, and Socket.IO server.

From the repository root, `npm run dev`, `npm run build`, and `npm run typecheck` include the integrated calling module. CipherChat displays audio and video call controls in one-to-one chat headers; incoming calls render globally for authenticated users.

## Features
- **One-to-One and Small-Group Calls**: Peer-to-peer WebRTC audio/video, STUN/TURN configuration, and in-chat group calling with participant tiles, hand raise, quick reactions, and call-only chat.
- **Authoritative Call State Machine**: 14-state server-validated FSM (`IDLE`, `INITIATING`, `RINGING`, `INCOMING`, `ACCEPTING`, `CONNECTING`, `CONNECTED`, `RECONNECTING`, `REJECTED`, `BUSY`, `MISSED`, `CANCELLED`, `ENDED`, `FAILED`).
- **Media & Call Controls**: Microphone mute/unmute and server-coordinated audio hold/resume, camera enable/disable, desktop screen sharing with camera restoration, local/remote video pinning, live mic & camera device switching (`replaceTrack`), movable PiP local self-view, fullscreen mode, connection quality stats, and live duration timer.
- **Direct-Call Activity**: In the integrated CipherChat app, persisted one-to-one call activity appears in the direct conversation with a callback action that preserves the original audio/video type. Activity is derived from call records, not inserted as a user message.
- **Resilience & Signalling Guards**: Pre-`setRemoteDescription` ICE candidate buffering, automatic `iceRestart` recovery, socket disconnect grace period (`CALL_RECONNECT_GRACE_MS`), ring timeout (`CALL_RING_TIMEOUT_MS` -> `MISSED`), idempotent initiation (`clientRequestId`), and per-user initiation rate limiting.
- **Host Integration Ready**: Backend `CallingAuthAdapter` and frontend `<CallingProvider authAdapter={...}>` exposing `startAudioCall(user)` and `startVideoCall(user)`.

## Group Mesh MVP Limit
Group calling uses a peer-to-peer mesh: every participant maintains a WebRTC connection with every other participant. Rooms are capped at **4 total participants, including the caller**; the server rejects additional joins with an explicit room-full response. This intentional MVP cap limits the mesh's quadratic bandwidth and CPU growth. It is not a production-scale conferencing design; larger rooms require an SFU architecture and operational capacity testing. In-call chat is stored with its call record and delivered only to currently authorized call participants; it is not added to the conversation's normal message history. There are no host/moderator powers.

## Quick Start (Standalone Mode)
```bash
cd calling-module
cp .env.example .env
npm install
npm run dev
```
- **Frontend UI**: `http://localhost:5174`
- **Backend Server**: `http://localhost:4100`
- **Pre-seeded Demo Accounts**:
  - `alice@calling.test` / `DemoPass123!`
  - `bob@calling.test` / `DemoPass123!`
  - `charlie@calling.test` / `DemoPass123!`

Open two browser windows (or an incognito window), sign in as Alice and Bob, and test audio/video calls immediately.
Screen sharing requires a supported desktop browser; mobile browsers display an unsupported-device fallback. Group calling is available when integrated with CipherChat group conversations and is capped at four participants total.

## Workspace Scripts
- `npm run dev` — Runs server (`tsx watch`) and Vite client (`:5174`) concurrently
- `npm run build` — Compiles `@cipherchat-calling/shared`, `@cipherchat-calling/server`, and `@cipherchat-calling/client`
- `npm run typecheck` — Strict TypeScript check across all three packages
- `npm run test` — Runs unit and integration tests (`shared`, `server`, `client`)
- `npm run test:e2e` — Runs Playwright two-user real WebRTC E2E verification

## Documentation
See `docs/` for architecture, WebRTC flow, Socket.IO contract, REST API reference, database schema, security model, environment & TURN setup, deployment guide, known limitations, test reports, and the step-by-step [CipherChat Integration Guide](./docs/cipherchat-integration-guide.md).
