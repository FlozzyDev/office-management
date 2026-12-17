import { request } from "@playwright/test";
import { OWNER_URL } from "./playwright.config";

const OPEN_ALL_DAY = { isOpen: true, start: "00:00", end: "23:59" };
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export default async function globalSetup() {
	const api = await request.newContext({ baseURL: OWNER_URL });
	const check = async (res: Awaited<ReturnType<typeof api.post>>, what: string) => {
		if (!res.ok()) throw new Error(`${what}: ${res.status()} ${await res.text()}`);
		return res.json();
	};
	await check(await api.post("/api/setup/sync-library"), "sync library");
	const demo = (await check(await api.post("/api/setup/demo"), "seed demo")) as {
		site: { _id: string };
	};
	await check(
		await api.patch("/api/settings", { data: { setupCompleted: true } }),
		"complete setup",
	);
	// Open every day around the clock so booking and check-in work at any hour.
	await check(
		await api.put(`/api/places/${demo.site._id}/working-hours`, {
			data: {
				timezone: "UTC",
				schedule: Object.fromEntries(DAYS.map((day) => [day, OPEN_ALL_DAY])),
			},
		}),
		"set working hours",
	);
	await api.dispose();
}
