import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { can } from "../auth/middleware";
import { audit, buildChanges } from "../lib/audit";
import { badRequest } from "../lib/errors";
import { deleteFileByUrl, putFile, readImage } from "../lib/files";
import { isValidTimezone } from "../lib/time";
import { body } from "../lib/validate";
import { roles, users } from "../db/schema";
import { settingsRepository } from "../repos/settings";

const LOGO_MAX_BYTES = 2 * 1024 * 1024;

const UpdateBody = z
	.object({
		name: z.string().trim().min(1).max(100),
		timezone: z.string().refine(isValidTimezone, "Unknown timezone"),
		theme: z.record(z.string(), z.string().max(64)).nullable(),
		auditRetentionDays: z.number().int().min(30).max(3650),
		setupCompleted: z.literal(true),
	})
	.partial();

const LOGO_FIELDS = { logo: "logoUrl", logomark: "logomarkUrl" } as const;

export const settingsRoutes = new Hono<AppEnv>();

// Open to every signed-in user: the app shell needs the name, logo and timezone.
settingsRoutes.get("/", async (c) => c.json(await settingsRepository.get(c.get("db"))));

settingsRoutes.get("/owner", can("view_admin"), async (c) => {
	const [owner] = await c
		.get("db")
		.select({
			_id: users.id,
			email: users.email,
			name: users.name,
			profilePicture: users.profilePicture,
			avatar: users.avatar,
			joinedAt: users.joinedAt,
		})
		.from(users)
		.innerJoin(roles, eq(roles.id, users.roleId))
		.where(and(eq(roles.isOwner, true), eq(users.status, "active")))
		.orderBy(asc(users.joinedAt))
		.limit(1);
	return c.json({ owner: owner ?? null });
});

settingsRoutes.patch("/", can("manage_settings"), async (c) => {
	const db = c.get("db");
	const { setupCompleted, ...data } = await body(c, UpdateBody);
	const before = await settingsRepository.get(db);
	const after = await settingsRepository.update(db, {
		...data,
		...(setupCompleted && !before.setupCompletedAt ? { setupCompletedAt: new Date() } : {}),
	});
	await audit(c, {
		action: "settings.updated",
		category: "settings",
		resource: { type: "settings", name: after.name },
		changes: buildChanges(
			before as unknown as Record<string, unknown>,
			after as unknown as Record<string, unknown>,
			["name", "timezone", "theme", "auditRetentionDays"],
		),
	});
	return c.json(after);
});

settingsRoutes.post("/:kind{logo|logomark}", can("manage_settings"), async (c) => {
	const kind = c.req.param("kind") as keyof typeof LOGO_FIELDS;
	const form = await c.req.parseBody();
	const image = await readImage(form.file, LOGO_MAX_BYTES);
	const url = await putFile(c.env, `branding/${kind}`, image);
	const after = await settingsRepository.update(c.get("db"), { [LOGO_FIELDS[kind]]: url });
	await audit(c, {
		action: "settings.updated",
		category: "settings",
		resource: { type: "settings", name: after.name },
	});
	return c.json({ url });
});

settingsRoutes.delete("/:kind{logo|logomark}", can("manage_settings"), async (c) => {
	const kind = c.req.param("kind") as keyof typeof LOGO_FIELDS;
	const db = c.get("db");
	const current = await settingsRepository.get(db);
	const url = current[LOGO_FIELDS[kind]];
	if (!url) throw badRequest("No image to remove");
	await deleteFileByUrl(c.env, url);
	const after = await settingsRepository.update(db, { [LOGO_FIELDS[kind]]: null });
	await audit(c, {
		action: "settings.updated",
		category: "settings",
		resource: { type: "settings", name: after.name },
	});
	return c.json({ success: true });
});
