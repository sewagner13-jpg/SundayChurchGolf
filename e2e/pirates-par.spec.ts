import { expect, test, type Page } from "@playwright/test";

const DAY_ONE: Array<[string, number]> = [
  ["Charlie", 1], ["Trevor", 1], ["Tony", 1], ["Eddie", 1],
  ["Albert", 2], ["Dave", 2], ["Sean", 2], ["Devin", 2],
  ["Griff", 3], ["Ross", 3], ["Julien", 3], ["Gene", 3],
  ["Scott", 4], ["Steve", 4], ["Mike", 4], ["Al", 4],
];

async function assignDayOne(page: Page) {
  for (const [name, team] of DAY_ONE) {
    await page.getByLabel(`Team for ${name}`, { exact: true }).selectOption(String(team));
  }
}

test("Pirate's Par setup builds the sheet lineup with team handicaps and reports save outcome", async ({ page }) => {
  await page.goto("/e2e/pirates-par");
  const setup = page.getByTestId("pirates-par-setup");
  const save = setup.getByRole("button", { name: "Create Teams" });

  await expect(setup.getByLabel("Trip handicap for Albert", { exact: true })).toHaveValue("19");
  await expect(save).toBeDisabled();
  await expect(setup.getByText("Assign every player to a team (16 unassigned).")).toBeVisible();

  await assignDayOne(page);
  for (const [team, hcp] of [[1, 43], [2, 46], [3, 46], [4, 46]] as const) {
    await expect(setup.getByTestId(`pirates-team-${team}`)).toContainText(`HCP ${hcp}`);
  }
  await expect(save).toBeEnabled();

  await save.click();
  await expect(setup.getByRole("button", { name: "Saving lineup…" })).toHaveAttribute("aria-busy", "true");
  await expect(setup.getByText("Lineup saved. Lock teams to start the round.")).toBeVisible();
  await expect(save).toBeEnabled();

  await setup.getByRole("textbox").first().fill("Fail trip");
  await save.click();
  await expect(setup.getByRole("alert")).toHaveText("Fixture save failed");
  await expect(save).toBeEnabled();
});

test("Pirate's Par standings show team net places, low net, and scratch skins", async ({ page }) => {
  await page.goto("/e2e/pirates-par");
  const standings = page.getByTestId("pirates-par-standings");

  await expect(standings.getByText("Daily team net (live)")).toBeVisible();
  // Fixture scores leave Teams 1, 3 and 4 tied at 275: they pool 1st + 2nd ($600) for $200 each.
  await expect(standings.getByText(/^1st \(T\) · Team \d/)).toHaveCount(3);
  await expect(standings.getByText(/^4th · Team 2/)).toBeVisible();
  await expect(standings.getByText("$200", { exact: true })).toHaveCount(3);
  await expect(standings.getByText("Top 5 low net")).toBeVisible();
  await expect(standings.getByText("Scratch skins · $266.67 pot")).toBeVisible();
  for (const [hole, winner] of [[3, "Tony"], [4, "Tony"], [5, "Tony"], [7, "Dave"], [12, "Ross"], [15, "Al"]] as const) {
    await expect(standings.getByTestId("pirates-par-scratch-skins").getByText(`Hole ${hole} · ${winner}`, { exact: true })).toBeVisible();
  }
  await expect(standings.getByTestId("pirates-par-net-skins")).toContainText("Net skins · $125 donated pot");
  const ctp = standings.getByTestId("pirates-par-ctp");
  await expect(ctp).toContainText("Closest to pin · $160 donated pot");
  await expect(ctp.getByText("Hole 3 · Tony", { exact: true })).toBeVisible();
  await expect(ctp.getByText("Hole 11 · winner not entered", { exact: true })).toBeVisible();
  await expect(standings.getByText("Projected day payouts")).toBeVisible();
});

test("Pirate's Par fixture fits a phone screen without page-level horizontal scroll", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/e2e/pirates-par");
  await expect(page.getByTestId("pirates-par-standings")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
