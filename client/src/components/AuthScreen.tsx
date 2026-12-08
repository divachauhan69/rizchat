import React, { useState } from "react";
import { ArrowLeft, ArrowUpRight, KeyRound, LoaderCircle, MessageCircle, Moon, Shield, Sun } from "lucide-react";
import toast from "react-hot-toast";
import type { PublicUser } from "@cipherchat/shared";
import { api, apiError } from "../lib/api";
import { useTheme } from "../context/ThemeContext";

type AuthView = "login" | "register" | "forgot" | "reset" | "twofactor";

export function AuthScreen({ onAuthenticated }: { onAuthenticated: (user: PublicUser) => void }) {
  const [view, setView] = useState<AuthView>("login");
  const [form, setForm] = useState({ username: "", email: "", password: "" });
  const [resetForm, setResetForm] = useState({ token: "", newPassword: "" });
  const [twoFactorTempToken, setTwoFactorTempToken] = useState("");
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [busy, setBusy] = useState(false);
  const { resolvedTheme, setThemeChoice } = useTheme();

  const register = view === "register";

  const submitAuth = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await api.post(register ? "/auth/register" : "/auth/login", form);
      if (response.data.requiresTwoFactor && response.data.tempToken) {
        setTwoFactorTempToken(response.data.tempToken);
        setView("twofactor");
        toast("Enter your 2FA code to complete sign in");
        return;
      }
      onAuthenticated(response.data.user);
      toast.success(register ? "Welcome to RizChat" : "Welcome back");
    } catch (error) {
      toast.error(apiError(error));
    } finally {
      setBusy(false);
    }
  };

  const submitTwoFactor = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await api.post("/auth/2fa/login", {
        tempToken: twoFactorTempToken,
        code: twoFactorCode.trim(),
      });
      onAuthenticated(response.data.user);
      toast.success("Welcome back");
    } catch (error) {
      toast.error(apiError(error));
    } finally {
      setBusy(false);
    }
  };

  const submitForgot = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const res = await api.post("/auth/forgot-password", { email: form.email });
      toast.success(res.data.message);
      if (res.data.devResetToken) {
        setResetForm((r) => ({ ...r, token: res.data.devResetToken }));
      }
      setView("reset");
    } catch (error) {
      toast.error(apiError(error));
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.post("/auth/reset-password", resetForm);
      toast.success("Password updated. Please sign in.");
      setResetForm({ token: "", newPassword: "" });
      setView("login");
    } catch (error) {
      toast.error(apiError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-[100dvh] w-full flex flex-col items-center justify-center bg-light-surface dark:bg-dark-surface p-space-4 sm:p-space-6">
      <div className="fixed top-space-4 right-space-4 z-20">
        <button
          type="button"
          onClick={() => setThemeChoice(resolvedTheme === "dark" ? "light" : "dark")}
          aria-label={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} mode`}
          className="glass-card px-space-3 py-space-2 rounded-input flex items-center gap-space-2 text-caption-sm font-medium text-light-on-surface dark:text-dark-on-surface hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
        >
          {resolvedTheme === "dark" ? (
            <Sun className="w-4 h-4 text-warning" aria-hidden="true" />
          ) : (
            <Moon className="w-4 h-4 text-light-primary" aria-hidden="true" />
          )}
          <span>{resolvedTheme === "dark" ? "Light mode" : "Dark mode"}</span>
        </button>
      </div>

      <section className="auth-panel glass-window rounded-window w-full max-w-[420px] p-space-6 sm:p-space-8">
        <div className="flex items-center gap-space-3">
          <div className="w-10 h-10 rounded-input border border-light-primary/20 dark:border-white/15 text-light-primary dark:text-dark-primary flex items-center justify-center">
            {view === "twofactor" || view === "forgot" || view === "reset" ? (
              <KeyRound className="w-5 h-5" aria-hidden="true" />
            ) : (
              <MessageCircle className="w-5 h-5" aria-hidden="true" />
            )}
          </div>
          <div>
            <p className="text-body-md font-semibold text-light-on-surface dark:text-dark-on-surface">RizChat</p>
            <p className="text-caption-sm text-light-text-secondary dark:text-dark-text-secondary">Private messaging</p>
          </div>
        </div>

        {view === "twofactor" ? (
          <>
            <h1 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface mt-space-6">
              Two-Factor Verification
            </h1>
            <p className="text-secondary-md text-light-text-secondary dark:text-dark-text-secondary mt-space-2">
              Enter the 6-digit code from your authenticator app or a recovery code.
            </p>
            <form onSubmit={submitTwoFactor} className="mt-space-6 flex flex-col gap-space-4">
              <label className="flex flex-col gap-space-1.5 text-secondary-md font-medium text-light-text-secondary dark:text-dark-text-secondary">
                <span>Authentication code</span>
                <input
                  autoFocus
                  required
                  value={twoFactorCode}
                  onChange={(e) => setTwoFactorCode(e.target.value)}
                  placeholder="123456 or XXXX-XXXX"
                  className="w-full px-space-3 py-space-2.5 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/15 dark:border-white/15 text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] w-full px-space-4 py-space-3 rounded-input bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-body-md flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {busy && <LoaderCircle className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>Verify &amp; Sign In</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTwoFactorCode("");
                  setView("login");
                }}
                className="text-secondary-md font-medium text-light-primary dark:text-dark-primary inline-flex items-center justify-center gap-1"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Back to sign in</span>
              </button>
            </form>
          </>
        ) : view === "forgot" ? (
          <>
            <h1 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface mt-space-6">
              Reset your password
            </h1>
            <p className="text-secondary-md text-light-text-secondary dark:text-dark-text-secondary mt-space-2">
              Enter your account email to generate an expiring password reset token.
            </p>
            <form onSubmit={submitForgot} className="mt-space-6 flex flex-col gap-space-4">
              <label className="flex flex-col gap-space-1.5 text-secondary-md font-medium text-light-text-secondary dark:text-dark-text-secondary">
                <span>Email</span>
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="you@example.com"
                  className="w-full px-space-3 py-space-2.5 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/15 dark:border-white/15 text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] w-full px-space-4 py-space-3 rounded-input bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-body-md"
              >
                {busy ? "Generating…" : "Request reset token"}
              </button>
              <button
                type="button"
                onClick={() => setView("login")}
                className="text-secondary-md font-medium text-light-primary dark:text-dark-primary hover:underline"
              >
                Back to sign in
              </button>
            </form>
          </>
        ) : view === "reset" ? (
          <>
            <h1 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface mt-space-6">
              Set new password
            </h1>
            <p className="text-secondary-md text-light-text-secondary dark:text-dark-text-secondary mt-space-2">
              Paste your reset token and choose a new password.
            </p>
            <form onSubmit={submitReset} className="mt-space-6 flex flex-col gap-space-4">
              <label className="flex flex-col gap-space-1.5 text-secondary-md font-medium text-light-text-secondary dark:text-dark-text-secondary">
                <span>Reset token</span>
                <input
                  required
                  value={resetForm.token}
                  onChange={(e) => setResetForm({ ...resetForm, token: e.target.value })}
                  placeholder="Reset token"
                  className="w-full px-space-3 py-space-2.5 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/15 dark:border-white/15 text-secondary-md font-mono text-light-on-surface dark:text-dark-on-surface"
                />
              </label>
              <label className="flex flex-col gap-space-1.5 text-secondary-md font-medium text-light-text-secondary dark:text-dark-text-secondary">
                <span>New password</span>
                <input
                  required
                  minLength={8}
                  type="password"
                  value={resetForm.newPassword}
                  onChange={(e) => setResetForm({ ...resetForm, newPassword: e.target.value })}
                  placeholder="8+ characters"
                  className="w-full px-space-3 py-space-2.5 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/15 dark:border-white/15 text-body-md text-light-on-surface dark:text-dark-on-surface"
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] w-full px-space-4 py-space-3 rounded-input bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-body-md"
              >
                {busy ? "Resetting…" : "Update password"}
              </button>
              <button
                type="button"
                onClick={() => setView("login")}
                className="text-secondary-md font-medium text-light-primary dark:text-dark-primary hover:underline"
              >
                Back to sign in
              </button>
            </form>
          </>
        ) : (
          <>
            <h1 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface mt-space-6">
              {register ? "Create your account" : "Sign in"}
            </h1>

            <p className="text-secondary-md text-light-text-secondary dark:text-dark-text-secondary mt-space-2">
              {register ? "Enter your details to get started." : "Use your account to continue to your messages."}
            </p>

            <form
              onSubmit={submitAuth}
              aria-label={register ? "Create account" : "Sign in"}
              className="mt-space-6 flex flex-col gap-space-4"
            >
              {register && (
                <label className="flex flex-col gap-space-1.5 text-secondary-md font-medium text-light-text-secondary dark:text-dark-text-secondary">
                  <span>Username</span>
                  <input
                    className="w-full px-space-3 py-space-2.5 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/15 dark:border-white/15 text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-text-tertiary dark:placeholder:text-dark-text-tertiary focus:outline-none focus:border-light-primary dark:focus:border-dark-primary focus:ring-2 focus:ring-light-primary/30 dark:focus:ring-dark-primary/40"
                    required
                    minLength={2}
                    maxLength={32}
                    value={form.username}
                    onChange={(e) => setForm({ ...form, username: e.target.value })}
                    placeholder="your name"
                    autoComplete="username"
                  />
                </label>
              )}

              <label className="flex flex-col gap-space-1.5 text-secondary-md font-medium text-light-text-secondary dark:text-dark-text-secondary">
                <span>Email</span>
                <input
                  className="w-full px-space-3 py-space-2.5 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/15 dark:border-white/15 text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-text-tertiary dark:placeholder:text-dark-text-tertiary focus:outline-none focus:border-light-primary dark:focus:border-dark-primary focus:ring-2 focus:ring-light-primary/30 dark:focus:ring-dark-primary/40"
                  required
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="you@example.com"
                  autoComplete="email"
                />
              </label>

              <label className="flex flex-col gap-space-1.5 text-secondary-md font-medium text-light-text-secondary dark:text-dark-text-secondary">
                <span>Password</span>
                <input
                  className="w-full px-space-3 py-space-2.5 rounded-input bg-light-surface/75 dark:bg-white/10 border border-ink-black/15 dark:border-white/15 text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-text-tertiary dark:placeholder:text-dark-text-tertiary focus:outline-none focus:border-light-primary dark:focus:border-dark-primary focus:ring-2 focus:ring-light-primary/30 dark:focus:ring-dark-primary/40"
                  required
                  minLength={8}
                  type="password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="8+ characters"
                  autoComplete={register ? "new-password" : "current-password"}
                />
              </label>

              <button
                type="submit"
                disabled={busy}
                className="mt-space-1 min-h-[44px] w-full px-space-4 py-space-3 rounded-input bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-body-md flex items-center justify-between transition-transform duration-snappy ease-snappy hover:opacity-95 active:scale-[0.98] disabled:opacity-60"
              >
                <span>{busy ? (register ? "Creating account…" : "Signing in…") : register ? "Create account" : "Sign in"}</span>
                {busy ? (
                  <LoaderCircle className="w-5 h-5 animate-spin" aria-hidden="true" />
                ) : (
                  <ArrowUpRight className="w-5 h-5" aria-hidden="true" />
                )}
              </button>
            </form>

            <div className="mt-space-4 flex flex-col items-center gap-space-2">
              <button
                type="button"
                onClick={() => setView(register ? "login" : "register")}
                className="text-secondary-md font-medium text-light-primary dark:text-dark-primary hover:underline"
              >
                {register ? "Already have an account? Sign in" : "New here? Create an account"}
              </button>
              {!register && (
                <button
                  type="button"
                  onClick={() => setView("forgot")}
                  className="text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary hover:underline"
                >
                  Forgot password?
                </button>
              )}
            </div>
          </>
        )}

        <div className="mt-space-6 pt-space-4 border-t border-ink-black/10 dark:border-white/10 flex items-center justify-center gap-space-2 text-caption-sm text-light-text-tertiary dark:text-dark-text-tertiary">
          <Shield className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Your session is protected with an httpOnly cookie.</span>
        </div>
      </section>
    </main>
  );
}
