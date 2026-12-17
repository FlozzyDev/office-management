import { verifyQRToken } from "@app/core-domain";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { auditLogs } from "../src/db/schema";
import { AOI_TYPE, MEMBER, ROOM_TYPE, seedSpace, seedTree } from "./fixtures";
import { api, db, json } from "./helpers";

const SECRET = "test-qr-secret";

describe("qr codes", () => {
	it("returns a signed token, a short code and SVG for a space", async () => {
		const { floor } = await seedTree();
		const space = await seedSpace(floor._id, { label: 'Desk <1> & "2"' });
		const res = await api(`/api/qr-codes/space/${space._id}`);
		expect(res.status).toBe(200);
		const qr = await json(res);

		const payload = await verifyQRToken(qr.token, SECRET);
		expect(payload).toMatchObject({ resourceId: space._id, resourceType: "space", version: 0 });
		expect(qr.shortCode).toMatch(/^[0-9A-F]{8}$/);
		expect(qr.checkInUrl).toBe(`http://localhost/checkin/scan/${qr.token}`);
		expect(qr.svgData).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
		expect(qr.svgData).toContain("<path");
		expect(qr.svgDownloadData).toContain(qr.shortCode);
		expect(qr.svgDownloadData).toContain("Desk &lt;1&gt; &amp; &quot;2&quot;");
		expect(qr.space).toMatchObject({ _id: space._id, place_id: floor._id });

		const again = await json(await api(`/api/qr-codes/space/${space._id}?format=svg`));
		expect(again.shortCode).toBe(qr.shortCode);
	});

	it("uses the configured app address in the check-in link", async () => {
		const { floor } = await seedTree();
		const space = await seedSpace(floor._id);
		const qr = await json(
			await api(`/api/qr-codes/space/${space._id}`, {
				env: { APP_URL: "https://office.example.workers.dev/" },
			}),
		);
		expect(qr.checkInUrl).toBe(`https://office.example.workers.dev/checkin/scan/${qr.token}`);
	});

	it("has no PNG output and no codes for a missing space", async () => {
		const { floor } = await seedTree();
		const space = await seedSpace(floor._id);
		expect((await api(`/api/qr-codes/space/${space._id}?format=png`)).status).toBe(400);
		expect((await api("/api/qr-codes/space/000000000000000000000000")).status).toBe(404);
	});

	it("regenerating raises the version and retires the old token", async () => {
		const { floor } = await seedTree();
		const space = await seedSpace(floor._id);
		const before = await json(await api(`/api/qr-codes/space/${space._id}`));
		const res = await api(`/api/qr-codes/space/${space._id}/regenerate`, { method: "POST" });
		expect(res.status).toBe(200);
		const after = await json(res);
		expect(after).toMatchObject({ success: true, newVersion: 1 });
		expect(after.shortCode).not.toBe(before.shortCode);
		expect((await verifyQRToken(after.token, SECRET))?.version).toBe(1);
		expect((await json(await api(`/api/spaces/${space._id}`))).qr_version).toBe(1);
		const [entry] = await db
			.select()
			.from(auditLogs)
			.where(eq(auditLogs.action, "space.qr_regenerated"));
		expect(entry?.resourceId).toBe(space._id);
	});

	it("answers 503 without a signing secret and leaves the version alone", async () => {
		const { floor } = await seedTree();
		const space = await seedSpace(floor._id);
		const env = { QR_SIGNING_SECRET: "" };
		expect((await api(`/api/qr-codes/space/${space._id}`, { env })).status).toBe(503);
		const res = await api(`/api/qr-codes/space/${space._id}/regenerate`, { method: "POST", env });
		expect(res.status).toBe(503);
		expect((await json(await api(`/api/spaces/${space._id}`))).qr_version).toBe(0);
	});

	it("builds codes for every bookable space under a place", async () => {
		const { site, building, floor } = await seedTree();
		const floor2 = await json(
			await api("/api/places", { body: { name: "2", type: "Floor", parent_id: building._id } }),
		);
		const desk = await seedSpace(floor._id, { name: "Window desk" });
		const room = await seedSpace(floor2._id, { space_type_id: ROOM_TYPE });
		await seedSpace(floor._id, { is_active: false });
		await seedSpace(floor._id, { space_type_id: AOI_TYPE });

		const bulk = async (placeId: string) =>
			json(await api("/api/qr-codes/bulk", { body: { placeId } }));
		const forSite = await bulk(site._id);
		expect(forSite).toMatchObject({ placeName: "HQ", placeType: "Site" });
		expect(forSite.codes.map((c: any) => c.spaceId).sort()).toEqual([desk._id, room._id].sort());
		const deskCode = forSite.codes.find((c: any) => c.spaceId === desk._id);
		expect(deskCode).toMatchObject({
			spaceName: "Window desk",
			spaceLabel: desk.label,
			spaceType: "Desk",
			placeId: floor._id,
		});
		expect(deskCode.svgData).toContain("<svg");
		expect((await verifyQRToken(deskCode.token, SECRET))?.resourceId).toBe(desk._id);

		expect((await bulk(building._id)).codes).toHaveLength(2);
		expect((await bulk(floor2._id)).codes.map((c: any) => c.spaceId)).toEqual([room._id]);
		expect((await api("/api/qr-codes/bulk", { body: { placeId: "nope" } })).status).toBe(404);
	});

	it("says so when there is nothing to make codes for", async () => {
		const { site, floor } = await seedTree();
		expect(await json(await api("/api/qr-codes/bulk", { body: { placeId: floor._id } }))).toEqual({
			codes: [],
			message: "No bookable spaces found",
		});
		const empty = await json(
			await api("/api/places", { body: { name: "Annex", type: "Site", parent_id: null } }),
		);
		expect(site._id).not.toBe(empty._id);
		expect(await json(await api("/api/qr-codes/bulk", { body: { placeId: empty._id } }))).toEqual({
			codes: [],
			message: "No floors found under this place",
		});
	});

	it("keeps codes away from plain members", async () => {
		const { floor } = await seedTree();
		const space = await seedSpace(floor._id);
		expect((await api(`/api/qr-codes/space/${space._id}`, { as: MEMBER })).status).toBe(403);
	});
});
