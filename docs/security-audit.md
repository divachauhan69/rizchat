# CipherChat – Security Audit

Date: 2026-12-05

## 1. Security Controls Implemented & Verified

| Domain | Control | Implementation |
|---|---|---|
| **Passwords** | Bcrypt work factor 12, stripped from all serialized DTOs | `server/src/auth.ts`, `UserModel` |
| **Sessions & Tokens** | `httpOnly`, `sameSite: "lax"` JWT cookie (`secure` in prod) bound to `tokenVersion` & `SessionModel` (`sid`) | `server/src/auth.ts`, `server/src/routes/account.ts` |
| **2FA (TOTP)** | RFC 6238 HMAC-SHA1 TOTP (`node:crypto`), short-lived `purpose: "2fa"` temp token (`5m`), 6 hashed recovery codes | `server/src/security.ts`, `POST /api/auth/2fa/*` |
| **Account Recovery** | Crypto-random tokens stored as SHA-256 hashes with 15m (reset) / 24h (verify) expiry; password reset revokes all active sessions | `server/src/routes/account.ts` |
| **App Lock PIN** | Bcrypt-hashed 4–8 digit PIN (`appLockPinHash`), server verification endpoint (`POST /api/auth/pin/verify`), inactivity auto-lock | `server/src/routes/account.ts`, `AppLockOverlay.tsx` |
| **Socket.IO Auth** | Handshake verifies JWT + `tokenVersion` + active `SessionModel`; room join & events validate conversation membership | `server/src/auth.ts`, `server/src/index.ts` |
| **Rate Limiting & Headers** | `helmet` CSP + CORS allowlist (`CLIENT_ORIGIN`); scoped `authLimiter` on sensitive auth routes (`60/15m` prod) | `server/src/index.ts` |
| **Input & URL Safety** | Zod schemas on all inputs; `safeHttpUrlSchema` blocks `javascript:`/`data:` avatar & GIF URLs; regex escaping on searches | `server/src/index.ts`, `server/src/routes/account.ts` |
| **File Upload Defense** | Disk multipart limit (`MAX_UPLOAD_MB`), magic-byte inspection (`storage.ts`), `Content-Disposition: attachment` download support | `server/src/storage.ts`, `server/src/index.ts` |
| **Ghost Data Protection** | Atomic `findOneAndUpdate` claim/consume, `$unset` payload & `deleteStoredFile` on consume/revoke, excluded from global search & `/api/attachments/:id` | `server/src/index.ts` |
| **Privacy & Abuse** | User blocking (`blockedUsers`), `allowDirectMessages`, `allowGroupAdds`, `readReceipts`, `onlineStatusVisibility`, `profilePhotoVisibility`, `ReportModel` | `server/src/index.ts`, `server/src/routes/account.ts` |

## 2. Production Hardening Requirements
- Set `NODE_ENV=production` and a strong `>=32` character random `JWT_SECRET` (enforced by startup guard in `server/src/config.ts`).
- Terminate TLS (`HTTPS` / `WSS`) via reverse proxy so `rizchat_token` `Secure` cookies and credentials remain encrypted in transit.
- Wire SMTP/transactional email delivery for `forgot-password` and `verify-email` (`devVerificationToken` / `devResetToken` are strictly omitted when `NODE_ENV === "production"`).
- Store `twoFactorSecret` with envelope encryption at rest if required by compliance policies, and ensure `MONGODB_URI` uses authentication & TLS in production.

## 3. Honest Architectural Boundaries
- **Transport Encryption vs. E2EE**: CipherChat encrypts data in transit when served over TLS/HTTPS and secures passwords, tokens, PINs, and sessions on the server. **End-to-End Encryption (Signal X3DH / Double Ratchet client-side key exchange)** and **client-encrypted cloud backups** are **`NOT_IMPLEMENTED`** in this release.
- **Ghost Mode Boundaries**: Ghost Mode enforces one-time server retrieval and deletion of payload + attachments, plus revocation before viewing. As disclosed in the UI, no web application can technically prevent OS screenshots, camera photos of screens, or clipboard copying during visibility.
