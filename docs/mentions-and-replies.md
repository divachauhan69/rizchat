# @Mentions & Drag-to-Reply

## 1. WhatsApp-Style @Mentions

- **Composer Autocomplete (`ChatPane.tsx`)**: Typing `@` at the start of input or after whitespace opens a glass suggestion list of conversation participants filtered by typed characters. Supports `ArrowUp`, `ArrowDown`, `Enter`/`Tab`, click selection, and `Escape` dismissal.
- **Backend Validation & Notifications (`server/src/index.ts`)**:
  - `mentionUserIds` are verified against current conversation membership (`isMember(c, id)`). Removed members or outsiders are rejected (`400`).
  - Usernames are resolved server-side from MongoDB rather than trusting client strings.
  - Emits `mention:notify` over Socket.IO to `user:${mentionedId}` (excluding sender).
  - Client (`main.tsx` + `Sidebar.tsx`) displays a clickable toast notification and an `@` badge on the unread conversation row; opening the conversation clears the mention badge.

## 2. Drag-to-Reply, Context Reply & Quote Navigation

- **Desktop & Touch Gesture (`ChatPane.tsx`)**:
  - Pointer/touch horizontal drag (`|dx| > 10 && |dx| > |dy| * 1.2`) translates the bubble up to `56px` while revealing a reply arrow and yielding cleanly to vertical scrolling (`touch-action: pan-y`).
  - Releasing past `42px` activates reply mode and populates the reply preview bar above the composer.
  - Alternative reply triggers are available in the message context menu (`Reply`) and hover action button.
- **Reference Hydration & Navigation**:
  - Messages store `replyTo: ObjectId` referencing the original message in the same conversation (`server/src/index.ts` rejects cross-conversation `replyToId` with `400`).
  - `hydrateMessages` dynamically resolves `replyTo` previews so deleted original messages display `"This message was deleted"` (`deleted: true`).
  - Clicking a reply quote inside a bubble smoothly scrolls to and highlights the original message in the thread.
