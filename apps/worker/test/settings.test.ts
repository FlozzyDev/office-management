import { describe, expect, it } from "vitest";
import { MEMBER } from "./fixtures";
import { api, json } from "./helpers";

describe("settings", () => {
	it("returns defaults to any signed-in user", async () => {
		const s = await json(await api("/api/settings", { as: MEMBER }));
		expect(s).toMatchObject({
			name: "Office Management",
			timezone: "UTC",
			auditRetentionDays: 365,
			logoUrl: null,
		});
	});

	it("lets an admin change the name and timezone", async () => {
		const res = await api("/api/settings", {
			method: "PATCH",
			body: { name: "Acme", timezone: "America/Denver" },
		});
		expect(res.status).toBe(200);
		expect(await json(await api("/api/settings"))).toMatchObject({
			name: "Acme",
			timezone: "America/Denver",
		});
	});

	it("rejects an unknown timezone and a too-short retention", async () => {
		expect(
			(await api("/api/settings", { method: "PATCH", body: { timezone: "Nowhere/City" } })).status,
		).toBe(400);
		expect(
			(await api("/api/settings", { method: "PATCH", body: { auditRetentionDays: 1 } })).status,
		).toBe(400);
	});

	it("marks setup complete once", async () => {
		const first = await json(
			await api("/api/settings", { method: "PATCH", body: { setupCompleted: true } }),
		);
		expect(first.setupCompletedAt).toBeTruthy();
		const second = await json(
			await api("/api/settings", { method: "PATCH", body: { setupCompleted: true } }),
		);
		expect(second.setupCompletedAt).toBe(first.setupCompletedAt);
	});

	it("stores and removes a logo", async () => {
		const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9]);
		const form = new FormData();
		form.set("file", new File([png], "logo.png", { type: "image/png" }));
		const { url } = await json(await api("/api/settings/logo", { method: "POST", body: form }));
		expect((await api(url)).status).toBe(200);
		expect((await json(await api("/api/settings"))).logoUrl).toBe(url);
		expect((await api("/api/settings/logo", { method: "DELETE" })).status).toBe(200);
		expect((await api(url)).status).toBe(404);
	});

	it("refuses changes from a member", async () => {
		expect(
			(await api("/api/settings", { method: "PATCH", body: { name: "x" }, as: MEMBER })).status,
		).toBe(403);
		expect((await api("/api/settings/logo", { method: "DELETE", as: MEMBER })).status).toBe(403);
		expect(
			(await api("/api/settings/logo", { method: "POST", body: new FormData(), as: MEMBER }))
				.status,
		).toBe(403);
	});
});

describe("settings owner", () => {
	it("returns the owner to admins only", async () => {
		await api("/api/me");
		const { owner } = await json(await api("/api/settings/owner"));
		expect(owner).toMatchObject({ email: "owner@example.com" });
		expect(owner.joinedAt).toBeTruthy();
		expect((await api("/api/settings/owner", { as: MEMBER })).status).toBe(403);
	});
});
