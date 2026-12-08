# Security, Privacy & WebRTC Transport Architecture

## 1. Implemented Security Controls
- **Authentication Enforcement**: Both REST APIs (`createRequireCallingAuth`) and Socket.IO connections (`ioTarget.use`) authenticate every user via `CallingAuthAdapter` (JWT Bearer header or `httpOnly` cookie in standalone mode).
- **Participant Authorization**:
  - Only `receiverId` may accept or reject a call.
  - Only `callerId` may cancel an unanswered call.
  - Only active call participants (`callerId` or `receiverId`) can exchange SDP offers/answers/ICE candidates, read `GET /api/calls/:callId`, or end an active call.
- **No Spoofed Caller IDs**: `caller.id` is always taken from `socket.data.user.id` verified during handshake — never from client payloads.
- **Payload & Rate Limiting**: Strict Zod schemas validate all REST parameters and Socket.IO payloads; `helmet`, allowlist `cors`, Express rate limiters (`authHttpLimiter`, `callsHttpLimiter`), and `SocketRateLimiter` throttle abusive call initiation.
- **TURN Credential Protection**: TURN URLs and credentials live exclusively in server environment variables (`TURN_URLS`, `TURN_SHARED_SECRET` / `TURN_USERNAME` + `TURN_CREDENTIAL`). When `TURN_SHARED_SECRET` is configured, the server issues short-lived HMAC-SHA1 ephemeral TURN credentials via `GET /api/calls/ice-config` rather than leaking static secrets into frontend JS bundles.
- **Hardware & Media Hygiene**: Terminal state transitions immediately call `track.stop()` on all local and remote `MediaStreamTrack` objects and close `RTCPeerConnection` cleanly so OS camera/microphone indicator lights turn off deterministically.

## 2. WebRTC Transport Security vs. Application-Level E2EE (Honest Scope)
- **WebRTC Media Transport Encryption**: WebRTC standard enforces **DTLS-SRTP** encryption between peers (or peer <-> TURN relay -> peer) using ephemeral session keys negotiated via DTLS fingerprints carried in SDP offers/answers.
- **Signalling Channel**: Socket.IO signalling runs over **WSS/HTTPS** (TLS) in production. Because SDP offers/answers traverse the signalling server to establish DTLS fingerprints and ICE candidates, an honest security boundary must be stated:
  - **Transport-encrypted P2P media (`DTLS-SRTP`) IS active by browser WebRTC design.**
  - **Identity-pinned, out-of-band SAS/Insertable-Streams Application-Level E2EE** (mitigating a hypothetical malicious signalling server swapping DTLS fingerprints during SDP relay) is **`NOT_IMPLEMENTED`**. Do not claim server-blind cryptographic E2EE without adding SAS key-verification or WebRTC Encoded Transform frames.

## 3. Production Requirements
- Browsers deny `navigator.mediaDevices.getUserMedia()` on non-HTTPS origins except `localhost`/`127.0.0.1`. Deploy behind **HTTPS + WSS** in staging/production.
- Set a strong random `JWT_SECRET >= 32` characters (`server/src/config/env.ts` rejects startup in `NODE_ENV=production` otherwise).
