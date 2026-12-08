import { afterEach, describe, expect, it, vi } from "vitest";
import type { CallAuthAdapter, CallRecord } from "@rizchat-calling/shared";
import type { CallManagerSnapshot } from "../src/services/callManager";
import { CallManager } from "../src/services/callManager";
import { getScreenShareUnavailableReason } from "../src/utils/formatters";

class MockTrack {
  kind: string;
  enabled = true;
  readyState = "live";
  contentHint = "";
  private listeners = new Set<() => void>();

  constructor(kind: string) {
    this.kind = kind;
  }

  stop() {
    this.readyState = "ended";
  }

  addEventListener(type: string, listener: EventListenerOrEventListenerObject) {
    if (type === "ended") {
      this.listeners.add(typeof listener === "function" ? () => listener(new Event("ended")) : () => listener.handleEvent(new Event("ended")));
    }
  }

  endFromBrowser() {
    this.readyState = "ended";
    this.listeners.forEach((listener) => listener());
  }
}

class MockStream {
  constructor(private tracks: MockTrack[]) {}
  getTracks() { return this.tracks; }
  getVideoTracks() { return this.tracks.filter((track) => track.kind === "video"); }
  getAudioTracks() { return this.tracks.filter((track) => track.kind === "audio"); }
}

const adapter: CallAuthAdapter = {
  user: { id: "local-user", displayName: "Local user" },
  apiBaseUrl: "http://localhost:4000/api",
  socketUrl: "http://localhost:4000",
};

const activeVideoCall = {
  callId: "call-1",
  callerId: "local-user",
  receiverId: "remote-user",
  callType: "VIDEO",
  status: "CONNECTED",
  startedAt: new Date(0).toISOString(),
  duration: 0,
  createdAt: new Date(0).toISOString(),
  updatedAt: new Date(0).toISOString(),
} as CallRecord;

function setupCall(cameraEnabled = true, micMuted = false) {
  const camera = new MockTrack("video");
  camera.enabled = cameraEnabled;
  const microphone = new MockTrack("audio");
  microphone.enabled = !micMuted;
  const localStream = new MockStream([camera, microphone]);
  const sender = {
    track: camera,
    replaceTrack: vi.fn(async (track: MockTrack | null) => {
      sender.track = track;
    }),
  };
  const manager = new CallManager(adapter);
  const internals = manager as unknown as {
    snapshot: CallManagerSnapshot;
    pc: RTCPeerConnection;
  };
  internals.snapshot = {
    ...manager.getSnapshot(),
    callState: "CONNECTED",
    activeCall: activeVideoCall,
    localStream: localStream as unknown as MediaStream,
    cameraEnabled,
    micMuted,
  };
  internals.pc = { getSenders: () => [sender], close: () => undefined } as unknown as RTCPeerConnection;
  return { manager, camera, microphone, sender, localStream };
}

function setupAudioCall() {
  const manager = new CallManager(adapter);
  const microphone = new MockTrack("audio");
  const localStream = new MockStream([microphone]);
  const sender = {
    track: null as MockTrack | null,
    replaceTrack: vi.fn(async (track: MockTrack | null) => {
      sender.track = track;
    }),
  };
  const internals = manager as unknown as {
    snapshot: CallManagerSnapshot;
    pc: RTCPeerConnection;
  };
  internals.snapshot = {
    ...manager.getSnapshot(),
    callState: "CONNECTED",
    activeCall: { ...activeVideoCall, callType: "AUDIO" },
    localStream: localStream as unknown as MediaStream,
    cameraEnabled: false,
  };
  internals.pc = {
    getSenders: () => [],
    getTransceivers: () => [{
      receiver: { track: { kind: "video" } },
      sender,
    }],
    close: () => undefined,
  } as unknown as RTCPeerConnection;
  return { manager, sender, microphone };
}

const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");

afterEach(() => {
  if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
  else Reflect.deleteProperty(globalThis, "navigator");
  vi.restoreAllMocks();
});

describe("screen sharing lifecycle", () => {
  it("replaces the video track and restores the camera without changing camera or microphone state", async () => {
    const display = new MockTrack("video");
    const displayStream = new MockStream([display]);
    vi.stubGlobal("navigator", {
      userAgent: "Desktop browser",
      mediaDevices: { getDisplayMedia: vi.fn(async () => displayStream) },
    });
    const { manager, camera, microphone, sender } = setupCall(false, true);

    expect(await manager.startScreenShare()).toBe(true);
    expect(sender.replaceTrack).toHaveBeenLastCalledWith(display);
    expect(manager.getSnapshot().screenSharing).toBe(true);
    expect(camera.enabled).toBe(false);
    expect(microphone.enabled).toBe(false);
    expect(manager.getSnapshot().cameraEnabled).toBe(false);
    expect(manager.getSnapshot().micMuted).toBe(true);

    await manager.stopScreenShare();
    expect(sender.replaceTrack).toHaveBeenLastCalledWith(camera);
    expect(display.readyState).toBe("ended");
    expect(manager.getSnapshot().screenSharing).toBe(false);
    expect(manager.getSnapshot().screenShareStream).toBeNull();
    expect(camera.enabled).toBe(false);
    expect(microphone.enabled).toBe(false);
    expect(manager.getSnapshot().cameraEnabled).toBe(false);
    expect(manager.getSnapshot().micMuted).toBe(true);
  });

  it("restores the camera when the browser's stop-sharing control ends capture", async () => {
    const display = new MockTrack("video");
    const displayStream = new MockStream([display]);
    vi.stubGlobal("navigator", {
      userAgent: "Desktop browser",
      mediaDevices: { getDisplayMedia: vi.fn(async () => displayStream) },
    });
    const { manager, camera, sender } = setupCall();

    expect(await manager.startScreenShare()).toBe(true);
    display.endFromBrowser();
    await vi.waitFor(() => expect(sender.track).toBe(camera));

    expect(manager.getSnapshot().screenSharing).toBe(false);
    expect(display.readyState).toBe("ended");
  });

  it("restores the camera and stops capture when the call ends", async () => {
    const display = new MockTrack("video");
    const displayStream = new MockStream([display]);
    vi.stubGlobal("navigator", {
      userAgent: "Desktop browser",
      mediaDevices: { getDisplayMedia: vi.fn(async () => displayStream) },
    });
    const { manager, camera, sender } = setupCall();

    expect(await manager.startScreenShare()).toBe(true);
    await manager.endActiveCall();

    expect(sender.replaceTrack).toHaveBeenLastCalledWith(camera);
    expect(display.readyState).toBe("ended");
    expect(manager.getSnapshot().screenSharing).toBe(false);
    expect(camera.readyState).toBe("ended");
  });

  it("reports unsupported browser and mobile limitations without opening capture", () => {
    expect(getScreenShareUnavailableReason({}, false)).toMatch(/isn't supported/i);
    expect(getScreenShareUnavailableReason({ getDisplayMedia: () => undefined }, true)).toMatch(/mobile browsers/i);
  });

  it("shows a clear permission error when screen capture is denied", async () => {
    vi.stubGlobal("navigator", {
      userAgent: "Desktop browser",
      mediaDevices: {
        getDisplayMedia: vi.fn(async () => {
          throw Object.assign(new Error("denied"), { name: "NotAllowedError" });
        }),
      },
    });
    const { manager } = setupCall();

    expect(await manager.startScreenShare()).toBe(false);
    expect(manager.getSnapshot().mediaError).toMatch(/screen sharing was denied or cancelled/i);
    expect(manager.getSnapshot().screenSharing).toBe(false);
  });

  it("shares the screen during an audio call through its negotiated video transceiver", async () => {
    const display = new MockTrack("video");
    const displayStream = new MockStream([display]);
    vi.stubGlobal("navigator", {
      userAgent: "Desktop browser",
      mediaDevices: { getDisplayMedia: vi.fn(async () => displayStream) },
    });
    const { manager, sender } = setupAudioCall();

    expect(await manager.startScreenShare()).toBe(true);
    expect(sender.replaceTrack).toHaveBeenLastCalledWith(display);
    expect(manager.getSnapshot().screenSharing).toBe(true);

    await manager.stopScreenShare();
    expect(sender.replaceTrack).toHaveBeenLastCalledWith(null);
    expect(display.readyState).toBe("ended");
    expect(manager.getSnapshot().screenSharing).toBe(false);
  });
});
