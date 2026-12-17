import { expect, test } from "@playwright/test";
import { watchErrors } from "./helpers";

test("the owner lands on the dashboard", async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto("/");
	await expect(page).toHaveURL(/\/my-dashboard$/);
	await expect(page.getByTestId("dashboard-greeting")).toBeVisible({ timeout: 20_000 });
	await expect(
		page.getByRole("navigation").getByRole("button", { name: "Settings" }),
	).toBeVisible();
	expect(errors).toEqual([]);
});
