import { describe, expect, it } from "vitest";
import { describeTerminalStatus, formatCallDuration, mapMediaError } from "../src/utils/formatters";

describe("Calling formatters & error helpers", () => {
  it("formats call duration cleanly in MM:SS and HH:MM:SS", () => {
    expect(formatCallDuration(0)).toBe("00:00");
    expect(formatCallDuration(65)).toBe("01:05");
    expect(formatCallDuration(3661)).toBe("01:01:01");
  });

  it("maps hardware/permission errors into clear user-facing guidance", () => {
    expect(mapMediaError({ name: "NotAllowedError" }, "AUDIO")).toMatch(/Microphone permission/i);
    expect(mapMediaError({ name: "NotFoundError" }, "VIDEO")).toMatch(/No camera or microphone/i);
    expect(describeTerminalStatus("ENDED", 75)).toContain("01:15");
    expect(describeTerminalStatus("BUSY", 0)).toMatch(/busy/i);
  });
});
