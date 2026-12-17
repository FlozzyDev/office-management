import { Hono } from "hono";
import type { AppEnv } from "../app";
import { listAvatarPresets } from "../lib/avatar-presets";

export const avatarPresetsRoutes = new Hono<AppEnv>();

// Open to every signed-in user: anyone may pick an avatar.
avatarPresetsRoutes.get("/", (c) => c.json({ presets: listAvatarPresets() }));
