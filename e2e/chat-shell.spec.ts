import { expect, test } from "@playwright/test";

test("authenticated chat shell exposes real conversation controls", async ({ page, request }) => {
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const first = { username: `e2e_a_${suffix}`, email: `e2e_a_${suffix}@example.test`, password: "Password123!" };
  const second = { username: `e2e_b_${suffix}`, email: `e2e_b_${suffix}@example.test`, password: "Password123!" };
  try {
    await page.goto("/");
    await page.getByRole("button", { name: /new here/i }).click();
    await page.getByLabel("Username").fill(first.username);
    await page.getByLabel("Email").fill(first.email);
    await page.getByLabel("Password").fill(first.password);
    await page.getByRole("button", { name: /create account/i }).click();
    await expect(page.getByRole("complementary", { name: "Chats sidebar" }).getByText("Chats", { exact: true })).toBeVisible();

    const secondResponse = await request.post("http://127.0.0.1:4000/api/auth/register", { data: second });
    expect(secondResponse.ok()).toBeTruthy();
    if (test.info().project.name === "mobile-chrome") await page.getByRole("button", { name: "Open chats" }).click();
    await page.getByPlaceholder("Search").fill(second.username);
    await page.getByRole("option", { name: new RegExp(second.username) }).click();
    await expect(page.getByLabel("Type a message")).toBeVisible();
    await page.getByLabel("Type a message").fill("Hello from the shell test");
    await page.getByLabel("Type a message").press("Enter");
    await expect(page.getByRole("main").getByText("Hello from the shell test", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Show contact details" }).click();
    await expect(page.getByRole("complementary", { name: "Contact details" })).toHaveClass(/open/);
    await page.getByRole("button", { name: "Close contact details" }).click();
    await page.getByRole("button", { name: "Toggle Ghost Mode" }).click();
    await expect(page.locator(".ghost-settings").getByText("Ghost Mode", { exact: true })).toBeVisible();
    if (test.info().project.name === "mobile-chrome") await expect(page.locator(".bottom-nav")).toBeVisible();
  } finally {
    await page.evaluate(async ({ firstPassword, secondEmail, secondPassword }) => {
      const options = (method: string, body: unknown) => ({ method, credentials: "include" as RequestCredentials, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      await fetch("http://localhost:4000/api/auth/me", options("DELETE", { password: firstPassword }));
      await fetch("http://localhost:4000/api/auth/login", options("POST", { email: secondEmail, password: secondPassword }));
      await fetch("http://localhost:4000/api/auth/me", options("DELETE", { password: secondPassword }));
    }, { firstPassword: first.password, secondEmail: second.email, secondPassword: second.password }).catch(() => {});
  }
});
