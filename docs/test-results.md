# Test results

## Commands

| Command | Result |
|---|---|
| `npm run typecheck` | PASS: shared, server, and client TypeScript |
| `npm run build` | PASS: server and Vite production bundles |
| `npm run lint` | PASS |
| `npm test` | PASS: 2 server tests |
| `npm run test:client` | PASS: 1 client test |
| `npm run test:e2e` | PASS: 6 Playwright tests, Chromium desktop/mobile projects |
| `npm audit --omit=dev --json` | ADVISORY: production dependency findings remain |

## Live regression

The MongoDB-backed server was exercised with isolated `qa_*` accounts, which were removed afterward. Health, registration, search, duplicate conversation prevention, request-id idempotency, history retrieval, profile update, and unauthenticated access all passed. Earlier Ghost tests verified locked metadata, authorized claim, repeated/unauthorized claim rejection, expiry rejection, concurrent conditional semantics, and ciphertext removal after consume.

## Limits

The automated browser suite covers auth rendering, responsive overflow, authenticated conversation send, contact details, Ghost Mode controls, mobile sidebar access, and mobile navigation. It still uses one browser session plus an API-created second account; independent two-browser Socket.IO delivery remains PARTIAL.
