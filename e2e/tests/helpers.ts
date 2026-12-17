import { type APIRequestContext, type Page, expect } from "@playwright/test";

export interface Place {
	_id: string;
	name: string;
	type: string;
}

export interface Space {
	_id: string;
	label: string;
	space_type_id: string;
	is_reservable: boolean;
}

export const DESK_TYPE = "000000000000000000000001";

export function todayUtc(): string {
	return new Date().toISOString().slice(0, 10);
}

export async function getFloor(request: APIRequestContext, name: string): Promise<Place> {
	const res = await request.get("/api/places?type=Floor");
	expect(res.ok()).toBeTruthy();
	const floor = ((await res.json()) as Place[]).find((p) => p.name === name);
	expect(floor, `demo floor "${name}" is missing`).toBeTruthy();
	return floor as Place;
}

export async function getDesks(request: APIRequestContext, floorId: string): Promise<Space[]> {
	const res = await request.get(`/api/spaces/by-place/${floorId}`);
	expect(res.ok()).toBeTruthy();
	return ((await res.json()) as Space[]).filter(
		(s) => s.space_type_id === DESK_TYPE && s.is_reservable,
	);
}

/** Collects uncaught page errors and console errors for a test to assert on. */
export function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
	});
	return errors;
}
