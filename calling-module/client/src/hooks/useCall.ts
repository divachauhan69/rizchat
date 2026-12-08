import { useCallback, useSyncExternalStore } from "react";
import type { CallEndReason, CallParticipantProfile, CallReaction } from "@rizchat-calling/shared";
import type { CallManager } from "../services/callManager";
import { useLocalMedia } from "./useLocalMedia";
import { usePeerConnection } from "./usePeerConnection";

export function useCall(manager: CallManager) {
  const snap = useSyncExternalStore(manager.subscribe, manager.getSnapshot);
  const localMedia = useLocalMedia(manager);
  const peer = usePeerConnection(manager);

  const startAudioCall = useCallback(
    (user: CallParticipantProfile) => manager.startCall(user, "AUDIO"),
    [manager]
  );

  const startVideoCall = useCallback(
    (user: CallParticipantProfile) => manager.startCall(user, "VIDEO"),
    [manager]
  );

  const acceptCall = useCallback(() => manager.acceptIncomingCall(), [manager]);
  const rejectCall = useCallback(() => manager.rejectIncomingCall(), [manager]);
  const cancelCall = useCallback(() => manager.cancelOutgoingCall(), [manager]);
  const endCall = useCallback(
    (reason?: CallEndReason) => manager.endActiveCall(reason),
    [manager]
  );
  const toggleHold = useCallback(() => manager.toggleHold(), [manager]);
  const sendDtmfTone = useCallback((tone: string) => manager.sendDtmfTone(tone), [manager]);
  const inviteParticipant = useCallback(
    (userId: string) => manager.inviteParticipant(userId),
    [manager]
  );
  const acceptParticipantInvite = useCallback(() => manager.acceptParticipantInvite(), [manager]);
  const rejectParticipantInvite = useCallback(() => manager.rejectParticipantInvite(), [manager]);
  const toggleHandRaise = useCallback(() => manager.toggleHandRaise(), [manager]);
  const sendReaction = useCallback((reaction: CallReaction) => manager.sendReaction(reaction), [manager]);
  const sendMessage = useCallback((text: string) => manager.sendMessage(text), [manager]);
  const dismissEndedScreen = useCallback(() => manager.dismissEndedScreen(), [manager]);

  return {
    callState: snap.callState,
    activeCall: snap.activeCall,
    participantInvite: snap.participantInvite,
    remoteStreams: snap.remoteStreams,
    latestReaction: snap.latestReaction,
    endedCall: snap.endedCall,
    remoteParticipant: snap.remoteParticipant,
    remoteMicMuted: snap.remoteMicMuted,
    remoteCameraEnabled: snap.remoteCameraEnabled,
    durationSeconds: snap.durationSeconds,
    signalingConnected: snap.signalingConnected,
    signalingError: snap.signalingError,
    onlineUserIds: snap.onlineUserIds,
    startAudioCall,
    startVideoCall,
    acceptCall,
    rejectCall,
    cancelCall,
    endCall,
    toggleHold,
    sendDtmfTone,
    inviteParticipant,
    acceptParticipantInvite,
    rejectParticipantInvite,
    toggleHandRaise,
    sendReaction,
    sendMessage,
    dismissEndedScreen,
    apiService: manager.getApiService(),
    ...localMedia,
    ...peer,
  };
}
