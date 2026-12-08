import { useSyncExternalStore } from "react";
import type { CallManager } from "../services/callManager";
import type { PeerDiagnostics } from "../types/calling";

export function usePeerConnection(manager: CallManager): PeerDiagnostics & { remoteStream: MediaStream | null } {
  const snap = useSyncExternalStore(manager.subscribe, manager.getSnapshot);
  return {
    remoteStream: snap.remoteStream,
    iceConnectionState: snap.iceConnectionState,
    connectionState: snap.peerConnectionState,
    connectionQuality: snap.connectionQuality,
  };
}
