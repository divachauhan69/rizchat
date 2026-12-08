import type { GifMeta } from "@rizchat/shared";
import { config } from "./config.js";

export type GifSearchResult = {
  configured: boolean;
  provider: "giphy" | "tenor" | null;
  gifs: GifMeta[];
  nextPos: string | null;
  message?: string;
};

const ALLOWED_GIF_HOSTS = [
  /^media\d*\.giphy\.com$/i,
  /^i\.giphy\.com$/i,
  /^media\.tenor\.com$/i,
  /^c\.tenor\.com$/i,
];

export function isAllowedGifUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:") return false;
    return ALLOWED_GIF_HOSTS.some((re) => re.test(u.hostname));
  } catch {
    return false;
  }
}

export function getActiveGifProvider(): "giphy" | "tenor" | null {
  if (config.GIPHY_API_KEY.trim()) return "giphy";
  if (config.TENOR_API_KEY.trim()) return "tenor";
  return null;
}

export async function fetchGifs(options: {
  mode: "trending" | "search";
  query?: string;
  limit?: number;
  pos?: string;
}): Promise<GifSearchResult> {
  const provider = getActiveGifProvider();
  if (!provider) {
    return {
      configured: false,
      provider: null,
      gifs: [],
      nextPos: null,
      message: "GIF provider not configured. Set GIPHY_API_KEY or TENOR_API_KEY on the server.",
    };
  }

  const limit = Math.min(Math.max(options.limit ?? 20, 1), 30);

  if (provider === "giphy") {
    const offset = Math.max(Number(options.pos ?? 0) || 0, 0);
    const params = new URLSearchParams({
      api_key: config.GIPHY_API_KEY.trim(),
      limit: String(limit),
      offset: String(offset),
      rating: "pg-13",
    });
    if (options.mode === "search") {
      params.set("q", (options.query ?? "").trim());
    }
    const endpoint =
      options.mode === "search"
        ? `https://api.giphy.com/v1/gifs/search?${params.toString()}`
        : `https://api.giphy.com/v1/gifs/trending?${params.toString()}`;

    const res = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
    if (res.status === 429) {
      throw Object.assign(new Error("GIF provider rate limit reached. Try again shortly."), { status: 429 });
    }
    if (!res.ok) {
      throw Object.assign(new Error("GIF provider request failed"), { status: 502 });
    }

    const payload = (await res.json()) as any;
    const rows = Array.isArray(payload?.data) ? payload.data : [];
    const gifs: GifMeta[] = rows
      .map((item: any) => {
        const full = item?.images?.fixed_height ?? item?.images?.original;
        const preview = item?.images?.fixed_height_small ?? item?.images?.fixed_width_small ?? full;
        if (!full?.url || !preview?.url) return null;
        return {
          id: String(item.id),
          url: String(full.url),
          previewUrl: String(preview.url),
          title: item.title ? String(item.title) : undefined,
          width: Number(full.width) || undefined,
          height: Number(full.height) || undefined,
          provider: "giphy" as const,
        };
      })
      .filter((x: GifMeta | null): x is GifMeta => Boolean(x));

    const pagination = payload?.pagination;
    const nextOffset = offset + gifs.length;
    const hasMore = pagination ? nextOffset < Number(pagination.total_count ?? 0) : gifs.length === limit;

    return {
      configured: true,
      provider: "giphy",
      gifs,
      nextPos: hasMore ? String(nextOffset) : null,
    };
  }

  // Tenor v2 API
  const params = new URLSearchParams({
    key: config.TENOR_API_KEY.trim(),
    limit: String(limit),
    contentfilter: "medium",
    media_filter: "gif,tinygif",
  });
  if (options.pos) params.set("pos", options.pos);
  if (options.mode === "search") {
    params.set("q", (options.query ?? "").trim());
  }
  const endpoint =
    options.mode === "search"
      ? `https://tenor.googleapis.com/v2/search?${params.toString()}`
      : `https://tenor.googleapis.com/v2/featured?${params.toString()}`;

  const res = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
  if (res.status === 429) {
    throw Object.assign(new Error("GIF provider rate limit reached. Try again shortly."), { status: 429 });
  }
  if (!res.ok) {
    throw Object.assign(new Error("GIF provider request failed"), { status: 502 });
  }

  const payload = (await res.json()) as any;
  const rows = Array.isArray(payload?.results) ? payload.results : [];
  const gifs: GifMeta[] = rows
    .map((item: any) => {
      const full = item?.media_formats?.gif;
      const preview = item?.media_formats?.tinygif ?? full;
      if (!full?.url || !preview?.url) return null;
      return {
        id: String(item.id),
        url: String(full.url),
        previewUrl: String(preview.url),
        title: item.content_description ? String(item.content_description) : undefined,
        width: Array.isArray(full.dims) ? Number(full.dims[0]) : undefined,
        height: Array.isArray(full.dims) ? Number(full.dims[1]) : undefined,
        provider: "tenor" as const,
      };
    })
    .filter((x: GifMeta | null): x is GifMeta => Boolean(x));

  return {
    configured: true,
    provider: "tenor",
    gifs,
    nextPos: payload?.next ? String(payload.next) : null,
  };
}
