# GIF, Sticker & Emoji Integration

## 1. Emoji Picker (`client/src/components/EmojiPicker.tsx`)

- Categorized catalog (`Recent`, `Faces`, `Hands`, `Love`, `Fun`), live search, skin-tone modifier selector (persisted in `localStorage`), and recently/frequently used tracking.
- Inserts emojis at the exact `<textarea>` `selectionStart`/`selectionEnd` cursor position and restores focus without accidentally submitting the message.

## 2. GIF Provider Proxy (`server/src/gifs.ts`, `client/src/components/GifPicker.tsx`)

- Backend endpoints (authenticated):
  - `GET /api/gifs/trending?limit=20&pos=`
  - `GET /api/gifs/search?q=...&limit=20&pos=`
- Supports **GIPHY v1** (`GIPHY_API_KEY`) and **Tenor v2** (`TENOR_API_KEY`) via server-side `fetch()` proxy so API keys never reach client code.
- Handles upstream rate limits (`429`) and provider errors (`502`).
- When neither `GIPHY_API_KEY` nor `TENOR_API_KEY` is configured in `.env`, the API returns `{ configured: false, provider: null, gifs: [], nextPos: null }` and the UI displays a clear setup message instead of fake results.
- Outbound GIF messages (`kind: "gif"`) validate that `gif.url` and `gif.previewUrl` use `https://` on approved GIPHY/Tenor CDN hostnames (`media*.giphy.com`, `i.giphy.com`, `media.tenor.com`, `c.tenor.com`).

## 3. Sticker Packs (`server/src/stickers.ts`, `client/src/components/StickerPicker.tsx`)

- Includes 3 original CipherChat SVG sticker packs (`12` stickers total) stored in `client/public/stickers/`:
  - `cipher-mascot` (*Cipher Mascot*)
  - `glass-reactions` (*Glass Reactions*)
  - `cozy-vibes` (*Cozy Vibes*)
- Features pack tabs, search filtering, and recently used stickers in `localStorage`.
- Backend validates `stickerId` against the server sticker registry (`findStickerById`) before creating `kind: "sticker"` messages.
- Stickers render cleanly without oversized text-bubble wrappers in both Light and Dark themes.
