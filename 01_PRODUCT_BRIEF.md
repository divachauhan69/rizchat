# 01 — Product Brief

## 1. Product vision
RizChat is a clean, real-time private messaging web application that combines a calm, premium Liquid Glass interface with a distinctive **Ghost Message** mode. It is a college-project MVP, not a production replacement for Signal or WhatsApp.

## 2. Problem
Ordinary chat histories retain messages long after they are useful. People sometimes want to share a short-lived note or sensitive text with a recipient without leaving it in the normal conversation timeline.

## 3. Proposed solution
A responsive one-to-one chat application with:
- Account registration and login.
- User discovery and direct conversations.
- Real-time text messaging.
- Message history and read state.
- Ghost Messages: sender chooses a one-time view and optional expiry; recipient can retrieve it once; subsequent retrieval is denied.
- Clear UX explaining limitations (screenshots and external capture cannot be reliably prevented).

## 4. Primary users
- Sender: creates a conversation and chooses normal or Ghost mode.
- Recipient: receives normal messages or opens a one-time secret.
- Demo operator: creates two test accounts and demonstrates the complete flow.

## 5. MVP user journeys
### Journey A — normal chat
1. Register/login as User A.
2. Search for User B and open a direct conversation.
3. Send a message.
4. User B receives it over Socket.IO without refreshing.
5. Reload and confirm persisted history.

### Journey B — Ghost Message
1. User A selects Ghost mode in the composer.
2. User A enters a short text and chooses a short expiry (e.g. 1 hour) and view duration (e.g. 10 seconds).
3. Server stores only the minimum required secret payload and metadata.
4. User B sees a locked placeholder, not the plaintext.
5. User B opens it; server atomically claims the message for that recipient and returns the payload once.
6. UI starts the viewing timer. On timeout, clear plaintext from client state and show “This secret has expired.”
7. Any second retrieval attempt is denied.
8. Expired/consumed payload is removed or rendered irretrievable; cleanup job/TTL is best-effort, while server authorization enforces expiry immediately.

## 6. MVP feature priority
### P0 — required
- Register, login, logout.
- Password hashing with bcrypt.
- Authenticated API and socket handshake.
- Search/list users (excluding current user).
- One-to-one conversation creation/retrieval.
- Send/receive/persist normal text messages.
- Message timestamps.
- Ghost message create, locked placeholder, atomic one-time claim, expiry and consumed state.
- Responsive Liquid Glass interface.
- Basic validation and error states.

### P1 — only if P0 is stable
- Online/last-seen indicator.
- Read receipts.
- Delete-for-me.
- Profile display name/avatar initials.
- Toast notifications and empty states.

### Explicitly out of scope
- Group chat, voice/video, calls, file uploads, message reactions, contact sync, push notifications, multi-device sync, admin panel, AI features, production-grade end-to-end encryption, screenshot prevention.

## 7. Product success criteria
A reviewer can:
- Register two accounts in separate browser sessions.
- Send a normal message and see it arrive live.
- Refresh and see the message history.
- Send a Ghost Message and see the recipient unlock it once.
- Attempt a second retrieval and receive a server-side denial.
- Use the app at mobile and desktop widths without broken layout.
- Read accurate security limitations in the UI or project documentation.

## 8. Product language
Use concise, reassuring language. Avoid exaggerated claims like “unhackable,” “100% secure,” “screenshot-proof,” or “military-grade encryption.”
