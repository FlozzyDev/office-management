import { MapCommitSchema } from "@app/core-domain";
import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { beforeAll, it } from "vitest";
import { verifyAccessJwt } from "../src/auth/access";
import { seedDemo } from "../src/db/demo";
import { parseCsv } from "../src/lib/csv";
import { api, db, json } from "../test/helpers";

// Times hot paths in the local Workers runtime. Request times are wall time
// in Miniflare, including local D1 and Durable Object round trips, so they are
// an upper bound on CPU, not a measurement of it.

const migrations = (env as unknown as { TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1] })
	.TEST_MIGRATIONS;

const results: string[] = [];

async function time(name: string, runs: number, fn: (i: number) => Promise<unknown> | unknown) {
	for (let i = 0; i < 3; i++) await fn(-1 - i);
	const samples: number[] = [];
	const start = performance.now();
	for (let i = 0; i < runs; i++) {
		const t = performance.now();
		await fn(i);
		samples.push(performance.now() - t);
	}
	const mean = (performance.now() - start) / runs;
	samples.sort((a, b) => a - b);
	const p95 = samples[Math.min(samples.length - 1, Math.floor(runs * 0.95))] ?? 0;
	results.push(
		`${name.padEnd(48)} mean ${mean.toFixed(2).padStart(7)} ms   p95 ${p95.toFixed(0).padStart(4)} ms   (${runs} runs)`,
	);
}

async function ok(res: Response, status = 200) {
	if (res.status !== status) throw new Error(`${res.status} ${await res.text()}`);
	return res;
}

let floorId: string;
let siteId: string;
let deskIds: string[];
let mapBody: Record<string, unknown>;

const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

beforeAll(async () => {
	await applyD1Migrations(env.DB, migrations);
	await api("/api/me");
	const demo = await seedDemo(db);
	siteId = demo.site._id;
	await ok(
		await api(`/api/places/${siteId}/working-hours`, {
			method: "PUT",
			body: {
				timezone: "UTC",
				schedule: Object.fromEntries(
					DAYS.map((d) => [d, { isOpen: true, start: "00:00", end: "23:59" }]),
				),
			},
		}),
	);
	let largest = { id: "", count: -1 };
	for (const floor of demo.floors) {
		const spaces = await json<unknown[]>(await api(`/api/spaces/by-place/${floor._id}`));
		if (spaces.length > largest.count) largest = { id: floor._id, count: spaces.length };
	}
	floorId = largest.id;
	const spaces = await json<{ _id: string; space_type_id: string; is_reservable: boolean }[]>(
		await api(`/api/spaces/by-place/${floorId}`),
	);
	deskIds = spaces
		.filter((s) => s.space_type_id === "000000000000000000000001" && s.is_reservable)
		.map((s) => s._id);
	const { floor_id: _, ...body } = await json(await api(`/api/maps/${floorId}`));
	mapBody = body;
	results.push(
		`largest demo floor: ${largest.count} spaces, ${deskIds.length} desks, map JSON ${JSON.stringify(body).length} bytes`,
	);
});

it("measures hot paths", async () => {
	await time("GET /api/places", 50, async () => ok(await api("/api/places")));
	await time("GET /api/maps/:floorId (largest floor)", 50, async () =>
		ok(await api(`/api/maps/${floorId}`)),
	);
	await time("PUT /api/maps/:floorId (same map back)", 20, async () =>
		ok(await api(`/api/maps/${floorId}`, { method: "PUT", body: mapBody })),
	);

	let hour = 0;
	await time("POST /api/reservations (timed, 1 h)", 40, async () => {
		const desk = deskIds[hour % deskIds.length];
		const h = Math.floor(hour / deskIds.length);
		hour++;
		const start = new Date(`${tomorrow}T${String(h).padStart(2, "0")}:00:00Z`);
		return ok(
			await api("/api/reservations", {
				body: {
					space_id: desk,
					is_all_day: false,
					date: tomorrow,
					start_datetime: start.toISOString(),
					end_datetime: new Date(start.getTime() + 3_600_000).toISOString(),
				},
			}),
			201,
		);
	});
	const bookings = await json<unknown[]>(
		await api(`/api/reservations/by-place/${floorId}?date=${tomorrow}&timezone=UTC`),
	);
	await time(`GET /api/reservations/by-place (${bookings.length} bookings)`, 50, async () =>
		ok(await api(`/api/reservations/by-place/${floorId}?date=${tomorrow}&timezone=UTC`)),
	);

	const { publicKey, privateKey } = await generateKeyPair("RS256");
	const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
	const keys = createLocalJWKSet({ keys: [jwk] });
	const token = await new SignJWT({ email: "owner@example.com" })
		.setProtectedHeader({ alg: "RS256", kid: "k1" })
		.setIssuer("https://team.cloudflareaccess.com")
		.setAudience("aud")
		.setSubject("sub-1")
		.setExpirationTime("1h")
		.sign(privateKey);
	await time("Access JWT verify (RS256, keys cached)", 500, () =>
		verifyAccessJwt(token, { teamDomain: "team.cloudflareaccess.com", audience: "aud", keys }),
	);

	const rows = ["email,name,department,groups,title"];
	for (let i = 0; i < 2000; i++) {
		rows.push(`person${i}@example.com,Person ${i},Dept ${i % 20},Group ${i % 10},Engineer`);
	}
	const csv = rows.join("\n");
	await time("parseCsv, 2,000 rows (pure CPU)", 50, () => parseCsv(csv));
	await time("MapCommitSchema.parse, largest floor (pure CPU)", 200, () =>
		MapCommitSchema.parse(mapBody),
	);
	await time("JSON.stringify, largest floor (pure CPU)", 500, () => JSON.stringify(mapBody));
	const options = {
		reactivate: false,
		groups_mode: "add",
		create_departments: true,
		create_groups: true,
	};
	await time("POST /api/users/import/preview, 2,000 rows", 10, async () =>
		ok(await api("/api/users/import/preview", { body: { csv, options } })),
	);
	await time("D1 round trip (SELECT 1)", 200, () => env.DB.prepare("SELECT 1").first());
	await time("GET /api/health (request overhead)", 200, async () => ok(await api("/api/health")));
	await time("GET /api/me (auth + user lookup)", 100, async () => ok(await api("/api/me")));

	console.error(`\nCPU check (local workerd, wall time)\n${results.join("\n")}\n`);
});
