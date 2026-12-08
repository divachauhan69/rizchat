# CipherChat design system

The design tokens live in [`client/src/design-tokens.css`](../client/src/design-tokens.css). The main interaction shell and reusable primitives are in [`client/src/main.tsx`](../client/src/main.tsx): `GlassPanel`, `Avatar`, `IconButton`, `ConversationItem`, `Conversation`, `Message`, `InfoPanel`, `Accordion`, `BottomNav`, and `ProfileModal`.

## Component tree

```text
App
├── Auth
└── ChatApp
    ├── Sidebar
    │   ├── Profile chip
    │   ├── Search field / results
    │   └── ConversationItem[]
    ├── ChatMain
    │   └── Conversation
    │       ├── Chat header
    │       ├── Message list / Ghost Message
    │       └── Composer / Emoji menu / Ghost controls
    ├── InfoPanel
    │   └── Accordion[]
    ├── ProfileModal
    └── BottomNav (mobile)
```

## Heuristic and HIG checklist

| Principle | Implementation |
|---|---|
| Visibility of system status | Live/offline connection pill, loading states, sending state, sent timestamps, inline retry, live message region |
| Match with the real world | “Active now”, “Today”, “Type a message”, familiar search/paperclip/phone/video icons |
| User control and freedom | Escape closes overlays, retry failed sends, closeable info panel, confirm irreversible account deletion |
| Consistency and standards | Shared `IconButton`, button tokens, Enter send / Shift+Enter newline, Ctrl/Cmd+K focuses search |
| Error prevention | Disabled empty send, bounded fields, server validation, Ghost expiry/view controls, account deletion confirmation |
| Recognition over recall | Recent conversations, avatars, previews, visible Ghost Mode controls, empty states with next action |
| Flexibility | Keyboard shortcuts, emoji picker, mobile bottom navigation, desktop/tablet/mobile layouts |
| Minimalism | Secondary contact information is progressive disclosure in the info panel and accordions |
| Recovery from errors | Plain-language toast/error messages and an inline Retry action |
| Help/documentation | Ghost privacy hint, Privacy & Help accordion, README and deployment/audit documentation |
| HIG clarity | Minimum 12px body/caption text, high-contrast text tokens, explicit labels and accessible names |
| HIG deference | Content-first translucent surfaces; glass chrome is quieter than message bubbles |
| HIG depth/hierarchy | Wallpaper → glass window → panels → composer/modal layering; info panel slides on tablet/mobile |
| HIG harmony/consistency | Shared 4pt spacing, concentric radii, common control sizing and icon treatment |
| HIG accessibility | Focus rings, semantic landmarks, live region, reduced motion/transparency/contrast modes, 44px controls |
| Apple-style physics | CSS spring-like `linear()` easing, transform/opacity-only message entry, native momentum scroll, press scale feedback |

Ghost Mode intentionally documents that screenshots, copying, and recording cannot be prevented by a browser application.
