import { describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/index.js";
import { comparePassword, hashPassword } from "../src/auth.js";

describe("health endpoint", () => {
  it("reports the service as healthy", async () => {
    const response = await request(app).get("/api/health");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true, service: "rizchat-server" });
  });
});

describe("password handling", () => {
  it("hashes and verifies without retaining the plaintext", async () => {
    const plaintext = "StrongPass123!";
    const hash = await hashPassword(plaintext);
    expect(hash).not.toBe(plaintext);
    expect(await comparePassword(plaintext, hash)).toBe(true);
    expect(await comparePassword("wrong", hash)).toBe(false);
  });
});
