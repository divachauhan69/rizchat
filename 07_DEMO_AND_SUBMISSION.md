# 07 — Demo and Submission Pack

## 1. Demo setup
- Start MongoDB (local service or configured development instance).
- Copy `.env.example` to `.env` and fill local values privately.
- Run documented install and dev commands.
- Open two separate browser profiles/incognito windows.
- Register Alice and Bob with test-only credentials.

## 2. Five-minute demo script
1. Show the RizChat landing/login experience and Liquid Glass visual system.
2. Log in as Alice and Bob in separate browser sessions.
3. Open a direct conversation.
4. Send a normal message and show live delivery without refresh.
5. Refresh and show persisted history.
6. Send a Ghost Message from Alice.
7. Show Bob's locked placeholder and one-time warning.
8. Open the message and show the countdown.
9. Attempt to open it again; show the server rejects it.
10. Explain the privacy boundary honestly: one-time retrieval and expiry are implemented, but screenshots/copying cannot be prevented by a web app.

## 3. Presentation outline
1. Title: RizChat — Private conversations. Beautifully protected.
2. Problem: persistent chat history is not always appropriate for short-lived sensitive notes.
3. Proposed solution: real-time private chat with one-time-view Ghost Messages.
4. Architecture: React/Vite → Express/Socket.IO → MongoDB.
5. Security: password hashing, authenticated APIs/sockets, membership checks, atomic one-time claim.
6. UI: Apple-inspired Liquid Glass design system.
7. Demo: normal chat then Ghost Mode.
8. Limitations and future scope.

## 4. Suggested screenshots
- Login screen.
- Conversation list and chat screen.
- Ghost locked placeholder.
- Ghost viewing countdown.
- Expired/consumed state.
- Responsive mobile screen.

## 5. Submission checklist
- [ ] App runs using documented commands.
- [ ] `.env.example` included; real `.env` excluded.
- [ ] README has setup instructions.
- [ ] Two-account demo tested.
- [ ] Ghost second-claim rejection demonstrated.
- [ ] Build/typecheck/lint results recorded.
- [ ] Known limitations documented.
- [ ] No secrets or real personal data in screenshots.
- [ ] Git status clean or remaining changes explained.
