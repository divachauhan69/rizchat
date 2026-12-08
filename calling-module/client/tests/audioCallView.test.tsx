import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CallRecord } from "@cipherchat-calling/shared";
import { ActiveCallView } from "../src/components/ActiveCallView";

const audioCall: CallRecord = {
  callId: "audio-call",
  callerId: "local-user",
  receiverId: "remote-user",
  callType: "AUDIO",
  status: "CONNECTED",
  startedAt: "2026-01-01T10:00:00.000Z",
  duration: 0,
  createdAt: "2026-01-01T10:00:00.000Z",
  updatedAt: "2026-01-01T10:00:00.000Z",
};

function renderAudioCall(remoteCameraEnabled = false) {
  return renderToStaticMarkup(
    <ActiveCallView
      call={audioCall}
      currentUserId="local-user"
      status="CONNECTED"
      remoteParticipant={{ id: "remote-user", displayName: "Remote user" }}
      localStream={null}
      remoteStream={null}
      remoteStreams={{}}
      screenShareStream={null}
      screenSharing={false}
      screenShareStarting={false}
      screenShareUnavailableReason={null}
      micMuted={false}
      cameraEnabled={false}
      remoteMicMuted={false}
      remoteCameraEnabled={remoteCameraEnabled}
      durationSeconds={12}
      connectionQuality="good"
      mediaError={null}
      callError={null}
      devices={{ audioInputs: [], videoInputs: [], audioOutputs: [] }}
      selectedAudioInputId=""
      selectedVideoInputId=""
      onToggleMute={vi.fn()}
      onToggleHold={vi.fn(async () => true)}
      onToggleCamera={vi.fn()}
      onToggleScreenShare={vi.fn()}
      onInviteParticipant={vi.fn(async () => true)}
      searchContacts={vi.fn(async () => [])}
      onSwitchMicrophone={vi.fn()}
      onSwitchCamera={vi.fn()}
      onEndCall={vi.fn()}
    />
  );
}

describe("one-to-one audio call interface", () => {
  it("renders working audio actions including add-person, hold, and screen share", () => {
    const markup = renderAudioCall();

    expect(markup).toContain('aria-label="Turn on camera"');
    expect(markup).toContain('aria-label="Mute microphone"');
    expect(markup).toContain('aria-label="Put call on hold"');
    expect(markup).toContain('aria-label="Share screen"');
    expect(markup).toContain('aria-label="Open in-call notes"');
    expect(markup).toContain('aria-label="Audio output settings"');
    expect(markup).toContain('aria-label="Add member to call"');
    expect(markup).toContain("call-meeting-add-member-label");
    expect(markup).not.toContain("Keypad");
    expect(markup).toContain('aria-label="End call"');
    expect(markup).toContain("call-audio-controls");
  });

  it("switches to the video stage when the other participant enables video", () => {
    const markup = renderAudioCall(true);

    expect(markup).toContain("Enter fullscreen");
    expect(markup).toContain('aria-label="Share screen"');
    expect(markup).not.toContain("call-audio-controls");
  });
});
