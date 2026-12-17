import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
	const migrations = await readD1Migrations(path.join(import.meta.dirname, "migrations"));
	return {
		plugins: [
			cloudflareTest({
				wrangler: { configPath: "./wrangler.jsonc" },
				miniflare: {
					bindings: {
						TEST_MIGRATIONS: migrations,
						DEV_AUTH_EMAIL: "",
						ACCESS_TEAM_DOMAIN: "",
						ACCESS_AUD: "",
						OWNER_EMAIL: "owner@example.com",
						APP_URL: "",
						QR_SIGNING_SECRET: "test-qr-secret",
					},
				},
			}),
		],
		test: {
			include: ["bench/**/*.test.ts"],
			testTimeout: 300_000,
			hookTimeout: 300_000,
		},
	};
});
