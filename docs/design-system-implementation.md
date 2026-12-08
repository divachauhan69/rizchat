# RizChat Design System Implementation

## 1. Token Sources

Design tokens were extracted directly from `stitch_glassmorphism_messenger_redesign/glasschat_design_system.md` and the Tailwind/CSS definitions in the three Stitch HTML prototypes.

## 2. Tailwind Configuration (`client/tailwind.config.js`)

Configured `darkMode: "class"` and extended theme scales with exact Stitch tokens:

- **Palette**: `ink-black` (`#01161E`), `dark-teal` (`#124559`), `air-force-blue` (`#598392`), `air-force-blue-dark` (`#3A5E6D`), `ash-grey` (`#AEC3B0`), `beige` (`#EFF6E0`), `accent-blue` (`#1E90FF`), `online` (`#30D158`), `danger` (`#FF453A`), `warning` (`#FF9F0A`).
- **Light Mode Semantic Tokens**: `light-primary` (`#124559`), `light-on-primary` (`#EFF6E0`), `light-secondary` (`#284B59`), `light-surface` (`#EFF6E0`), `light-on-surface` (`#01161E`), `light-surface-container` (`#AEC3B0`), `light-text-secondary` (`#124559`), `light-text-tertiary` (`#284B59`).
- **Dark Mode Semantic Tokens**: `dark-primary` (`#1E90FF`), `dark-on-primary` (`#01161E`), `dark-secondary` (`#2B3258`), `dark-surface` (`#12142B`), `dark-on-surface` (`#F2F4F8`), `dark-surface-container` (`#1C2042`), `dark-text-secondary` (`#C4C9DF`), `dark-text-tertiary` (`#A8AECB`).
- **Spacing (4pt grid)**: `space-1` (`4px`) through `space-8` (`32px`).
- **Radii**: `input` (`10px`), `bubble` (`18px`), `window` (`24px`), `pill` (`9999px`).
- **Typography (`Poppins` + `DM Mono`)**: `title-lg` (`22px/28px`), `title-md` (`20px/26px`), `body-md` (`15px/22px`), `secondary-md` (`13px/18px`), `caption-sm` (`12px/16px`).
- **Motion Curves**: `snappy` (`180ms cubic-bezier(0.32, 0.72, 0, 1)`), `default` (`280ms cubic-bezier(0.32, 0.72, 0, 1)`), `gentle` (`350ms cubic-bezier(0.22, 1, 0.36, 1)`), `theme-crossfade` (`300ms ease-in-out`).

## 3. CSS Custom Properties & Glassmorphism (`client/src/design-tokens.css` & `client/src/styles.css`)

Centralized theme variables under `:root[data-theme="dark"]` and `:root[data-theme="light"]`:

- `--gc-bg-mesh`: Organic multi-radial gradient mesh wallpaper for Dark and Light themes.
- `--glass-window`, `--glass-sidebar`, `--glass-conversation`, `--glass-info`, `--glass-card`, `--surface-modal`, `--surface-card`, `--scrim`: Layered translucent glass surfaces with `backdrop-filter: blur(...) saturate(...)`, 1px translucent borders (`--glass-border`), and specular inner highlights (`--glass-highlight`).
- `--bubble-received`, `--bubble-sent`, `--row-selected`, `--avatar-ring`, `--ghost-surface`, `--ghost-border`: Theme-aware conversation and Ghost Mode tokens.
- Accessibility media queries:
  - `@media (prefers-contrast: more)` strengthens glass borders.
  - `@media (prefers-reduced-transparency: reduce)` replaces translucent glass layers with solid accessible surfaces and disables `backdrop-filter`.
  - `@media (prefers-reduced-motion: reduce)` and `:root[data-reduce-motion="true"]` simplify spring transitions to instant fades.

## 4. Centralized Theme Management (`client/src/context/ThemeContext.tsx`)

- Inline pre-paint script in `client/index.html` reads `localStorage.getItem("glasschat-theme")` and `glasschat-reduce-motion` before React mounts to eliminate theme flash (FOUC).
- `ThemeProvider` manages `themeChoice` (`"system" | "light" | "dark"`), `resolvedTheme` (`"light" | "dark"`), `reduceMotion`, and `notificationsEnabled`.
- Syncs `data-theme`, `.dark` class, `document.documentElement.style.colorScheme`, and `<meta name="theme-color">` across the entire application, including `ThemedToaster`.
