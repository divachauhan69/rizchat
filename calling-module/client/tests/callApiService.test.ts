import { beforeEach, describe, expect, it, vi } from "vitest";
import { CallApiService } from "../src/services/callApiService";

const { create, get } = vi.hoisted(() => ({
  create: vi.fn(),
  get: vi.fn(),
}));

vi.mock("axios", () => ({
  default: { create },
}));

describe("CallApiService user directory mapping", () => {
  beforeEach(() => {
    get.mockReset();
    create.mockReset().mockReturnValue({
      get,
      interceptors: { request: { use: vi.fn() } },
    });
  });

  it("maps CipherChat username and avatar fields to call participant profiles", async () => {
    get.mockResolvedValue({
      data: {
        users: [{ id: "friend-1", username: "Avery", avatar: "https://example.test/avery.png", online: true }],
      },
    });
    const service = new CallApiService({
      user: { id: "current-user", displayName: "Current user" },
      apiBaseUrl: "https://api.example.test",
      socketUrl: "https://socket.example.test",
    });

    await expect(service.listDemoUsers("Ave")).resolves.toEqual([
      {
        id: "friend-1",
        displayName: "Avery",
        avatarUrl: "https://example.test/avery.png",
        online: true,
      },
    ]);
  });

  it("preserves profiles from the standalone calling directory", async () => {
    get.mockResolvedValue({
      data: {
        users: [{ id: "friend-2", displayName: "Jordan", avatarUrl: "https://example.test/jordan.png" }],
      },
    });
    const service = new CallApiService({
      user: { id: "current-user", displayName: "Current user" },
      apiBaseUrl: "https://api.example.test",
      socketUrl: "https://socket.example.test",
    });

    await expect(service.listDemoUsers()).resolves.toEqual([
      {
        id: "friend-2",
        displayName: "Jordan",
        avatarUrl: "https://example.test/jordan.png",
      },
    ]);
  });
});
