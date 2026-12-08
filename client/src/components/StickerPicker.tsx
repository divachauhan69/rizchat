import { useEffect, useMemo, useRef, useState } from "react";
import { LoaderCircle, Search, X } from "lucide-react";
import type { StickerMeta, StickerPackDto } from "@cipherchat/shared";
import { api, apiError } from "../lib/api";

const RECENT_STICKERS_KEY = "rizchat-recent-stickers";

export function StickerPicker({
  onSelect,
  onClose,
}: {
  onSelect: (sticker: StickerMeta) => void;
  onClose: () => void;
}) {
  const [packs, setPacks] = useState<StickerPackDto[]>([]);
  const [activePackId, setActivePackId] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [recentIds, setRecentIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(RECENT_STICKERS_KEY) ?? "[]");
    } catch {
      return [];
    }
  });
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    searchRef.current?.focus();
    api
      .get("/stickers")
      .then((res) => setPacks(res.data.packs ?? []))
      .catch((err) => setError(apiError(err)))
      .finally(() => setLoading(false));
  }, []);

  const allStickers = useMemo(() => packs.flatMap((p) => p.stickers), [packs]);

  const displayed = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      return allStickers.filter(
        (s) => s.label.toLowerCase().includes(q) || s.packId.toLowerCase().includes(q)
      );
    }
    if (activePackId === "recent") {
      const byId = new Map(allStickers.map((s) => [s.id, s]));
      return recentIds.map((id) => byId.get(id)).filter((x): x is StickerMeta => Boolean(x));
    }
    if (activePackId === "all") return allStickers;
    return packs.find((p) => p.id === activePackId)?.stickers ?? [];
  }, [packs, allStickers, activePackId, query, recentIds]);

  const handleSelect = (sticker: StickerMeta) => {
    const updated = [sticker.id, ...recentIds.filter((id) => id !== sticker.id)].slice(0, 8);
    setRecentIds(updated);
    try {
      localStorage.setItem(RECENT_STICKERS_KEY, JSON.stringify(updated));
    } catch {
      // Ignore
    }
    onSelect(sticker);
  };

  return (
    <div
      role="dialog"
      aria-label="Sticker picker"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
        }
      }}
      className="glass-card rounded-bubble p-space-3 w-[min(340px,calc(100vw-24px))] shadow-2xl modal-enter flex flex-col gap-space-2.5"
    >
      <div className="flex items-center justify-between gap-space-2">
        <label className="relative flex-1 flex items-center">
          <Search
            className="w-3.5 h-3.5 text-light-text-tertiary dark:text-dark-text-tertiary absolute left-2.5 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search stickers…"
            aria-label="Search stickers"
            className="w-full pl-8 pr-space-2 py-space-1.5 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/10 dark:border-white/15 text-caption-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
          />
        </label>
        <button
          type="button"
          aria-label="Close sticker picker"
          onClick={onClose}
          className="w-7 h-7 rounded-pill inline-flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Pack filter */}
      {!query.trim() && (
        <div className="flex items-center gap-1 overflow-x-auto glass-scroll pb-0.5">
          {[
            { id: "all", name: "All" },
            ...(recentIds.length ? [{ id: "recent", name: "Recent" }] : []),
            ...packs.map((p) => ({ id: p.id, name: p.name })),
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActivePackId(tab.id)}
              className={`px-space-2 py-1 rounded-input text-[11px] font-medium shrink-0 transition-colors duration-snappy ${
                activePackId === tab.id
                  ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                  : "text-light-text-secondary dark:text-dark-text-secondary hover:bg-black/5 dark:hover:bg-white/10"
              }`}
            >
              {tab.name}
            </button>
          ))}
        </div>
      )}

      <div className="max-h-52 overflow-y-auto glass-scroll">
        {loading ? (
          <div className="py-space-6 flex items-center justify-center gap-space-2 text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
            <LoaderCircle className="w-4 h-4 animate-spin" aria-hidden="true" />
            <span>Loading stickers…</span>
          </div>
        ) : error ? (
          <p className="py-space-4 text-center text-caption-sm text-danger">{error}</p>
        ) : displayed.length > 0 ? (
          <div className="grid grid-cols-4 gap-2 p-0.5">
            {displayed.map((sticker) => (
              <button
                key={sticker.id}
                type="button"
                aria-label={`Send sticker ${sticker.label}`}
                title={sticker.label}
                onClick={() => handleSelect(sticker)}
                className="p-1.5 rounded-input hover:bg-black/5 dark:hover:bg-white/10 flex flex-col items-center gap-1 transition-transform duration-snappy active:scale-90"
              >
                <img src={sticker.url} alt={sticker.label} className="w-14 h-14 object-contain" />
              </button>
            ))}
          </div>
        ) : (
          <p className="py-space-6 text-center text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
            No stickers found
          </p>
        )}
      </div>
    </div>
  );
}
