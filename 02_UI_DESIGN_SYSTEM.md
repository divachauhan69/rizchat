# 02 — UI Design System: Apple-inspired Liquid Glass

## 1. Design intent
Create an original interface inspired by the material qualities of Apple's Liquid Glass: translucent layered surfaces, subtle refraction-like highlights, depth, soft blur, restrained gradients and fluid motion. Do not copy Apple logos, SF Symbols, screenshots, proprietary assets, or claim affiliation.

**Visual keywords:** translucent, luminous, calm, precise, layered, premium, accessible.

## 2. Art direction
- Default theme: deep graphite / midnight.
- Accent: cool electric blue with a restrained violet secondary glow.
- Background: near-black navy gradient with extremely subtle ambient radial glows.
- Panels: semi-transparent light/dark surfaces with backdrop blur, fine border and inner highlight.
- Corners: generous but consistent; use 16–24px for major surfaces.
- Shadows: broad, soft, low-opacity; avoid heavy neumorphism.
- Typography: system sans-serif stack; clear hierarchy and generous line-height.
- Icons: Lucide React, consistent 1.5–2px stroke.
- Motion: 150–220ms for hover/focus, 220–320ms for panel transitions; respect `prefers-reduced-motion`.

## 3. Tokens (starting values)
```css
:root {
  color-scheme: dark;
  --bg: #080B12;
  --surface: rgba(24, 31, 45, 0.58);
  --surface-strong: rgba(30, 39, 55, 0.78);
  --surface-hover: rgba(55, 68, 91, 0.48);
  --stroke: rgba(255, 255, 255, 0.12);
  --stroke-strong: rgba(255, 255, 255, 0.2);
  --text: #F4F7FC;
  --muted: #A7B1C2;
  --accent: #78AFFF;
  --accent-2: #A99AFF;
  --success: #73D9B0;
  --danger: #FF777F;
  --radius-card: 22px;
  --radius-control: 14px;
  --glass-blur: 22px;
}
```

## 4. Glass surface recipe
Use a reusable `GlassPanel` component:
- `background: rgba(...)`
- `backdrop-filter: blur(20px) saturate(150%)`
- `border: 1px solid rgba(255,255,255,.12)`
- subtle top inset highlight and soft shadow
- provide opaque fallback when `backdrop-filter` is unsupported.
Do not place every element inside a glass card. Preserve contrast and hierarchy.

## 5. Layout
### Desktop
- App canvas fills viewport.
- Left navigation/sidebar: 280–320px.
- Main chat area: flexible.
- Optional details panel: omit in MVP unless needed.
- Header with conversation identity, status and action menu.
- Composer anchored to bottom with attachment icon omitted in MVP, message input, Ghost toggle and send action.

### Mobile
- Conversation list and chat are separate navigable views.
- No fixed-width desktop sidebar.
- Safe-area padding; keyboard must not obscure composer.
- Touch targets at least 44×44 CSS px.

## 6. Required screens
1. **Login:** centered glass panel, product wordmark (text only), email/password, validation.
2. **Register:** display name, email, password, confirmation.
3. **Conversation list:** search, user rows, last-message preview, timestamp, unread dot.
4. **Chat:** top bar, message timeline, date separators, composer.
5. **Ghost locked state:** lock icon, “One-time secret” label, expiry hint, Open button.
6. **Ghost viewing state:** readable content, visible countdown, close/expiry state.
7. **Empty state:** short welcome copy and prompt to start a conversation.
8. **Error/loading states:** skeletons, inline errors, reconnect banner.

## 7. Interaction details
- Normal outgoing bubble: accent-tinted translucent fill; incoming bubble: neutral glass.
- Ghost messages must not reveal plaintext in list previews, browser notifications, or logs.
- Toggle Ghost mode changes composer label and sends a clear mode indicator.
- On Ghost open, show a confirmation step before revealing content.
- When countdown ends, clear displayed secret from component state and show expired state.
- Do not animate the timer in a distracting way.
- Toasts should be short and non-blocking.

## 8. Accessibility
- Maintain WCAG AA contrast for text and controls; blur is decorative, not a reason to lower contrast.
- Keyboard navigation and visible focus ring.
- Correct labels and accessible names.
- Do not convey status by color alone.
- Respect reduced motion.
- Provide solid background fallback for high-contrast/unsupported environments.

## 9. Component inventory
`GlassPanel`, `AppShell`, `AuthCard`, `Sidebar`, `ConversationItem`, `ChatHeader`, `MessageList`, `MessageBubble`, `MessageComposer`, `GhostMessageCard`, `GhostRevealDialog`, `Countdown`, `Toast`, `LoadingSkeleton`, `EmptyState`, `ErrorBanner`.

## 10. Quality bar
Avoid generic template appearance. Use deliberate spacing, consistent radii, aligned baselines, restrained gradients, real empty/loading/error states, and polished mobile behavior. Do not sacrifice readability for glass effects.
