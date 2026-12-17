// Shared by cf.mjs (makes the calls) and guard.mjs (the hook that watches them).
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = dirname(HERE);
export const API = "https://api.cloudflare.com/client/v4";
export const WRANGLER_CONFIG = join(ROOT, "apps", "worker", "wrangler.jsonc");

/** Methods that only look. Everything else changes something. */
export const READS = new Set(["GET"]);
export const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);

export function config() {
	const file = join(HERE, "config.json");
	return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}

/** Where the owner puts the token for a session, and deletes it after. */
export function tokenFile() {
	const set = config().tokenFile ?? "~/cloudflare-token.txt";
	return resolve(set.replace(/^~(?=[\\/])/, homedir()));
}

/** The same path however it is written: forward slashes, lower case. */
export function plain(path) {
	return String(path).replaceAll("\\", "/").toLowerCase();
}

/** The token alone: the file may hold it bare or as `NAME=value`. */
export function readToken() {
	const file = tokenFile();
	if (!existsSync(file)) {
		return null;
	}
	const line = readFileSync(file, "utf8")
		.split(/\r?\n/)
		.map((text) => text.trim())
		.find((text) => text && !text.startsWith("#"));
	if (!line) {
		return null;
	}
	const value = line.includes("=") ? line.slice(line.indexOf("=") + 1) : line;
	return value.trim().replace(/^["']|["']$/g, "") || null;
}

/** wrangler commands that only look at the account. */
const WRANGLER_READS = [
	"whoami",
	"d1 list",
	"d1 info",
	"d1 migrations list",
	"d1 time-travel info",
	"r2 bucket list",
	"r2 bucket info",
	"queues list",
	"queues info",
	"deployments list",
	"deployments status",
	"versions list",
	"versions view",
	"secret list",
].map((command) => command.split(" "));

const WRANGLER_DELETES = new Set(["delete", "rollback", "purge", "restore"]);

/** Never through cf.mjs: they sign wrangler in with its own, wider credentials. */
export const WRANGLER_REFUSED = new Set(["login", "logout"]);

/**
 * What a wrangler command does at Cloudflare: "read", "change" or "delete".
 * Only the words before the first flag decide it.
 */
export function wranglerKind(args) {
	const words = [];
	for (const arg of args) {
		if (arg.startsWith("-")) {
			break;
		}
		words.push(arg.toLowerCase());
	}
	if (words.length === 0) {
		return args.some((arg) => arg === "--version" || arg === "-v" || arg === "--help")
			? "read"
			: "change";
	}
	if (words.slice(0, 3).some((word) => WRANGLER_DELETES.has(word))) {
		return "delete";
	}
	const read = WRANGLER_READS.some((command) => command.every((word, i) => words[i] === word));
	return read ? "read" : "change";
}
