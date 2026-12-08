import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes, useLocation } from "react-router-dom";
import { History, Layers, LoaderCircle, LogOut, PhoneCall } from "lucide-react";
import type { CallParticipantProfile } from "@cipherchat-calling/shared";
import "./styles.css";
import "./call-overlay.css";
import { CallingProvider, useCalling } from "./contexts/CallContext";
import { StandaloneAuthPage } from "./components/StandaloneAuthPage";
import { CallingDashboard } from "./components/CallingDashboard";
import { CallHistoryView } from "./components/CallHistoryView";
import { CipherChatHeaderExample } from "./components/CipherChatIntegrationExample";
import { standaloneAuthApi } from "./services/callApiService";

export { CallingProvider, useCalling } from "./contexts/CallContext";
export * from "./types/calling";

const API_URL = import.meta.env.VITE_CALL_API_URL ?? "http://localhost:4100/api";
const SOCKET_URL = import.meta.env.VITE_CALL_SOCKET_URL ?? "http://localhost:4100";
const SOCKET_NAMESPACE = import.meta.env.VITE_CALL_SOCKET_NAMESPACE ?? "/";

function StandaloneShell({
  onLogout,
}: {
  onLogout: () => Promise<void>;
}) {
  const location = useLocation();
  const { apiService, currentUser } = useCalling();
  const [samplePeer, setSamplePeer] = useState<CallParticipantProfile>({
    id: currentUser.id,
    displayName: "No contact loaded",
  });

  useEffect(() => {
    apiService
      .listDemoUsers()
      .then((list) => {
        if (list[0]) setSamplePeer(list[0]);
      })
      .catch(() => {});
  }, [apiService]);

  const navLinkClass = (path: string) =>
    `px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition ${
      location.pathname === path
        ? "bg-gradient-to-r from-[#7C5CFF] to-[#4E8EFF] text-white"
        : "glass-pill text-slate-300 hover:bg-white/15"
    }`;

  return (
    <div className="min-h-[100dvh] max-w-4xl mx-auto p-4 sm:p-6 flex flex-col gap-5">
      <header className="glass-panel rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#7C5CFF] to-[#4E8EFF] flex items-center justify-center text-white">
            <PhoneCall className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-sm font-semibold text-white">CipherChat Calling</h1>
            <p className="text-[11px] text-slate-400">Standalone WebRTC Sandbox</p>
          </div>
        </div>

        <nav className="flex flex-wrap items-center gap-2" aria-label="Main navigation">
          <Link to="/" className={navLinkClass("/")}>
            <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Calls</span>
          </Link>
          <Link to="/history" className={navLinkClass("/history")}>
            <History className="w-3.5 h-3.5" aria-hidden="true" />
            <span>History</span>
          </Link>
          <Link to="/integration" className={navLinkClass("/integration")}>
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Adapter</span>
          </Link>
          <button
            type="button"
            onClick={() => void onLogout()}
            className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </nav>
      </header>

      <main className="flex-1">
        <Routes>
          <Route path="/" element={<CallingDashboard />} />
          <Route path="/history" element={<CallHistoryView />} />
          <Route path="/integration" element={<CipherChatHeaderExample peer={samplePeer} />} />
        </Routes>
      </main>
    </div>
  );
}

function App() {
  const [user, setUser] = useState<CallParticipantProfile | null>(null);
  const [token, setToken] = useState<string | undefined>(undefined);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    standaloneAuthApi
      .me()
      .then((u) => setUser(u))
      .catch(() => {})
      .finally(() => setChecking(false));
  }, []);

  if (checking) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center gap-2 text-sm text-slate-300">
        <LoaderCircle className="w-5 h-5 animate-spin text-violet-400" aria-hidden="true" />
        <span>Initializing calling workspace…</span>
      </div>
    );
  }

  if (!user) {
    return (
      <StandaloneAuthPage
        onAuthenticated={(u, tok) => {
          setUser(u);
          setToken(tok);
        }}
      />
    );
  }

  return (
    <BrowserRouter>
      <CallingProvider
        authAdapter={{
          user,
          token,
          apiBaseUrl: API_URL,
          socketUrl: SOCKET_URL,
          socketNamespace: SOCKET_NAMESPACE,
          withCredentials: true,
        }}
      >
        <StandaloneShell
          onLogout={async () => {
            await standaloneAuthApi.logout().catch(() => {});
            setToken(undefined);
            setUser(null);
          }}
        />
      </CallingProvider>
    </BrowserRouter>
  );
}

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}
