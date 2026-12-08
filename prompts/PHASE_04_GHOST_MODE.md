# Prompt — Phase 4: Ghost Mode (One-Time View)

Implement the key differentiator. Read `03_TECHNICAL_ARCHITECTURE.md` and `04_SECURITY_AND_PRIVACY.md` carefully.

Requirements:
- Sender can create a Ghost Message for the other participant with bounded expiry and view duration.
- Conversation history returns a locked placeholder and safe metadata only. Never return secret plaintext in normal history, list previews, sockets, notifications or logs.
- Only the designated recipient may claim the secret.
- Claim operation must be a single atomic conditional database update. Exactly one concurrent request can win.
- Check server-side expiry on every claim; TTL cleanup is not authorization.
- The winning claim receives payload once. Any second claim, concurrent loser, unauthorized user or expired message receives a generic unavailable response.
- Record claimed/consumed/expired state. Remove secret payload promptly after view deadline or cryptographically erase it if encryption is implemented.
- UI: confirmation before opening, visible countdown, clear plaintext from component state at deadline, expired state.
- Do not claim screenshot prevention or E2EE.
- If a reliable server-side viewing deadline cannot be implemented in current architecture, choose the simpler one-time atomic claim and clearly document its semantics rather than pretending the client timer enforces security.

Tests:
- non-recipient claim denied;
- expired claim denied;
- exactly one of two simultaneous claims succeeds;
- second claim denied;
- normal history never contains Ghost plaintext;
- logs contain no secret body.

Return exact worker report, including the atomic query/update strategy.
