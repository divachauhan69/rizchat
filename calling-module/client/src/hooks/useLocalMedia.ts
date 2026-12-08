import { useCallback, useSyncExternalStore } from "react";
import type { CallManager } from "../services/callManager";

export function useLocalMedia(manager: CallManager) {
  const snap = useSyncExternalStore(manager.subscribe, manager.getSnapshot);

  const toggleMute = useCallback(() => {
    manager.toggleMute();
  }, [manager]);

  const toggleCamera = useCallback(() => {
    void manager.toggleCamera();
  }, [manager]);

  const toggleScreenShare = useCallback(() => {
    void manager.toggleScreenShare();
  }, [manager]);

  const switchMicrophone = useCallback(
    (deviceId: string) => {
      void manager.switchMicrophone(deviceId);
    },
    [manager]
  );

  const switchCamera = useCallback(
    (deviceId: string) => {
      void manager.switchCamera(deviceId);
    },
    [manager]
  );

  const refreshDevices = useCallback(() => {
    void manager.refreshDevices();
  }, [manager]);

  return {
    localStream: snap.localStream,
    micMuted: snap.micMuted,
    cameraEnabled: snap.cameraEnabled,
    screenShareStream: snap.screenShareStream,
    screenSharing: snap.screenSharing,
    screenShareStarting: snap.screenShareStarting,
    screenShareUnavailableReason: snap.screenShareUnavailableReason,
    mediaError: snap.mediaError,
    devices: {
      audioInputs: snap.audioInputs,
      videoInputs: snap.videoInputs,
      audioOutputs: snap.audioOutputs,
    },
    selectedAudioInputId: snap.selectedAudioInputId,
    selectedVideoInputId: snap.selectedVideoInputId,
    toggleMute,
    toggleCamera,
    toggleScreenShare,
    switchMicrophone,
    switchCamera,
    refreshDevices,
  };
}
