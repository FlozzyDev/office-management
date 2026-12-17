import { ThemeModeSchema, WeekStartDaySchema } from "@app/core-domain";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { audit, buildChanges } from "../lib/audit";
import { notFound } from "../lib/errors";
import { todayIn } from "../lib/time";
import { body } from "../lib/validate";
import { userRepository } from "../repos/users";
import { removeAvatar, setAvatarPreset, uploadAvatar } from "../services/avatar";

// Every route here acts on the signed-in user's own record and is open to any
// signed-in user.
export const me = new Hono<AppEnv>();

async function self(c: Parameters<typeof audit>[0]) {
	const user = await userRepository.getById(c.get("db"), c.get("actor").user.id);
	if (!user) throw notFound("User not found");
	return user;
}

me.get("/", async (c) => {
	const { role, permissions } = c.get("actor");
	const user = await self(c);
	const timezone = await userRepository.getTimezone(c.get("db"), user);
	return c.json({
		...user,
		user,
		role: role
			? { _id: role.id, name: role.name, isOwner: role.isOwner, isSystem: role.isSystem }
			: null,
		roleName: role?.name,
		permissions: [...permissions],
		timezone,
		today: todayIn(timezone),
	});
});

const ProfileBody = z.object({
	name: z.string().trim().min(1).max(200).optional(),
	firstName: z.string().trim().max(100).optional(),
	lastName: z.string().trim().max(100).optional(),
});

me.patch("/", async (c) => {
	const data = await body(c, ProfileBody);
	const before = await self(c);
	const patch: z.infer<typeof ProfileBody> = { ...data };
	if (data.name === undefined && (data.firstName !== undefined || data.lastName !== undefined)) {
		const full = [data.firstName ?? before.firstName, data.lastName ?? before.lastName]
			.filter(Boolean)
			.join(" ");
		if (full) patch.name = full;
	}
	const user = await userRepository.update(c.get("db"), before._id, patch);
	if (!user) throw notFound("User not found");
	await audit(c, {
		action: "user.updated",
		category: "user-management",
		resource: { type: "user", id: user._id, name: user.email },
		changes: buildChanges(before, user, ["name", "firstName", "lastName"]),
	});
	return c.json({ success: true, user });
});

me.patch("/theme", async (c) => {
	const { themeMode } = await body(c, z.object({ themeMode: ThemeModeSchema }));
	await userRepository.update(c.get("db"), c.get("actor").user.id, { themeMode });
	return c.json({ success: true, themeMode });
});

me.patch("/week-start-day", async (c) => {
	const { weekStartDay } = await body(c, z.object({ weekStartDay: WeekStartDaySchema }));
	await userRepository.update(c.get("db"), c.get("actor").user.id, { weekStartDay });
	return c.json({ success: true, weekStartDay });
});

me.post("/complete-onboarding", async (c) => {
	await userRepository.update(c.get("db"), c.get("actor").user.id, { onboardingCompleted: true });
	return c.json({ success: true });
});

me.post("/avatar", async (c) =>
	c.json({ success: true, avatar: await uploadAvatar(c, await self(c)) }),
);

me.post("/avatar/preset", async (c) => {
	const { presetId } = await body(c, z.object({ presetId: z.string().min(1).max(64) }));
	return c.json({ success: true, avatar: await setAvatarPreset(c, await self(c), presetId) });
});

me.delete("/avatar", async (c) => {
	await removeAvatar(c, await self(c));
	return c.json({ success: true });
});
