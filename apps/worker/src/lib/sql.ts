import { type SQL, sql } from "drizzle-orm";
import type { AnyColumn } from "drizzle-orm";

// D1 allows about 100 bound parameters per statement. A list of any length
// goes in as one JSON parameter instead.
export function inList(column: AnyColumn, values: readonly string[]): SQL {
	return sql`${column} IN (SELECT value FROM json_each(${JSON.stringify(values)}))`;
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
	return out;
}

/** Rows per INSERT so that rows x columns stays under the parameter limit. */
export function rowsPerInsert(columns: number): number {
	return Math.max(1, Math.floor(90 / columns));
}

/** Escapes LIKE wildcards and caps length: D1 limits patterns to 50 bytes. */
export function likePattern(term: string): string {
	const trimmed = [...term.trim()].slice(0, 20).join("");
	return `%${trimmed.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
}
