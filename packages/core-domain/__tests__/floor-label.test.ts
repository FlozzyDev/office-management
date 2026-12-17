import { describe, expect, it } from "vitest";
import {
	CreateFloorLabelSchema,
	FLOOR_LABEL_DEFAULT_COLOR,
	FLOOR_LABEL_DEFAULT_FONT_SIZE,
	FloorLabelSchema,
	UpdateFloorLabelSchema,
} from "../entities/floor-label";

describe("FloorLabel entity", () => {
	it("validates a complete label", () => {
		const result = FloorLabelSchema.safeParse({
			_id: "507f1f77bcf86cd799439011",
			floor_id: "floor_123",
			text: "Sales Wing",
			fontSize: 20,
			color: "#5C9069",
		});
		expect(result.success).toBe(true);
	});

	it("allows fontSize and color to be omitted (defaults applied by the model)", () => {
		const result = FloorLabelSchema.safeParse({
			_id: "507f1f77bcf86cd799439011",
			floor_id: "floor_123",
			text: "Quiet Zone",
		});
		expect(result.success).toBe(true);
	});

	it("rejects empty text", () => {
		const result = FloorLabelSchema.safeParse({
			_id: "507f1f77bcf86cd799439011",
			floor_id: "floor_123",
			text: "",
		});
		expect(result.success).toBe(false);
	});

	it("CreateFloorLabelSchema requires floor_id + text", () => {
		expect(CreateFloorLabelSchema.safeParse({ text: "x" }).success).toBe(false);
		expect(CreateFloorLabelSchema.safeParse({ floor_id: "f", text: "x" }).success).toBe(true);
	});

	it("UpdateFloorLabelSchema is fully partial", () => {
		expect(UpdateFloorLabelSchema.safeParse({}).success).toBe(true);
		expect(UpdateFloorLabelSchema.safeParse({ color: "#000000" }).success).toBe(true);
	});

	it("exposes sensible typography defaults", () => {
		expect(FLOOR_LABEL_DEFAULT_FONT_SIZE).toBeGreaterThan(0);
		expect(FLOOR_LABEL_DEFAULT_COLOR).toMatch(/^#[0-9a-fA-F]{6}$/);
	});
});
