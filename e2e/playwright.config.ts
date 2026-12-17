import { defineConfig, devices } from "@playwright/test";

export const OWNER_URL = "http://localhost:8790";
export const MEMBER_URL = "http://localhost:8791";

export default defineConfig({
	testDir: "tests",
	globalSetup: "./global-setup.ts",
	fullyParallel: false,
	workers: 1,
	retries: 0,
	timeout: 60_000,
	reporter: [["list"]],
	use: {
		baseURL: OWNER_URL,
		timezoneId: "UTC",
		viewport: { width: 1440, height: 900 },
		trace: "retain-on-failure",
	},
	projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
	webServer: [
		{
			command: "pnpm --filter @app/web exec vite build && node start-server.mjs owner 8790 9330",
			url: `${OWNER_URL}/api/health`,
			timeout: 240_000,
			reuseExistingServer: false,
			stdout: "ignore",
			stderr: "pipe",
		},
		{
			command: "node start-server.mjs member 8791 9331",
			url: `${MEMBER_URL}/api/health`,
			timeout: 240_000,
			reuseExistingServer: false,
			stdout: "ignore",
			stderr: "pipe",
		},
	],
});
