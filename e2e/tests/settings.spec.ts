import { expect, test } from "@playwright/test";

test("a new organization name is saved and shown after a reload", async ({ page, request }) => {
	const name = `Acme ${Date.now()}`;
	await page.goto("/settings/organization");
	const field = page.getByLabel("Organization Name");
	await expect(field).toBeVisible({ timeout: 20_000 });
	await field.fill(name);
	await page.getByRole("button", { name: "Save Changes" }).click();

	await expect
		.poll(
			async () => ((await (await request.get("/api/settings")).json()) as { name: string }).name,
		)
		.toBe(name);
	await page.reload();
	await expect(page.getByLabel("Organization Name")).toHaveValue(name, { timeout: 20_000 });
});
