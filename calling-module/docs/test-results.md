# Automated Test Results

Date: 2026-12-05

## Summary Matrix

| Suite | Command | Status | Scope & Observations |
|---|---|---|---|
| TypeScript & Workspaces | `npm run typecheck` | **Passed** | Zero errors across `shared`, `server`, `client` |
| Production Build | `npm run build` | **Passed** | Client bundle `358.11 kB` (`111.81 kB` gzip), CSS `18.62 kB` (`4.64 kB` gzip) in `4.31s` |
| Shared Unit Tests | `npm run test:shared` | **1 / 1 Passed** | `tests/stateMachine.test.ts` (valid/invalid transitions, terminal lockouts) |
| Client Unit Tests | `npm run test:client` | **2 / 2 Passed** | `tests/formatters.test.ts` (duration formatting, hardware/permission error mapping) |
| Backend Integration | `npm run test:server` | **3 / 3 Passed** | `tests/calling.integration.test.ts` (JWT + Bearer auth, ICE config, 401/403/400/BUSY/UNAUTHORIZED/INVALID_STATE guards, offer/answer/ICE relay, timeout `MISSED`, paginated history, disconnect->reconnect->`FAILED`, Host Auth Adapter `/calling` mount) |
| Playwright E2E WebRTC | `npm run test:e2e` | **1 / 1 Passed** | `e2e/calling.spec.ts` (`11.7s`) with 3 authenticated browser contexts using Chromium fake media devices |

## Real WebRTC & Responsive Checks Verified in `e2e/calling.spec.ts`
- Real peer-to-peer **Audio Call** (User A -> User B -> Accept -> duration timer `00:01+` -> Mute/Unmute sync -> End -> Call Ended summary).
- Real peer-to-peer **Video Call** (User A -> User B -> Accept -> verified `videoWidth > 0` remote video frames -> Camera off/on -> **Busy** rejection when User C calls User B mid-call -> End).
- **Reject & Cancel** flows cleanly clear modals and record terminal statuses.
- **Paginated Call History** and **Host Integration Adapter Preview** routes verified.
- **Responsive Viewports** verified at `1440x900`, `1366x768`, `768x1024`, and `390x844` with zero horizontal overflow, zero console errors, zero page errors, and zero server 5xx responses.
