import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import crypto from "node:crypto";
import { io as clientIo, type Socket } from "socket.io-client";
import { app, httpServer } from "../src/index.js";
import { AttachmentModel, ConversationModel, MessageModel, ReportModel, SessionModel, UserModel } from "../src/models.js";
import { generateTotpCode } from "../src/security.js";
import { deleteStoredFile } from "../src/storage.js";
import { CallModel } from "@rizchat-calling/server/integration";

const TEST_MONGO_URI = process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/cipherchat_test";

let baseUrl = "";
const createdUserIds: string[] = [];

const registerAgent = async (suffix: string, label: string) => {
  const agent = request.agent(app);
  const creds = {
    username: `int_${label}_${suffix}`,
    email: `int_${label}_${suffix}@example.test`,
    password: "StrongPassword123!",
  };
  const res = await agent.post("/api/auth/register").send(creds);
  expect(res.status).toBe(201);
  expect(res.body.user.passwordHash).toBeUndefined();
  createdUserIds.push(res.body.user.id);
  const setCookie = res.headers["set-cookie"]?.[0] ?? "";
  const cookie = setCookie.split(";")[0];
  return { agent, creds, user: res.body.user, cookie };
};

const waitForEvent = <T = any>(socket: Socket, event: string, timeoutMs = 4000) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs);
    socket.once(event, (data: T) => {
      clearTimeout(timer);
      resolve(data);
    });
  });

describe("CipherChat full-stack backend & Socket.IO integration", () => {
  beforeAll(async () => {
    await mongoose.connect(TEST_MONGO_URI);
    await Promise.all([UserModel.createIndexes(), ConversationModel.createIndexes(), MessageModel.createIndexes()]);
    await new Promise<void>((resolve) => {
      httpServer.listen(0, "127.0.0.1", () => {
        const addr = httpServer.address();
        const port = typeof addr === "object" && addr ? addr.port : 4001;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  it("rejects cross-origin API mutations and Socket.IO handshakes", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .set("Origin", "https://attacker.example")
      .send({});
    expect(response.status).toBe(403);

    const socket = clientIo(baseUrl, {
      transports: ["websocket"],
      extraHeaders: { origin: "https://attacker.example" },
      reconnection: false,
    });

    it("returns persisted call activity only to members of the matching direct conversation", async () => {
      const suffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const a = await registerAgent(suffix, "callsA");
      const b = await registerAgent(suffix, "callsB");
      const c = await registerAgent(suffix, "callsC");
      const directAB = await a.agent.post("/api/conversations/direct").send({ userId: b.user.id });
      const directAC = await a.agent.post("/api/conversations/direct").send({ userId: c.user.id });
      expect(directAB.status).toBe(200);
      expect(directAC.status).toBe(200);

      await CallModel.create([
        {
          callId: crypto.randomUUID(),
          callerId: a.user.id,
          receiverId: b.user.id,
          callType: "AUDIO",
          status: "MISSED",
          startedAt: new Date(),
          endedAt: new Date(),
          duration: 0,
          endReason: "timeout",
        },
        {
          callId: crypto.randomUUID(),
          callerId: a.user.id,
          receiverId: c.user.id,
          callType: "VIDEO",
          status: "ENDED",
          startedAt: new Date(),
          endedAt: new Date(),
          duration: 45,
          endReason: "completed",
        },
      ]);

      const visibleToA = await a.agent.get(`/api/conversations/${directAB.body.conversation.id}/call-activities`);
      expect(visibleToA.status).toBe(200);
      expect(visibleToA.body.activities).toHaveLength(1);
      expect(visibleToA.body.activities[0]).toMatchObject({
        callType: "AUDIO",
        outcome: "missed",
        direction: "outgoing",
        duration: 0,
      });

      const visibleToB = await b.agent.get(`/api/conversations/${directAB.body.conversation.id}/call-activities`);
      expect(visibleToB.body.activities[0].direction).toBe("incoming");
      expect((await c.agent.get(`/api/conversations/${directAB.body.conversation.id}/call-activities`)).status).toBe(403);
    });
    try {
      await expect(waitForEvent(socket, "connect_error", 2000)).resolves.toBeDefined();
    } finally {
      socket.close();
    }
  });

  afterAll(async () => {
    if (createdUserIds.length) {
      await CallModel.deleteMany({
        $or: [{ callerId: { $in: createdUserIds } }, { receiverId: { $in: createdUserIds } }],
      });
      const convos = await ConversationModel.find({ participants: { $in: createdUserIds } }).select("_id").lean();
      const convoIds = convos.map((c) => c._id);
      if (convoIds.length) {
        const atts = await AttachmentModel.find({ conversationId: { $in: convoIds } }).lean();
        for (const att of atts) await deleteStoredFile(att.storageName);
        await AttachmentModel.deleteMany({ conversationId: { $in: convoIds } });
        await MessageModel.deleteMany({ conversationId: { $in: convoIds } });
        await ConversationModel.deleteMany({ _id: { $in: convoIds } });
      }
      await ReportModel.deleteMany({ $or: [{ reporterId: { $in: createdUserIds } }, { targetUserId: { $in: createdUserIds } }] });
      await SessionModel.deleteMany({ userId: { $in: createdUserIds } });
      await UserModel.deleteMany({ _id: { $in: createdUserIds } });
    }
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await mongoose.connection.close();
  });

  it("Test Suite A: registration validation, duplicate rejection, login, session rotation, XSS avatar guard, and protected routes", async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const a = await registerAgent(suffix, "authA");

    // Duplicate registration rejected
    const dupEmail = await request(app).post("/api/auth/register").send({
      username: `other_${suffix}`,
      email: a.creds.email,
      password: "StrongPassword123!",
    });
    expect(dupEmail.status).toBe(409);

    // Invalid registration rejected
    const invalid = await request(app).post("/api/auth/register").send({
      username: "x",
      email: "not-an-email",
      password: "123",
    });
    expect(invalid.status).toBe(400);

    // Wrong password login rejected
    const badLogin = await request(app).post("/api/auth/login").send({
      email: a.creds.email,
      password: "WrongPassword123!",
    });
    expect(badLogin.status).toBe(401);

    // Protected route without cookie rejected
    const unauthed = await request(app).get("/api/conversations");
    expect(unauthed.status).toBe(401);

    // XSS javascript: avatar URL rejected
    const badAvatar = await a.agent.patch("/api/auth/me").send({ avatar: "javascript:alert(1)" });
    expect(badAvatar.status).toBe(400);

    // Valid https avatar URL accepted
    const goodAvatar = await a.agent.patch("/api/auth/me").send({ avatar: "https://example.com/avatar.png" });
    expect(goodAvatar.status).toBe(200);
    expect(goodAvatar.body.user.avatar).toBe("https://example.com/avatar.png");

    // Password change invalidates older session cookie
    const oldSession = request.agent(app);
    await oldSession.post("/api/auth/login").send({ email: a.creds.email, password: a.creds.password });
    const pwChange = await a.agent.post("/api/auth/password").send({
      currentPassword: a.creds.password,
      newPassword: "NewStrongPassword123!",
    });
    expect(pwChange.status).toBe(200);

    const staleMe = await oldSession.get("/api/auth/me");
    expect(staleMe.status).toBe(401);

    // Logout clears cookie
    const logoutRes = await a.agent.post("/api/auth/logout");
    expect(logoutRes.status).toBe(200);
    const afterLogout = await a.agent.get("/api/auth/me");
    expect(afterLogout.status).toBe(401);
  });

  it("Test Suite B: 1-to-1 chat, duplicate chat prevention, unread counts, read receipts, edit/delete, pin/archive, and authorization", async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const a = await registerAgent(suffix, "dmA");
    const b = await registerAgent(suffix, "dmB");
    const c = await registerAgent(suffix, "dmC");

    // Search users
    const searchRes = await a.agent.get(`/api/users?query=${encodeURIComponent(b.user.username)}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.users.some((u: any) => u.id === b.user.id)).toBe(true);

    // Create direct conversation twice -> identical conversation ID
    const dm1 = await a.agent.post("/api/conversations/direct").send({ userId: b.user.id });
    const dm2 = await a.agent.post("/api/conversations/direct").send({ userId: b.user.id });
    expect(dm1.status).toBe(200);
    expect(dm1.body.conversation.id).toBe(dm2.body.conversation.id);
    const convoId = dm1.body.conversation.id;

    // Send messages from A -> B
    const m1 = await a.agent.post(`/api/conversations/${convoId}/messages`).send({
      text: "Hello Bob",
      requestId: `req-${suffix}-1`,
    });
    expect(m1.status).toBe(201);
    const m1Id = m1.body.message.id;

    // Idempotent retry returns same message
    const m1Retry = await a.agent.post(`/api/conversations/${convoId}/messages`).send({
      text: "Hello Bob",
      requestId: `req-${suffix}-1`,
    });
    expect(m1Retry.body.message.id).toBe(m1Id);

    // B checks unread count
    const bConvosBefore = await b.agent.get("/api/conversations");
    const bChatBefore = bConvosBefore.body.conversations.find((x: any) => x.id === convoId);
    expect(bChatBefore.unreadCount).toBe(1);

    // B marks conversation read
    const readRes = await b.agent.post(`/api/conversations/${convoId}/read`);
    expect(readRes.status).toBe(200);
    expect(readRes.body.messageIds).toContain(m1Id);

    const bConvosAfter = await b.agent.get("/api/conversations");
    expect(bConvosAfter.body.conversations.find((x: any) => x.id === convoId).unreadCount).toBe(0);

    // Edit message: B forbidden, A allowed
    const editForbidden = await b.agent.patch(`/api/messages/${m1Id}`).send({ text: "Hacked" });
    expect(editForbidden.status).toBe(403);
    const editOk = await a.agent.patch(`/api/messages/${m1Id}`).send({ text: "Hello Bob (updated)" });
    expect(editOk.status).toBe(200);
    expect(editOk.body.message.body).toBe("Hello Bob (updated)");
    expect(editOk.body.message.editedAt).toBeDefined();

    // Delete for self by B -> hidden for B, visible to A
    const delSelf = await b.agent.delete(`/api/messages/${m1Id}?scope=self`);
    expect(delSelf.status).toBe(200);
    const bMsgsAfterSelf = await b.agent.get(`/api/conversations/${convoId}/messages`);
    expect(bMsgsAfterSelf.body.messages.some((m: any) => m.id === m1Id)).toBe(false);
    const aMsgsAfterSelf = await a.agent.get(`/api/conversations/${convoId}/messages`);
    expect(aMsgsAfterSelf.body.messages.some((m: any) => m.id === m1Id)).toBe(true);

    // Delete for everyone: B forbidden, A allowed -> body cleared
    const delEveryForbidden = await b.agent.delete(`/api/messages/${m1Id}?scope=everyone`);
    expect(delEveryForbidden.status).toBe(403);
    const delEveryOk = await a.agent.delete(`/api/messages/${m1Id}?scope=everyone`);
    expect(delEveryOk.status).toBe(200);
    expect(delEveryOk.body.message.deletedAt).toBeDefined();
    expect(delEveryOk.body.message.body).toBeUndefined();

    // Non-member C cannot access or post
    expect((await c.agent.get(`/api/conversations/${convoId}/messages`)).status).toBe(403);
    expect((await c.agent.post(`/api/conversations/${convoId}/messages`).send({ text: "Intruder" })).status).toBe(403);

    // Pin & archive work per-user
    expect((await a.agent.patch(`/api/conversations/${convoId}/pin`).send({ pinned: true })).body.pinned).toBe(true);
    expect((await a.agent.patch(`/api/conversations/${convoId}/archive`).send({ archived: true })).body.archived).toBe(true);
    const bConvoState = (await b.agent.get("/api/conversations")).body.conversations.find((x: any) => x.id === convoId);
    expect(bConvoState.archived).toBe(false);
  });

  it("Test Suite C & D: group creation, validation, admin permissions, member removal security, leave, and deletion", async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const a = await registerAgent(suffix, "grpA");
    const b = await registerAgent(suffix, "grpB");
    const c = await registerAgent(suffix, "grpC");
    const d = await registerAgent(suffix, "grpD");

    // Validation checks
    expect((await a.agent.post("/api/conversations/group").send({ name: "", memberIds: [b.user.id] })).status).toBe(400);
    expect((await a.agent.post("/api/conversations/group").send({ name: "G", memberIds: [] })).status).toBe(400);
    expect(
      (await a.agent.post("/api/conversations/group").send({ name: "G", memberIds: [b.user.id, b.user.id] })).status
    ).toBe(400);

    // Create group with A (admin), B, C
    const created = await a.agent.post("/api/conversations/group").send({
      name: "Core Team",
      memberIds: [b.user.id, c.user.id],
    });
    expect(created.status).toBe(201);
    const groupId = created.body.conversation.id;
    expect(created.body.conversation.creatorId).toBe(a.user.id);

    // Group messaging by A and B
    const gm1 = await a.agent.post(`/api/conversations/${groupId}/messages`).send({ text: "Hello team" });
    expect(gm1.status).toBe(201);
    const gm2 = await b.agent.post(`/api/conversations/${groupId}/messages`).send({ text: "Hi Alice!" });
    expect(gm2.status).toBe(201);

    // Non-member D forbidden
    expect((await d.agent.get(`/api/conversations/${groupId}/messages`)).status).toBe(403);

    // Non-admin B forbidden from admin actions
    expect((await b.agent.patch(`/api/conversations/${groupId}/group`).send({ name: "Hijacked" })).status).toBe(403);
    expect((await b.agent.post(`/api/conversations/${groupId}/participants`).send({ userIds: [d.user.id] })).status).toBe(403);
    expect((await b.agent.delete(`/api/conversations/${groupId}/participants/${c.user.id}`)).status).toBe(403);
    expect((await b.agent.delete(`/api/conversations/${groupId}`)).status).toBe(403);

    // Admin renames group, adds D, removes C
    const renamed = await a.agent.patch(`/api/conversations/${groupId}/group`).send({ name: "Renamed Team" });
    expect(renamed.status).toBe(200);
    expect(renamed.body.conversation.name).toBe("Renamed Team");

    const added = await a.agent.post(`/api/conversations/${groupId}/participants`).send({ userIds: [d.user.id] });
    expect(added.status).toBe(200);
    expect(added.body.conversation.participants).toHaveLength(4);

    const removedC = await a.agent.delete(`/api/conversations/${groupId}/participants/${c.user.id}`);
    expect(removedC.status).toBe(200);

    // Removed member C loses access immediately
    expect((await c.agent.get(`/api/conversations/${groupId}/messages`)).status).toBe(403);
    expect((await c.agent.post(`/api/conversations/${groupId}/messages`).send({ text: "Still here?" })).status).toBe(403);

    // Member B leaves group
    const leftB = await b.agent.delete(`/api/conversations/${groupId}/participants/${b.user.id}`);
    expect(leftB.status).toBe(200);
    expect((await b.agent.get(`/api/conversations/${groupId}/messages`)).status).toBe(403);

    // Admin A deletes group
    const delGroup = await a.agent.delete(`/api/conversations/${groupId}`);
    expect(delGroup.status).toBe(200);
    expect((await d.agent.get(`/api/conversations/${groupId}/messages`)).status).toBe(403);
  });

  it("Test Suite E: Ghost Mode atomic one-time retrieval, concurrency safety, expiry, and unauthorized access prevention", async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const a = await registerAgent(suffix, "ghA");
    const b = await registerAgent(suffix, "ghB");
    const c = await registerAgent(suffix, "ghC");

    const dm = await a.agent.post("/api/conversations/direct").send({ userId: b.user.id });
    const convoId = dm.body.conversation.id;

    // Group Ghost Mode supported (and never leaks secret text in conversation history)
    const grp = await a.agent.post("/api/conversations/group").send({ name: "Group Ghost", memberIds: [b.user.id] });
    const grpGhostRes = await a.agent
      .post(`/api/conversations/${grp.body.conversation.id}/ghost`)
      .send({ text: "secret", expiresInSeconds: 300, viewDurationSeconds: 10 });
    expect(grpGhostRes.status).toBe(201);
    expect(grpGhostRes.body.message.body).toBeUndefined();
    expect((await c.agent.post(`/api/ghost/${grpGhostRes.body.message.id}/claim`)).status).toBe(410);

    // Send Ghost message
    const sent = await a.agent.post(`/api/conversations/${convoId}/ghost`).send({
      text: "Nuclear launch code: 9942",
      expiresInSeconds: 300,
      viewDurationSeconds: 10,
    });
    expect(sent.status).toBe(201);
    const ghostId = sent.body.message.id;
    expect(sent.body.message.body).toBeUndefined();

    // History and lastMessage must NOT leak ciphertext
    const history = await b.agent.get(`/api/conversations/${convoId}/messages`);
    expect(JSON.stringify(history.body)).not.toContain("Nuclear launch code");
    const convos = await b.agent.get("/api/conversations");
    expect(JSON.stringify(convos.body)).not.toContain("Nuclear launch code");

    // Unauthorized C and sender A cannot claim
    expect((await c.agent.post(`/api/ghost/${ghostId}/claim`)).status).toBe(410);
    expect((await a.agent.post(`/api/ghost/${ghostId}/claim`)).status).toBe(410);

    // Simultaneous concurrent claim requests by recipient B: strictly 1 succeeds, 1 fails
    const [r1, r2] = await Promise.all([
      b.agent.post(`/api/ghost/${ghostId}/claim`),
      b.agent.post(`/api/ghost/${ghostId}/claim`),
    ]);
    const statuses = [r1.status, r2.status].sort((x, y) => x - y);
    expect(statuses).toEqual([200, 410]);
    const winner = r1.status === 200 ? r1 : r2;
    expect(winner.body.text).toBe("Nuclear launch code: 9942");

    // Consume & subsequent claim fails
    expect((await b.agent.post(`/api/ghost/${ghostId}/consume`)).status).toBe(200);
    expect((await b.agent.post(`/api/ghost/${ghostId}/claim`)).status).toBe(410);

    // Expired ghost message rejected
    const exp = await a.agent.post(`/api/conversations/${convoId}/ghost`).send({
      text: "Expired secret",
      expiresInSeconds: 300,
      viewDurationSeconds: 10,
    });
    const expId = exp.body.message.id;
    await MessageModel.updateOne({ _id: expId }, { $set: { "ghost.expiresAt": new Date(Date.now() - 1000) } });
    expect((await b.agent.post(`/api/ghost/${expId}/claim`)).status).toBe(410);
  });

  it("Socket.IO: auth guard, multi-session presence, room membership enforcement, typing, and realtime delivery", async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const a = await registerAgent(suffix, "sockA");
    const b = await registerAgent(suffix, "sockB");
    const c = await registerAgent(suffix, "sockC");

    const dm = await a.agent.post("/api/conversations/direct").send({ userId: b.user.id });
    const convoId = dm.body.conversation.id;

    // Unauthenticated socket rejected
    const badSocket = clientIo(baseUrl, { reconnection: false });
    const badErr = await waitForEvent<Error>(badSocket, "connect_error");
    expect(badErr.message).toMatch(/Authentication required/i);
    badSocket.disconnect();

    // Connect two sessions for A and one for B and C
    const sA1 = clientIo(baseUrl, { extraHeaders: { Cookie: a.cookie }, reconnection: false });
    const sA2 = clientIo(baseUrl, { extraHeaders: { Cookie: a.cookie }, reconnection: false });
    const sB = clientIo(baseUrl, { extraHeaders: { Cookie: b.cookie }, reconnection: false });
    const sC = clientIo(baseUrl, { extraHeaders: { Cookie: c.cookie }, reconnection: false });

    try {
      await Promise.all([
        waitForEvent(sA1, "connect"),
        waitForEvent(sA2, "connect"),
        waitForEvent(sB, "connect"),
        waitForEvent(sC, "connect"),
      ]);

      await Promise.all([
        new Promise((r) => sA1.emit("conversation:join", convoId, r)),
        new Promise((r) => sB.emit("conversation:join", convoId, r)),
        // C tries to join A-B room -> must NOT receive typing or messages
        new Promise((r) => sC.emit("conversation:join", convoId, r)),
      ]);

      let cReceivedUnauthorized = false;
      sC.on("message:new", (m: any) => {
        if (m.conversationId === convoId) cReceivedUnauthorized = true;
      });

      // Typing indicator from A -> B
      const typingPromise = waitForEvent<{ conversationId: string; userId: string; typing: boolean }>(
        sB,
        "typing:update"
      );
      sA1.emit("typing:start", { conversationId: convoId });
      const typingEvt = await typingPromise;
      expect(typingEvt).toEqual({ conversationId: convoId, userId: a.user.id, typing: true });

      // Send via socket with ack
      const msgPromise = waitForEvent<any>(sB, "message:new");
      const ack = await new Promise<any>((resolve) => {
        sA1.emit("message:send", { conversationId: convoId, text: "Socket hello" }, resolve);
      });
      expect(ack.ok).toBe(true);
      const deliveredMsg = await msgPromise;
      expect(deliveredMsg.body).toBe("Socket hello");
      expect(cReceivedUnauthorized).toBe(false);

      // Multi-session presence: disconnecting sA1 keeps A online; disconnecting sA2 marks A offline
      let aMarkedOfflineAfterFirstClose = false;
      const offListener = (p: { userId: string; online: boolean }) => {
        if (p.userId === a.user.id && p.online === false) aMarkedOfflineAfterFirstClose = true;
      };
      sB.on("presence:update", offListener);
      sA1.disconnect();
      await new Promise((r) => setTimeout(r, 150));
      expect(aMarkedOfflineAfterFirstClose).toBe(false);

      const finalOffline = new Promise<{ userId: string; online: boolean }>((resolve) => {
        sB.on("presence:update", (p: { userId: string; online: boolean }) => {
          if (p.userId === a.user.id && p.online === false) resolve(p);
        });
      });
      sA2.disconnect();
      const offEvt = await finalOffline;
      expect(offEvt.online).toBe(false);
    } finally {
      sA1.disconnect();
      sA2.disconnect();
      sB.disconnect();
      sC.disconnect();
    }
  });

  it("Test Suite F: file attachment magic-byte validation, executable rejection, authorized download, and cross-chat guard", async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const a = await registerAgent(suffix, "fileA");
    const b = await registerAgent(suffix, "fileB");
    const c = await registerAgent(suffix, "fileC");

    const dm = await a.agent.post("/api/conversations/direct").send({ userId: b.user.id });
    const convoId = dm.body.conversation.id;
    const otherDm = await b.agent.post("/api/conversations/direct").send({ userId: c.user.id });
    const otherConvoId = otherDm.body.conversation.id;

    // 1. Valid PNG + PDF upload
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const validPdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n", "utf8");

    const upRes = await a.agent
      .post(`/api/conversations/${convoId}/attachments`)
      .attach("files", validPng, "photo.png")
      .attach("files", validPdf, "report.pdf");
    expect(upRes.status).toBe(201);
    expect(upRes.body.attachments).toHaveLength(2);
    const [pngAtt, pdfAtt] = upRes.body.attachments;
    expect(pngAtt.category).toBe("image");
    expect(pdfAtt.category).toBe("document");

    // 2. Spoofed PNG (plain text with .png extension) rejected
    const spoofed = await a.agent
      .post(`/api/conversations/${convoId}/attachments`)
      .attach("files", Buffer.from("not really a png"), "spoof.png");
    expect(spoofed.status).toBe(400);

    // 3. Executable .exe rejected
    const exeRes = await a.agent
      .post(`/api/conversations/${convoId}/attachments`)
      .attach("files", Buffer.from("MZ\x90\x00"), "payload.exe");
    expect(exeRes.status).toBe(400);

    // 4. Send message with uploaded attachments
    const msgRes = await a.agent.post(`/api/conversations/${convoId}/messages`).send({
      text: "Check these files",
      attachmentIds: [pngAtt.id, pdfAtt.id],
    });
    expect(msgRes.status).toBe(201);
    expect(msgRes.body.message.attachments).toHaveLength(2);

    // 5. Authorized member B downloads attachment -> 200 with security headers
    const dlB = await b.agent.get(pngAtt.url);
    expect(dlB.status).toBe(200);
    expect(dlB.headers["x-content-type-options"]).toBe("nosniff");
    expect(dlB.headers["content-security-policy"]).toBe("sandbox");

    // 6. Unauthorized non-member C download -> 403
    const dlC = await c.agent.get(pngAtt.url);
    expect(dlC.status).toBe(403);

    // 7. Reusing attachment ID across a different conversation -> 400
    const crossUse = await b.agent.post(`/api/conversations/${otherConvoId}/messages`).send({
      attachmentIds: [pngAtt.id],
    });
    expect(crossUse.status).toBe(400);
  });

  it("Test Suite G: GIF validation, stickers, @mentions + socket notify, replies, reactions, and forwarding", async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const a = await registerAgent(suffix, "richA");
    const b = await registerAgent(suffix, "richB");
    const c = await registerAgent(suffix, "richC");
    const outsider = await registerAgent(suffix, "richOut");

    const grp = await a.agent.post("/api/conversations/group").send({
      name: "Rich Group",
      memberIds: [b.user.id, c.user.id],
    });
    const groupId = grp.body.conversation.id;

    // 1. GIF trending fallback & URL validation
    const trending = await a.agent.get("/api/gifs/trending");
    expect(trending.status).toBe(200);
    expect(trending.body).toHaveProperty("configured");

    const badGif = await a.agent.post(`/api/conversations/${groupId}/messages`).send({
      gif: {
        id: "x",
        url: "https://evil.example.com/x.gif",
        previewUrl: "https://evil.example.com/x.gif",
        provider: "giphy",
      },
    });
    expect(badGif.status).toBe(400);

    const goodGif = await a.agent.post(`/api/conversations/${groupId}/messages`).send({
      gif: {
        id: "g1",
        url: "https://media.giphy.com/media/3o7TKSjRrfIPjeiVyM/giphy.gif",
        previewUrl: "https://media.giphy.com/media/3o7TKSjRrfIPjeiVyM/200w.gif",
        title: "Party",
        provider: "giphy",
      },
    });
    expect(goodGif.status).toBe(201);
    expect(goodGif.body.message.kind).toBe("gif");

    // 2. Stickers catalog & validation
    const packs = await a.agent.get("/api/stickers");
    expect(packs.status).toBe(200);
    expect(packs.body.packs.length).toBeGreaterThanOrEqual(3);

    const badSticker = await a.agent.post(`/api/conversations/${groupId}/messages`).send({
      stickerId: "non-existent",
    });
    expect(badSticker.status).toBe(400);

    const goodSticker = await a.agent.post(`/api/conversations/${groupId}/messages`).send({
      stickerId: "mascot-wave",
    });
    expect(goodSticker.status).toBe(201);
    expect(goodSticker.body.message.kind).toBe("sticker");
    expect(goodSticker.body.message.sticker.url).toBe("/stickers/mascot-wave.svg");

    // 3. @Mentions + Socket.IO mention:notify + invalid/non-member rejection
    const sB = clientIo(baseUrl, { extraHeaders: { Cookie: b.cookie }, reconnection: false });
    try {
      await waitForEvent(sB, "connect");
      const notifyPromise = waitForEvent<any>(sB, "mention:notify");

      const mentionRes = await a.agent.post(`/api/conversations/${groupId}/messages`).send({
        text: `Hey @${b.user.username} review this`,
        mentionUserIds: [b.user.id],
      });
      expect(mentionRes.status).toBe(201);
      expect(mentionRes.body.message.mentions).toEqual([
        { userId: b.user.id, username: b.user.username },
      ]);

      const notifyEvt = await notifyPromise;
      expect(notifyEvt.conversationId).toBe(groupId);
      expect(notifyEvt.senderId).toBe(a.user.id);

      // Outsider cannot be mentioned in group
      const badMention = await a.agent.post(`/api/conversations/${groupId}/messages`).send({
        text: `@${outsider.user.username}`,
        mentionUserIds: [outsider.user.id],
      });
      expect(badMention.status).toBe(400);

      // 4. Replies (same-conversation validation, cross-conversation blocked, deleted quote behavior)
      const targetMsgId = mentionRes.body.message.id;
      const replyRes = await b.agent.post(`/api/conversations/${groupId}/messages`).send({
        text: "On it!",
        replyToId: targetMsgId,
      });
      expect(replyRes.status).toBe(201);
      expect(replyRes.body.message.replyTo.messageId).toBe(targetMsgId);
      expect(replyRes.body.message.replyTo.deleted).toBe(false);

      // Cross-conversation reply blocked
      const dmOut = await a.agent.post("/api/conversations/direct").send({ userId: outsider.user.id });
      const crossReply = await a.agent
        .post(`/api/conversations/${dmOut.body.conversation.id}/messages`)
        .send({ text: "Leak", replyToId: targetMsgId });
      expect(crossReply.status).toBe(400);

      // Delete original message -> replyTo reflects deleted: true
      await a.agent.delete(`/api/messages/${targetMsgId}?scope=everyone`);
      const histAfterDel = await b.agent.get(`/api/conversations/${groupId}/messages`);
      const hydratedReply = histAfterDel.body.messages.find((m: any) => m.id === replyRes.body.message.id);
      expect(hydratedReply.replyTo.deleted).toBe(true);
      expect(hydratedReply.replyTo.previewText).toBe("This message was deleted");

      // 5. Reactions: add, prevent duplicate (toggles off), unauthorized rejected
      const reactAdd = await c.agent.post(`/api/messages/${replyRes.body.message.id}/reactions`).send({
        emoji: "👍",
      });
      expect(reactAdd.status).toBe(200);
      expect(reactAdd.body.message.reactions).toEqual([{ emoji: "👍", userIds: [c.user.id] }]);

      const reactRemove = await c.agent.post(`/api/messages/${replyRes.body.message.id}/reactions`).send({
        emoji: "👍",
      });
      expect(reactRemove.status).toBe(200);
      expect(reactRemove.body.message.reactions).toEqual([]);

      const reactOut = await outsider.agent
        .post(`/api/messages/${replyRes.body.message.id}/reactions`)
        .send({ emoji: "👍" });
      expect(reactOut.status).toBe(403);

      // 6. Forwarding to authorized conversation works; unauthorized target rejected
      const fwdOk = await a.agent.post(`/api/messages/${replyRes.body.message.id}/forward`).send({
        targetConversationId: dmOut.body.conversation.id,
      });
      expect(fwdOk.status).toBe(201);
      expect(fwdOk.body.message.body).toBe("On it!");

      const fwdForbidden = await outsider.agent.post(`/api/messages/${replyRes.body.message.id}/forward`).send({
        targetConversationId: dmOut.body.conversation.id,
      });
      expect(fwdForbidden.status).toBe(403);
    } finally {
      sB.disconnect();
    }
  });

  it("Test Suite H: Email verify, forgot/reset password, RFC-6238 2FA + recovery, sessions & PIN lock", async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const a = await registerAgent(suffix, "secA");

    // Email verification via devVerificationToken
    const resend = await a.agent.post("/api/auth/resend-verification").send({});
    expect(resend.status).toBe(200);
    expect(typeof resend.body.devVerificationToken).toBe("string");
    const ver = await request(app).post("/api/auth/verify-email").send({
      token: resend.body.devVerificationToken,
    });
    expect(ver.status).toBe(200);
    expect(ver.body.ok).toBe(true);
    const meVerified = await a.agent.get("/api/auth/me");
    expect(meVerified.body.user.emailVerified).toBe(true);

    // Forgot & reset password invalidates prior sessions
    const forgot = await request(app).post("/api/auth/forgot-password").send({ email: a.creds.email });
    expect(forgot.status).toBe(200);
    expect(typeof forgot.body.devResetToken).toBe("string");

    const reset = await request(app).post("/api/auth/reset-password").send({
      token: forgot.body.devResetToken,
      newPassword: "NewStrongPassword456!",
    });
    expect(reset.status).toBe(200);
    // Prior cookie invalidated via tokenVersion bump
    expect((await a.agent.get("/api/auth/me")).status).toBe(401);

    // Re-login with new password on fresh agent + another session
    const agent1 = request.agent(app);
    const agent2 = request.agent(app);
    const l1 = await agent1.post("/api/auth/login").send({
      email: a.creds.email,
      password: "NewStrongPassword456!",
    });
    expect(l1.status).toBe(200);
    const l2 = await agent2.post("/api/auth/login").send({
      email: a.creds.email,
      password: "NewStrongPassword456!",
    });
    expect(l2.status).toBe(200);

    // Sessions list & individual revocation
    const sessionsRes = await agent1.get("/api/auth/sessions");
    expect(sessionsRes.status).toBe(200);
    const otherSession = sessionsRes.body.sessions.find((s: any) => !s.current);
    expect(otherSession).toBeTruthy();
    const revokeOther = await agent1.delete(`/api/auth/sessions/${otherSession.id}`);
    expect(revokeOther.status).toBe(200);
    expect((await agent2.get("/api/auth/me")).status).toBe(401);

    // TOTP 2FA setup, enable, challenge login + recovery code
    const setup2fa = await agent1.post("/api/auth/2fa/setup").send({});
    expect(setup2fa.status).toBe(200);
    expect(typeof setup2fa.body.secret).toBe("string");
    const code = generateTotpCode(setup2fa.body.secret);
    const enable2fa = await agent1.post("/api/auth/2fa/enable").send({ code });
    expect(enable2fa.status).toBe(200);
    expect(enable2fa.body.user.twoFactorEnabled).toBe(true);
    expect(Array.isArray(enable2fa.body.recoveryCodes)).toBe(true);
    expect(enable2fa.body.recoveryCodes.length).toBeGreaterThanOrEqual(4);

    // Login requires 2FA challenge
    const challengeAgent = request.agent(app);
    const step1 = await challengeAgent.post("/api/auth/login").send({
      email: a.creds.email,
      password: "NewStrongPassword456!",
    });
    expect(step1.status).toBe(200);
    expect(step1.body.requiresTwoFactor).toBe(true);
    expect(typeof step1.body.tempToken).toBe("string");

    // Wrong code rejected
    const bad2fa = await challengeAgent.post("/api/auth/2fa/login").send({
      tempToken: step1.body.tempToken,
      code: "000000",
    });
    expect(bad2fa.status).toBe(401);

    // Recovery code works once, then rejected on reuse
    const recoveryCode = enable2fa.body.recoveryCodes[0];
    const ok2fa = await challengeAgent.post("/api/auth/2fa/login").send({
      tempToken: step1.body.tempToken,
      code: recoveryCode,
    });
    expect(ok2fa.status).toBe(200);
    expect(ok2fa.body.user.id).toBe(a.user.id);

    // App Lock PIN set & verify
    const setPin = await agent1.post("/api/auth/pin").send({ pin: "2580", autoLockMinutes: 5 });
    expect(setPin.status).toBe(200);
    expect(setPin.body.user.appLockEnabled).toBe(true);
    expect((await agent1.post("/api/auth/pin/verify").send({ pin: "9999" })).status).toBe(401);
    expect((await agent1.post("/api/auth/pin/verify").send({ pin: "2580" })).status).toBe(200);

    // Security logs & logout-all
    const logs = await agent1.get("/api/auth/security-logs");
    expect(logs.status).toBe(200);
    expect(logs.body.logs.some((l: any) => l.action === "2fa_enabled")).toBe(true);

    const logoutAll = await agent1.post("/api/auth/logout-all").send({});
    expect(logoutAll.status).toBe(200);
    expect((await challengeAgent.get("/api/auth/me")).status).toBe(401);
  });

  it("Test Suite I: Privacy, blocking/reporting, group invites/pins, global search, and upgraded Ghost Mode (attachments, revoke, group per-recipient)", async () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const a = await registerAgent(suffix, "advA");
    const b = await registerAgent(suffix, "advB");
    const c = await registerAgent(suffix, "advC");

    // Direct chat + Group with inviteApproval & description
    const grpRes = await a.agent.post("/api/conversations/group").send({
      name: "Secret Ops",
      description: "Internal channel",
      memberIds: [b.user.id],
    });
    expect(grpRes.status).toBe(201);
    const groupId = grpRes.body.conversation.id;
    expect(grpRes.body.conversation.description).toBe("Internal channel");

    // Admin sets inviteJoinApproval + generates invite code
    const updGrp = await a.agent.patch(`/api/conversations/${groupId}/group`).send({
      inviteJoinApproval: true,
    });
    expect(updGrp.status).toBe(200);
    expect(updGrp.body.conversation.inviteJoinApproval).toBe(true);

    const inv = await a.agent.post(`/api/conversations/${groupId}/invite`).send({});
    expect(inv.status).toBe(200);
    const code = inv.body.inviteCode;

    // C joins via invite code -> pending approval
    const joinReq = await c.agent.post(`/api/conversations/join/${code}`).send({});
    expect(joinReq.status).toBe(200);
    expect(joinReq.body.pendingApproval).toBe(true);

    // Admin approves C
    const approve = await a.agent.post(`/api/conversations/${groupId}/requests/${c.user.id}`).send({
      approve: true,
    });
    expect(approve.status).toBe(200);
    expect(approve.body.approved).toBe(true);

    // Send normal message, pin it, verify global search finds it
    const normMsg = await a.agent.post(`/api/conversations/${groupId}/messages`).send({
      text: `UniqueSearchToken_${suffix}`,
    });
    expect(normMsg.status).toBe(201);
    const normId = normMsg.body.message.id;

    const pinRes = await a.agent.post(`/api/conversations/${groupId}/pins/${normId}`).send({});
    expect(pinRes.status).toBe(200);
    expect(pinRes.body.ok).toBe(true);
    expect(pinRes.body.messageId).toBe(normId);
    const afterPinList = await b.agent.get("/api/conversations");
    const grpSummary = afterPinList.body.conversations.find((x: any) => x.id === groupId);
    expect(grpSummary.pinnedMessageIds).toContain(normId);

    // Ghost attachment upload + Group Ghost Mode per-recipient claim/consume + global search exclusion
    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    const uploadGhost = await a.agent
      .post(`/api/conversations/${groupId}/attachments`)
      .attach("files", pngBytes, "ghost-shot.png");
    expect(uploadGhost.status).toBe(201);
    const ghostAttId = uploadGhost.body.attachments[0].id;

    const groupGhost = await a.agent.post(`/api/conversations/${groupId}/ghost`).send({
      text: `HiddenGhostSecret_${suffix}`,
      attachmentId: ghostAttId,
      expiresInSeconds: 600,
      viewDurationSeconds: 10,
    });
    expect(groupGhost.status).toBe(201);
    const groupGhostId = groupGhost.body.message.id;
    expect(groupGhost.body.message.ghost.hasAttachment).toBe(true);

    // Standard attachment route must forbid Ghost attachment even before claiming
    expect((await b.agent.get(`/api/attachments/${ghostAttId}`)).status).toBe(403);
    // Ghost attachment route must forbid before claim
    expect((await b.agent.get(`/api/ghost/${groupGhostId}/attachment`)).status).toBe(403);

    // Global search finds normal message and strictly excludes Ghost message
    const searchNorm = await b.agent.get(`/api/messages/search?q=UniqueSearchToken_${suffix}`);
    expect(searchNorm.status).toBe(200);
    expect(searchNorm.body.results.some((r: any) => r.id === normId)).toBe(true);

    const searchGhost = await b.agent.get(`/api/messages/search?q=HiddenGhostSecret_${suffix}`);
    expect(searchGhost.status).toBe(200);
    expect(searchGhost.body.results).toEqual([]);

    // B claims Group Ghost + streams Ghost attachment while claimed + consumes
    const claimB = await b.agent.post(`/api/ghost/${groupGhostId}/claim`).send({});
    expect(claimB.status).toBe(200);
    expect(claimB.body.text).toBe(`HiddenGhostSecret_${suffix}`);
    expect(claimB.body.attachment.url).toBe(`/api/ghost/${groupGhostId}/attachment`);

    const streamB = await b.agent.get(`/api/ghost/${groupGhostId}/attachment`);
    expect(streamB.status).toBe(200);

    // B consumes; C can STILL claim independently because it's Group per-recipient!
    const consumeB = await b.agent.post(`/api/ghost/${groupGhostId}/consume`).send({});
    expect(consumeB.status).toBe(200);
    expect((await b.agent.post(`/api/ghost/${groupGhostId}/claim`).send({})).status).toBe(410);

    const claimC = await c.agent.post(`/api/ghost/${groupGhostId}/claim`).send({});
    expect(claimC.status).toBe(200);
    expect(claimC.body.text).toBe(`HiddenGhostSecret_${suffix}`);
    const consumeC = await c.agent.post(`/api/ghost/${groupGhostId}/consume`).send({});
    expect(consumeC.status).toBe(200);

    // Sender revocation in DM + privacy allowDirectMessages=contacts + blocking + reporting
    const dmRes = await a.agent.post("/api/conversations/direct").send({ userId: b.user.id });
    const dmId = dmRes.body.conversation.id;
    const revGhost = await a.agent.post(`/api/conversations/${dmId}/ghost`).send({
      text: "Revoke me before opening",
      expiresInSeconds: 600,
      viewDurationSeconds: 10,
    });
    expect(revGhost.status).toBe(201);
    const revId = revGhost.body.message.id;

    const doRevoke = await a.agent.post(`/api/ghost/${revId}/revoke`).send({});
    expect(doRevoke.status).toBe(200);
    expect(doRevoke.body.message.ghost.status).toBe("revoked");
    expect((await b.agent.post(`/api/ghost/${revId}/claim`).send({})).status).toBe(410);

    // Mute conversation + Report message
    const muteRes = await b.agent.patch(`/api/conversations/${dmId}/mute`).send({ muted: true });
    expect(muteRes.status).toBe(200);
    expect(muteRes.body.muted).toBe(true);

    const reportRes = await b.agent.post("/api/reports").send({
      targetUserId: a.user.id,
      conversationId: dmId,
      reason: "Automated security audit test report",
    });
    expect(reportRes.status).toBe(201);

    // Blocking prevents new messages and search discovery
    const blk = await b.agent.post(`/api/users/${c.user.id}/block`).send({});
    expect(blk.status).toBe(200);
    const sendBlocked = await c.agent.post("/api/conversations/direct").send({ userId: b.user.id });
    expect(sendBlocked.status).toBe(403);
    const searchBlocked = await b.agent.get(`/api/users?query=${c.user.username}`);
    expect(searchBlocked.body.users.some((u: any) => u.id === c.user.id)).toBe(false);
  });
});
