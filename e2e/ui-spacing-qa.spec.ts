import { expect, test } from "@playwright/test";

test("UI/UX spacing, padding, button bounds & responsiveness verification (Light/Dark + 6 viewports)", async ({
  browser,
  request,
}) => {
  test.skip(
    test.info().project.name !== "chromium",
    "Covers 6 viewports and computed CSS layout geometry in a single multi-user session"
  );
  test.setTimeout(75000);

  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const userA = {
    username: `uqa_${suffix}`,
    email: `uqa_${suffix}@example.test`,
    password: "Password123!",
  };
  const userB = {
    username: `uqb_${suffix}`,
    email: `uqb_${suffix}@example.test`,
    password: "Password123!",
  };

  for (const u of [userA, userB]) {
    const reg = await request.post("http://127.0.0.1:4000/api/auth/register", { data: u });
    expect(reg.ok()).toBeTruthy();
  }

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("response", (res) => {
    if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
  });

  try {
    await page.goto("/");
    await page.getByLabel("Email").fill(userA.email);
    await page.getByLabel("Password").fill(userA.password);
    await page.getByRole("button", { name: /enter rizchat/i }).click();
    await expect(page.getByRole("complementary", { name: "Chats sidebar" })).toBeVisible();
    consoleErrors.length = 0;

    // Create a group chat so InfoPanel displays Members, Add members, Invite Code & Leave group
    await page
      .getByRole("complementary", { name: "Chats sidebar" })
      .getByRole("button", { name: "Create group" })
      .click();
    await page.getByLabel("Group name").fill("UI Spacing QA Group");
    await page.getByPlaceholder("Filter people…").fill(suffix);
    await page.getByRole("dialog", { name: "Create a group" }).getByText(userB.username).click();
    await page.getByRole("button", { name: /Create group \(1\)/ }).click();
    await expect(page.getByRole("main").getByRole("heading", { name: "UI Spacing QA Group", exact: true })).toBeVisible();

    // Send text message + reply + PDF document to test bubble, quote, and attachment spacing
    await page.getByLabel("Type a message").fill("hello spacing check");
    await page.getByLabel("Type a message").press("Enter");
    await expect(page.getByRole("main").getByText("hello spacing check")).toBeVisible();

    const firstMsg = page.locator("[data-message-id]").first();
    await firstMsg.click({ button: "right" });
    await page.getByRole("menu", { name: "Message actions" }).getByRole("menuitem", { name: "Reply" }).click();
    await page.getByLabel("Type a message").fill("reply with balanced padding");
    await page.getByLabel("Type a message").press("Enter");
    await expect(page.getByRole("main").getByText("reply with balanced padding")).toBeVisible();

    const validPdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n", "utf8");
    await page.locator('input[type="file"]').setInputFiles({
      name: "RizChat_UI_Verification_Document_Filename.pdf",
      mimeType: "application/pdf",
      buffer: validPdf,
    });
    await expect(page.getByText(/Ready ·/)).toBeVisible();
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByRole("main").getByText("RizChat_UI_Verification_Document_Filename.pdf")).toBeVisible();

    // Verify computed CSS padding on text bubbles, quotes, Add members & InfoPanel bounds
    const metrics = await page.evaluate(() => {
      const sentBubble = Array.from(document.querySelectorAll(".bubble-sent"))[0] as HTMLElement | undefined;
      const sentStyle = sentBubble ? getComputedStyle(sentBubble) : null;

      const replyBubble = Array.from(document.querySelectorAll(".bubble-sent"))[1] as HTMLElement | undefined;
      const quoteBtn = replyBubble?.querySelector("button") as HTMLElement | undefined;
      const quoteStyle = quoteBtn ? getComputedStyle(quoteBtn) : null;

      const addBtn = Array.from(document.querySelectorAll("button")).find((b) =>
        b.textContent?.includes("Add members")
      ) as HTMLElement | undefined;
      const addStyle = addBtn ? getComputedStyle(addBtn) : null;

      const inviteBtn = Array.from(document.querySelectorAll("button")).find((b) =>
        b.textContent?.includes("Generate invite link code")
      ) as HTMLElement | undefined;
      const inviteStyle = inviteBtn ? getComputedStyle(inviteBtn) : null;

      const leaveBtn = Array.from(document.querySelectorAll("button")).find((b) =>
        b.textContent?.includes("Leave group")
      ) as HTMLElement | undefined;
      const leaveRect = leaveBtn?.getBoundingClientRect();
      const aside = leaveBtn?.closest("aside")?.getBoundingClientRect();

      return {
        bubblePadX: sentStyle ? parseFloat(sentStyle.paddingLeft) : 0,
        bubblePadY: sentStyle ? parseFloat(sentStyle.paddingTop) : 0,
        quotePadX: quoteStyle ? parseFloat(quoteStyle.paddingLeft) : 0,
        quotePadY: quoteStyle ? parseFloat(quoteStyle.paddingTop) : 0,
        addPadY: addStyle ? parseFloat(addStyle.paddingTop) : 0,
        addGap: addStyle ? parseFloat(addStyle.columnGap || addStyle.gap || "0") : 0,
        invitePadY: inviteStyle ? parseFloat(inviteStyle.paddingTop) : 0,
        leaveVisibleWithinAside: Boolean(
          leaveRect && aside && leaveRect.bottom <= aside.bottom + 1 && leaveRect.height >= 36
        ),
      };
    });

    expect(metrics.bubblePadX).toBeGreaterThanOrEqual(12);
    expect(metrics.bubblePadY).toBeGreaterThanOrEqual(8);
    expect(metrics.quotePadX).toBeGreaterThanOrEqual(10);
    expect(metrics.quotePadY).toBeGreaterThanOrEqual(6);
    expect(metrics.addPadY).toBeGreaterThanOrEqual(6);
    expect(metrics.addGap).toBeGreaterThanOrEqual(6);
    expect(metrics.invitePadY).toBeGreaterThanOrEqual(6);
    expect(metrics.leaveVisibleWithinAside).toBe(true);

    // Check Light & Dark modes cleanly
    await page.getByRole("button", { name: /Menu and appearance settings/i }).click();
    await page.getByRole("radio", { name: "Light" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

    await page.getByRole("button", { name: /Menu and appearance settings/i }).click();
    await page.getByRole("radio", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    // Check all 6 requested responsive viewports for zero unintended horizontal overflow
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1366, height: 768 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
      { width: 360, height: 800 },
    ]) {
      await page.setViewportSize(vp);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow, `Horizontal overflow at ${vp.width}x${vp.height}`).toBeLessThanOrEqual(2);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  } finally {
    await ctx.close();
  }
});
