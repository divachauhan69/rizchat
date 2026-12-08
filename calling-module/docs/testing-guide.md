# Testing Guide

## 1. Automated Verification Suites

### Shared & Client Unit Tests (`Vitest`)
```bash
cd calling-module
npm run test:shared   # State machine transition rules & terminal guards
npm run test:client   # Call controls, hold state, screen-share lifecycle, pinning, group-call UI & formatters
```

The parent app's `npm run test:client` also covers direct-call activity cards; its desktop/mobile Calls navigation is covered by `npm run test:e2e:ui`.

### Backend & Signalling Integration Tests (`Vitest` + `Supertest` + `Socket.IO` + `MongoDB`)
Requires MongoDB running locally on `127.0.0.1:27017` (or `TEST_MONGODB_URI` set).
```bash
npm run test:server
```
Covers JWT/Bearer auth, `/api/calls/ice-config`, unauthorized socket/REST rejections, SDP/ICE relay validation, busy state, reject/cancel/ring-timeout (`MISSED`), duplicate `clientRequestId` idempotency, paginated call history, persisted hold/resume, disconnect recovery (`RECONNECTING -> CONNECTED -> FAILED`), and Host Auth Adapter mounting without standalone user routes. Group-call service tests cover the small-room call lifecycle and membership rules. The parent app's server tests cover the direct-call activity endpoint and its conversation-participant scoping.

### Two-User Real WebRTC Browser Tests (`Playwright`)
Launches headless Chromium with `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream` for synthetic camera video and audio streams:
```bash
npm run test:e2e
```
Verifies real peer-to-peer one-to-one Audio & Video connection establishment (`videoWidth > 0`, live `00:01+` timer), mic mute, camera toggle, busy state across 3 users, reject/cancel flows, call history persistence, host adapter view, and responsive viewports (`1440x900`, `1366x768`, `768x1024`, `390x844`). Group-call, screen-share lifecycle, pinning, and hold/resume behavior have focused unit/service tests; real-device screen sharing and group-call network behavior should also be checked manually.

## 2. Manual Real-Hardware & Network Checklist
Because automated CI tests use Chromium synthetic media devices on loopback (`127.0.0.1`), also manually test before production release:
- Real webcam & microphone permissions (Accept vs. Deny -> verify graceful error message & audio-only fallback).
- Device switching with 2+ microphones/webcams plugged in.
- Restrictive symmetric NAT / mobile cellular -> Wi-Fi handoff with a live **coturn TURN server** configured in `.env`.
- Browser reload mid-call to observe `RECONNECTING` -> grace termination (`FAILED`).
