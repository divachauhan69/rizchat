import { describe, expect, it } from "vitest";
import type {
  CallParticipantProfile,
  GroupCallMessage,
  GroupCallParticipant,
  GroupCallRecord,
} from "@rizchat-calling/shared";
import {
  GroupCallService,
  GroupCallServiceError,
  type GroupCallRepository,
} from "../src/services/groupCallService.js";
import type { CallingAuthAdapter } from "../src/types/auth.js";

class MemoryGroupCalls implements GroupCallRepository {
  calls = new Map<string, GroupCallRecord>();

  async findById(callId: string) {
    return this.calls.get(callId) ?? null;
  }
  async findActiveByConversation(conversationId: string) {
    return [...this.calls.values()].find((call) => call.conversationId === conversationId && call.status === "ACTIVE") ?? null;
  }
  async create(call: GroupCallRecord) {
    this.calls.set(call.callId, call);
    return call;
  }
  async addParticipant(callId: string, participant: GroupCallParticipant) {
    const call = this.calls.get(callId);
    if (!call || call.status !== "ACTIVE" || call.participants.length >= 4) return null;
    call.participants.push(participant);
    return call;
  }
  async removeParticipant(callId: string, userId: string) {
    const call = this.calls.get(callId);
    if (!call || call.status !== "ACTIVE") return null;
    call.participants = call.participants.filter((participant) => participant.id !== userId);
    return call;
  }
  async setHandRaised(callId: string, userId: string, handRaised: boolean) {
    const call = this.calls.get(callId);
    const participant = call?.participants.find((item) => item.id === userId);
    if (!call || !participant) return null;
    participant.handRaised = handRaised;
    return call;
  }
  async setMediaState(callId: string, userId: string, state: { micMuted: boolean; cameraEnabled: boolean; screenSharing?: boolean }) {
    const call = this.calls.get(callId);
    const participant = call?.participants.find((item) => item.id === userId);
    if (!call || !participant) return null;
    participant.micMuted = state.micMuted;
    participant.cameraEnabled = state.cameraEnabled;
    participant.screenSharing = state.screenSharing;
    return call;
  }
  async addMessage(callId: string, message: GroupCallMessage) {
    const call = this.calls.get(callId);
    if (!call || call.status !== "ACTIVE" || !call.participants.some((item) => item.id === message.senderId)) return null;
    call.messages.push(message);
    return call;
  }
  async endIfEmpty(callId: string) {
    const call = this.calls.get(callId);
    if (!call || call.status !== "ACTIVE" || call.participants.length > 0) return null;
    call.status = "ENDED";
    return call;
  }
}

const profiles: CallParticipantProfile[] = ["a", "b", "c", "d", "e", "outsider"].map((id) => ({
  id,
  displayName: `User ${id}`,
}));
const groups = new Map<string, CallParticipantProfile[]>([
  ["group-one", profiles.slice(0, 5)],
  ["group-two", profiles.slice(0, 3)],
]);

function setup() {
  const repository = new MemoryGroupCalls();
  const authAdapter = {
    getGroupConversationParticipants: async (id: string) => groups.get(id) ?? null,
  } as CallingAuthAdapter;
  return { repository, service: new GroupCallService(authAdapter, repository) };
}

async function start(service: GroupCallService, id = "group-one") {
  return service.start(id, profiles[0], "VIDEO");
}

describe("GroupCallService", () => {
  it("authorizes join and leave against current conversation membership", async () => {
    const { service } = setup();
    await expect(service.start("group-one", profiles[5], "VIDEO")).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      statusCode: 403,
    });
    const call = await start(service);
    await expect(service.join(call.callId, "outsider")).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      statusCode: 403,
    });

    const joined = await service.join(call.callId, "b");
    expect(joined.participants.map((p) => p.id)).toEqual(["a", "b"]);
    const afterLeave = await service.leave(call.callId, "b");
    expect(afterLeave.status).toBe("ACTIVE");
    expect(afterLeave.participants.map((p) => p.id)).toEqual(["a"]);
    await expect(service.leave(call.callId, "b")).rejects.toBeInstanceOf(GroupCallServiceError);
  });

  it("caps a mesh room at four total participants including the caller", async () => {
    const { service } = setup();
    const call = await start(service);
    await service.join(call.callId, "b");
    await service.join(call.callId, "c");
    const four = await service.join(call.callId, "d");
    expect(four.participants).toHaveLength(4);
    await expect(service.join(call.callId, "e")).rejects.toMatchObject({
      code: "ROOM_FULL",
      statusCode: 409,
      message: expect.stringContaining("maximum 4"),
    });
  });

  it("scopes hand raise, reactions, and messages to active authorized call participants", async () => {
    const { service, repository } = setup();
    const first = await start(service);
    const second = await start(service, "group-two");
    await service.join(first.callId, "b");
    await service.setHandRaised(first.callId, "b", true);
    expect((await repository.findById(first.callId))?.participants.find((p) => p.id === "b")?.handRaised).toBe(true);
    await service.setMediaState(first.callId, "b", {
      micMuted: true,
      cameraEnabled: true,
      screenSharing: true,
    });
    expect((await repository.findById(first.callId))?.participants.find((p) => p.id === "b")).toMatchObject({
      micMuted: true,
      cameraEnabled: true,
      screenSharing: true,
    });

    await expect(service.sendReaction(first.callId, "outsider", "👏")).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await service.sendReaction(first.callId, "b", "👏");
    const { message } = await service.sendMessage(first.callId, profiles[1], "hello in this call");
    expect(message.text).toBe("hello in this call");
    expect((await repository.findById(first.callId))?.messages).toHaveLength(1);
    expect((await repository.findById(second.callId))?.messages).toHaveLength(0);
    expect((await service.findActive("group-one", "c"))?.messages).toHaveLength(0);
    expect((await service.findActive("group-one", "b"))?.messages).toHaveLength(1);
    await expect(service.sendMessage(second.callId, profiles[1], "not joined")).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(service.validateSignal(first.callId, "b", "outsider")).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("rechecks current conversation membership for in-call actions", async () => {
    const { service } = setup();
    const call = await start(service);
    await service.join(call.callId, "b");
    const members = groups.get("group-one")!;
    groups.set("group-one", members.filter((member) => member.id !== "b"));
    try {
      await expect(service.setHandRaised(call.callId, "b", true)).rejects.toMatchObject({
        code: "UNAUTHORIZED",
      });
      await expect(service.sendMessage(call.callId, profiles[1], "after removal")).rejects.toMatchObject({
        code: "UNAUTHORIZED",
      });
    } finally {
      groups.set("group-one", members);
    }
  });

  it("allows the caller to leave without gaining host powers over remaining participants", async () => {
    const { service } = setup();
    const call = await start(service);
    await service.join(call.callId, "b");
    const remaining = await service.leave(call.callId, "a");
    expect(remaining.status).toBe("ACTIVE");
    expect(remaining.participants.map((p) => p.id)).toEqual(["b"]);
  });
});
