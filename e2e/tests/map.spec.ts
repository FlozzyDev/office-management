import { expect, test } from "@playwright/test";
import { getFloor, watchErrors } from "./helpers";

test("a demo floor map renders", async ({ page, request }) => {
	const floor = await getFloor(request, "Floor 5");
	const errors = watchErrors(page);
	await page.goto(`/maps/${floor._id}`);
	const canvas = page.locator("canvas").first();
	await expect(canvas).toBeVisible({ timeout: 30_000 });
	const box = await canvas.boundingBox();
	expect(box?.width ?? 0).toBeGreaterThan(300);
	expect(box?.height ?? 0).toBeGreaterThan(300);
	await expect(page.getByRole("img", { name: "Map of Floor 5" })).toBeVisible();
	expect(errors).toEqual([]);
});
