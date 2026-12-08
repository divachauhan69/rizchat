import React, { useState } from "react";
import { LoaderCircle, Lock, LogOut } from "lucide-react";
import toast from "react-hot-toast";
import { api, apiError } from "../lib/api";

export function AppLockOverlay({
  username,
  onUnlocked,
  onLogout,
}: {
  username: string;
  onUnlocked: () => void;
  onLogout: () => Promise<void>;
}) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim()) return;
    setBusy(true);
    try {
      await api.post("/auth/pin/verify", { pin: pin.trim() });
      setPin("");
      onUnlocked();
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-lock-title"
      className="modal-scrim fixed inset-0 z-50 flex items-center justify-center p-space-4"
    >
      <section className="surface-modal rounded-window w-full max-w-[380px] p-space-6 flex flex-col items-center text-center gap-space-4 modal-enter">
        <div className="w-14 h-14 rounded-pill bg-light-primary/15 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary flex items-center justify-center">
          <Lock className="w-6 h-6" aria-hidden="true" />
        </div>
        <div>
          <h2 id="app-lock-title" className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
            CipherChat Locked
          </h2>
          <p className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary mt-1">
            Enter PIN for {username}
          </p>
        </div>

        <form onSubmit={verify} className="w-full flex flex-col gap-space-3">
          <input
            autoFocus
            type="password"
            inputMode="numeric"
            pattern="\d{4,8}"
            maxLength={8}
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="4–8 digit PIN"
            aria-label="App lock PIN"
            className="w-full text-center tracking-[0.35em] px-space-3 py-space-2.5 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/15 dark:border-white/15 text-title-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
          />
          <button
            type="submit"
            disabled={busy || pin.length < 4}
            className="min-h-[42px] w-full rounded-input bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-secondary-md inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {busy && <LoaderCircle className="w-4 h-4 animate-spin" aria-hidden="true" />}
            <span>Unlock</span>
          </button>
        </form>

        <button
          type="button"
          onClick={() => void onLogout()}
          className="text-caption-sm font-medium text-danger inline-flex items-center gap-1 hover:underline"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Sign out instead</span>
        </button>
      </section>
    </div>
  );
}
