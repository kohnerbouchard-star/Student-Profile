import { expect, test } from "@playwright/test";

async function openProgression(page) {
  await page.goto("/?preview=1#progression");
  await expect(page.locator(".player-terminal-progression-page")).toBeVisible();
}

test("Progression renders bounded public data without page overflow", async ({ page }) => {
  await openProgression(page);
  await expect(page.getByRole("heading", { name: "Progression" })).toBeVisible();
  await expect(page.locator(".player-terminal-level-orb")).toHaveText(/\d+/);
  await expect(page.getByRole("progressbar", { name: "Level progress" })).toBeVisible();
  await expect(page.getByText(/Next at [\d,]+ XP|Maximum level reached/)).toBeVisible();
  await expect(page.getByText("Skill points", { exact: true })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("Progression tabs, requirements, and command controls remain keyboard reachable", async ({ page }) => {
  await openProgression(page);
  const skillsTab = page.getByRole("tab", { name: "Skills" });
  await skillsTab.focus();
  await page.keyboard.press("Enter");
  await expect(skillsTab).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".player-terminal-skills-panel")).toBeVisible();
  await expect(page.getByText(/Unlocks.*material.planning guidance/i)).toBeVisible();
  await expect(page.getByText(/Requires |No prerequisite skill/).first()).toBeVisible();
  const unlock = page.locator("[data-player-skill-unlock]").first();
  await expect(unlock).toBeVisible();
  await expect(unlock).toBeEnabled();
  await expect(unlock).toHaveAttribute("data-player-skill-unlock", "skl_workshop_basics_v1");
  const market = page.locator("article").filter({ hasText: "Market Literacy" });
  await expect(market.getByText("Benefit unavailable", { exact: true })).toBeVisible();
  await expect(market.locator("[data-player-skill-unlock]")).toHaveCount(0);
  const retained = page.locator("article").filter({ hasText: "Enterprise Basics" });
  await expect(retained.getByText("Previously unlocked. Its benefit is unavailable.")).toBeVisible();
  await expect(retained.getByRole("button", { name: "Unlock" })).toHaveCount(0);

  const achievementsTab = page.getByRole("tab", { name: "Achievements" });
  await achievementsTab.focus();
  await page.keyboard.press("Enter");
  await expect(achievementsTab).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".player-terminal-achievements-panel")).toBeVisible();
});
