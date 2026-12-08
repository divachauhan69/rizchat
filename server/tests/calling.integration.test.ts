import { describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/index.js";

describe("CipherChat calling integration", () => {
  it("mounts call API routes behind the host session adapter", async () => {
    const response = await request(app).get("/api/calls/active");
    expect(response.status).toBe(401);
    expect(response.body.error).toBe("Authentication required");

    const activityResponse = await request(app).get(
      "/api/conversations/507f1f77bcf86cd799439011/call-activities"
    );
    expect(activityResponse.status).toBe(401);
    expect(activityResponse.body.error).toBe("Authentication required");
  });
});
