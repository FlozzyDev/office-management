import { expect, test } from "@playwright/test";
import { MEMBER_URL } from "../playwright.config";

test.use({ baseURL: MEMBER_URL });

test("a member is signed in without admin permissions", async ({ request }) => {
	const me = await (await request.get("/api/me")).json();
	expect(me.email).toBe("member@example.com");
	expect(me.permissions).not.toContain("view_admin");
	const res = await request.patch("/api/settings", { data: { name: "Taken over" } });
	expect(res.status()).toBe(403);
});

const ADMIN_PAGES = [
	{ path: "/settings/organization", landsOn: /\/my-dashboard$/ },
	{ path: "/reservations", landsOn: /\/my-dashboard$/ },
	{ path: "/roles", landsOn: /\/my-dashboard$/ },
	// Members may read the directory, so the import page sends them back to it.
	{ path: "/users/import", landsOn: /\/users$/ },
];

for (const { path, landsOn } of ADMIN_PAGES) {
	test(`a member is sent away from ${path}`, async ({ page }) => {
		await page.goto(path);
		await expect(page).toHaveURL(landsOn, { timeout: 20_000 });
		await expect(page.getByRole("navigation").getByRole("button", { name: "Users" })).toBeVisible();
		await expect(
			page.getByRole("navigation").getByRole("button", { name: "Settings" }),
		).toHaveCount(0);
		await expect(
			page.getByRole("navigation").getByRole("button", { name: "Reservations" }),
		).toHaveCount(0);
	});
}
