import { beforeEach, describe, expect, it } from "vitest";
import {
	type ClipboardItem,
	clearClipboard,
	copyToClipboard,
	getClipboardForPaste,
	hasClipboardItems,
} from "../clipboard";

// PASTE_OFFSET is internal to clipboard.ts — keep this in sync if it ever
// changes. Re-declared here so the test asserts on a known number rather
// than reaching through to the module's private constant.
const PASTE_OFFSET = 20;

const item = (overrides: Partial<ClipboardItem> = {}): ClipboardItem => ({
	type: "space",
	templateId: "tpl",
	offsetX: 0,
	offsetY: 0,
	...overrides,
});

describe("clipboard", () => {
	beforeEach(() => {
		clearClipboard();
	});

	describe("copyToClipboard", () => {
		it("recenters offsets to the selection center", () => {
			// Items at world (100, 100) and (200, 200) → center (150, 150).
			// Stored offsets relative to center should be (-50, -50) and (50, 50).
			copyToClipboard([item({ offsetX: 100, offsetY: 100 }), item({ offsetX: 200, offsetY: 200 })]);

			// Verify via the cursor-anchored paste shape — cursor at (0, 0)
			// makes the recentered offsets directly observable as pasteX/Y.
			const result = getClipboardForPaste({ x: 0, y: 0 });
			expect(result?.items).toHaveLength(2);
			expect(result?.items[0].pasteX).toBe(-50);
			expect(result?.items[0].pasteY).toBe(-50);
			expect(result?.items[1].pasteX).toBe(50);
			expect(result?.items[1].pasteY).toBe(50);
		});

		it("ignores empty arrays without clearing existing clipboard", () => {
			copyToClipboard([item({ offsetX: 10, offsetY: 10 })]);
			copyToClipboard([]);
			expect(hasClipboardItems()).toBe(true);
		});

		it("preserves rotation, width, and height per item", () => {
			copyToClipboard([
				item({ offsetX: 100, offsetY: 100, rotation: 90, width: 64, height: 32 }),
				item({ offsetX: 200, offsetY: 100, rotation: 270 }),
			]);
			const result = getClipboardForPaste({ x: 0, y: 0 });
			expect(result?.items[0].rotation).toBe(90);
			expect(result?.items[0].width).toBe(64);
			expect(result?.items[0].height).toBe(32);
			expect(result?.items[1].rotation).toBe(270);
		});

		it("preserves item type per item across mixed-type copies", () => {
			copyToClipboard([
				item({ type: "space", offsetX: 0, offsetY: 0 }),
				item({ type: "icon", offsetX: 50, offsetY: 0 }),
				item({ type: "object", offsetX: 100, offsetY: 0 }),
			]);
			const result = getClipboardForPaste({ x: 0, y: 0 });
			expect(result?.items.map((i) => i.type)).toEqual(["space", "icon", "object"]);
		});
	});

	describe("getClipboardForPaste with cursor", () => {
		beforeEach(() => {
			// Two items centered at (150, 100) — stored offsets (-50, 0), (50, 0).
			copyToClipboard([item({ offsetX: 100, offsetY: 100 }), item({ offsetX: 200, offsetY: 100 })]);
		});

		it("anchors the selection center at the cursor", () => {
			const result = getClipboardForPaste({ x: 500, y: 500 });
			// Cursor 500, 500 + offsets (-50, 0) and (50, 0) → (450, 500), (550, 500).
			expect(result?.items[0].pasteX).toBe(450);
			expect(result?.items[0].pasteY).toBe(500);
			expect(result?.items[1].pasteX).toBe(550);
			expect(result?.items[1].pasteY).toBe(500);
		});

		it("does not stack — repeated cursor pastes land at the same spot", () => {
			const a = getClipboardForPaste({ x: 100, y: 100 });
			const b = getClipboardForPaste({ x: 100, y: 100 });
			expect(a?.items[0].pasteX).toBe(b?.items[0].pasteX);
			expect(a?.items[0].pasteY).toBe(b?.items[0].pasteY);
		});

		it("does not increment the stacking-paste counter", () => {
			// Several cursor pastes shouldn't affect a subsequent fallback paste.
			getClipboardForPaste({ x: 0, y: 0 });
			getClipboardForPaste({ x: 0, y: 0 });
			getClipboardForPaste({ x: 0, y: 0 });
			// Now do a cursor-less paste — should still be the FIRST stacking
			// step (PASTE_OFFSET × 1), not × 4.
			const fallback = getClipboardForPaste();
			// First item's recentered offset is -50, original center 150.
			expect(fallback?.items[0].pasteX).toBe(150 + -50 + PASTE_OFFSET);
		});
	});

	describe("getClipboardForPaste without cursor (stacking fallback)", () => {
		beforeEach(() => {
			copyToClipboard([item({ offsetX: 100, offsetY: 100 })]);
		});

		it("anchors at original center plus a single PASTE_OFFSET on first paste", () => {
			const result = getClipboardForPaste();
			expect(result?.items[0].pasteX).toBe(100 + PASTE_OFFSET);
			expect(result?.items[0].pasteY).toBe(100 + PASTE_OFFSET);
		});

		it("stacks subsequent pastes by an additional PASTE_OFFSET each time", () => {
			getClipboardForPaste(); // count=1, offset=20
			getClipboardForPaste(); // count=2, offset=40
			const r3 = getClipboardForPaste(); // count=3, offset=60
			expect(r3?.items[0].pasteX).toBe(100 + PASTE_OFFSET * 3);
		});
	});

	describe("getClipboardForPaste empty cases", () => {
		it("returns null when clipboard is empty (no cursor)", () => {
			expect(getClipboardForPaste()).toBeNull();
		});

		it("returns null when clipboard is empty (with cursor)", () => {
			expect(getClipboardForPaste({ x: 0, y: 0 })).toBeNull();
		});

		it("treats null cursor the same as no cursor (stacking fallback)", () => {
			copyToClipboard([item({ offsetX: 100, offsetY: 100 })]);
			const result = getClipboardForPaste(null);
			expect(result?.items[0].pasteX).toBe(100 + PASTE_OFFSET);
		});
	});

	describe("clearClipboard", () => {
		it("empties the clipboard", () => {
			copyToClipboard([item()]);
			clearClipboard();
			expect(hasClipboardItems()).toBe(false);
			expect(getClipboardForPaste()).toBeNull();
			expect(getClipboardForPaste({ x: 0, y: 0 })).toBeNull();
		});

		it("resets the stacking-paste counter so the next copy starts from PASTE_OFFSET × 1", () => {
			copyToClipboard([item({ offsetX: 0, offsetY: 0 })]);
			getClipboardForPaste(); // count=1
			getClipboardForPaste(); // count=2
			clearClipboard();

			copyToClipboard([item({ offsetX: 0, offsetY: 0 })]);
			const result = getClipboardForPaste();
			// Should be PASTE_OFFSET × 1, not × 3 (counter was reset).
			expect(result?.items[0].pasteX).toBe(PASTE_OFFSET);
		});
	});

	describe("hasClipboardItems", () => {
		it("returns false on a fresh clipboard", () => {
			expect(hasClipboardItems()).toBe(false);
		});

		it("returns true after copying at least one item", () => {
			copyToClipboard([item()]);
			expect(hasClipboardItems()).toBe(true);
		});

		it("returns false after clearing", () => {
			copyToClipboard([item()]);
			clearClipboard();
			expect(hasClipboardItems()).toBe(false);
		});
	});

	describe("copyToClipboard resets the stacking counter", () => {
		// A fresh copy should restart the stacking sequence — copying again
		// while old paste counts linger would shift items into deep space.
		it("makes the next paste use PASTE_OFFSET × 1", () => {
			copyToClipboard([item({ offsetX: 0, offsetY: 0 })]);
			getClipboardForPaste(); // count=1
			getClipboardForPaste(); // count=2
			getClipboardForPaste(); // count=3

			// New copy — counter should reset.
			copyToClipboard([item({ offsetX: 0, offsetY: 0 })]);
			const result = getClipboardForPaste();
			expect(result?.items[0].pasteX).toBe(PASTE_OFFSET);
		});
	});
});
