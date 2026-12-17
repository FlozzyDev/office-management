import { expect, test } from "@playwright/test";

const CSV = [
	"email,name,department",
	"ann.lee@example.com,Ann Lee,Sales",
	"bo.chen@example.com,Bo Chen,",
	"not-an-email,Broken Row,",
].join("\n");

test("the CSV import page previews a file", async ({ page }) => {
	await page.goto("/users/import");
	await expect(page.getByRole("heading", { name: "Import users (CSV)" })).toBeVisible({
		timeout: 20_000,
	});
	await page.locator('input[type="file"]').setInputFiles({
		name: "people.csv",
		mimeType: "text/csv",
		buffer: Buffer.from(CSV),
	});
	await expect(page.getByText("people.csv")).toBeVisible();
	await page.getByText("Create missing departments").click();
	await page.getByRole("button", { name: "Preview", exact: true }).click();

	await expect(page.getByText("2. Review and apply")).toBeVisible({ timeout: 15_000 });
	await expect(page.getByRole("cell", { name: "ann.lee@example.com" })).toBeVisible();
	await expect(page.getByRole("cell", { name: "bo.chen@example.com" })).toBeVisible();
	await expect(page.getByText("invalid_email")).toBeVisible();
	await expect(page.getByText("New departments: Sales")).toBeVisible();
});
