import { useEffect, useRef, useState } from "react";
import { AlertCircle, LoaderCircle, Search, Sparkles, X } from "lucide-react";
import type { GifMeta } from "@rizchat/shared";
import { api, apiError } from "../lib/api";

const RECENT_GIFS_KEY = "rizchat-recent-gifs";

export function GifPicker({
  onSelect,
  onClose,
}: {
  onSelect: (gif: GifMeta) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [gifs, setGifs] = useState<GifMeta[]>([]);
  const [nextPos, setNextPos] = useState<string | null>(null);
  const [configured, setConfigured] = useState(true);
  const [configMsg, setConfigMsg] = useState("");
  const [provider, setProvider] = useState<"giphy" | "tenor" | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [recentGifs, setRecentGifs] = useState<GifMeta[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(RECENT_GIFS_KEY) ?? "[]");
    } catch {
      return [];
    }
  });

  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  const loadPage = async (searchTerm: string, pos?: string, append = false) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError("");
    try {
      const endpoint = searchTerm.trim() ? "/gifs/search" : "/gifs/trending";
      const res = await api.get(endpoint, {
        params: {
          ...(searchTerm.trim() ? { q: searchTerm.trim() } : {}),
          limit: 16,
          ...(pos ? { pos } : {}),
        },
      });
      setConfigured(Boolean(res.data.configured));
      setProvider(res.data.provider ?? null);
      setConfigMsg(res.data.message ?? "");
      setNextPos(res.data.nextPos ?? null);
      setGifs((prev) => (append ? [...prev, ...(res.data.gifs ?? [])] : res.data.gifs ?? []));
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadPage(query);
    }, query.trim() ? 300 : 0);
    return () => clearTimeout(timer);
  }, [query]);

  const handleSelect = (gif: GifMeta) => {
    const updated = [gif, ...recentGifs.filter((g) => g.id !== gif.id)].slice(0, 8);
    setRecentGifs(updated);
    try {
      localStorage.setItem(RECENT_GIFS_KEY, JSON.stringify(updated));
    } catch {
      // Ignore
    }
    onSelect(gif);
  };

  return (
    <div
      role="dialog"
      aria-label="GIF picker"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
        }
      }}
      className="glass-card rounded-bubble p-space-3 w-[min(360px,calc(100vw-24px))] shadow-2xl modal-enter flex flex-col gap-space-2.5"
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
            placeholder="Search GIFs…"
            aria-label="Search GIFs"
            className="w-full pl-8 pr-space-2 py-space-1.5 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/10 dark:border-white/15 text-caption-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
          />
        </label>
        <button
          type="button"
          aria-label="Close GIF picker"
          onClick={onClose}
          className="w-7 h-7 rounded-pill inline-flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {recentGifs.length > 0 && !query.trim() && configured && (
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-light-text-tertiary dark:text-dark-text-tertiary">
            Recently used
          </span>
          <div className="flex gap-1.5 overflow-x-auto glass-scroll pb-1">
            {recentGifs.map((g) => (
              <button
                key={`recent-${g.id}`}
                type="button"
                onClick={() => handleSelect(g)}
                className="w-16 h-12 rounded-input overflow-hidden shrink-0 border border-ink-black/10 dark:border-white/15 hover:opacity-90"
              >
                <img src={g.previewUrl} alt={g.title ?? "GIF"} className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="max-h-56 overflow-y-auto glass-scroll">
        {loading ? (
          <div className="py-space-8 flex flex-col items-center justify-center gap-space-2 text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
            <LoaderCircle className="w-5 h-5 animate-spin text-light-primary dark:text-dark-primary" aria-hidden="true" />
            <span>Loading GIFs…</span>
          </div>
        ) : !configured ? (
          <div className="surface-card rounded-input p-space-4 text-center flex flex-col items-center gap-space-2">
            <Sparkles className="w-5 h-5 text-light-primary dark:text-dark-primary" aria-hidden="true" />
            <p className="text-secondary-md font-semibold text-light-on-surface dark:text-dark-on-surface">
              GIF Provider Not Configured
            </p>
            <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
              {configMsg || "Set GIPHY_API_KEY or TENOR_API_KEY in the server .env to enable live GIF search."}
            </p>
          </div>
        ) : error ? (
          <div className="surface-card rounded-input p-space-4 text-center flex flex-col items-center gap-space-2">
            <AlertCircle className="w-5 h-5 text-danger" aria-hidden="true" />
            <p className="text-caption-sm text-danger">{error}</p>
            <button
              type="button"
              onClick={() => void loadPage(query)}
              className="px-space-3 py-1 rounded-input bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-caption-sm font-semibold"
            >
              Retry
            </button>
          </div>
        ) : gifs.length > 0 ? (
          <div className="flex flex-col gap-space-2">
            <div className="grid grid-cols-2 gap-1.5">
              {gifs.map((gif) => (
                <button
                  key={gif.id}
                  type="button"
                  onClick={() => handleSelect(gif)}
                  className="relative h-24 rounded-input overflow-hidden bg-black/10 dark:bg-white/5 border border-ink-black/10 dark:border-white/10 hover:ring-2 hover:ring-light-primary dark:hover:ring-dark-primary"
                >
                  <img
                    src={gif.previewUrl}
                    alt={gif.title ?? "GIF preview"}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
            {nextPos && (
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void loadPage(query, nextPos, true)}
                className="w-full py-1.5 rounded-input bg-black/5 dark:bg-white/10 text-caption-sm font-medium hover:bg-black/10 dark:hover:bg-white/15"
              >
                {loadingMore ? "Loading…" : "Load more GIFs"}
              </button>
            )}
          </div>
        ) : (
          <p className="py-space-6 text-center text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
            No GIFs found for “{query}”
          </p>
        )}
      </div>

      {provider && (
        <p className="text-[11px] text-right text-light-text-tertiary dark:text-dark-text-tertiary">
          Powered by {provider === "giphy" ? "GIPHY" : "Tenor"}
        </p>
      )}
    </div>
  );
}
