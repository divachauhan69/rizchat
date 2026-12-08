import React from "react";
import { Phone, Video } from "lucide-react";
import type { CallParticipantProfile } from "@cipherchat-calling/shared";
import { useCalling } from "../contexts/CallContext";

/**
 * Reference example illustrating how CipherChat's ChatPane header can invoke
 * startAudioCall(user) and startVideoCall(user) without rewriting calling logic.
 */
export function CipherChatHeaderExample({
  peer,
}: {
  peer: CallParticipantProfile;
}) {
  const { startAudioCall, startVideoCall, callState } = useCalling();
  const busy = callState !== "IDLE";

  return (
    <section className="glass-panel rounded-2xl p-5 flex flex-col gap-4">
      <div>
        <h2 className="text-base font-semibold text-white">Host App Integration Preview</h2>
        <p className="text-xs text-slate-400 mt-1">
          Simulated chat header invoking public adapter hooks{" "}
          <code className="text-violet-300">startAudioCall(user)</code> and{" "}
          <code className="text-blue-300">startVideoCall(user)</code>.
        </p>
      </div>

      <div className="rounded-2xl bg-white/5 border border-white/10 px-4 py-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-white">{peer.displayName}</p>
          <p className="text-xs text-slate-400">Host Chat Header Simulation</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void startAudioCall(peer)}
            className="px-3 py-2 rounded-xl glass-pill hover:bg-violet-500/25 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
          >
            <Phone className="w-4 h-4 text-violet-300" aria-hidden="true" />
            <span>startAudioCall</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void startVideoCall(peer)}
            className="px-3 py-2 rounded-xl bg-gradient-to-r from-[#7C5CFF] to-[#4E8EFF] text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-40"
          >
            <Video className="w-4 h-4" aria-hidden="true" />
            <span>startVideoCall</span>
          </button>
        </div>
      </div>

      <pre className="rounded-2xl bg-slate-950/80 border border-white/10 p-4 text-xs text-slate-300 overflow-x-auto">
{`// Example CipherChat Host Mount
<CallingProvider authAdapter={{
  user: { id: currentUser.id, displayName: currentUser.username, avatarUrl: currentUser.avatar },
  apiBaseUrl: import.meta.env.VITE_API_URL,
  socketUrl: import.meta.env.VITE_SOCKET_URL,
  socketNamespace: "/calling",
  withCredentials: true,
}}>
  <CipherChatApp />
</CallingProvider>

// Inside CipherChat ChatPane Header
const { startAudioCall, startVideoCall } = useCalling();
<button onClick={() => startAudioCall(otherParticipant)} />
<button onClick={() => startVideoCall(otherParticipant)} />`}
      </pre>
    </section>
  );
}
