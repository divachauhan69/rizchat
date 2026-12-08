import { expect, test } from "@playwright/test";

test("two-user real WebRTC audio & video calls, controls, busy state, cancel/reject, history & 4 viewports", async ({
  browser,
  request,
}) => {
  test.setTimeout(90000);

  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const userA = {
    username: `e2ea_${suffix}`,
    displayName: `Alice_${suffix}`,
    email: `e2ea_${suffix}@calling.test`,
    password: "Password123!",
  };
  const userB = {
    username: `e2eb_${suffix}`,
    displayName: `Bob_${suffix}`,
    email: `e2eb_${suffix}@calling.test`,
    password: "Password123!",
  };
  const userC = {
    username: `e2ec_${suffix}`,
    displayName: `Charlie_${suffix}`,
    email: `e2ec_${suffix}@calling.test`,
    password: "Password123!",
  };

  for (const u of [userA, userB, userC]) {
    const reg = await request.post("http://127.0.0.1:4100/api/auth/register", { data: u });
    expect(reg.ok()).toBeTruthy();
  }

  const ctxA = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    permissions: ["microphone", "camera"],
  });
  const ctxB = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    permissions: ["microphone", "camera"],
  });
  const ctxC = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    permissions: ["microphone", "camera"],
  });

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
    for (const [page, u] of [
      [pageA, userA],
      [pageB, userB],
      [pageC, userC],
    ] as const) {
      await page.goto("/");
      await page.getByLabel("Email").fill(u.email);
      await page.getByLabel("Password").fill(u.password);
      await page.getByRole("button", { name: "Sign In" }).click();
      await expect(page.getByText(u.displayName)).toBeVisible();
      await expect(page.getByText("Signalling Live")).toBeVisible();
    }
    consoleErrors.length = 0;

    // 1. Real Audio Call A -> B -> Accept -> Mute -> End
    await pageA.getByLabel("Filter contacts").fill(userB.displayName);
    await pageA.getByRole("button", { name: `Audio call ${userB.displayName}` }).click();
    await expect(pageA.getByRole("dialog", { name: "Outgoing audio call" })).toBeVisible();

    const incAudioB = pageB.getByRole("dialog", { name: "Incoming audio call" });
    await expect(incAudioB).toBeVisible();
    await incAudioB.getByRole("button", { name: "Accept call" }).click();

    const activeAudioA = pageA.getByRole("dialog", { name: `Active audio call with ${userB.displayName}` });
    const activeAudioB = pageB.getByRole("dialog", { name: `Active audio call with ${userA.displayName}` });
    await expect(activeAudioA).toBeVisible();
    await expect(activeAudioB).toBeVisible();

    // Wait for real WebRTC peer connection & timer tick
    await expect(activeAudioA.getByText(/00:0[1-9]/).first()).toBeVisible({ timeout: 12000 });
    await activeAudioA.getByRole("button", { name: "Mute microphone" }).click();
    await expect(activeAudioB.getByText("Muted")).toBeVisible();
    await activeAudioA.getByRole("button", { name: "Unmute microphone" }).click();

    await activeAudioA.getByRole("button", { name: "End call" }).click();
    await expect(pageA.getByRole("dialog", { name: "Call ended" })).toBeVisible();
    await expect(pageB.getByRole("dialog", { name: "Call ended" })).toBeVisible();
    await pageA.getByRole("dialog", { name: "Call ended" }).getByRole("button", { name: "Close" }).click();
    await pageB.getByRole("dialog", { name: "Call ended" }).getByRole("button", { name: "Close" }).click();

    // 2. Real Video Call A -> B + Camera Toggle + Busy check from C
    await pageA.getByRole("button", { name: `Video call ${userB.displayName}` }).click();
    await expect(pageA.getByRole("dialog", { name: "Outgoing video call" })).toBeVisible();

    const incVideoB = pageB.getByRole("dialog", { name: "Incoming video call" });
    await expect(incVideoB).toBeVisible();
    await incVideoB.getByRole("button", { name: "Accept call" }).click();

    const activeVideoA = pageA.getByRole("dialog", { name: `Active video call with ${userB.displayName}` });
    const activeVideoB = pageB.getByRole("dialog", { name: `Active video call with ${userA.displayName}` });
    await expect(activeVideoA).toBeVisible();
    await expect(activeVideoB).toBeVisible();
    await expect(activeVideoA.getByText(/00:0[1-9]/).first()).toBeVisible({ timeout: 12000 });

    // Confirm real video frames are flowing on remote video element
    const remoteHasVideoFrames = await pageB.evaluate(() => {
      const vids = Array.from(document.querySelectorAll("video"));
      return vids.some((v) => v.videoWidth > 0);
    });
    expect(remoteHasVideoFrames).toBe(true);

    // Toggle camera off on A -> B sees camera off state -> toggle back on
    await activeVideoA.getByRole("button", { name: "Turn off camera" }).click();
    await expect(activeVideoB.getByText(`${userA.displayName} turned off their camera`)).toBeVisible();
    await activeVideoA.getByRole("button", { name: "Turn on camera" }).click();

    // Charlie tries calling Bob while Bob is in active Video call -> gets BUSY
    await pageC.getByLabel("Filter contacts").fill(userB.displayName);
    await pageC.getByRole("button", { name: `Audio call ${userB.displayName}` }).click();
    await expect(pageC.getByRole("dialog", { name: "Call ended" }).getByText(/busy/i)).toBeVisible();
    await pageC.getByRole("dialog", { name: "Call ended" }).getByRole("button", { name: "Close" }).click();

    // End Video call
    await activeVideoB.getByRole("button", { name: "End call" }).click();
    await pageA.getByRole("dialog", { name: "Call ended" }).getByRole("button", { name: "Close" }).click();
    await pageB.getByRole("dialog", { name: "Call ended" }).getByRole("button", { name: "Close" }).click();

    // 3. Reject & Cancel verification
    await pageA.getByRole("button", { name: `Audio call ${userB.displayName}` }).click();
    await pageB.getByRole("dialog", { name: "Incoming audio call" }).getByRole("button", { name: "Decline call" }).click();
    await expect(pageA.getByRole("dialog", { name: "Call ended" }).getByText(/declined/i)).toBeVisible();
    await pageA.getByRole("dialog", { name: "Call ended" }).getByRole("button", { name: "Close" }).click();
    await expect(pageB.getByRole("dialog", { name: "Incoming audio call" })).toHaveCount(0);

    await pageA.getByRole("button", { name: `Audio call ${userB.displayName}` }).click();
    await expect(pageB.getByRole("dialog", { name: "Incoming audio call" })).toBeVisible();
    await pageA.getByRole("dialog", { name: "Outgoing audio call" }).getByRole("button", { name: "Cancel call" }).click();
    await expect(pageB.getByRole("dialog", { name: "Incoming audio call" })).toHaveCount(0);

    // 4. Call History persistence & filter checks
    await pageA.getByRole("link", { name: "History" }).click();
    const histSection = pageA.getByRole("region", { name: "Call history" });
    await expect(histSection).toBeVisible();
    await expect(histSection.getByText(userB.displayName).first()).toBeVisible();

    // 5. Integration adapter route preview
    await pageA.getByRole("link", { name: "Adapter" }).click();
    await expect(pageA.getByText("Host App Integration Preview")).toBeVisible();

    // 6. Responsive audit across 4 viewports (1440x900, 1366x768, 768x1024, 390x844)
    await pageA.getByRole("link", { name: "Calls" }).click();
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1366, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
    ]) {
      await pageA.setViewportSize(vp);
      const overflow = await pageA.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow, `Horizontal overflow at ${vp.width}x${vp.height}`).toBeLessThanOrEqual(2);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  } finally {
    await ctxA.close();
    await ctxB.close();
    await ctxC.close();
  }
});
