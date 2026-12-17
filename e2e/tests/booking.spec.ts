import { expect, test } from "@playwright/test";
import { getDesks, getFloor, todayUtc } from "./helpers";

interface Reservation {
	_id: string;
	space_id: string;
	status: string;
	check_in_status: string;
}

test("book a desk on the map, find it in My reservations and check in", async ({
	page,
	request,
}) => {
	const floor = await getFloor(request, "Floor 1");
	const [desk] = await getDesks(request, floor._id);
	expect(desk).toBeTruthy();
	const date = todayUtc();
	const mine = async () => {
		const res = await request.get(`/api/reservations/my?date_from=${date}&date_to=${date}`);
		expect(res.ok()).toBeTruthy();
		return ((await res.json()) as Reservation[]).filter(
			(r) => r.space_id === desk._id && r.status !== "cancelled",
		);
	};
	expect(await mine()).toHaveLength(0);

	try {
		await page.goto(`/maps/${floor._id}?spaceId=${desk._id}&date=${date}`);
		const reserve = page.getByTestId("timeline-reserve-button");
		await expect(reserve).toBeEnabled({ timeout: 30_000 });
		await reserve.click();
		const dialog = page.getByRole("heading", { name: `Reserve ${desk.label}` });
		await expect(dialog).toBeVisible();
		await page.getByRole("button", { name: "Reserve", exact: true }).click();
		await expect(dialog).toHaveCount(0, { timeout: 15_000 });
		await expect.poll(async () => (await mine()).length).toBe(1);

		await page.goto("/my-dashboard");
		const details = page.getByRole("button", { name: "View Details" });
		await expect(details.first()).toBeVisible({ timeout: 20_000 });
		await details.first().click();
		await expect(page.getByText("Back to Reservations")).toBeVisible();
		await expect(page.getByText(desk.label).first()).toBeVisible();

		// The banner at the top and the detail panel both offer it; use the detail panel.
		await page.getByRole("button", { name: "Check In", exact: true }).last().click();
		await expect.poll(async () => (await mine())[0]?.check_in_status).toBe("checked_in");
	} finally {
		for (const r of await mine()) await request.delete(`/api/reservations/${r._id}`);
	}
});
