---
name: "GlassChat"
description: "3-pane glassmorphism messenger design system supporting Dark and Light modes with Apple HIG clarity, depth, and spring physics."
---

## Overview

GlassChat is a calm, tactile 3-pane glassmorphism messenger designed around Apple Human Interface Guidelines (Clarity, Deference, Depth) and Jakob Nielsen's 10 Usability Heuristics. A vivid organic gradient-mesh wallpaper sits behind a single rounded floating window (`24px` radius), letting frosted translucent panels recede quietly so conversation content remains the hero.

Both **Dark Mode** (deep navy/indigo, magenta-red, purple, and teal mesh with `#1E90FF` accent) and **Light Mode** (airy Beige `#EFF6E0`, Ash Grey `#AEC3B0`, Air Force Blue `#598392`, Dark Teal `#124559`, and Ink Black `#01161E` mesh) share identical layout, spacing, radii, and spring motion.

## Colors

Light mode uses the exact five-color natural teal-and-beige palette, with a darker Air Force Blue (`#3F6676`) for small tertiary text so every text pair clears WCAG AA (`>= 4.5:1`). Dark mode pairs deep translucent navy-indigo surfaces with crisp white-alpha typography and `#1E90FF` accents. Functional status hues (`online`, `danger`, `warning`) are reserved strictly for presence, errors, and warnings, always paired with icons or text labels.

```yaml
colors:
  ink-black: "#01161E"
  dark-teal: "#124559"
  air-force-blue: "#598392"
  air-force-blue-dark: "#3A5E6D"
  ash-grey: "#AEC3B0"
  beige: "#EFF6E0"
  accent-blue: "#1E90FF"
  online: "#30D158"
  danger: "#FF453A"
  warning: "#FF9F0A"
  light:
    primary: "#124559"
    on-primary: "#EFF6E0"
    secondary: "#284B59"
    on-secondary: "#EFF6E0"
    surface: "#EFF6E0"
    on-surface: "#01161E"
    surface-container: "#AEC3B0"
    on-surface-container: "#01161E"
    outline: "#598392"
    text-secondary: "#124559"
    text-tertiary: "#284B59"
  dark:
    primary: "#1E90FF"
    on-primary: "#01161E"
    secondary: "#2B3258"
    on-secondary: "#F2F4F8"
    surface: "#12142B"
    on-surface: "#F2F4F8"
    surface-container: "#1C2042"
    on-surface-container: "#F2F4F8"
    outline: "#4A5178"
    text-secondary: "#C4C9DF"
    text-tertiary: "#A8AECB"
```

## Typography

Poppins provides clean geometric legibility across all three panes, with tabular numerals for timestamps and file sizes. No text token drops below `12px`, and all sizes use `rem`-friendly proportions that survive 200% browser zoom.

```yaml
typography:
  title-lg:
    fontFamily: "Poppins"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "Poppins"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.1px
  body-md:
    fontFamily: "Poppins"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  secondary-md:
    fontFamily: "Poppins"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  caption-sm:
    fontFamily: "Poppins"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0.1px
```

## Layout & Spacing

A strict 4pt spacing grid (`4, 8, 12, 16, 20, 24, 32`) governs all internal padding, gaps, and pane gutters. Desktop (`>= 1200px`) displays 3 panes: Left Sidebar (`260px`), Center Conversation (fluid), and Right Info Panel (`260px`). Tablet (`768px–1199px`) collapses the Info Panel into a slide-over drawer. Mobile (`< 768px`) renders a single-pane view with a bottom tab bar and push navigation.

```yaml
spacing:
  space-1: 4px
  space-2: 8px
  space-3: 12px
  space-4: 16px
  space-5: 20px
  space-6: 24px
  space-8: 32px
```

## Elevation & Depth

Depth is communicated through four distinct layers: (1) animated organic gradient-mesh wallpaper, (2) frosted glass panels (`backdrop-filter: blur(28px) saturate(140%)`) with 1px inner translucent borders and subtle specular top-edge highlights, (3) floating glass conversation header and pinned composer, and (4) popovers, context menus, and slide-over sheets. Under `prefers-reduced-transparency`, panels switch to solid mode surfaces (`#EFF6E0`/`#AEC3B0` in Light, `#12142B` in Dark).

## Shapes

Concentric corner radii (`inner = outer - padding`) keep nested elements harmonious: `24px` for the outer app window, `18px` for message bubbles and media cards, `10px` for inputs, search bars, and rectangular buttons, and `9999px` for avatars, date pills, and circular icon buttons.

```yaml
rounded:
  input: 10px
  bubble: 18px
  window: 24px
  pill: 9999px
```

## Motion & Micro-interaction

Interactions use Apple-style spring curves and interruptible transitions on `transform` and `opacity` only, with a ~300ms color cross-fade on theme switches. Under `prefers-reduced-motion`, all spring motions simplify to instant or gentle opacity fades.

```yaml
motion:
  snappy:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.32, 0.72, 0, 1)
  default:
    duration: 280ms
    delay: 0ms
    timingFunction: cubic-bezier(0.32, 0.72, 0, 1)
  gentle:
    duration: 350ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
  theme-crossfade:
    duration: 300ms
    delay: 0ms
    timingFunction: ease-in-out
```

## Voice & Content Strategy

Copy is warm, concise, and plain-spoken. Timestamps use natural relative labels (`Today`, `Yesterday`, `10:42 AM`). Empty states offer a friendly prompt (`No messages yet. Say hello.`), presence pairs color with explicit text (`Active now`, `Offline`), and destructive actions use clear verb labels with undo support.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Accordion** → `@components/accordion.html` — `accordion-single`, `accordion-group`
- **Avatar** → `@components/avatar.html` — `avatar-image`, `avatar-editable`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
