import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CallRecord } from "@cipherchat-calling/shared";
import { IncomingCallModal } from "../src/components/IncomingCallModal";

const call: CallRecord = {
  callId: "incoming-call",
  callerId: "caller",
  receiverId: "receiver",
  callType: "AUDIO",
  status: "RINGING",
  startedAt: "2026-01-01T10:00:00.000Z",
  duration: 0,
  createdAt: "2026-01-01T10:00:00.000Z",
  updatedAt: "2026-01-01T10:00:00.000Z",
};

function renderModal(participantInvite = false) {
  return renderToStaticMarkup(
    <IncomingCallModal
      call={call}
      caller={{ id: "caller", displayName: "Alex" }}
      accepting={false}
      participantInvite={participantInvite}
      onAccept={vi.fn()}
      onReject={vi.fn()}
    />
  );
}

describe("IncomingCallModal", () => {
  it("uses a compact, responsive incoming-call prompt", () => {
    const markup = renderModal();

    expect(markup).toContain('aria-label="Incoming audio call"');
    expect(markup).toContain("Incoming audio call");
    expect(markup).toContain("sm:items-center");
    expect(markup).toContain('aria-label="Accept call"');
    expect(markup).toContain('aria-label="Decline call"');
    expect(markup).not.toContain("Wants to start an audio call");
  });

  it("labels an invitation to join an active call clearly", () => {
    const markup = renderModal(true);

    expect(markup).toContain('aria-label="Call invitation from Alex"');
    expect(markup).toContain("Invited you to join a call");
    expect(markup).toContain(">Join</span>");
  });
});
