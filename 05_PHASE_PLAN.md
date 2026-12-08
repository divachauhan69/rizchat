# 05 — Phased Delivery Plan

Each phase has a prompt in `/prompts`. Codex must not mark a phase complete without checking the acceptance criteria. Use small commits and preserve a working build.

## Phase 0 — Reconnaissance and environment
**Output:** repository inventory, verified toolchain, architecture decision record, working workspace skeleton, phase-state update.
**Gate:** Codex has confirmed installed Node/npm/Git/Codex/Antigravity capabilities and verified a real Antigravity invocation path or explicitly recorded that delegation is blocked.

## Phase 1 — Foundation and design system
**Output:** npm workspace, Vite client, Express server, TypeScript, Tailwind, routing, shared glass components, responsive app shell.
**Gate:** client and server start; lint/typecheck/build pass; design tokens and reusable GlassPanel exist.

## Phase 2 — Authentication and users
**Output:** register/login/logout/me, bcrypt, validation, auth middleware, user search, protected routes.
**Gate:** two accounts can register/login; invalid credentials fail; password hashes never leave server.

## Phase 3 — Conversations and real-time messaging
**Output:** direct conversation model/API, Socket.IO auth, membership-protected rooms, message persistence, live delivery.
**Gate:** two browser sessions exchange messages live; reload restores history; unauthorized room join is rejected.

## Phase 4 — Ghost Mode
**Output:** create Ghost Message, locked placeholder, atomic recipient claim, expiry and consumed state, countdown UX, safe cleanup.
**Gate:** only recipient can claim; exactly one concurrent claim wins; second claim fails; expired content cannot be retrieved; plaintext absent from normal history/logs.

## Phase 5 — UI polish and resilience
**Output:** mobile responsiveness, loading/empty/error states, reconnect state, accessible focus, reduced-motion support, polished glass surfaces.
**Gate:** desktop/mobile visual QA; no major console errors; keyboard flows usable.

## Phase 6 — QA, security review and bug fixing
**Output:** tests, build/typecheck/lint, manual test report, security checklist, known limitations.
**Gate:** all P0 tests pass or remaining failures are explicitly documented; no critical authorization flaw left unresolved.

## Phase 7 — Submission packaging
**Output:** README, setup guide, `.env.example`, architecture summary, screenshots, demo script, presentation outline, final Git status.
**Gate:** a fresh clone can be set up from instructions; secrets absent; demo sequence rehearsed.

## Scope control
If time is short, prioritize in this order:
1. app boots;
2. auth;
3. normal one-to-one real-time chat;
4. Ghost Mode one-time claim;
5. visual polish;
6. documentation.
Do not start optional features until all P0 gates pass.
