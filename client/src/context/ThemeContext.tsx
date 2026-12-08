import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type ThemeChoice = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

type ThemeContextValue = {
  themeChoice: ThemeChoice;
  resolvedTheme: ResolvedTheme;
  setThemeChoice: (choice: ThemeChoice) => void;
  reduceMotion: boolean;
  setReduceMotion: (enabled: boolean) => void;
  notificationsEnabled: boolean;
  setNotificationsEnabled: (enabled: boolean) => Promise<void>;
};

const THEME_STORAGE_KEY = "rizchat-theme";
const REDUCE_MOTION_KEY = "rizchat-reduce-motion";
const NOTIFICATIONS_KEY = "rizchat-notifications";

const ThemeContext = createContext<ThemeContextValue | null>(null);

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined" || !window.matchMedia) return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function readInitialTheme(): ThemeChoice {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "light" || saved === "dark" || saved === "system") return saved;
  } catch {
    // Ignore storage read errors
  }
  return "dark";
}

function readBooleanStorage(key: string, fallback: boolean): boolean {
  try {
    const val = localStorage.getItem(key);
    if (val === "true") return true;
    if (val === "false") return false;
  } catch {
    // Ignore
  }
  return fallback;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeChoice, setThemeChoiceState] = useState<ThemeChoice>(readInitialTheme);
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(getSystemTheme);
  const [reduceMotion, setReduceMotionState] = useState<boolean>(() => readBooleanStorage(REDUCE_MOTION_KEY, false));
  const [notificationsEnabled, setNotificationsState] = useState<boolean>(() => readBooleanStorage(NOTIFICATIONS_KEY, true));

  const resolvedTheme: ResolvedTheme = themeChoice === "system" ? systemTheme : themeChoice;

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event: MediaQueryListEvent) => setSystemTheme(event.matches ? "dark" : "light");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", resolvedTheme);
    root.classList.toggle("dark", resolvedTheme === "dark");
    root.style.colorScheme = resolvedTheme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", resolvedTheme === "dark" ? "#111315" : "#EFF6E0");
  }, [resolvedTheme]);

  useEffect(() => {
    const root = document.documentElement;
    if (reduceMotion) root.setAttribute("data-reduce-motion", "true");
    else root.removeAttribute("data-reduce-motion");
  }, [reduceMotion]);

  const setThemeChoice = useCallback((choice: ThemeChoice) => {
    setThemeChoiceState(choice);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, choice);
    } catch {
      // Ignore
    }
  }, []);

  const setReduceMotion = useCallback((enabled: boolean) => {
    setReduceMotionState(enabled);
    try {
      localStorage.setItem(REDUCE_MOTION_KEY, String(enabled));
    } catch {
      // Ignore
    }
  }, []);

  const setNotificationsEnabled = useCallback(async (enabled: boolean) => {
    if (enabled && typeof window !== "undefined" && "Notification" in window && Notification.permission === "default") {
      try {
        await Notification.requestPermission();
      } catch {
        // Ignore permission request errors in headless environments
      }
    }
    setNotificationsState(enabled);
    try {
      localStorage.setItem(NOTIFICATIONS_KEY, String(enabled));
    } catch {
      // Ignore
    }
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      themeChoice,
      resolvedTheme,
      setThemeChoice,
      reduceMotion,
      setReduceMotion,
      notificationsEnabled,
      setNotificationsEnabled,
    }),
    [themeChoice, resolvedTheme, setThemeChoice, reduceMotion, setReduceMotion, notificationsEnabled, setNotificationsEnabled]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}
