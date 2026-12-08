import React, { useEffect, useMemo, useRef, useState } from "react";
import { Clock, Search, X } from "lucide-react";

type EmojiEntry = {
  char: string;
  name: string;
  category: "smileys" | "gestures" | "hearts" | "objects";
  skinSupport?: boolean;
};

const EMOJI_CATALOG: EmojiEntry[] = [
  // Smileys
  { char: "😀", name: "grinning happy smile", category: "smileys" },
  { char: "😂", name: "joy laugh tears", category: "smileys" },
  { char: "🙂", name: "slightly smiling", category: "smileys" },
  { char: "😉", name: "wink", category: "smileys" },
  { char: "😍", name: "heart eyes love", category: "smileys" },
  { char: "🥳", name: "party celebrate", category: "smileys" },
  { char: "🤔", name: "thinking hmm", category: "smileys" },
  { char: "😎", name: "cool sunglasses", category: "smileys" },
  { char: "😭", name: "cry sobbing sad", category: "smileys" },
  { char: "😮", name: "wow surprised", category: "smileys" },
  { char: "😴", name: "sleep tired", category: "smileys" },
  { char: "🤯", name: "mind blown", category: "smileys" },
  // Gestures (skin-tone supported)
  { char: "👍", name: "thumbs up ok like", category: "gestures", skinSupport: true },
  { char: "👎", name: "thumbs down dislike", category: "gestures", skinSupport: true },
  { char: "👋", name: "wave hello bye", category: "gestures", skinSupport: true },
  { char: "👏", name: "clap applause", category: "gestures", skinSupport: true },
  { char: "🙏", name: "pray please thanks", category: "gestures", skinSupport: true },
  { char: "🙌", name: "celebrate hands", category: "gestures", skinSupport: true },
  { char: "🤝", name: "handshake deal", category: "gestures" },
  { char: "✌️", name: "peace victory", category: "gestures", skinSupport: true },
  { char: "👌", name: "ok perfect", category: "gestures", skinSupport: true },
  { char: "💪", name: "muscle strong", category: "gestures", skinSupport: true },
  // Hearts & Symbols
  { char: "❤️", name: "red heart love", category: "hearts" },
  { char: "💙", name: "blue heart", category: "hearts" },
  { char: "💜", name: "purple heart", category: "hearts" },
  { char: "✨", name: "sparkles magic shine", category: "hearts" },
  { char: "🔥", name: "fire hot lit", category: "hearts" },
  { char: "🎉", name: "confetti party", category: "hearts" },
  { char: "💯", name: "hundred perfect", category: "hearts" },
  { char: "✅", name: "check done", category: "hearts" },
  // Objects & Fun
  { char: "🚀", name: "rocket launch ship", category: "objects" },
  { char: "☕", name: "coffee tea break", category: "objects" },
  { char: "🎵", name: "music note", category: "objects" },
  { char: "📷", name: "camera photo", category: "objects" },
  { char: "📁", name: "file folder", category: "objects" },
  { char: "🔒", name: "lock private ghost", category: "objects" },
  { char: "👻", name: "ghost mode", category: "objects" },
  { char: "🌙", name: "moon night", category: "objects" },
];

const SKIN_TONES = [
  { id: "", label: "Default", swatch: "🖐" },
  { id: "\u{1F3FB}", label: "Light", swatch: "🖐🏻" },
  { id: "\u{1F3FC}", label: "Medium-Light", swatch: "🖐🏼" },
  { id: "\u{1F3FD}", label: "Medium", swatch: "🖐🏽" },
  { id: "\u{1F3FE}", label: "Medium-Dark", swatch: "🖐🏾" },
  { id: "\u{1F3FF}", label: "Dark", swatch: "🖐🏿" },
];

const RECENT_KEY = "rizchat-recent-emojis";
const FREQ_KEY = "rizchat-freq-emojis";
const SKIN_KEY = "rizchat-skin-tone";

function applySkinTone(char: string, tone: string, skinSupport?: boolean): string {
  if (!tone || !skinSupport) return char;
  const clean = char.replace(/\uFE0F$/, "");
  return `${clean}${tone}`;
}

export function EmojiPicker({
  onSelect,
  onClose,
}: {
  onSelect: (emoji: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"recent" | "smileys" | "gestures" | "hearts" | "objects">("smileys");
  const [skinTone, setSkinTone] = useState<string>(() => {
    try {
      return localStorage.getItem(SKIN_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    } catch {
      return [];
    }
  });
  const [freqMap, setFreqMap] = useState<Record<string, number>>(() => {
    try {
      return JSON.parse(localStorage.getItem(FREQ_KEY) ?? "{}");
    } catch {
      return {};
    }
  });
  const [focusIdx, setFocusIdx] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  const frequent = useMemo(
    () =>
      Object.entries(freqMap)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([char]) => char),
    [freqMap]
  );

  const displayed = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      return EMOJI_CATALOG.filter((e) => e.name.includes(q)).map((e) =>
        applySkinTone(e.char, skinTone, e.skinSupport)
      );
    }
    if (category === "recent") {
      const merged = Array.from(new Set([...recent, ...frequent]));
      return merged.length
        ? merged
        : EMOJI_CATALOG.slice(0, 8).map((e) => applySkinTone(e.char, skinTone, e.skinSupport));
    }
    return EMOJI_CATALOG.filter((e) => e.category === category).map((e) =>
      applySkinTone(e.char, skinTone, e.skinSupport)
    );
  }, [query, category, skinTone, recent, frequent]);

  useEffect(() => {
    setFocusIdx(0);
  }, [query, category]);

  const handlePick = (emoji: string) => {
    const nextRecent = [emoji, ...recent.filter((e) => e !== emoji)].slice(0, 16);
    const nextFreq = { ...freqMap, [emoji]: (freqMap[emoji] ?? 0) + 1 };
    setRecent(nextRecent);
    setFreqMap(nextFreq);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(nextRecent));
      localStorage.setItem(FREQ_KEY, JSON.stringify(nextFreq));
    } catch {
      // Ignore storage error
    }
    onSelect(emoji);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (!displayed.length) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setFocusIdx((i) => (i + 1) % displayed.length);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setFocusIdx((i) => (i - 1 + displayed.length) % displayed.length);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setFocusIdx((i) => Math.min(displayed.length - 1, i + 6));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setFocusIdx((i) => Math.max(0, i - 6));
    } else if (e.key === "Enter" && document.activeElement !== searchRef.current) {
      e.preventDefault();
      handlePick(displayed[focusIdx]);
    } else if (e.key === "Enter" && document.activeElement === searchRef.current && query.trim()) {
      e.preventDefault();
      handlePick(displayed[0]);
    }
  };

  const tabs: Array<{ id: typeof category; label: string }> = [
    { id: "recent", label: "Recent" },
    { id: "smileys", label: "Faces" },
    { id: "gestures", label: "Hands" },
    { id: "hearts", label: "Love" },
    { id: "objects", label: "Fun" },
  ];

  return (
    <div
      role="dialog"
      aria-label="Emoji picker"
      onKeyDown={handleKeyDown}
      className="glass-card rounded-bubble p-space-3 w-[min(330px,calc(100vw-24px))] shadow-2xl modal-enter flex flex-col gap-space-2.5"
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
            placeholder="Search emojis…"
            aria-label="Search emojis"
            className="w-full pl-8 pr-space-2 py-space-1.5 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/10 dark:border-white/15 text-caption-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
          />
        </label>
        <button
          type="button"
          aria-label="Close emoji picker"
          onClick={onClose}
          className="w-7 h-7 rounded-pill inline-flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Category tabs */}
      {!query.trim() && (
        <div className="flex items-center gap-1 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`px-space-2 py-1 rounded-input text-[11px] font-medium transition-colors duration-snappy inline-flex items-center gap-1 shrink-0 ${
                category === tab.id
                  ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                  : "text-light-text-secondary dark:text-dark-text-secondary hover:bg-black/5 dark:hover:bg-white/10"
              }`}
            >
              {tab.id === "recent" && <Clock className="w-3 h-3" aria-hidden="true" />}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Emoji grid */}
      <div
        role="grid"
        aria-label="Emoji grid"
        className="grid grid-cols-6 gap-1 max-h-44 overflow-y-auto glass-scroll p-0.5"
      >
        {displayed.length > 0 ? (
          displayed.map((emoji, idx) => (
            <button
              key={`${emoji}-${idx}`}
              type="button"
              role="gridcell"
              onClick={() => handlePick(emoji)}
              className={`h-9 rounded-input flex items-center justify-center text-xl transition-transform duration-snappy active:scale-90 ${
                idx === focusIdx
                  ? "ring-2 ring-light-primary dark:ring-dark-primary bg-black/5 dark:bg-white/10"
                  : "hover:bg-black/5 dark:hover:bg-white/10"
              }`}
            >
              {emoji}
            </button>
          ))
        ) : (
          <p className="col-span-6 py-space-4 text-center text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
            No matching emojis
          </p>
        )}
      </div>

      {/* Skin tone selector */}
      <div className="pt-space-1 border-t border-ink-black/10 dark:border-white/10 flex items-center justify-between gap-space-2">
        <span className="text-[11px] text-light-text-tertiary dark:text-dark-text-tertiary">
          Skin tone
        </span>
        <div className="flex items-center gap-1">
          {SKIN_TONES.map((tone) => (
            <button
              key={tone.label}
              type="button"
              aria-label={`Skin tone ${tone.label}`}
              aria-pressed={skinTone === tone.id}
              onClick={() => {
                setSkinTone(tone.id);
                try {
                  localStorage.setItem(SKIN_KEY, tone.id);
                } catch {
                  // Ignore
                }
              }}
              className={`w-6 h-6 rounded-pill flex items-center justify-center text-sm ${
                skinTone === tone.id
                  ? "bg-light-primary/20 dark:bg-dark-primary/30 ring-1 ring-light-primary dark:ring-dark-primary"
                  : "hover:bg-black/5 dark:hover:bg-white/10"
              }`}
            >
              {tone.swatch}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
