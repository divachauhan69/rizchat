# 04 — Security & Privacy Requirements

## 1. Security posture
This is an educational MVP. Implement practical baseline controls and document what is not covered. Never market the app as fully secure or production-ready.

## 2. Authentication
- Hash passwords with bcrypt (appropriate work factor; do not store plaintext).
- Validate and normalize email.
- Enforce unique email index.
- Use secure, httpOnly, sameSite cookies for browser JWT where feasible; configure `secure` in production.
- Set token expiry and implement logout/invalidation strategy appropriate to the MVP.
- Do not expose password hashes in API responses.
- Rate-limit login and registration.
- Avoid detailed account-enumeration errors.

## 3. Authorization
- Every conversation and message read/write must verify the authenticated user is a participant.
- Socket room joins must verify membership server-side.
- Never trust sender IDs, recipient IDs or roles sent by the client without checking them.
- Ghost retrieval is recipient-only and one-time.
- Deny unauthorized requests with consistent status codes.

## 4. Input and transport
- Validate all request bodies, params and socket payloads with schemas.
- Enforce message length limits.
- Use HTTPS in deployed environments.
- Configure CORS to the exact client origin; do not use wildcard credentials.
- Add Helmet and sensible security headers.
- Avoid rendering user content as HTML; render text safely.
- Do not log passwords, tokens, Ghost plaintext or encryption keys.

## 5. Ghost Mode requirements
- Ghost content must never appear in normal history response, previews, search results, socket payloads to non-recipients, analytics or logs.
- Only the designated recipient may claim it.
- Claim must be atomic and concurrency-safe.
- Server time is authoritative for expiry.
- A second request must not return the payload.
- Clear plaintext from React state on expiry/close as best effort.
- Make limitations clear: a recipient can screenshot, photograph, copy or otherwise capture content while visible. A browser app cannot guarantee prevention.
- A consumed record may retain non-secret metadata for audit/demo, but secret payload should be deleted or cryptographically erased promptly.
- Avoid returning decrypted payload from any endpoint other than the authorized claim operation.

## 6. Encryption language
If using AES-GCM:
- Use a vetted Web Crypto API implementation or well-maintained library.
- Generate a fresh random 96-bit IV per encryption.
- Never reuse an IV with the same key.
- Authenticate metadata as additional authenticated data where appropriate.
- Store key material outside the database and source control.
- Document key custody and limitations.
- Do not call this end-to-end encryption if the server can decrypt the content. E2EE requires client-side key agreement and a properly designed protocol.

## 7. Privacy UX
- Do not show Ghost plaintext in browser notifications.
- Avoid putting secret text in URL, query string, route state, localStorage, sessionStorage, logs or error reporting.
- Do not include secret body in React devtools-friendly global stores longer than necessary.
- Provide a clear “one-time view” explanation before opening.
- Show expiry status without exposing content.

## 8. Testing
Must test:
- Wrong password rejected.
- Duplicate email rejected.
- Unauthenticated API access rejected.
- Non-member cannot read conversation.
- Non-recipient cannot claim Ghost message.
- Expired Ghost cannot be claimed.
- Two concurrent claims: exactly one succeeds.
- Second claim fails.
- Normal history never contains Ghost plaintext.
- Socket user cannot join a conversation they do not belong to.
