import { describe, expect, it, vi } from "vitest";
import type { CallAuthAdapter, CallRecord } from "@rizchat-calling/shared";
import { CallManager, type CallManagerSnapshot } from "../src/services/callManager";
import { playCallToneBurst } from "../src/hooks/useCallRingtone";

const adapter: CallAuthAdapter = {
  user: { id: "local-user", displayName: "Local user" },
  apiBaseUrl: "http://localhost:4000/api",
  socketUrl: "http://localhost:4000",
};

describe("call controls", () => {
  it("invites a person into the active call and updates the participant snapshot", async () => {
    const call: CallRecord = {
      callId: "active-call",
      callerId: "local-user",
      receiverId: "remote-user",
      callType: "AUDIO",
      status: "CONNECTED",
      participants: [
        { id: "local-user", displayName: "Local user" },
        { id: "remote-user", displayName: "Remote user" },
      ],
      startedAt: "2026-01-01T10:00:00.000Z",
      duration: 0,
      createdAt: "2026-01-01T10:00:00.000Z",
      updatedAt: "2026-01-01T10:00:00.000Z",
    };
    const pending = { id: "friend", displayName: "Friend" };
    const updatedCall = { ...call, pendingParticipants: [pending] };
    const manager = new CallManager(adapter);
    const internals = manager as unknown as {
      setSnapshot: (patch: Partial<CallManagerSnapshot>) => void;
      signaling: { inviteParticipant: ReturnType<typeof vi.fn> };
    };
    const inviteParticipant = vi.fn().mockResolvedValue({ ok: true, call: updatedCall });
    internals.setSnapshot({ activeCall: call, callState: "CONNECTED" });
    internals.signaling.inviteParticipant = inviteParticipant;

    await expect(manager.inviteParticipant("friend")).resolves.toBe(true);

    expect(inviteParticipant).toHaveBeenCalledWith("active-call", "friend");
    expect(manager.getSnapshot().activeCall?.pendingParticipants).toEqual([pending]);
  });

  it("surfaces signaling failures when inviting a person instead of rejecting", async () => {
    const call: CallRecord = {
      callId: "active-call",
      callerId: "local-user",
      receiverId: "remote-user",
      callType: "AUDIO",
      status: "CONNECTED",
      participants: [
        { id: "local-user", displayName: "Local user" },
        { id: "remote-user", displayName: "Remote user" },
      ],
      startedAt: "2026-01-01T10:00:00.000Z",
      duration: 0,
      createdAt: "2026-01-01T10:00:00.000Z",
      updatedAt: "2026-01-01T10:00:00.000Z",
    };
    const manager = new CallManager(adapter);
    const internals = manager as unknown as {
      setSnapshot: (patch: Partial<CallManagerSnapshot>) => void;
      signaling: { inviteParticipant: ReturnType<typeof vi.fn> };
    };
    internals.setSnapshot({ activeCall: call, callState: "CONNECTED" });
    internals.signaling.inviteParticipant = vi.fn().mockRejectedValue(new Error("Socket transport failed"));

    await expect(manager.inviteParticipant("friend")).resolves.toBe(false);
    expect(manager.getSnapshot().signalingError).toBe("Socket transport failed");
  });

  it("sends keypad tones through the active audio sender", () => {
    const insertDTMF = vi.fn();
    const sender = {
      track: { kind: "audio" },
      dtmf: { canInsertDTMF: true, insertDTMF },
    };
    const manager = new CallManager(adapter);
    (manager as unknown as { pc: RTCPeerConnection }).pc = {
      getSenders: () => [sender],
    } as unknown as RTCPeerConnection;

    expect(manager.sendDtmfTone("5")).toBe(true);
    expect(insertDTMF).toHaveBeenCalledWith("5");
    expect(manager.sendDtmfTone("x")).toBe(false);
    expect(manager.getSnapshot().signalingError).toMatch(/valid keypad tone/i);
  });

  it("generates a repeating incoming-call tone burst", () => {
    const oscillators: Array<{
      frequency: { setValueAtTime: ReturnType<typeof vi.fn> };
      start: ReturnType<typeof vi.fn>;
      stop: ReturnType<typeof vi.fn>;
      addEventListener: ReturnType<typeof vi.fn>;
      connect: ReturnType<typeof vi.fn>;
      disconnect: ReturnType<typeof vi.fn>;
    }> = [];
    const context = {
      currentTime: 2,
      destination: {},
      createOscillator: () => {
        const oscillator = {
          frequency: { setValueAtTime: vi.fn() },
          start: vi.fn(),
          stop: vi.fn(),
          addEventListener: vi.fn(),
          connect: vi.fn(),
          disconnect: vi.fn(),
        };
        oscillators.push(oscillator);
        return oscillator;
      },
      createGain: () => ({
        gain: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
        disconnect: vi.fn(),
      }),
    } as unknown as AudioContext;

    playCallToneBurst(context, "incoming");

    expect(oscillators).toHaveLength(3);
    expect(oscillators[0].frequency.setValueAtTime).toHaveBeenCalledWith(440, 2);
    expect(oscillators[1].frequency.setValueAtTime).toHaveBeenCalledWith(480, 2.22);
    expect(oscillators[2].start).toHaveBeenCalledWith(2.44);
    expect(oscillators[2].stop).toHaveBeenCalledWith(2.65);
  });
});
