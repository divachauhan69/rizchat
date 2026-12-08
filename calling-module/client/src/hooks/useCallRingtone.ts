import { useEffect, useState } from "react";

export type CallToneKind = "incoming" | "outgoing";

export function playCallToneBurst(context: AudioContext, kind: CallToneKind) {
  const startAt = context.currentTime;
  const toneCount = kind === "incoming" ? 3 : 2;
  for (let index = 0; index < toneCount; index += 1) {
    const start = startAt + index * 0.22;
    const oscillator = context.createOscillator();
    const volume = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(index % 2 === 0 ? 440 : 480, start);
    volume.gain.setValueAtTime(0.0001, start);
    volume.gain.exponentialRampToValueAtTime(0.07, start + 0.03);
    volume.gain.setValueAtTime(0.07, start + 0.16);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);
    oscillator.connect(volume);
    volume.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.21);
    oscillator.addEventListener("ended", () => {
      oscillator.disconnect();
      volume.disconnect();
    }, { once: true });
  }
}

export function useCallRingtone(active: boolean, kind: CallToneKind) {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!active) {
      setError(null);
      return;
    }

    if (typeof window.AudioContext !== "function") {
      setError("This browser cannot play call ringing sounds.");
      return;
    }

    let context: AudioContext;
    try {
      context = new window.AudioContext();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Call ringing sound could not start.");
      return;
    }

    let disposed = false;
    let interval: number | null = null;
    void context.resume().then(() => {
      if (disposed) return;
      playCallToneBurst(context, kind);
      interval = window.setInterval(() => playCallToneBurst(context, kind), kind === "incoming" ? 2200 : 4000);
    }).catch((reason: unknown) => {
      if (!disposed) {
        setError(
          reason instanceof Error
            ? `Call ringing sound is blocked: ${reason.message}`
            : "Call ringing sound is blocked by the browser."
        );
      }
    });

    return () => {
      disposed = true;
      if (interval !== null) window.clearInterval(interval);
      if (context.state !== "closed") void context.close().catch(() => undefined);
    };
  }, [active, kind]);

  return error;
}
