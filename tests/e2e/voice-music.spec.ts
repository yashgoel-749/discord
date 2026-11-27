import { expect, test } from "@playwright/test";

const playlist = "37i9dQZF1DXcBWIGoYBM5M";
const track = "0Lr4kGOYn9l83EjuK6cZFQ";

test("voice room music is opt-in, accepts playlists, and stops without affecting the room", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const embeds: string[] = [];
  await page.route("https://open.spotify.com/embed/**", async (route) => {
    embeds.push(route.request().url());
    await route.fulfill({ contentType: "text/html", body: "<h1>Spotify player fixture</h1>" });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "The lounge", exact: true }).click();
  const toggle = page.getByRole("button", { name: "Spotify Only you" });
  await toggle.click();
  const link = page.getByLabel("Spotify song, album, or playlist link");
  await link.fill(`https://open.spotify.com.example/playlist/${playlist}`);
  await page.getByRole("button", { name: "Load player" }).click();
  await expect(
    page.getByRole("region", { name: "Voice room music" }).getByRole("alert"),
  ).toContainText("open.spotify.com");
  expect(embeds).toEqual([]);
  await expect(page.locator("iframe")).toHaveCount(0);

  await link.fill(` https://open.spotify.com/intl-de/playlist/${playlist}?si=share-token `);
  await page.getByRole("button", { name: "Load player" }).click();
  const player = page.frameLocator('iframe[title="Spotify playlist player"]');
  await expect(player.getByRole("heading", { name: "Spotify player fixture" })).toBeVisible();
  expect(embeds).toEqual([`https://open.spotify.com/embed/playlist/${playlist}`]);
  await expect(page.getByRole("link", { name: "Open in Spotify" })).toHaveAttribute(
    "href",
    `https://open.spotify.com/playlist/${playlist}`,
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(page.getByRole("button", { name: "Join conversation" })).toBeVisible();

  await link.fill(`https://open.spotify.com/track/${track}`);
  await page.getByRole("button", { name: "Change music" }).click();
  const song = page.frameLocator('iframe[title="Spotify track player"]');
  await expect(song.getByRole("heading", { name: "Spotify player fixture" })).toBeVisible();
  await expect(page.getByTitle("Spotify playlist player")).toHaveCount(0);
  await page.getByRole("button", { name: "Stop music" }).click();
  await expect(page.getByTitle("Spotify track player")).toHaveCount(0);
  await expect(link).toBeFocused();

  await page.getByRole("button", { name: "Load player" }).click();
  await expect(page.getByTitle("Spotify track player")).toBeAttached();
  await toggle.click();
  await expect(page.getByTitle("Spotify track player")).toHaveCount(0);
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "general", exact: true }).click();
  await expect(toggle).toHaveCount(0);
});
