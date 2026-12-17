// Starts a wrangler dev instance with its own empty local state for one test
// user. Usage: node start-server.mjs <owner|member> <port> <inspector-port>
import { spawn, spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [who, port, inspectorPort] = process.argv.slice(2);
const here = path.dirname(fileURLToPath(import.meta.url));
const worker = path.join(here, "..", "apps", "worker");
const state = path.join(here, ".state", who);
const envFile = path.join(here, `${who}.env`);

rmSync(state, { recursive: true, force: true });
const migrate = spawnSync(`npx wrangler d1 migrations apply DB --local --persist-to "${state}"`, {
	cwd: worker,
	stdio: "inherit",
	shell: true,
	env: { ...process.env, CI: "1" },
});
if (migrate.status !== 0) process.exit(migrate.status ?? 1);

const server = spawn(
	`npx wrangler dev --port ${port} --inspector-port ${inspectorPort} --env-file "${envFile}" --persist-to "${state}" --show-interactive-dev-session=false`,
	{ cwd: worker, stdio: "inherit", shell: true },
);
server.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) {
	process.on(signal, () => {
		if (process.platform === "win32") {
			spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" });
		} else {
			server.kill(signal);
		}
		process.exit(0);
	});
}
