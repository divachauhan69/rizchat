import { describe, expect, it } from "vitest";
import {
  canTransitionCallState,
  isActiveCallState,
  isTerminalCallState,
} from "../src/constants/callStates.js";

describe("Call State Machine", () => {
  it("allows valid lifecycle transitions and blocks invalid jumps from terminal states", () => {
    expect(canTransitionCallState("IDLE", "INITIATING")).toBe(true);
    expect(canTransitionCallState("INITIATING", "RINGING")).toBe(true);
    expect(canTransitionCallState("RINGING", "ACCEPTING")).toBe(true);
    expect(canTransitionCallState("ACCEPTING", "CONNECTING")).toBe(true);
    expect(canTransitionCallState("CONNECTING", "CONNECTED")).toBe(true);
    expect(canTransitionCallState("CONNECTED", "RECONNECTING")).toBe(true);
    expect(canTransitionCallState("RECONNECTING", "CONNECTED")).toBe(true);
    expect(canTransitionCallState("CONNECTED", "ENDED")).toBe(true);

    // Terminal states cannot transition back into active states
    expect(isTerminalCallState("ENDED")).toBe(true);
    expect(isTerminalCallState("MISSED")).toBe(true);
    expect(isTerminalCallState("REJECTED")).toBe(true);
    expect(canTransitionCallState("ENDED", "CONNECTED")).toBe(false);
    expect(canTransitionCallState("MISSED", "ACCEPTING")).toBe(false);
    expect(canTransitionCallState("REJECTED", "CONNECTING")).toBe(false);
    expect(isActiveCallState("RINGING")).toBe(true);
    expect(isActiveCallState("ENDED")).toBe(false);
  });
});
