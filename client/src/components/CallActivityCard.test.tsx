import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CallActivityDto } from "@cipherchat/shared";
import { CallActivityCard } from "./CallActivityCard";

const missedCall: CallActivityDto = {
  id: "call-1",
  callId: "call-1",
  callType: "AUDIO",
  outcome: "missed",
  direction: "incoming",
  duration: 0,
  createdAt: "2026-01-01T10:00:00.000Z",
};

describe("CallActivityCard", () => {
  it("shows typed missed-call activity and a labeled callback action", () => {
    const markup = renderToStaticMarkup(
      <CallActivityCard activity={missedCall} onCallback={vi.fn()} />
    );
    expect(markup).toContain("Missed audio call");
    expect(markup).toContain('aria-label="Call back with audio"');
    expect(markup).toContain("min-w-12 min-h-12");
    expect(markup).toContain("self-start");
  });

  it("aligns outgoing call activity with sent messages", () => {
    const markup = renderToStaticMarkup(
      <CallActivityCard
        activity={{ ...missedCall, direction: "outgoing" }}
        onCallback={() => {}}
      />
    );

    expect(markup).toContain("self-end");
    expect(markup).not.toContain("self-center");
  });

  it("includes duration for completed calls", () => {
    const markup = renderToStaticMarkup(
      <CallActivityCard
        activity={{ ...missedCall, outcome: "completed", duration: 125 }}
        onCallback={() => {}}
      />
    );
    expect(markup).toContain("2:05");
  });

  it("attributes a declined call to the correct participant", () => {
    const markup = renderToStaticMarkup(
      <CallActivityCard
        activity={{ ...missedCall, outcome: "declined" }}
        onCallback={() => {}}
      />
    );
    expect(markup).toContain("You declined the audio call");
  });
});
