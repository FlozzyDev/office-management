import type { Avatar, User } from "@app/core-domain";
import type { Context } from "hono";
import type { AppEnv } from "../app";
import { audit } from "../lib/audit";
import { getPresetUrl, isValidAvatarPresetId } from "../lib/avatar-presets";
import { badRequest } from "../lib/errors";
import { deleteFileByUrl, putFile, readImage } from "../lib/files";
import { userRepository } from "../repos/users";

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;

async function dropCustomFile(c: Context<AppEnv>, avatar: Avatar | undefined): Promise<void> {
	if (avatar?.type === "custom") await deleteFileByUrl(c.env, avatar.url);
}

export async function uploadAvatar(c: Context<AppEnv>, user: User): Promise<Avatar> {
	const form = await c.req.parseBody();
	const image = await readImage(form.file, AVATAR_MAX_BYTES);
	const url = await putFile(c.env, `avatars/${user._id}`, image);
	const avatar: Avatar = { type: "custom", url };
	await userRepository.update(c.get("db"), user._id, { avatar });
	await audit(c, {
		action: "user.avatar_uploaded",
		category: "user-management",
		resource: { type: "user", id: user._id, name: user.email },
		changes: [{ field: "avatar.type", from: user.avatar?.type, to: "custom" }],
	});
	return avatar;
}

export async function setAvatarPreset(
	c: Context<AppEnv>,
	user: User,
	presetId: string,
): Promise<Avatar> {
	if (!isValidAvatarPresetId(presetId)) throw badRequest("Invalid presetId");
	await dropCustomFile(c, user.avatar);
	const avatar: Avatar = { type: "preset", presetId, url: getPresetUrl(presetId) };
	await userRepository.update(c.get("db"), user._id, { avatar });
	await audit(c, {
		action: "user.avatar_preset_selected",
		category: "user-management",
		resource: { type: "user", id: user._id, name: user.email },
		changes: [
			{ field: "avatar.type", from: user.avatar?.type, to: "preset" },
			{ field: "avatar.presetId", from: user.avatar?.presetId, to: presetId },
		],
	});
	return avatar;
}

export async function removeAvatar(c: Context<AppEnv>, user: User): Promise<void> {
	await dropCustomFile(c, user.avatar);
	await userRepository.update(c.get("db"), user._id, { avatar: { type: "generated" } });
	await audit(c, {
		action: "user.avatar_deleted",
		category: "user-management",
		resource: { type: "user", id: user._id, name: user.email },
		changes: [{ field: "avatar.type", from: user.avatar?.type, to: "generated" }],
	});
}
