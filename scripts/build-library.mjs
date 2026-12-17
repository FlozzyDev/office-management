// Packs library/ into JSON modules the Worker can import, since a Worker
// cannot read files at runtime. Run after changing anything in library/.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "apps", "worker", "src", "db");

const lines = (items) => `[\n${items.map((item) => JSON.stringify(item)).join(",\n")}\n]\n`;

const manifest = JSON.parse(readFileSync(path.join(root, "library", "index.json"), "utf8"));
if (!Array.isArray(manifest)) throw new Error("library/index.json must be a list of items");

const seen = new Set();
const items = manifest.map((item) => {
	const fail = (message) => {
		throw new Error(`Library item "${item.id}": ${message}`);
	};
	if (typeof item.id !== "string" || item.id.length === 0) fail("missing id");
	if (seen.has(item.id)) fail("duplicate id");
	seen.add(item.id);
	let svg;
	try {
		svg = readFileSync(path.join(root, item.file), "utf8");
	} catch {
		fail(`file not found: ${item.file}`);
	}
	if (!/<svg[\s>]/.test(svg)) fail(`${item.file} has no <svg> root`);
	const { id: key, file: _file, proposed: _proposed, ...rest } = item;
	// The row id comes from the key, so it is the same on every install.
	const id = createHash("sha256").update(key).digest("hex").slice(0, 24);
	return { id, key, ...rest, svg };
});
writeFileSync(path.join(out, "library.generated.json"), lines(items));

const mapsDir = path.join(root, "library", "maps");
const maps = readdirSync(mapsDir)
	.filter((file) => file.endsWith(".json"))
	.sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
	.map((file) => ({
		name: path.basename(file, ".json"),
		map: JSON.parse(readFileSync(path.join(mapsDir, file), "utf8")),
	}));
writeFileSync(path.join(out, "sample-maps.generated.json"), lines(maps));

console.log(`library: ${items.length} items, ${maps.length} sample maps`);
