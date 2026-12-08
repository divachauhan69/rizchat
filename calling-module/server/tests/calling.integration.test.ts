import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { io as clientIo, type Socket } from "socket.io-client";
import { createCallingApp } from "../src/app.js";
import { CallModel } from "../src/models/Call.js";
import { DemoUserModel } from "../src/models/User.js";
import { buildIceConfigForUser } from "../src/services/iceConfigService.js";
import type { CallingAuthAdapter } from "../src/types/auth.js";

const TEST_MONGO_URI = process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/cipherchat_calling_test";

const { app, httpServer, callService } = createCallingApp({
  ringTimeoutMs: 600,
  reconnectGraceMs: 450,
});

let baseUrl = "";
const createdUserIds: string[] = [];

const waitForEvent = <T = any>(socket: Socket, event: string, timeoutMs = 4000) =>
  new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timed out waiting for socket event: ${event}`)), timeoutMs);
    socket.once(event, (data: T) => {
      clearTimeout(t);
      resolve(data);
    });
  });

const emitAck = <T = any>(socket: Socket, event: string, payload: unknown) =>
  new Promise<T>((resolve) => {
    socket.emit(event, payload, (res: T) => resolve(res));
  });

async function registerDemoUser(suffix: string, label: string) {
  const agent = request.agent(app);
  const creds = {
    username: `call_${label}_${suffix}`,
    email: `call_${label}_${suffix}@calling.test`,
    displayName: `${label.toUpperCase()} Tester`,
    password: "StrongPassword123!",
  };
  const res = await agent.post("/api/auth/register").send(creds);
  expect(res.status).toBe(201);
  createdUserIds.push(res.body.user.id);
  return {
    agent,
    user: res.body.user as { id: string; displayName: string },
    token: res.body.token as string,
    creds,
  };
}

describe("Standalone Calling Module – Backend & Signalling Integration", () => {
  beforeAll(async () => {
    await mongoose.connect(TEST_MONGO_URI);
    await Promise.all([DemoUserModel.createIndexes(), CallModel.createIndexes()]);
    await new Promise<void>((resolve) => {
      httpServer.listen(0, "127.0.0.1", () => {
        const addr = httpServer.address();
        const port = typeof addr === "object" && addr ? addr.port : 4105;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    callService.clearAllTimers();
    if (createdUserIds.length) {
      await CallModel.deleteMany({
        $or: [{ callerId: { $in: createdUserIds } }, { receiverId: { $in: createdUserIds } }],
      });
      await DemoUserModel.deleteMany({ _id: { $in: createdUserIds } });
    }
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await mongoose.connection.close();
  });

  it("enforces JWT authentication, authorization, ICE config isolation, and input validation", async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const a = await registerDemoUser(suffix, "secA");
    const b = await registerDemoUser(suffix, "secB");

    // Unauthenticated API endpoints blocked
    expect((await request(app).get("/api/calls/ice-config")).status).toBe(401);
    expect((await request(app).get("/api/calls/history")).status).toBe(401);
    expect((await request(app).get("/api/calls/active")).status).toBe(401);

    // Bearer token auth works independently of cookies
    const iceRes = await request(app)
      .get("/api/calls/ice-config")
      .set("Authorization", `Bearer ${a.token}`);
    expect(iceRes.status).toBe(200);
    expect(Array.isArray(iceRes.body.iceServers)).toBe(true);
    expect(buildIceConfigForUser(a.user.id).iceServers.length).toBeGreaterThan(0);

    // Invalid callId UUID returns 400
    expect((await a.agent.get("/api/calls/not-a-uuid")).status).toBe(400);

    // Unauthenticated socket rejected
    const badSock = clientIo(baseUrl, { reconnection: false });
    const err = await waitForEvent<Error>(badSock, "connect_error");
    expect(err.message).toMatch(/Authentication/i);
    badSock.disconnect();

    // Directory excludes self
    const dirRes = await a.agent.get(`/api/users?query=${suffix}`);
    expect(dirRes.status).toBe(200);
    expect(dirRes.body.users.some((u: any) => u.id === b.user.id)).toBe(true);
    expect(dirRes.body.users.some((u: any) => u.id === a.user.id)).toBe(false);
  });

  it("handles full 1-to-1 call lifecycle, SDP/ICE signalling, busy prevention, unauthorized guards, timeout & history", async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const a = await registerDemoUser(suffix, "lifeA");
    const b = await registerDemoUser(suffix, "lifeB");
    const c = await registerDemoUser(suffix, "lifeC");

    const sA = clientIo(baseUrl, { auth: { token: a.token }, reconnection: false });
    const sB = clientIo(baseUrl, { auth: { token: b.token }, reconnection: false });
    const sC = clientIo(baseUrl, { auth: { token: c.token }, reconnection: false });

    try {
      await Promise.all([waitForEvent(sA, "connect"), waitForEvent(sB, "connect"), waitForEvent(sC, "connect")]);

      // 1. Outgoing Audio Call A -> B with idempotent clientRequestId
      const reqId = `req-${suffix}`;
      const incomingP = waitForEvent<any>(sB, "call:incoming");
      const ack1 = await emitAck(sA, "call:initiate", {
        receiverId: b.user.id,
        callType: "AUDIO",
        clientRequestId: reqId,
      });
      expect(ack1.ok).toBe(true);
      const callId = ack1.call.callId;
      expect(ack1.call.status).toBe("RINGING");

      const incomingEvt = await incomingP;
      expect(incomingEvt.call.callId).toBe(callId);
      expect(incomingEvt.caller.id).toBe(a.user.id);

      // Duplicate clientRequestId returns same callId instead of creating duplicate
      const ackDup = await emitAck(sA, "call:initiate", {
        receiverId: b.user.id,
        callType: "AUDIO",
        clientRequestId: reqId,
      });
      expect(ackDup.ok).toBe(true);
      expect(ackDup.call.callId).toBe(callId);

      // 2. Unauthorized C cannot accept, end, or relay signalling on A<->B call
      const unauthAccept = await emitAck(sC, "call:accept", { callId });
      expect(unauthAccept.ok).toBe(false);
      expect(unauthAccept.code).toBe("UNAUTHORIZED");

      const unauthOffer = await emitAck(sC, "call:offer", {
        callId,
        targetUserId: a.user.id,
        sdp: { type: "offer", sdp: "v=0..." },
      });
      expect(unauthOffer.ok).toBe(false);
      expect(unauthOffer.code).toBe("UNAUTHORIZED");

      // Busy guard: C cannot call B while B has an active incoming/ringing call
      const busyEvtP = waitForEvent<any>(sC, "call:busy");
      const busyAck = await emitAck(sC, "call:initiate", { receiverId: b.user.id, callType: "VIDEO" });
      expect(busyAck.ok).toBe(false);
      expect(busyAck.code).toBe("BUSY");
      const busyEvt = await busyEvtP;
      expect(busyEvt.receiverId).toBe(b.user.id);

      // 3. B accepts -> A receives call:accept -> SDP offer/answer & ICE relay
      const acceptEvtP = waitForEvent<any>(sA, "call:accept");
      const acceptAck = await emitAck(sB, "call:accept", { callId });
      expect(acceptAck.ok).toBe(true);
      expect(acceptAck.call.status).toBe("CONNECTING");
      await acceptEvtP;

      const offerP = waitForEvent<any>(sB, "call:offer");
      const sendOfferAck = await emitAck(sA, "call:offer", {
        callId,
        targetUserId: b.user.id,
        sdp: { type: "offer", sdp: "fake-sdp-offer" },
      });
      expect(sendOfferAck.ok).toBe(true);
      expect((await offerP).sdp.sdp).toBe("fake-sdp-offer");

      const answerP = waitForEvent<any>(sA, "call:answer");
      await emitAck(sB, "call:answer", {
        callId,
        targetUserId: a.user.id,
        sdp: { type: "answer", sdp: "fake-sdp-answer" },
      });
      expect((await answerP).sdp.sdp).toBe("fake-sdp-answer");

      const iceP = waitForEvent<any>(sB, "call:ice-candidate");
      await emitAck(sA, "call:ice-candidate", {
        callId,
        targetUserId: b.user.id,
        candidate: { candidate: "candidate:1 1 UDP 2122260223 127.0.0.1 50000 typ host", sdpMid: "0", sdpMLineIndex: 0 },
      });
      expect((await iceP).fromUserId).toBe(a.user.id);

      // 4. Mark connected -> End call -> Terminal state guards
      const connAck = await emitAck(sA, "call:connected", { callId });
      expect(connAck.ok).toBe(true);
      expect(connAck.call.status).toBe("CONNECTED");

      const peerHoldEvent = waitForEvent<any>(sB, "call:hold");
      const holdAck = await emitAck(sA, "call:hold", { callId });
      expect(holdAck.ok).toBe(true);
      expect(holdAck.call.heldBy).toBe(a.user.id);
      expect((await peerHoldEvent).heldBy).toBe(a.user.id);
      const competingHold = await emitAck(sB, "call:hold", { callId });
      expect(competingHold.ok).toBe(false);
      expect(competingHold.code).toBe("INVALID_STATE");
      const unauthorizedResume = await emitAck(sB, "call:resume", { callId });
      expect(unauthorizedResume.ok).toBe(false);
      expect(unauthorizedResume.code).toBe("UNAUTHORIZED");

      const peerResumeEvent = waitForEvent<any>(sB, "call:resume");
      const resumeAck = await emitAck(sA, "call:resume", { callId });
      expect(resumeAck.ok).toBe(true);
      expect(resumeAck.call.heldBy).toBeUndefined();
      expect((await peerResumeEvent).resumedBy).toBe(a.user.id);

      const endEvtP = waitForEvent<any>(sA, "call:end");
      const endAck = await emitAck(sB, "call:end", { callId, reason: "completed" });
      expect(endAck.ok).toBe(true);
      expect(endAck.call.status).toBe("ENDED");
      await endEvtP;

      // Accepting/signalling ended call rejected
      const lateAccept = await emitAck(sB, "call:accept", { callId });
      expect(lateAccept.ok).toBe(false);
      expect(lateAccept.code).toBe("INVALID_STATE");

      // C cannot inspect A<->B's call detail via REST
      expect((await c.agent.get(`/api/calls/${callId}`)).status).toBe(403);
      expect((await a.agent.get(`/api/calls/${callId}`)).status).toBe(200);

      // 5. Reject & Cancel & Timeout -> MISSED
      const rejAckInit = await emitAck(sA, "call:initiate", { receiverId: b.user.id, callType: "VIDEO" });
      expect((await emitAck(sB, "call:reject", { callId: rejAckInit.call.callId })).call.status).toBe("REJECTED");

      const canAckInit = await emitAck(sA, "call:initiate", { receiverId: b.user.id, callType: "AUDIO" });
      expect((await emitAck(sA, "call:cancel", { callId: canAckInit.call.callId })).call.status).toBe("CANCELLED");

      // Ring timeout triggers MISSED cleanly (ringTimeoutMs = 600)
      const timeoutP = waitForEvent<any>(sA, "call:timeout", 2500);
      const missInit = await emitAck(sA, "call:initiate", { receiverId: b.user.id, callType: "VIDEO" });
      const timeoutEvt = await timeoutP;
      expect(timeoutEvt.call.callId).toBe(missInit.call.callId);
      expect(timeoutEvt.call.status).toBe("MISSED");

      // 6. Paginated Call History & filter check
      const histA = await a.agent.get("/api/calls/history?page=1&limit=10");
      expect(histA.status).toBe(200);
      expect(histA.body.calls.length).toBeGreaterThanOrEqual(4);
      // C's busy call must NOT appear in A's history
      expect(histA.body.calls.some((x: any) => x.callerId === c.user.id)).toBe(false);
    } finally {
      sA.disconnect();
      sB.disconnect();
      sC.disconnect();
    }
  });

  it("invites a third participant, relays peer signalling, and lets them leave without ending the call", async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const a = await registerDemoUser(suffix, "multiA");
    const b = await registerDemoUser(suffix, "multiB");
    const c = await registerDemoUser(suffix, "multiC");
    const d = await registerDemoUser(suffix, "multiD");
    const sockets = [a, b, c, d].map((person) =>
      clientIo(baseUrl, { auth: { token: person.token }, reconnection: false })
    );
    const [sA, sB, sC, sD] = sockets;

    try {
      await Promise.all(sockets.map((socket) => waitForEvent(socket, "connect")));
      const incomingP = waitForEvent<any>(sB, "call:incoming");
      const started = await emitAck<any>(sA, "call:initiate", {
        receiverId: b.user.id,
        callType: "AUDIO",
      });
      const callId = started.call.callId;
      await incomingP;
      await emitAck(sB, "call:accept", { callId });
      const connected = await emitAck<any>(sA, "call:connected", { callId });
      expect(connected.call.status).toBe("CONNECTED");
      expect(connected.call.participants).toHaveLength(2);

      const inviteP = waitForEvent<any>(sC, "call:participant-invite");
      const invite = await emitAck<any>(sA, "call:invite-participant", {
        callId,
        targetUserId: c.user.id,
      });
      expect(invite.ok, invite.error).toBe(true);
      expect((await inviteP).caller.id).toBe(a.user.id);

      const joinedEvents = [
        waitForEvent<any>(sA, "call:participant-joined"),
        waitForEvent<any>(sB, "call:participant-joined"),
        waitForEvent<any>(sC, "call:participant-joined"),
      ];
      const joined = await emitAck<any>(sC, "call:participant-accept", { callId });
      expect(joined.ok).toBe(true);
      expect(joined.call.participants).toHaveLength(3);
      await Promise.all(joinedEvents);
      expect((await c.agent.get(`/api/calls/${callId}`)).status).toBe(200);
      expect((await d.agent.get(`/api/calls/${callId}`)).status).toBe(403);

      const mediaStateEvent = waitForEvent<any>(sA, "call:media-state");
      sC.emit("call:media-state", {
        callId,
        micMuted: true,
        cameraEnabled: true,
        screenSharing: true,
      });
      const mediaState = await mediaStateEvent;
      expect(mediaState.userId).toBe(c.user.id);
      expect(mediaState.call.participantMediaStates).toContainEqual({
        id: c.user.id,
        micMuted: true,
        cameraEnabled: true,
        screenSharing: true,
      });

      const handStateEvent = waitForEvent<any>(sA, "call:hand-state");
      const handState = await emitAck<any>(sC, "call:hand-raise", { callId, handRaised: true });
      expect(handState.ok).toBe(true);
      expect(handState.call.raisedHands).toContain(c.user.id);
      expect((await handStateEvent).handRaised).toBe(true);

      const reactionEvent = waitForEvent<any>(sB, "call:reaction");
      const reactionAck = await emitAck<any>(sC, "call:reaction", { callId, reaction: "👏" });
      expect(reactionAck.ok).toBe(true);
      expect((await reactionEvent).userId).toBe(c.user.id);

      const messageEvent = waitForEvent<any>(sB, "call:message");
      const messageAck = await emitAck<any>(sC, "call:message", { callId, text: "Shared only in this call" });
      expect(messageAck.ok).toBe(true);
      expect(messageAck.call.messages[messageAck.call.messages.length - 1].text).toBe("Shared only in this call");
      expect((await messageEvent).message.senderId).toBe(c.user.id);

      const unauthorizedMessage = await emitAck<any>(sD, "call:message", {
        callId,
        text: "This user is not in the call",
      });
      expect(unauthorizedMessage.ok).toBe(false);
      expect(unauthorizedMessage.code).toBe("UNAUTHORIZED");
      const unauthorizedHandRaise = await emitAck<any>(sD, "call:hand-raise", {
        callId,
        handRaised: true,
      });
      expect(unauthorizedHandRaise.ok).toBe(false);
      expect(unauthorizedHandRaise.code).toBe("UNAUTHORIZED");

      const offerP = waitForEvent<any>(sA, "call:offer");
      const offerAck = await emitAck<any>(sC, "call:offer", {
        callId,
        targetUserId: a.user.id,
        sdp: { type: "offer", sdp: "participant-sdp" },
      });
      expect(offerAck.ok).toBe(true);
      expect((await offerP).fromUserId).toBe(c.user.id);

      const unauthorizedJoin = await emitAck<any>(sD, "call:participant-accept", { callId });
      expect(unauthorizedJoin.ok).toBe(false);

      const leftEvents = [
        waitForEvent<any>(sA, "call:participant-left"),
        waitForEvent<any>(sB, "call:participant-left"),
      ];
      const leave = await emitAck<any>(sC, "call:participant-leave", { callId });
      expect(leave.ok).toBe(true);
      expect(leave.call.status).toBe("CONNECTED");
      expect(leave.call.participants).toHaveLength(2);
      expect(leave.call.participantHistory).toHaveLength(3);
      await Promise.all(leftEvents);
      expect((await c.agent.get("/api/calls/active")).body.call).toBeNull();
      expect((await c.agent.get(`/api/calls/${callId}`)).status).toBe(200);

      const endedP = waitForEvent<any>(sB, "call:end");
      const ended = await emitAck<any>(sA, "call:end", { callId });
      expect(ended.ok).toBe(true);
      expect(ended.call.status).toBe("ENDED");
      await endedP;
    } finally {
      sockets.forEach((socket) => socket.disconnect());
    }
  });

  it("handles disconnect grace period -> reconnection recovery OR FAILED cleanup, plus host auth adapter mounting", async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const a = await registerDemoUser(suffix, "recA");
    const b = await registerDemoUser(suffix, "recB");

    const sA = clientIo(baseUrl, { auth: { token: a.token }, reconnection: false });
    let sB = clientIo(baseUrl, { auth: { token: b.token }, reconnection: false });

    try {
      await Promise.all([waitForEvent(sA, "connect"), waitForEvent(sB, "connect")]);
      const init = await emitAck(sA, "call:initiate", { receiverId: b.user.id, callType: "AUDIO" });
      const callId = init.call.callId;
      await emitAck(sB, "call:accept", { callId });
      await emitAck(sA, "call:connected", { callId });

      // Simulate B disconnecting momentarily then reconnecting within grace window (450ms)
      const reconnectingP = waitForEvent<any>(sA, "call:state");
      sB.disconnect();
      const recState = await reconnectingP;
      expect(recState.status).toBe("RECONNECTING");

      const restoredP = waitForEvent<any>(sA, "call:state");
      sB = clientIo(baseUrl, { auth: { token: b.token }, reconnection: false });
      const restored = await restoredP;
      expect(restored.status).toBe("CONNECTED");

      // Now disconnect B and do NOT reconnect -> transitions to FAILED past grace timer
      const endDisconnectP = waitForEvent<any>(sA, "call:end", 2500);
      sB.disconnect();
      const endEvt = await endDisconnectP;
      expect(endEvt.reason).toBe("disconnect");
      expect(endEvt.call.status).toBe("FAILED");
    } finally {
      sA.disconnect();
      sB.disconnect();
    }

    // Verify Host Auth Adapter pattern (no standalone auth routes, custom namespace /calling)
    const customAdapter: CallingAuthAdapter = {
      verifyRequest: async (req) =>
        req.headers["x-host-user"] === "host-u1"
          ? { id: "host-u1", displayName: "Host User 1" }
          : null,
      verifySocketHandshake: async ({ token }) =>
        token === "host-secret-tok" ? { id: "host-u1", displayName: "Host User 1" } : null,
      getParticipantProfile: async (uid) =>
        uid === "host-u1" ? { id: "host-u1", displayName: "Host User 1" } : null,
    };

    const customModule = createCallingApp({
      authAdapter: customAdapter,
      enableStandaloneAuthRoutes: false,
      socketNamespace: "/calling",
    });
    const hostIce = await request(customModule.app)
      .get("/api/calls/ice-config")
      .set("x-host-user", "host-u1");
    expect(hostIce.status).toBe(200);
    // Standalone /api/auth/login should not be mounted when disabled
    const noAuth = await request(customModule.app).post("/api/auth/login").send({});
    expect(noAuth.status).toBe(404);
    customModule.callService.clearAllTimers();
    await new Promise<void>((resolve) => customModule.httpServer.close(() => resolve()));
  });
});
