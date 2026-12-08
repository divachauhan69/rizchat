import React, { useState } from "react";
import { LoaderCircle, PhoneCall, Sparkles } from "lucide-react";
import type { CallParticipantProfile } from "@cipherchat-calling/shared";
import { standaloneAuthApi } from "../services/callApiService";
import { extractApiError } from "../utils/formatters";

const DEMO_ACCOUNTS = [
  { label: "Alice", email: "alice@calling.test", password: "DemoPass123!" },
  { label: "Bob", email: "bob@calling.test", password: "DemoPass123!" },
  { label: "Charlie", email: "charlie@calling.test", password: "DemoPass123!" },
];

export function StandaloneAuthPage({
  onAuthenticated,
}: {
  onAuthenticated: (user: CallParticipantProfile, token: string) => void;
}) {
  const [isRegister, setIsRegister] = useState(false);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = isRegister
        ? await standaloneAuthApi.register({
            username: username.trim(),
            displayName: displayName.trim() || username.trim(),
            email: email.trim(),
            password,
          })
        : await standaloneAuthApi.login({ email: email.trim(), password });
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const quickLogin = async (demoEmail: string, demoPassword: string) => {
    setError("");
    setBusy(true);
    try {
      const res = await standaloneAuthApi.login({ email: demoEmail, password: demoPassword });
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-[100dvh] flex items-center justify-center p-4 sm:p-6">
      <section className="glass-panel rounded-3xl w-full max-w-md p-6 sm:p-8 flex flex-col gap-6">
        <header className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#7C5CFF] to-[#4E8EFF] flex items-center justify-center shadow-lg text-white">
            <PhoneCall className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-mono uppercase tracking-widest text-violet-300">
              Standalone Calling Module
            </p>
            <h1 className="text-xl font-semibold text-white">
              {isRegister ? "Create Test Account" : "Sign in to Calling Sandbox"}
            </h1>
          </div>
        </header>

        <div className="rounded-2xl bg-white/5 border border-white/10 p-3 flex flex-col gap-2">
          <p className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
            <span>Quick sign in as a seeded demo user:</span>
          </p>
          <div className="grid grid-cols-3 gap-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                disabled={busy}
                onClick={() => void quickLogin(acc.email, acc.password)}
                className="py-2 px-2 rounded-xl bg-white/10 hover:bg-violet-500/25 border border-white/10 text-xs font-semibold text-slate-100 transition"
              >
                {acc.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={submit} className="flex flex-col gap-4">
          {isRegister && (
            <>
              <label className="flex flex-col gap-1 text-xs font-medium text-slate-300">
                <span>Username</span>
                <input
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. dana_dev"
                  className="px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 text-sm text-white focus:outline-none focus:border-violet-400"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-slate-300">
                <span>Display Name</span>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Dana Park"
                  className="px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 text-sm text-white focus:outline-none focus:border-violet-400"
                />
              </label>
            </>
          )}

          <label className="flex flex-col gap-1 text-xs font-medium text-slate-300">
            <span>Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alice@calling.test"
              className="px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 text-sm text-white focus:outline-none focus:border-violet-400"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-medium text-slate-300">
            <span>Password</span>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 text-sm text-white focus:outline-none focus:border-violet-400"
            />
          </label>

          {error && (
            <p role="alert" className="text-xs text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="h-11 rounded-xl bg-gradient-to-r from-[#7C5CFF] to-[#4E8EFF] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {busy && <LoaderCircle className="w-4 h-4 animate-spin" aria-hidden="true" />}
            <span>{isRegister ? "Create Account" : "Sign In"}</span>
          </button>
        </form>

        <button
          type="button"
          onClick={() => {
            setIsRegister((v) => !v);
            setError("");
          }}
          className="text-xs text-violet-300 hover:underline text-center"
        >
          {isRegister ? "Already have an account? Sign in" : "Need another test user? Create account"}
        </button>
      </section>
    </main>
  );
}
