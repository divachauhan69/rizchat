import { describe, expect, it } from "vitest";
import { MessageCircle } from "lucide-react";

describe("client test runner", () => {
  it("is configured for the CipherChat client", () => {
    expect(MessageCircle).toBeDefined();
  });
});
