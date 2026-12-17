import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { ensureBaseData } from "../src/db/bootstrap";
import { auditLogs, settings, userImports } from "../src/db/schema";
import { cronTasks, lastRun, runDueTasks } from "../src/jobs/cron";
import "../src/jobs";
import { MEMBER, seedUser } from "./fixtures";
import { db } from "./helpers";
import { addNotification, allNotifications } from "./notification-fixtures";

const NOW = new Date("2026-09-01T03:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);
const PURGES = ["notifications.purge", "audit.purge", "imports.purge"];

const purges = () => cronTasks().filter((t) => PURGES.includes(t.name));

async function addAudit(timestamp: Date) {
	await db.insert(auditLogs).values({
		timestamp,
		actorType: "system",
		action: "test",
		category: "settings",
		resourceType: "settings",
	});
}

async function addImport(expiresAt: Date) {
	await db.insert(userImports).values({
		createdBy: "000000000000000000000000",
		fileHash: "h",
		options: {},
		rows: [],
		summary: {},
		expiresAt,
	});
}

describe("purge jobs", () => {
	it("are registered to run once a day", () => {
		expect(purges().map((t) => [t.name, t.everyMinutes])).toEqual(
			PURGES.map((name) => [name, 24 * 60]),
		);
	});

	it("delete notifications older than 90 days, of every channel", async () => {
		const member = await seedUser(MEMBER);
		await addNotification(member, { createdAt: daysAgo(91) });
		await addNotification(member, { createdAt: daysAgo(91), channel: "email", status: "failed" });
		const kept = await addNotification(member, { createdAt: daysAgo(89) });
		await runDueTasks(env, NOW, purges());
		expect((await allNotifications()).map((r) => r.id)).toEqual([kept.id]);
	});

	it("delete audit rows past the org's retention", async () => {
		await ensureBaseData(db);
		await db.update(settings).set({ auditRetentionDays: 30 });
		await addAudit(daysAgo(31));
		await addAudit(daysAgo(29));
		await runDueTasks(env, NOW, purges());
		const left = await db.select().from(auditLogs);
		expect(left.map((r) => r.timestamp.getTime())).toEqual([daysAgo(29).getTime()]);
	});

	it("keep audit rows for 365 days by default", async () => {
		await ensureBaseData(db);
		await addAudit(daysAgo(366));
		await addAudit(daysAgo(364));
		await runDueTasks(env, NOW, purges());
		expect(await db.select().from(auditLogs)).toHaveLength(1);
	});

	it("delete expired user imports", async () => {
		await addImport(new Date(NOW.getTime() - 1000));
		await addImport(new Date(NOW.getTime() + 60_000));
		await runDueTasks(env, NOW, purges());
		const left = await db.select().from(userImports);
		expect(left).toHaveLength(1);
		expect(left[0]?.expiresAt.getTime()).toBe(NOW.getTime() + 60_000);
	});

	it("run again only after a day", async () => {
		expect(await runDueTasks(env, NOW, purges())).toEqual(PURGES);
		const later = new Date(NOW.getTime() + 60 * 60_000);
		expect(await runDueTasks(env, later, purges())).toEqual([]);
		const nextDay = new Date(NOW.getTime() + 24 * 60 * 60_000);
		expect(await runDueTasks(env, nextDay, purges())).toEqual(PURGES);
		expect((await lastRun(db, "audit.purge"))?.lastError).toBeNull();
	});
});
