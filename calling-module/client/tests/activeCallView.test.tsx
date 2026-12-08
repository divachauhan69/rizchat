import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CallRecord } from "@cipherchat-calling/shared";
import { ActiveCallView } from "../src/components/ActiveCallView";

const baseCall: CallRecord = {
  callId: "call-id",
  callerId: "current-user",
  receiverId: "other-user",
  callType: "AUDIO",
  status: "CONNECTED",
  startedAt: "2026-01-01T10:00:00.000Z",
  duration: 0,
  createdAt: "2026-01-01T10:00:00.000Z",
  updatedAt: "2026-01-01T10:00:00.000Z",
};

function renderCall(call: CallRecord) {
  return renderToStaticMarkup(
    <ActiveCallView
      call={call}
      currentUserId="current-user"
      status="CONNECTED"
      remoteParticipant={{ id: "other-user", displayName: "Other" }}
      localStream={null}
      remoteStream={null}
      micMuted={false}
      cameraEnabled={false}
      remoteMicMuted={false}
      remoteCameraEnabled={false}
      durationSeconds={12}
      connectionQuality="good"
      mediaError={null}
      callError={null}
      devices={{ audioInputs: [], videoInputs: [], audioOutputs: [] }}
      selectedAudioInputId=""
      selectedVideoInputId=""
      onToggleMute={() => {}}
      onToggleHold={async () => true}
      onToggleCamera={() => {}}
      onSwitchMicrophone={() => {}}
      onSwitchCamera={() => {}}
      onEndCall={() => {}}
    />
  );
}

describe("ActiveCallView controls", () => {
  it("keeps audio hold distinct and exposes thumb-sized controls in a safe-area footer", () => {
    const markup = renderCall(baseCall);
    expect(markup).toContain('aria-label="Put call on hold"');
    expect(markup).toContain('aria-label="Mute microphone"');
    expect(markup).toContain('aria-label="End call"');
    expect(markup).toContain("min-w-12 min-h-12");
    expect(markup).toContain("env(safe-area-inset-bottom)");
    expect(markup).not.toContain('aria-label="Turn off camera"');
  });

  it("offers Resume only to the participant who placed the call on hold", () => {
    const ownHold = renderCall({ ...baseCall, heldBy: "current-user" });
    const peerHold = renderCall({ ...baseCall, heldBy: "other-user" });
    expect(ownHold).toContain('aria-label="Resume call"');
    expect(ownHold).toContain("You put the call on hold");
    expect(peerHold).toContain('aria-label="Call on hold by Other"');
    expect(peerHold).toContain("disabled=\"\"");
    expect(peerHold).toContain("Other put the call on hold");
  });

  it("does not render Hold controls for video calls", () => {
    const markup = renderCall({ ...baseCall, callType: "VIDEO" });
    expect(markup).not.toContain('aria-label="Put the call on hold"');
    expect(markup).toContain('aria-label="Turn on camera"');
  });
});
