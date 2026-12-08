import crypto from "node:crypto";
import { expect, test } from "@playwright/test";

function generateTotp(base32Secret: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const cleaned = base32Secret.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of cleaned) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  const key = Buffer.from(bytes);
  const counter = Math.floor(Date.now() / 1000 / 30);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter), 0);
  const hmac = crypto.createHmac("sha1", key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const bin =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(bin % 1_000_000).padStart(6, "0");
}

test("advanced security, privacy, group invites, pins, global search & upgraded Ghost Mode E2E (3 users + responsive)", async ({
  browser,
  request,
}) => {
  test.skip(
    test.info().project.name !== "chromium",
    "Runs full multi-user security & Ghost Mode E2E flow"
  );
  test.setTimeout(90000);

  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const userA = {
    username: `sec_a_${suffix}`,
    email: `sec_a_${suffix}@example.test`,
    password: "Password123!",
  };
  const userB = {
    username: `sec_b_${suffix}`,
    email: `sec_b_${suffix}@example.test`,
    password: "Password123!",
  };
  const userC = {
    username: `sec_c_${suffix}`,
    email: `sec_c_${suffix}@example.test`,
    password: "Password123!",
  };

  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxC = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();
  const pageC = await ctxC.newPage();

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];

  for (const [label, p] of [
    ["A", pageA],
    ["B", pageB],
    ["C", pageC],
  ] as const) {
    p.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(`${label}: ${msg.text()}`);
    });
    p.on("pageerror", (err) => pageErrors.push(`${label}: ${err.message}`));
    p.on("response", (res) => {
      if (res.status() >= 500) serverErrors.push(`${label}: ${res.status()} ${res.url()}`);
    });
  }

  try {
    for (const u of [userA, userB, userC]) {
      const reg = await request.post("http://127.0.0.1:4000/api/auth/register", { data: u });
      expect(reg.ok()).toBeTruthy();
    }

    for (const [page, u] of [
      [pageA, userA],
      [pageB, userB],
      [pageC, userC],
    ] as const) {
      await page.goto("/");
      await page.getByLabel("Email").fill(u.email);
      await page.getByLabel("Password").fill(u.password);
      await page.getByRole("button", { name: /enter rizchat/i }).click();
      await expect(page.getByRole("complementary", { name: "Chats sidebar" })).toBeVisible();
    }
    consoleErrors.length = 0;

    // 1. Alice configures App Lock PIN & 2FA in Settings -> Security
    await pageA
      .getByRole("complementary", { name: "Chats sidebar" })
      .getByRole("button", { name: /open settings/i })
      .click();
    const settingsDialog = pageA.getByRole("dialog", { name: "Settings" });
    await settingsDialog.getByRole("tab", { name: "security" }).click();

    await settingsDialog.getByPlaceholder("Set 4–8 digit PIN").fill("1357");
    await settingsDialog.getByRole("button", { name: "Save PIN" }).click();
    await expect(settingsDialog.getByRole("button", { name: "Lock now" })).toBeVisible();
    await settingsDialog.getByRole("button", { name: "Lock now" }).click();

    const lockModal = pageA.getByRole("dialog", { name: "RizChat Locked" });
    await expect(lockModal).toBeVisible();
    await lockModal.getByLabel("App lock PIN").fill("1357");
    await lockModal.getByRole("button", { name: "Unlock" }).click();
    await expect(lockModal).not.toBeVisible();

    // Enable 2FA TOTP & test real 2FA login challenge
    await pageA
      .getByRole("complementary", { name: "Chats sidebar" })
      .getByRole("button", { name: /open settings/i })
      .click();
    await settingsDialog.getByRole("tab", { name: "security" }).click();
    await settingsDialog.getByRole("button", { name: "Set up 2FA" }).click();

    const secretEl = settingsDialog.locator("code").first();
    await expect(secretEl).toBeVisible();
    const secretText = (await secretEl.innerText()).trim();
    const totpNow = generateTotp(secretText);
    await settingsDialog.getByPlaceholder("6-digit code").fill(totpNow);
    await settingsDialog.getByRole("button", { name: "Confirm" }).click();
    await expect(settingsDialog.getByText("Save these recovery codes once:")).toBeVisible();

    // Verify Active Sessions lists Alice's session
    await expect(settingsDialog.getByText("Current session")).toBeVisible();

    // Sign out and sign back in with 2FA code
    await settingsDialog.getByRole("button", { name: "Sign Out", exact: true }).click();
    await expect(pageA.getByLabel("Email")).toBeVisible();

    await pageA.getByLabel("Email").fill(userA.email);
    await pageA.getByLabel("Password").fill(userA.password);
    await pageA.getByRole("button", { name: /enter cipherchat/i }).click();
    await expect(pageA.getByText("Two-Factor Verification")).toBeVisible();
    await pageA.getByLabel("Authentication code").fill(generateTotp(secretText));
    await pageA.getByRole("button", { name: /Verify & Sign In/i }).click();
    await expect(pageA.getByRole("complementary", { name: "Chats sidebar" })).toBeVisible();

    // 2. Group creation + description + invite link + approval + pin + Group Ghost Mode
    await pageA
      .getByRole("complementary", { name: "Chats sidebar" })
      .getByRole("button", { name: "Create group" })
      .click();
    const grpModal = pageA.getByRole("dialog", { name: "Create a group" });
    await grpModal.getByLabel("Group name").fill("Cipher Labs");
    await grpModal.getByPlaceholder("What is this group about?").fill("Team room with approvals");
    await grpModal.getByPlaceholder("Filter people…").fill(suffix);
    await grpModal.getByText(userB.username).click();
    await grpModal.getByRole("button", { name: /Create group \(1\)/ }).click();
    await expect(pageA.getByRole("main").getByRole("heading", { name: "Cipher Labs", exact: true })).toBeVisible();

    // Alice enables invite approval + generates invite code in InfoPanel
    const infoA = pageA.getByRole("complementary", { name: "Contact details" });
    await infoA.getByRole("button", { name: "Edit group settings" }).click();
    await infoA.getByText("Approve invite joins").click();
    await infoA.getByRole("button", { name: "Save" }).click();
    await expect(infoA.getByRole("paragraph").filter({ hasText: "Team room with approvals" })).toBeVisible();

    await infoA.getByRole("button", { name: "Generate invite link code" }).click();
    const inviteCode = (await infoA.locator("code").first().innerText()).trim();
    expect(inviteCode.length).toBeGreaterThanOrEqual(8);

    // Charlie requests to join via code, Alice approves
    await pageC
      .getByRole("complementary", { name: "Chats sidebar" })
      .getByRole("button", { name: "Create group" })
      .click();
    const joinModal = pageC.getByRole("dialog");
    await joinModal.getByRole("button", { name: "Join by code" }).click();
    await joinModal.getByLabel("Invite code").fill(inviteCode);
    await joinModal.getByRole("button", { name: "Join group" }).click();
    await expect(infoA.getByText(`Pending Join Requests (1)`)).toBeVisible();
    await infoA.getByRole("button", { name: "Approve" }).click();

    for (const p of [pageB, pageC]) {
      await p.getByRole("navigation", { name: "Chat list" }).getByRole("button", { name: /Cipher Labs/i }).click();
    }

    // Send a searchable normal message & pin it
    const searchableMsg = `PinnedUpdate_${suffix}`;
    await pageA.getByLabel("Type a message").fill(searchableMsg);
    await pageA.getByLabel("Type a message").press("Enter");
    await expect(pageB.getByRole("main").getByText(searchableMsg)).toBeVisible();

    const msgCardA = pageA.locator("[data-message-id]", { hasText: searchableMsg });
    await msgCardA.click({ button: "right" });
    await pageA.getByRole("menu", { name: "Message actions" }).getByRole("menuitem", { name: "Pin message" }).click();
    await expect(pageB.getByRole("main").getByText(`Pinned:`)).toBeVisible();

    // Send Group Ghost Message with PNG attachment + text
    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    await pageA.getByRole("button", { name: "Toggle Ghost Mode" }).click();
    await pageA.locator('input[type="file"]').setInputFiles({
      name: "secret-diagram.png",
      mimeType: "image/png",
      buffer: validPng,
    });
    await expect(pageA.getByText(/Ready ·/)).toBeVisible();
    const ghostText = `GroupSecret_${suffix}`;
    await pageA.getByLabel("Type a message").fill(ghostText);
    await pageA.getByRole("button", { name: "Send message" }).click();

    // Global message search finds normal pinned message and strictly hides Ghost message
    await pageB.getByLabel("Search people").fill(suffix);
    await expect(pageB.getByRole("complementary", { name: "Chats sidebar" }).getByText(searchableMsg).first()).toBeVisible();
    await expect(pageB.getByRole("complementary", { name: "Chats sidebar" }).getByText(ghostText)).toHaveCount(0);
    await pageB.getByLabel("Clear search").click();

    // Both Bob and Charlie open their own per-recipient Ghost copy independently
    const ghostBtnB = pageB.getByRole("main").getByRole("button", { name: /Ghost Message/i }).first();
    await ghostBtnB.click();
    await expect(pageB.getByRole("main").getByText(ghostText)).toBeVisible();
    await expect(pageB.getByRole("main").getByAltText("secret-diagram.png")).toBeVisible();
    await pageB.getByRole("main").getByRole("button", { name: "Hide" }).click();

    const ghostBtnC = pageC.getByRole("main").getByRole("button", { name: /Ghost Message/i }).first();
    await ghostBtnC.click();
    await expect(pageC.getByRole("main").getByText(ghostText)).toBeVisible();
    await pageC.getByRole("main").getByRole("button", { name: "Hide" }).click();

    // Sender sees Ghost consumed cleanly once all recipients open/hide; test Ghost revoke on another Ghost message
    await expect(pageA.getByRole("main").getByText("Opened by recipient")).toBeVisible();
    await pageA.getByRole("button", { name: "Toggle Ghost Mode" }).click();
    await pageA.getByLabel("Type a message").fill(`Revokable_${suffix}`);
    await pageA.getByRole("button", { name: "Send message" }).click();
    await expect(pageA.getByRole("main").getByRole("button", { name: "Revoke" })).toBeVisible();
    await pageA.getByRole("main").getByRole("button", { name: "Revoke" }).click();
    await expect(pageB.getByRole("main").getByText("Revoked by sender")).toBeVisible();

    // Mobile responsive check on Alice (375x812) - no horizontal overflow
    await pageA.setViewportSize({ width: 375, height: 812 });
    const overflow = await pageA.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(2);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  } finally {
    await ctxA.close();
    await ctxB.close();
    await ctxC.close();
  }
});
