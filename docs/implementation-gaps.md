# Implementation gaps and limitations

- Full two-session browser verification of Socket.IO delivery remains partial; server room authorization and the client lifecycle are covered by source review and live API checks.
- Vitest does not yet run against a disposable MongoDB fixture; authenticated regression evidence is live/manual rather than isolated in CI.
- No CSRF token is implemented. SameSite cookies, restricted CORS, and JSON requests reduce risk; add CSRF protection for a public deployment.
- No E2EE is implemented. Ghost payloads are protected by authorization and one-time server retrieval, not cryptographic end-to-end secrecy.
- Browser screenshot, copy, extension, and recording prevention is impossible to guarantee.
- Presence, read receipts, file uploads, group chat, push notifications, and message editing/deletion are outside the current college-project scope.
- `npm audit --omit=dev` reports transitive production advisories; upgrade and re-audit before public deployment.
