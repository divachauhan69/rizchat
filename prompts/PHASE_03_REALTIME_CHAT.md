# Prompt — Phase 3: Direct Conversations and Real-Time Chat

Implement Phase 3 only.

Requirements:
- Direct conversation model with exactly two distinct participants and unique canonical participant key.
- APIs to list conversations, create/find direct conversation and retrieve paginated message history.
- Normal text message model/API with validation and length limit.
- Socket.IO authentication must use the same verified user identity as HTTP auth.
- Server verifies conversation membership before joining rooms or accepting messages.
- Derive sender ID from authenticated socket; never trust client-supplied sender ID.
- Persist message before broadcasting.
- React conversation list, chat header, message list, composer, timestamps, loading/empty/error states.
- Support two browser sessions exchanging messages without refresh.
- Keep Ghost Mode out of scope for this phase.

Tests:
- two users can create/open one direct conversation;
- duplicate conversation not created;
- message persists and appears live;
- refresh restores history;
- non-member cannot read history or join socket room;
- invalid/oversized message rejected.

Return exact worker report and list any manual steps needed for the two-browser test.
