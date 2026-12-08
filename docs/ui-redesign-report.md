# CipherChat UI Redesign Report

## 1. Stitch Design References Inspected

All files inside `stitch_glassmorphism_messenger_redesign/` were inspected without modifying or deleting any original Stitch assets:

- `stitch_glassmorphism_messenger_redesign/glasschat_design_system.md`
- `stitch_glassmorphism_messenger_redesign/glasschat_dark_mode_desktop/code.html`
- `stitch_glassmorphism_messenger_redesign/glasschat_light_mode_desktop/code.html`
- `stitch_glassmorphism_messenger_redesign/glasschat_settings_modal_and_theme_switcher/code.html`

## 2. Architecture & Component Mapping

The monolithic frontend entry file (`client/src/main.tsx`) was refactored into modular components mapped directly to the 3-pane GlassChat layout while preserving every backend integration and Socket.IO flow:

| Stitch Reference Region | Redesigned CipherChat Component | Preserved Functionality |
|---|---|---|
| Theme & Pre-paint Script | `client/index.html`, `client/src/context/ThemeContext.tsx` | Persistent `system` / `light` / `dark` theme, `reduceMotion`, desktop notifications |
| Outer 3-Pane Glass Window | `client/src/main.tsx`, `client/src/styles.css` | Protected session boot, Socket.IO connection, modal state, shortcuts (`Cmd/Ctrl+K`, `Esc`) |
| Pane 1: Left Sidebar (`260px`) | `client/src/components/Sidebar.tsx` | User search (`/api/users`), conversation list, group previews, Ghost previews, theme popover |
| Pane 2: Center Conversation | `client/src/components/ChatPane.tsx`, `client/src/components/WelcomePane.tsx` | 1-to-1 messaging, group messaging, pagination (`Load older messages`), emoji picker, replies, copy, Ghost Mode |
| Pane 3: Right Info Panel (`260px`) | `client/src/components/InfoPanel.tsx` | Contact details drawer (`< 1280px`) / fixed pane (`>= 1280px`), group member list, privacy/help accordions, group launch |
| Settings & Theme Modal (`540px`) | `client/src/components/SettingsModal.tsx` | Theme switcher, Reduce Motion, Desktop Notifications, Profile update (`PATCH /api/auth/me`), Password change (`POST /api/auth/password`), Account deletion (`DELETE /api/auth/me`), Logout |
| Group Creation Modal | `client/src/components/GroupModal.tsx` | Member filtering & selection, `POST /api/conversations/group` |
| Auth Screens | `client/src/components/AuthScreen.tsx` | Login (`POST /api/auth/login`) and Registration (`POST /api/auth/register`) with quick Light/Dark toggle |
| Mobile Navigation | `client/src/components/MobileBottomNav.tsx` | Single-pane mobile navigation (`Chats`, `People`, `Groups`, `Settings`) |
| Shared Avatar | `client/src/components/Avatar.tsx` | Deterministic initials fallback, image error fallback, online ring, group badge |

## 3. Screens Redesigned

1. **Login & Registration (`AuthScreen.tsx`)**: Floating `24px`-radius glass card over the Light/Dark organic gradient-mesh backdrop, with a top-right theme toggle pill.
2. **Main Messenger Dashboard (`main.tsx`)**: Responsive 3-pane glass shell (`260px | 1fr | 260px` at `xl+`, `260px | 1fr` at `md`, single-pane + bottom nav below `md`).
3. **One-to-One & Group Chat (`ChatPane.tsx`)**: Floating glass header, day-grouped date pills, received/sent bubbles with tabular timestamps, group sender attribution, reply quotes, copy actions, and empty/loading/error states.
4. **Ghost Mode (`ChatPane.tsx`)**: Dedicated `.ghost-settings` composer configuration bar (`Expires in`, `View time`), sender status card, recipient locked card (`Tap to reveal once`), live countdown view with progress bar and instant `Hide` consume action, and `Opened`/`Expired` states.
5. **Group Creation (`GroupModal.tsx`)**: Glass modal with live member search filter, selectable user rows, and group creation form.
6. **Settings & Profile (`SettingsModal.tsx`)**: Centered `540px` Stitch settings modal with identity block, expandable profile/security editor, 3-way theme selector, Reduce Motion & Desktop Notification switches, keyboard shortcuts summary, and Sign Out action.

## 4. Preserved Backend & Security Guarantees

- All existing REST endpoints (`/api/auth/*`, `/api/users`, `/api/conversations*`, `/api/ghost/*`) and Zod validations remain intact.
- Authentication continues to rely on httpOnly JWT cookies and `tokenVersion` checks.
- Ghost Mode remains restricted to 1-on-1 conversations with one-time `POST /api/ghost/:id/claim` and `POST /api/ghost/:id/consume` ciphertext clearing on the server.
- Minimal additive Socket.IO enhancement in `server/src/index.ts` (`emitToConversation` and `user:${userId}` room join on connection) ensures connected participants receive messages and new groups in real time without changing database schemas or API contracts.
