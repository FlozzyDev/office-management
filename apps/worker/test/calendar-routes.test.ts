import { describe, expect, it } from "vitest";
import {
	ROOM_CAL,
	googleEnv,
	insertBooking,
	linkRoom,
	reservationRow,
	spaceRow,
	useFakeGoogle,
} from "./calendar-fixtures";
import { MEMBER, ROOM_TYPE, seedOffice, seedSpace, seedUser } from "./fixtures";
import { api, json } from "./helpers";

const fake = useFakeGoogle();
const BASE = "/api/admin/google-calendar-sync";

function call(path: string, opts: { as?: string; method?: string; body?: unknown } = {}) {
	const spy = googleEnv();
	const { GOOGLE_SA_KEY, GOOGLE_BOT_USER, JOBS } = spy.env;
	const res = api(`${BASE}${path}`, { ...opts, env: { GOOGLE_SA_KEY, GOOGLE_BOT_USER, JOBS } });
	return { res, jobs: spy.jobs };
}

describe("calendar settings routes", () => {
	it("reports whether the credentials are set without returning them", async () => {
		const body = await json(await call("/status").res);
		expect(body).toEqual({
			configured: true,
			botUser: "booking-bot@example.com",
			adminUser: "booking-bot@example.com",
		});
		expect(JSON.stringify(body)).not.toContain("private_key");
	});

	it("lists room calendars and marks the ones already linked", async () => {
		const { google } = fake;
		const office = await seedOffice();
		await linkRoom(office.room._id);
		google.setResources([
			{ resourceId: "r1", resourceEmail: ROOM_CAL, resourceName: "Room 1", capacity: 6 },
			{
				resourceId: "r2",
				resourceEmail: "room-2@resource.calendar.google.com",
				resourceName: "Room 2",
			},
		]);
		const res = await call("/resource-calendars").res;
		expect(res.status).toBe(200);
		expect((await json(res)).calendars).toEqual([
			{
				resourceId: "r1",
				calendarId: ROOM_CAL,
				name: "Room 1",
				capacity: 6,
				buildingId: null,
				floorName: null,
				resourceType: null,
				linkedSpaceId: office.room._id,
				linkedSpaceName: "R1",
			},
			expect.objectContaining({
				calendarId: "room-2@resource.calendar.google.com",
				linkedSpaceId: null,
			}),
		]);
		expect(google.calls[0]?.url.hostname).toBe("admin.googleapis.com");
	});

	it("explains a refused room listing", async () => {
		fake.google.fail("GET", /resources\/calendars$/, 403, "Not Authorized");
		const res = await call("/resource-calendars").res;
		expect(res.status).toBe(502);
		expect((await json(res)).error).toContain("Directory scope");
	});

	it("links a room, sends its upcoming bookings and queues a first pull", async () => {
		const office = await seedOffice();
		const upcoming = await insertBooking(office.room, {
			date: "2099-01-05",
			isAllDay: true,
			syncStatus: "not_linked",
		});
		const { res, jobs } = call(`/spaces/${office.room._id}/calendar`, {
			method: "PUT",
			body: { resourceId: "r1", calendarId: ROOM_CAL },
		});
		expect((await res).status).toBe(200);
		expect(await json(await res)).toEqual({ success: true });
		expect(await spaceRow(office.room._id)).toMatchObject({
			gcalEnabled: true,
			gcalResourceId: "r1",
			gcalCalendarId: ROOM_CAL,
		});
		expect((await reservationRow(upcoming)).syncStatus).toBe("pending");
		expect(jobs).toEqual([
			{ type: "calendar.push", reservationId: upcoming, action: "create" },
			{ type: "calendar.pull", spaceId: office.room._id },
		]);

		const status = await json(await call(`/spaces/${office.room._id}/calendar/status`).res);
		expect(status).toMatchObject({
			linked: true,
			enabled: true,
			calendarId: ROOM_CAL,
			resourceId: "r1",
		});
	});

	it("refuses a desk and a calendar linked to another room", async () => {
		const office = await seedOffice();
		const desk = await call(`/spaces/${office.desk._id}/calendar`, {
			method: "PUT",
			body: { resourceId: "r1", calendarId: ROOM_CAL },
		}).res;
		expect(desk.status).toBe(400);

		await linkRoom(office.room._id);
		const other = await seedSpace(office.floor._id, { space_type_id: ROOM_TYPE, label: "R2" });
		const taken = await call(`/spaces/${other._id}/calendar`, {
			method: "PUT",
			body: { resourceId: "r1", calendarId: ROOM_CAL },
		}).res;
		expect(taken.status).toBe(409);
		expect((await json(taken)).error).toContain("R1");
	});

	it("unlinks a room and reports it unlinked", async () => {
		const office = await seedOffice();
		await linkRoom(office.room._id, ROOM_CAL, "token");
		const res = await call(`/spaces/${office.room._id}/calendar`, { method: "DELETE" }).res;
		expect(res.status).toBe(200);
		expect(await spaceRow(office.room._id)).toMatchObject({
			gcalEnabled: null,
			gcalCalendarId: null,
			gcalLastSyncToken: null,
		});
		expect(await json(await call(`/spaces/${office.room._id}/calendar/status`).res)).toEqual({
			linked: false,
		});
		const again = await call(`/spaces/${office.room._id}/calendar`, { method: "DELETE" }).res;
		expect(again.status).toBe(404);
	});

	it("queues a pull for sync now, for one room or all", async () => {
		const office = await seedOffice();
		const one = call(`/spaces/${office.room._id}/calendar/sync`, { method: "POST" });
		expect((await one.res).status).toBe(400);

		await linkRoom(office.room._id);
		const linked = call(`/spaces/${office.room._id}/calendar/sync`, { method: "POST" });
		expect((await linked.res).status).toBe(200);
		expect(linked.jobs).toEqual([{ type: "calendar.pull", spaceId: office.room._id }]);

		const all = call("/sync", { method: "POST" });
		expect(await json(await all.res)).toEqual({ success: true, spaces: 1 });
		expect(all.jobs).toHaveLength(1);
	});

	it("says how to set the credentials when they are missing", async () => {
		const office = await seedOffice();
		const res = await api(`${BASE}/spaces/${office.room._id}/calendar`, {
			method: "PUT",
			body: { resourceId: "r1", calendarId: ROOM_CAL },
			env: { GOOGLE_SA_KEY: undefined, GOOGLE_BOT_USER: undefined },
		});
		expect(res.status).toBe(400);
		expect((await json(res)).error).toContain("wrangler");
	});

	it("refuses every route to a plain member", async () => {
		const office = await seedOffice();
		await seedUser(MEMBER);
		const routes: [string, string, unknown?][] = [
			["GET", "/status"],
			["GET", "/resource-calendars"],
			["PUT", `/spaces/${office.room._id}/calendar`, { resourceId: "r1", calendarId: ROOM_CAL }],
			["DELETE", `/spaces/${office.room._id}/calendar`],
			["POST", `/spaces/${office.room._id}/calendar/sync`],
			["POST", "/sync"],
			["GET", `/spaces/${office.room._id}/calendar/status`],
		];
		for (const [method, path, body] of routes) {
			const res = await call(path, { as: MEMBER, method, body }).res;
			expect(res.status, `${method} ${path}`).toBe(403);
		}
		expect(fake.google.calls).toHaveLength(0);
	});
});
