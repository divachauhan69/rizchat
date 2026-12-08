import { expect, test } from "@playwright/test";

test("rich messaging E2E: emoji cursor insertion, stickers, attachments, @mentions, drag-to-reply, reactions & context menu", async ({
  browser,
  request,
}) => {
  test.skip(
    test.info().project.name !== "chromium",
    "Runs full 3-user rich messaging workflow across desktop and mobile viewports"
  );
  test.setTimeout(60000);

  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const userA = {
    username: `rm_a_${suffix}`,
    email: `rm_a_${suffix}@example.test`,
    password: "Password123!",
  };
  const userB = {
    username: `rm_b_${suffix}`,
    email: `rm_b_${suffix}@example.test`,
    password: "Password123!",
  };
  const userC = {
    username: `rm_c_${suffix}`,
    email: `rm_c_${suffix}@example.test`,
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

    // Create a 3-user group
    await pageA
      .getByRole("complementary", { name: "Chats sidebar" })
      .getByRole("button", { name: "Create group" })
      .click();
    await pageA.getByLabel("Group name").fill("Rich Squad");
    await pageA.getByPlaceholder("Filter people…").fill(suffix);
    await pageA.getByRole("dialog", { name: "Create a group" }).getByText(userB.username).click();
    await pageA.getByRole("dialog", { name: "Create a group" }).getByText(userC.username).click();
    await pageA.getByRole("button", { name: /Create group \(2\)/ }).click();
    await expect(pageA.getByRole("main").getByRole("heading", { name: "Rich Squad", exact: true })).toBeVisible();

    for (const p of [pageB, pageC]) {
      await p.getByRole("navigation", { name: "Chat list" }).getByRole("button", { name: /Rich Squad/i }).click();
    }

    // Test A: Emoji search & cursor-position insertion
    const composerA = pageA.getByLabel("Type a message");
    await composerA.fill("Hello world");
    await composerA.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(6, 6));
    await pageA.getByRole("button", { name: "Add emoji" }).click();
    await pageA.getByLabel("Search emojis").fill("rocket");
    await pageA.getByRole("gridcell", { name: "🚀" }).click();
    await pageA.getByRole("button", { name: "Close emoji picker" }).click();
    await expect(composerA).toHaveValue("Hello 🚀world");
    await composerA.press("Enter");
    await expect(pageB.getByRole("main").getByText("Hello 🚀world")).toBeVisible();

    // Test B: GIF picker graceful fallback when provider key not configured
    await pageA.getByRole("button", { name: "Send GIF" }).click();
    await expect(pageA.getByText("GIF Provider Not Configured", { exact: true })).toBeVisible();
    await pageA.getByRole("button", { name: "Close GIF picker" }).click();

    // Test C: Sticker picker & persistence
    await pageA.getByRole("button", { name: "Send sticker" }).click();
    await pageA.getByRole("button", { name: "Send sticker Hello wave" }).click();
    await expect(pageB.getByRole("main").getByAltText("Hello wave")).toBeVisible();

    // Test D: File & Image upload (PNG + PDF)
    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    const validPdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n", "utf8");
    await pageA.locator('input[type="file"]').setInputFiles([
      { name: "glass-shot.png", mimeType: "image/png", buffer: validPng },
      { name: "spec.pdf", mimeType: "application/pdf", buffer: validPdf },
    ]);
    await expect(pageA.getByText(`Ready · ${validPng.length} B`)).toBeVisible();
    await expect(pageA.getByText(`Ready · ${validPdf.length} B`)).toBeVisible();
    await pageA.getByRole("button", { name: "Send message" }).click();
    await expect(pageB.getByRole("main").getByText("spec.pdf")).toBeVisible();
    await expect(pageB.getByRole("main").getByRole("button", { name: "View image glass-shot.png" })).toBeVisible();

    // Test E: @Mentions autocomplete & formatting
    await composerA.fill(`@${userB.username.slice(0, 6)}`);
    await pageA.getByRole("option", { name: new RegExp(userB.username) }).click();
    await composerA.type("check this");
    await composerA.press("Enter");
    await expect(pageB.getByRole("main").getByText(`@${userB.username}`)).toBeVisible();

    // Test F: Drag-to-reply + clickable quote navigation
    const targetBubble = pageB.getByRole("main").getByText("Hello 🚀world");
    const box = await targetBubble.boundingBox();
    expect(box).toBeTruthy();
    await pageB.mouse.move(box!.x + 20, box!.y + box!.height / 2);
    await pageB.mouse.down();
    await pageB.mouse.move(box!.x + 95, box!.y + box!.height / 2, { steps: 6 });
    await pageB.mouse.up();
    await expect(pageB.getByText(`Replying to ${userA.username}`)).toBeVisible();
    await pageB.getByLabel("Type a message").fill("Replying via drag!");
    await pageB.getByLabel("Type a message").press("Enter");
    await expect(pageA.getByRole("main").getByText("Replying via drag!")).toBeVisible();
    await pageA.getByRole("main").getByRole("button", { name: new RegExp(userA.username) }).first().click();

    // Test G: Reactions via context menu & persistence after reload
    const replyMsg = pageA.getByRole("main").getByText("Replying via drag!");
    await replyMsg.click({ button: "right" });
    await pageA.getByRole("menuitem", { name: "React with ❤️" }).click();
    await expect(pageB.getByRole("main").getByRole("button", { name: /❤️ 1/ })).toBeVisible();

    await pageB.reload();
    await expect(pageB.getByRole("main").getByRole("button", { name: /❤️ 1/ })).toBeVisible();
    await expect(pageB.getByRole("main").getByAltText("Hello wave")).toBeVisible();
    await expect(pageB.getByRole("main").getByText("spec.pdf")).toBeVisible();

    // Verify Light theme + responsive viewports (zero horizontal overflow)
    await pageA.getByRole("button", { name: /Menu and appearance settings/i }).click();
    await pageA.getByRole("radio", { name: "Light" }).click();
    await expect(pageA.locator("html")).toHaveAttribute("data-theme", "light");

    for (const vp of [
      { width: 1440, height: 900 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
    ]) {
      await pageA.setViewportSize(vp);
      const overflow = await pageA.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflow, `Overflow at ${vp.width}x${vp.height}`).toBe(false);
    }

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
