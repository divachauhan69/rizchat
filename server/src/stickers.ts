import type { StickerMeta, StickerPackDto } from "@rizchat/shared";

export const STICKER_PACKS: StickerPackDto[] = [
  {
    id: "cipher-mascot",
    name: "Cipher Mascot",
    category: "Mascot",
    stickers: [
      { id: "mascot-wave", packId: "cipher-mascot", label: "Hello wave", url: "/stickers/mascot-wave.svg" },
      { id: "mascot-sparkles", packId: "cipher-mascot", label: "Sparkles", url: "/stickers/mascot-sparkles.svg" },
      { id: "mascot-thumbsup", packId: "cipher-mascot", label: "Thumbs up", url: "/stickers/mascot-thumbsup.svg" },
      { id: "mascot-love", packId: "cipher-mascot", label: "Heart eyes", url: "/stickers/mascot-love.svg" },
    ],
  },
  {
    id: "glass-reactions",
    name: "Glass Reactions",
    category: "Reactions",
    stickers: [
      { id: "react-yes", packId: "glass-reactions", label: "YES!", url: "/stickers/react-yes.svg" },
      { id: "react-onit", packId: "glass-reactions", label: "On it!", url: "/stickers/react-onit.svg" },
      { id: "react-gg", packId: "glass-reactions", label: "GG", url: "/stickers/react-gg.svg" },
      { id: "react-party", packId: "glass-reactions", label: "Celebrate", url: "/stickers/react-party.svg" },
    ],
  },
  {
    id: "cozy-vibes",
    name: "Cozy Vibes",
    category: "Moods",
    stickers: [
      { id: "vibe-coffee", packId: "cozy-vibes", label: "Coffee break", url: "/stickers/vibe-coffee.svg" },
      { id: "vibe-moon", packId: "cozy-vibes", label: "Good night", url: "/stickers/vibe-moon.svg" },
      { id: "vibe-rocket", packId: "cozy-vibes", label: "Shipped!", url: "/stickers/vibe-rocket.svg" },
      { id: "vibe-fire", packId: "cozy-vibes", label: "Fire!", url: "/stickers/vibe-fire.svg" },
    ],
  },
];

const STICKER_INDEX = new Map<string, StickerMeta>();
for (const pack of STICKER_PACKS) {
  for (const sticker of pack.stickers) {
    STICKER_INDEX.set(sticker.id, sticker);
  }
}

export function findStickerById(id: string): StickerMeta | undefined {
  return STICKER_INDEX.get(id);
}
