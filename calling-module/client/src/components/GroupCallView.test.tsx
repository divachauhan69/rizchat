import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { GroupCallRecord } from "@cipherchat-calling/shared";
import { GroupCallView } from "./GroupCallView";
import type { GroupCallManager, GroupCallSnapshot } from "../services/groupCallManager";

describe("GroupCallView", () => {
  it("renders a responsive participant grid and call-scoped chat", () => {
    const call: GroupCallRecord = {
      callId: "room-1",
      conversationId: "group-1",
      callerId: "user-1",
      callType: "VIDEO",
      status: "ACTIVE",
      createdAt: new Date().toISOString(),
      participants: ["user-1", "user-2", "user-3", "user-4"].map((id) => ({
        id,
        displayName: id,
        handRaised: id === "user-3",
      })),
      messages: [{ id: "m-1", senderId: "user-2", senderName: "user-2", text: "hello", createdAt: new Date().toISOString() }],
    };
    const snapshot: GroupCallSnapshot = {
      call,
      invite: null,
      localStream: null,
      remoteStreams: {},
      micMuted: false,
      cameraEnabled: true,
      screenShareStream: null,
      screenSharing: false,
      screenShareStarting: false,
      screenShareUnavailableReason: null,
      audioInputs: [],
      videoInputs: [],
      audioOutputs: [],
      selectedAudioInputId: "",
      selectedVideoInputId: "",
      signalingConnected: true,
      latestReaction: null,
      error: null,
    };
    const manager = {
      sendMessage: vi.fn(),
      leave: vi.fn(),
      toggleMute: vi.fn(),
      toggleCamera: vi.fn(),
      toggleScreenShare: vi.fn(),
      toggleHandRaise: vi.fn(),
      sendReaction: vi.fn(),
      switchMicrophone: vi.fn(),
      switchCamera: vi.fn(),
    } as unknown as GroupCallManager;
    const markup = renderToStaticMarkup(
      <GroupCallView snapshot={snapshot} currentUserId="user-1" manager={manager} />
    );

    expect(markup).toContain("call-meeting-grid");
    expect(markup).toContain("call-meeting-grid--count-4");
    expect(markup).toContain('aria-label="Meeting layout"');
    expect(markup).toContain('aria-label="In-call chat"');
    expect(markup).not.toContain("Visible only to current call participants.");
    expect(markup).not.toContain("hello");
    expect(markup).toContain("user-4");
    expect(markup).toContain("user-3 raised hand");
    expect(markup).toContain('aria-label="Share screen"');
    expect(markup).toContain('aria-label="Raise hand"');
  });
});
