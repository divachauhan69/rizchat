# Rich Messaging Implementation

Implementation Date: 2026-12-05

## 1. Overview

CipherChat's messaging pipeline was extended across `@cipherchat/shared`, `@cipherchat/server`, and `@cipherchat/client` while preserving the Stitch GlassChat Light/Dark visual design, tokens, spacing, and animations.

## 2. Extended Message Schema & DTOs

### `shared/src/index.ts`
- `MessageKind`: `"text" | "ghost" | "image" | "video" | "document" | "audio" | "gif" | "sticker"`
- `MessageDto` extended with `attachments?: AttachmentMeta[]`, `gif?: GifMeta`, `sticker?: StickerMeta`, `mentions?: MentionMeta[]`, `replyTo?: ReplyRef`, and `reactions?: ReactionItem[]`.

### `server/src/models.ts`
- Added `AttachmentModel` (`conversationId`, `uploaderId`, `storageName`, `originalName`, `mimeType`, `size`, `category`).
- Extended `MessageModel` with `attachments`, `gif`, `sticker`, `mentions`, `replyTo` (ObjectId reference to `Message`), and `reactions` (`[{ emoji, userIds }]`).

## 3. Advanced Composer & Keyboard Shortcuts (`client/src/components/ChatPane.tsx`)

- **Controls**: Emoji picker, GIF picker, Sticker picker, Multi-file attachment button, auto-resizing multiline `<textarea>`, Ghost Mode toggle, and Send button.
- **Previews**: Staged reply quote bar, staged GIF preview card, and staged multi-file upload cards with per-file progress bars and retry buttons.
- **Drag-and-Drop & Paste**: Dropping files onto the conversation pane or pasting images via `Ctrl/Cmd + V` stages and uploads them directly.
- **Keyboard Shortcuts**:
  - `Enter`: Send message (or select highlighted `@mention` suggestion when mention popup is open)
  - `Shift + Enter`: Insert newline
  - `Escape`: Close active picker/mention popup/context menu/modal or cancel staged reply
  - `ArrowUp` / `ArrowDown` / `ArrowLeft` / `ArrowRight`: Navigate emoji grid and `@mention` suggestions
  - `ArrowUp` (when composer is empty): Edit your last sent text message
  - `Ctrl/Cmd + V`: Paste supported image files directly into staged attachments

## 4. Context Menu, Forwarding & Reactions (`client/src/components/MessageExtras.tsx`)

- **Desktop & Mobile Triggers**: Right-click (`onContextMenu`), `Message actions` button, and `480ms` mobile touch long-press.
- **Actions**: Quick reaction emojis (`👍 ❤️ 😂 😮 😢 🙏`), `Reply`, `Copy text`, `Forward` (via `ForwardModal` + `POST /api/messages/:id/forward`), `Edit` (own text), `Message info` (sent/edited/delivered/read counts), `Delete for me`, and `Delete for everyone` (sender-only).
- **Reactions**: Toggled via `POST /api/messages/:id/reactions`, deduplicated per `(userId, emoji)`, updated in real time via `message:updated`, and persisted in MongoDB.
