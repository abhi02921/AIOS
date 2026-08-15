import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";

test.describe("AIOS navigation", () => {
  test("dashboard loads with accessible shell", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Main navigation" }),
    ).toBeVisible();

    const accessibilityScanResults = await new AxeBuilder({ page })
      .exclude("#main-content")
      .analyze();
    expect(accessibilityScanResults.violations).toEqual([]);
  });

  test("workflows list is reachable", async ({ page }) => {
    await page.goto("/workflows");
    await expect(
      page.getByRole("heading", { name: "Workflows" }),
    ).toBeVisible();
  });

  test("templates page loads", async ({ page }) => {
    await page.goto("/templates");
    await expect(
      page.getByRole("heading", { name: "Templates" }),
    ).toBeVisible();
  });

  test("agents page loads", async ({ page }) => {
    await page.goto("/agents");
    await expect(page.getByRole("heading", { name: "Agents" })).toBeVisible();
  });

  test("settings providers section visible", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByText("Model providers")).toBeVisible();
    await expect(page.getByText(/No secrets are stored/)).toBeVisible();
  });

  test("command palette opens with keyboard shortcut", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.keyboard.press("Meta+k");
    await expect(
      page.getByRole("dialog", { name: "Command palette" }),
    ).toBeVisible();
    await expect(page.getByLabel("Search commands")).toBeFocused();
  });

  test("runs page has status filter", async ({ page }) => {
    await page.goto("/runs");
    await expect(page.getByRole("heading", { name: "Runs" })).toBeVisible();
    await expect(page.getByLabel("Filter by status")).toBeVisible();
  });

  test("approvals inbox loads", async ({ page }) => {
    await page.goto("/approvals");
    await expect(
      page.getByRole("heading", { name: "Approvals" }),
    ).toBeVisible();
  });

  test("consumer trigger page is standalone", async ({ page }) => {
    await page.goto("/run/01900000-0000-7000-8000-00000000ffff");
    await expect(page.getByText("Workflow trigger")).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Main navigation" }),
    ).toHaveCount(0);
  });

  test("teams and tools pages load", async ({ page }) => {
    await page.goto("/teams");
    await expect(page.getByRole("heading", { name: "Teams" })).toBeVisible();
    await page.goto("/tools");
    await expect(page.getByRole("heading", { name: "Tools" })).toBeVisible();
  });
});
