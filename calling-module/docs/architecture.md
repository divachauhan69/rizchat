# CipherChat Calling Module – Architecture Overview

## 1. Design Philosophy
The **Audio & Video Calling Module** is a self-contained, workspace-isolated TypeScript system structured as three packages (`shared/`, `server/`, `client/`) with zero compile-time or runtime dependency on CipherChat's database schemas, routes, or Socket.IO events.

```
+-------------------------------------------------------------------+
|                         Frontend (client/)                        |
|  AuthAdapter / CallProvider  --->  useCall() / CallManager         |
|       |                               |               |           |
|       | (REST + Bearer/Cookie)        | (WebRTC)      | (Socket)  |
|       v                               v               v           |
|  callApiService            useLocalMedia +      callSignaling     |
|                            usePeerConnection    Service           |
+-------------------------------------------------------------------+
        |                               |               |
        | HTTP (/api/calls/*)           | P2P Media     | Socket.IO
        |                               | (STUN/TURN)   | (Namespace)
        v                               v               v
+-------------------------------------------------------------------+
|                         Backend (server/)                         |
|  AuthAdapter Interface  --->  SignalingHandler (Socket.IO)         |
|  (Standalone or Host)            |                                |
|                                  v                                |
|  CallController  ---------->  CallService (Authoritative FSM)      |
|  IceConfigService                |                                |
|                                  v                                |
|                          MongoDB (CallModel)                      |
+-------------------------------------------------------------------+
```

Group calls use a separate `GroupCallModel` and server-authoritative `GroupCallService`. The CipherChat auth adapter looks up current conversation membership before creating a room, joining, relaying mesh SDP/ICE, changing hand state, reacting, or sending in-call chat. Membership changes and joins/leaves are persisted; the MongoDB room-size condition enforces the four-participant maximum atomically. Group-call chat remains attached to its call record instead of entering ordinary conversation history.

The client uses a dedicated peer connection per remote participant. This MVP deliberately caps each mesh room at four people total (caller included): peer connections and media uplink grow quadratically. No host-only controls are implemented; each joined member has the same leave, hand-raise, reaction, and chat abilities.

## 2. Core Architectural Separation
1. **Shared Contracts (`shared/`)**: Single source of truth for the 14-state Call FSM (`CALL_STATES`, `ALLOWED_CALL_TRANSITIONS`), Socket.IO event names/payloads (`SOCKET_EVENTS`), and adapter interfaces (`CallAuthAdapter`, `CallParticipantProfile`, `CallRecord`).
2. **Authoritative Backend (`server/`)**:
   - **Identity Decoupling**: `CallingAuthAdapter` abstracts token verification and profile lookup away from standalone `UserModel`, letting any host backend (including CipherChat) plug in its existing JWT + User lookup without altering calling logic.
   - **Server-Side Finite State Machine**: `CallService` enforces valid state transitions, prevents simultaneous calls (`BUSY`), handles call ringing timeouts, tracks disconnect grace periods (`RECONNECTING`), persists MongoDB `Call` documents, and authorizes every signalling packet.
   - **Credential Isolation**: `iceConfigService` injects STUN servers and optional static or time-limited HMAC TURN credentials via backend environment variables (`GET /api/calls/ice-config`). Credentials are never baked into frontend bundles.
3. **Client Layers (`client/`)**:
   - **Signalling (`callSignalingService.ts`) & Orchestration (`callManager.ts`)**: Plain TypeScript classes/services separated from React JSX.
   - **Media & PeerConnection Hooks (`useLocalMedia.ts`, `usePeerConnection.ts`, `useCall.ts`)**: Manage `getUserMedia`, device switching, mute/camera track toggling, queued ICE candidates prior to `setRemoteDescription`, polite/impolite glare avoidance, and `iceRestart` recovery.
   - **Integration Boundary (`CallContext.tsx`)**: Exposes `<CallingProvider authAdapter={...}>` and `startAudioCall(user)` / `startVideoCall(user)` alongside standalone demo pages.
