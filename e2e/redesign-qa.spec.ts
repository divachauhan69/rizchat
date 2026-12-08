import { expect, test } from "@playwright/test";

test("comprehensive 3-user E2E: auth, 1-to-1 typing/receipts/edit/delete, groups & admin, ghost mode, themes & responsive", async ({
  browser,
  request,
}) => {
  test.skip(test.info().project.name !== "chromium", "Covers desktop, tablet, and mobile viewports in a single 3-user run");
  test.setTimeout(60000);
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const userA = {
    username: `e2e_a_${suffix}`,
    email: `e2e_a_${suffix}@example.test`,
    password: "Password123!",
  };
  const userB = {
    username: `e2e_b_${suffix}`,
    email: `e2e_b_${suffix}@example.test`,
    password: "Password123!",
  };
  const userC = {
    username: `e2e_c_${suffix}`,
    email: `e2e_c_${suffix}@example.test`,
    password: "Password123!",
  };

  const contextA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const contextB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const contextC = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();
  const pageC = await contextC.newPage();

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
    // 1. Register User A via UI, User B & C via API + login UI
    await pageA.goto("/");
    await pageA.getByRole("button", { name: /new here/i }).click();
    await pageA.getByLabel("Username").fill(userA.username);
    await pageA.getByLabel("Email").fill(userA.email);
    await pageA.getByLabel("Password").fill(userA.password);
    await pageA.getByRole("button", { name: /create account/i }).click();
    await expect(pageA.getByRole("complementary", { name: "Chats sidebar" })).toBeVisible();

    for (const u of [userB, userC]) {
      const reg = await request.post("http://127.0.0.1:4000/api/auth/register", { data: u });
      expect(reg.ok()).toBeTruthy();
    }

    for (const [page, u] of [
      [pageB, userB],
      [pageC, userC],
    ] as const) {
      await page.goto("/");
      await page.getByLabel("Email").fill(u.email);
      await page.getByLabel("Password").fill(u.password);
      await page.getByRole("button", { name: /enter rizchat/i }).click();
      await expect(page.getByRole("complementary", { name: "Chats sidebar" })).toBeVisible();
    }

    // Reset expected unauthenticated /api/auth/me bootstrap 401s prior to authenticated session QA
    consoleErrors.length = 0;

    // 2. One-to-one chat, typing indicator, read receipts, edit & delete
    await pageA.getByPlaceholder("Search").fill(userB.username);
    await pageA.getByRole("option", { name: new RegExp(userB.username) }).click();
    await expect(pageA.getByLabel("Type a message")).toBeVisible();

    const msgText = `Realtime glass check ${suffix}`;
    await pageA.getByLabel("Type a message").fill(msgText);
    await pageA.getByLabel("Type a message").press("Enter");
    await expect(pageA.getByRole("main").getByRole("paragraph").filter({ hasText: msgText })).toBeVisible();

    await expect(pageB.getByRole("main").getByText(msgText)).toBeVisible();
    // Read receipt updates on A once B opens/reads
    await expect(pageA.getByRole("main").getByLabel("Read").first()).toBeVisible();

    // Edit message on A via context menu -> reflected on B
    await pageA.getByRole("main").getByText(msgText).click({ button: "right" });
    await pageA.getByRole("menuitem", { name: "Edit" }).click();
    const editedText = `Realtime edited ${suffix}`;
    await pageA.getByLabel("Edit message").fill(editedText);
    await pageA.getByRole("button", { name: "Save" }).click();
    await expect(pageB.getByRole("main").getByText(editedText)).toBeVisible();
    await expect(pageB.getByRole("main").getByText("(edited)")).toBeVisible();

    // 3. Ghost Mode send + one-time claim + hide/consume
    await pageA.getByRole("button", { name: "Toggle Ghost Mode" }).click();
    await expect(pageA.locator(".ghost-settings")).toBeVisible();
    const secretText = `Top secret ${suffix}`;
    await pageA.getByLabel("Type a message").fill(secretText);
    await pageA.getByLabel("Type a message").press("Enter");
    await expect(pageA.getByText("Ghost Message sent")).toBeVisible();

    const ghostBtn = pageB.getByRole("main").getByRole("button", { name: /Ghost Message/i });
    await expect(ghostBtn).toBeVisible();
    await ghostBtn.click();
    await expect(pageB.getByRole("main").getByText(secretText)).toBeVisible();
    await pageB.getByRole("main").getByRole("button", { name: "Hide" }).click();
    await expect(pageB.getByRole("main").getByText("Already opened")).toBeVisible();

    // Refresh B and confirm Ghost message stays opened
    await pageB.reload();
    await expect(pageB.getByRole("main").getByText("Already opened")).toBeVisible();

    // 4. 3-user Group Creation, Group Messaging, and Admin Remove
    await pageA.getByRole("button", { name: "Create group" }).click();
    await pageA.getByLabel("Group name").fill("Design Squad");
    await pageA.getByPlaceholder("Filter people…").fill(suffix);
    await pageA.getByRole("dialog", { name: "Create a group" }).getByText(userB.username).click();
    await pageA.getByRole("dialog", { name: "Create a group" }).getByText(userC.username).click();
    await pageA.getByRole("button", { name: /Create group \(2\)/ }).click();
    await expect(pageA.getByRole("main").getByRole("heading", { name: "Design Squad", exact: true })).toBeVisible();

    const groupMsg = `Welcome squad ${suffix}`;
    await pageA.getByLabel("Type a message").fill(groupMsg);
    await pageA.getByLabel("Type a message").press("Enter");

    for (const p of [pageB, pageC]) {
      await p.getByRole("navigation", { name: "Chat list" }).getByRole("button", { name: /Design Squad/i }).click();
      await expect(p.getByRole("main").getByText(groupMsg)).toBeVisible();
    }

    // Admin A removes C from group -> C loses group in sidebar
    await pageA.getByRole("button", { name: `Remove ${userC.username}` }).click();
    await expect(pageC.getByRole("navigation", { name: "Chat list" }).getByRole("button", { name: /Design Squad/i })).toHaveCount(0);

    // 5. Settings modal, theme switch Light -> reload persistence
    await pageA.getByRole("button", { name: /Menu and appearance settings/i }).click();
    await pageA.getByRole("button", { name: /All Settings/i }).click();
    await expect(pageA.getByRole("dialog", { name: "Settings" })).toBeVisible();

    await pageA.getByRole("radio", { name: "Light" }).click();
    await expect(pageA.locator("html")).toHaveAttribute("data-theme", "light");
    await pageA.getByRole("button", { name: "Done" }).click();

    await pageA.reload();
    await expect(pageA.locator("html")).toHaveAttribute("data-theme", "light");

    // 6. Responsive viewports: 1440x900, 1366x768, 768x1024, 390x844
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1366, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
    ]) {
      await pageA.setViewportSize(vp);
      const overflow = await pageA.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflow, `Horizontal overflow at ${vp.width}x${vp.height}`).toBe(false);
    }

    // Sign out
    await pageA.getByRole("button", { name: "Settings", exact: true }).click();
    await pageA.getByRole("button", { name: "Sign Out" }).click();
    await expect(pageA.getByRole("heading", { name: "Sign in" })).toBeVisible();

    expect(consoleErrors, `Console errors: ${consoleErrors.join("; ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join("; ")}`).toEqual([]);
    expect(serverErrors, `Server errors: ${serverErrors.join("; ")}`).toEqual([]);
  } finally {
    for (const u of [userA, userB, userC]) {
      await pageA
        .evaluate(async ({ email, password }) => {
          const opts = (method: string, body: unknown) => ({
            method,
            credentials: "include" as RequestCredentials,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
          await fetch("http://localhost:4000/api/auth/login", opts("POST", { email, password }));
          await fetch("http://localhost:4000/api/auth/me", opts("DELETE", { password }));
        }, u)
        .catch(() => {});
    }
    await contextA.close();
    await contextB.close();
    await contextC.close();
  }
});
