# WebRTC Flow & State Lifecycle

## 1. End-to-End Call Establishment
1. **ICE Discovery Preparation**: When initiating or accepting a call, the client fetches ICE servers (`STUN` + optional time-limited or static `TURN` credentials) from `GET /api/calls/ice-config`.
2. **Local Media Acquisition**: `CallManager.acquireLocalMedia()` calls `navigator.mediaDevices.getUserMedia(...)`. On video calls where the camera fails or is busy, it falls back gracefully to audio-only and displays a clear warning.
3. **Authoritative Call Initiation**: Caller emits `call:initiate` -> Server checks active call conflicts (`BUSY`), creates MongoDB `Call` (`RINGING`), schedules `CALL_RING_TIMEOUT_MS`, emits `call:incoming` to recipient.
4. **Acceptance**: Recipient clicks **Accept** -> acquires local media -> initializes `RTCPeerConnection` -> emits `call:accept` -> Server validates state and transitions `RINGING -> CONNECTING`.
5. **SDP Negotiation & Candidate Exchange**:
   - Caller receives `call:accept` -> initializes `RTCPeerConnection` -> `createOffer()` -> `setLocalDescription` -> emits `call:offer`.
   - Receiver calls `setRemoteDescription(offer)`, flushes any queued remote ICE candidates, calls `createAnswer()` -> `setLocalDescription` -> emits `call:answer`.
   - Both sides exchange trickle ICE candidates via `call:ice-candidate` through the authenticated Socket.IO server relay. Any candidate arriving before `remoteDescription` is buffered in `pendingIceCandidates` and drained cleanly immediately after `setRemoteDescription`.
6. **Connection Confirmation & Stats**: When `iceConnectionState` enters `connected` or `completed`, the peer emits `call:connected` -> Server transitions `CONNECTING -> CONNECTED` -> duration ticker and `pc.getStats()` quality sampling (`excellent` / `good` / `poor`) run every 3 seconds.

## 2. Recovery & Termination
- **ICE Restart**: If `iceConnectionState` becomes `disconnected` (for >2.5s) or `failed`, or browser fires `window.online`, the caller triggers `createOffer({ iceRestart: true })` and emits a renegotiation `call:offer`.
- **Disconnect Grace Period**: If either participant's Socket.IO connection drops mid-call, the backend transitions the call to `RECONNECTING` for `CALL_RECONNECT_GRACE_MS` before terminating as `FAILED` (`endReason: "disconnect"`).
- **Clean Resource Disposal**: Terminal events (`call:reject`, `call:cancel`, `call:timeout`, `call:busy`, `call:end`) stop every `MediaStreamTrack`, clear intervals/timers, and close `RTCPeerConnection` cleanly.
