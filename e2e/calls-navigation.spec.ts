import { expect, test } from "@playwright/test";

test("Calls navigation and history fit the desktop and narrow mobile layouts", async ({ page }) => {
  const isMobile = test.info().project.name === "mobile-chrome";

  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });

  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const headers = {
      "access-control-allow-origin": "http://127.0.0.1:5173",
      "access-control-allow-credentials": "true",
    };
    if (pathname === "/api/auth/me") {
      await route.fulfill({
        json: { user: { id: "responsive-user", username: "test-user", email: "test@example.test" } },
        headers,
      });
    } else if (pathname === "/api/conversations") {
      await route.fulfill({ json: { conversations: [] }, headers });
    } else if (pathname === "/api/calls/history") {
      await route.fulfill({ json: { calls: [], total: 0, hasMore: false }, headers });
    } else {
      await route.fulfill({ status: 404, json: { error: "Not found" }, headers });
    }
  });

  await page.goto("/");
  const callsNavigation = isMobile
    ? page.getByRole("navigation", { name: "Primary navigation" })
    : page.getByRole("navigation", { name: "Workspace sections" });
  const callsButton = callsNavigation.getByRole("button", { name: "Calls" });

  await expect(callsButton).toBeVisible();
  await callsButton.click();
  await expect(page.getByRole("heading", { name: "Calls", exact: true })).toBeVisible();
  await expect(page.getByText("No calls recorded yet.")).toBeVisible();
  await expect(callsButton).toHaveAttribute("aria-current", "page");

  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth
  );
  expect(hasHorizontalOverflow).toBe(false);
});
