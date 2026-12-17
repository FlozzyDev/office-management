import { BOOKING_POLICY_DEFAULTS } from "@app/core-domain";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { spaceTypes } from "../src/db/schema";
import { resolveBookingPolicy } from "../src/services/policy";
import { DESK_TYPE, seedSpace, seedTree } from "./fixtures";
import { api, db } from "./helpers";

async function setup(layers: {
	typePolicy?: Record<string, unknown> | null;
	buildingPolicy?: Record<string, unknown>;
	spacePolicy?: Record<string, unknown>;
}) {
	const { building, floor } = await seedTree();
	await db
		.update(spaceTypes)
		.set({ bookingPolicy: layers.typePolicy ?? null })
		.where(eq(spaceTypes.id, DESK_TYPE));
	if (layers.buildingPolicy) {
		await api(`/api/places/${building._id}`, {
			method: "PATCH",
			body: { space_type_policies: { [DESK_TYPE]: layers.buildingPolicy } },
		});
	}
	const space = await seedSpace(floor._id);
	if (layers.spacePolicy) {
		await api(`/api/spaces/${space._id}`, {
			method: "PATCH",
			body: { booking_policy: layers.spacePolicy },
		});
	}
	return space._id as string;
}

describe("resolveBookingPolicy", () => {
	it("falls back to defaults when no layer sets anything", async () => {
		const spaceId = await setup({});
		expect(await resolveBookingPolicy(db, spaceId)).toEqual(BOOKING_POLICY_DEFAULTS);
	});

	it("lets the building policy override the space type", async () => {
		const spaceId = await setup({
			typePolicy: { min_duration_minutes: 60, check_in_required: false },
			buildingPolicy: { check_in_required: true, check_in_window_minutes: 15 },
		});
		const policy = await resolveBookingPolicy(db, spaceId);
		expect(policy.min_duration_minutes).toBe(60);
		expect(policy.check_in_required).toBe(true);
		expect(policy.check_in_window_minutes).toBe(15);
	});

	it("lets a space's own policy win over building and type", async () => {
		const spaceId = await setup({
			typePolicy: { check_in_required: false },
			buildingPolicy: { check_in_required: false, min_duration_minutes: 30 },
			spacePolicy: {
				allowed_booking_modes: "both",
				check_in_required: true,
				check_in_window_minutes: 10,
			},
		});
		const policy = await resolveBookingPolicy(db, spaceId);
		expect(policy.check_in_required).toBe(true);
		expect(policy.check_in_window_minutes).toBe(10);
		expect(policy.min_duration_minutes).toBe(30);
	});

	it("follows the building when the space has no policy of its own", async () => {
		const spaceId = await setup({ buildingPolicy: { check_in_required: true } });
		expect((await resolveBookingPolicy(db, spaceId)).check_in_required).toBe(true);
	});

	it("uses the seeded desk policy on a fresh install", async () => {
		const { floor } = await seedTree();
		const space = await seedSpace(floor._id);
		const policy = await resolveBookingPolicy(db, space._id);
		expect(policy).toMatchObject({ min_duration_minutes: 60, max_duration_minutes: 480 });
	});

	it("throws for a space that does not exist", async () => {
		await expect(resolveBookingPolicy(db, "nope")).rejects.toThrow("Space not found");
	});
});
