# RizChat

RizChat is a full-stack real-time messaging application built on the MERN/TypeScript stack (`React`, `Express`, `MongoDB`, `Socket.IO`) featuring a responsive light theme and restrained neutral dark theme, 1-to-1 and group messaging, real-time presence/typing/read receipts, one-time Ghost Mode messages, and WebRTC audio/video calling for direct and small-group conversations.

## Run locally

Requirements: Node.js 20+, npm, and MongoDB 7+.

```powershell
Copy-Item .env.example .env
npm install
npm run dev
```

- Web client: `http://localhost:5173`
- API & Socket.IO server: `http://localhost:4000`

Set `MONGODB_URI`, `JWT_SECRET` (at least 32 characters in production), and `CLIENT_ORIGIN` in `.env`. Never commit `.env`.

## Verification

```powershell
npm run typecheck
npm run build
npm --workspace client run test
npm test
npm run test:e2e:ui
npm run test:e2e
```

`test:e2e:ui` runs the mocked Calls navigation and responsive-layout checks without requiring MongoDB.

## Demonstration walkthrough

1. Register three accounts in separate browser profiles (e.g., Alice, Bob, Charlie).
2. Search for Bob, start a 1-to-1 conversation, exchange messages, and observe typing indicators, Sent/Delivered/Read receipts, message editing, and delete-for-me / delete-for-everyone.
3. Use the phone or video buttons in the 1-to-1 chat header to call Bob. For audio, verify mute and server-coordinated hold/resume; for video, verify camera controls, desktop screen sharing, local/remote pinning, and end-call controls. Allow media access and choose a screen or window when prompted. Screen sharing is desktop-browser only; mobile browsers show a fallback message. After the call, confirm a call-activity card appears in the direct chat and its callback starts the matching call type.
4. Create a group with Bob and Charlie, start a group call, and verify participant tiles, hand raise, quick reactions, and call-only chat. Group calls are limited to four total participants, including the caller; call chat is separate from regular conversation messages.
5. Toggle Ghost Mode in a 1-to-1 chat, set expiry and view timer, send a secret, and open it once in Bob's session. Confirm refresh keeps it marked as opened and a second retrieval is rejected.
6. Send group messages, rename the group, and remove a member as the group admin.
7. Open Settings (`... -> All Settings…`), switch between `Dark`, `Light`, and `System` themes, refresh the page to confirm persistence, and resize to mobile (`390×844`) to verify the responsive drawer and bottom navigation.

## Security notes and known limitations

- Passwords are hashed with `bcryptjs` (cost 12) and sessions use JWTs inside `httpOnly`, `SameSite=Lax` cookies (`Secure` in production) with `tokenVersion` revocation on password changes.
- Avatar URLs are restricted to `http://` and `https://` protocols to block `javascript:` / `data:` URLs.
- Conversation membership, group admin privileges, message ownership, and Ghost recipient authorization are enforced server-side.
- Ghost Mode claims execute as a single atomic `findOneAndUpdate` conditional update (`status: "available"`, `expiresAt > now`, matching `recipientId`), and `consume` unsets the payload.
- Ghost Mode is not end-to-end encryption and cannot prevent screenshots, screen recording, or manual copying in a browser.
- Direct-call activity cards are derived from persisted call records and scoped to the two participants; they are not user-authored chat messages. Group-call chat is scoped to the call and is not copied into conversation history.
- Group calls use peer-to-peer mesh and are capped at four total participants. Larger rooms require an SFU and capacity testing.
- File/media upload attachments are not implemented in this release.
- Screen sharing requires a supported desktop browser and user permission; mobile browsers receive an explicit unsupported-device message.

See [docs/architecture.md](docs/architecture.md), [docs/api-documentation.md](docs/api-documentation.md), [docs/security-audit.md](docs/security-audit.md), [docs/deployment-guide.md](docs/deployment-guide.md), and the test reports in `docs/`.
