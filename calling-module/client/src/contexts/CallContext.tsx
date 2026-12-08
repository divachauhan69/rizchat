import React, { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import type { CallAuthAdapter } from "@cipherchat-calling/shared";
import { CallManager } from "../services/callManager";
import { useCall } from "../hooks/useCall";
import { IncomingCallModal } from "../components/IncomingCallModal";
import { OutgoingCallView } from "../components/OutgoingCallView";
import { ActiveCallView } from "../components/ActiveCallView";
import { CallEndedView } from "../components/CallEndedView";
import { GroupCallView } from "../components/GroupCallView";
import { GroupCallManager } from "../services/groupCallManager";

type CallingContextValue = ReturnType<typeof useCall> & {
  currentUser: CallAuthAdapter["user"];
  groupCallManager: GroupCallManager;
  groupCall: ReturnType<GroupCallManager["getSnapshot"]>;
};

const CallingContext = createContext<CallingContextValue | null>(null);

/**
 * Host-ready CallingProvider.
 * CipherChat wraps its authenticated shell with <CallingProvider authAdapter={...}>
 * and reads { startAudioCall, startVideoCall, callState, apiService } via useCalling().
 */
export function CallingProvider({
  authAdapter,
  children,
}: {
  authAdapter: CallAuthAdapter;
  children: React.ReactNode;
}) {
  const manager = useMemo(
    () => new CallManager(authAdapter),
    [
      authAdapter.user.id,
      authAdapter.token,
      authAdapter.apiBaseUrl,
      authAdapter.socketUrl,
      authAdapter.socketNamespace,
    ]
  );
  const groupCallManager = useMemo(() => new GroupCallManager(authAdapter), [
    authAdapter.user.id,
    authAdapter.token,
    authAdapter.apiBaseUrl,
    authAdapter.socketUrl,
    authAdapter.socketNamespace,
  ]);
  const groupCall = useSyncExternalStore(groupCallManager.subscribe, groupCallManager.getSnapshot);

  useEffect(() => {
    manager.connect();
    return () => {
      manager.destroy();
    };
  }, [manager]);
  useEffect(() => {
    groupCallManager.connect();
    return () => groupCallManager.destroy();
  }, [groupCallManager]);

  const callApi = useCall(manager);
  const searchCallContacts = useCallback(
    (query: string) => callApi.apiService.listDemoUsers(query),
    [callApi.apiService]
  );
  const value: CallingContextValue = {
    ...callApi,
    currentUser: authAdapter.user,
    groupCallManager,
    groupCall,
  };

  const {
    callState,
    activeCall,
    endedCall,
    remoteParticipant,
  } = callApi;

  const isOutgoing = callState === "INITIATING" || callState === "RINGING";
  const isIncoming = callState === "INCOMING" || callState === "ACCEPTING";
  const isActive = callState === "CONNECTING" || callState === "CONNECTED" || callState === "RECONNECTING";
  const isEndedSummary = Boolean(endedCall) && callState === endedCall?.status;

  return (
    <CallingContext.Provider value={value}>
      {children}

      {isIncoming && activeCall && remoteParticipant && (
        <IncomingCallModal
          call={activeCall}
          caller={remoteParticipant}
          accepting={callState === "ACCEPTING"}
          onAccept={() => void callApi.acceptCall()}
          onReject={() => void callApi.rejectCall()}
        />
      )}

      {callApi.participantInvite && callState === "IDLE" && (
        <IncomingCallModal
          call={callApi.participantInvite.call}
          caller={callApi.participantInvite.caller}
          accepting={false}
          participantInvite
          error={callApi.mediaError ?? callApi.signalingError}
          onAccept={() => void callApi.acceptParticipantInvite()}
          onReject={() => void callApi.rejectParticipantInvite()}
        />
      )}

      {isOutgoing && remoteParticipant && (
        <OutgoingCallView
          callType={activeCall?.callType ?? (callApi.cameraEnabled ? "VIDEO" : "AUDIO")}
          status={callState}
          recipient={remoteParticipant}
          localStream={callApi.localStream}
          cameraEnabled={callApi.cameraEnabled}
          mediaError={callApi.mediaError}
          onCancel={() => void callApi.cancelCall()}
        />
      )}

      {isActive && activeCall && remoteParticipant && (
        <ActiveCallView
          call={activeCall}
          currentUserId={authAdapter.user.id}
          status={callState}
          remoteParticipant={remoteParticipant}
          localStream={callApi.localStream}
          remoteStream={callApi.remoteStream}
          remoteStreams={callApi.remoteStreams}
          micMuted={callApi.micMuted}
          cameraEnabled={callApi.cameraEnabled}
          screenShareStream={callApi.screenShareStream}
          screenSharing={callApi.screenSharing}
          screenShareStarting={callApi.screenShareStarting}
          screenShareUnavailableReason={callApi.screenShareUnavailableReason}
          remoteMicMuted={callApi.remoteMicMuted}
          remoteCameraEnabled={callApi.remoteCameraEnabled}
          durationSeconds={callApi.durationSeconds}
          connectionQuality={callApi.connectionQuality}
          latestReaction={callApi.latestReaction}
          mediaError={callApi.mediaError}
          callError={callApi.signalingError}
          devices={callApi.devices}
          selectedAudioInputId={callApi.selectedAudioInputId}
          selectedVideoInputId={callApi.selectedVideoInputId}
          onToggleMute={callApi.toggleMute}
          onToggleHold={callApi.toggleHold}
          onToggleCamera={callApi.toggleCamera}
          onToggleScreenShare={callApi.toggleScreenShare}
          onInviteParticipant={callApi.inviteParticipant}
          searchContacts={searchCallContacts}
          onSwitchMicrophone={callApi.switchMicrophone}
          onSwitchCamera={callApi.switchCamera}
          onToggleHandRaise={callApi.toggleHandRaise}
          onSendReaction={callApi.sendReaction}
          onSendMessage={callApi.sendMessage}
          onEndCall={() => void callApi.endCall("completed")}
        />
      )}

      {isEndedSummary && endedCall && remoteParticipant && (
        <CallEndedView
          call={endedCall}
          remoteParticipant={remoteParticipant}
          onRecall={() => {
            callApi.dismissEndedScreen();
            if (endedCall.callType === "VIDEO") {
              void callApi.startVideoCall(remoteParticipant);
            } else {
              void callApi.startAudioCall(remoteParticipant);
            }
          }}
          onClose={callApi.dismissEndedScreen}
        />
      )}
      <GroupCallView
        snapshot={groupCall}
        currentUserId={authAdapter.user.id}
        manager={groupCallManager}
      />
    </CallingContext.Provider>
  );
}

export function useCalling(): CallingContextValue {
  const ctx = useContext(CallingContext);
  if (!ctx) throw new Error("useCalling must be used inside <CallingProvider>");
  return ctx;
}
