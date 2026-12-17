import { describe, expect, it } from "vitest";
import { deriveObjectVariantLabel, ObjectTemplateSchema } from "../entities/object-template";

describe("deriveObjectVariantLabel", () => {
	it("formats zero-padded numeric runs", () => {
		expect(deriveObjectVariantLabel("chairs-02")).toBe("2 Chairs");
		expect(deriveObjectVariantLabel("chairs-10")).toBe("10 Chairs");
		expect(deriveObjectVariantLabel("seats-04")).toBe("4 Seats");
	});

	it("singularizes a plural base when the count is 1", () => {
		expect(deriveObjectVariantLabel("chairs-01")).toBe("1 Chair");
		expect(deriveObjectVariantLabel("seats-01")).toBe("1 Seat");
	});

	it("title-cases named variants", () => {
		expect(deriveObjectVariantLabel("square")).toBe("Square");
		expect(deriveObjectVariantLabel("lShape")).toBe("L Shape");
		expect(deriveObjectVariantLabel("cornerSmall")).toBe("Corner Small");
	});

	it("treats dashes in named variants as word breaks", () => {
		expect(deriveObjectVariantLabel("corner-small")).toBe("Corner Small");
	});

	it("accepts variant in the template schema", () => {
		const parsed = ObjectTemplateSchema.parse({
			_id: "507f1f77bcf86cd799439011",
			key: "squareTableChairs/chairs-02",
			name: "Square Table and Chairs",
			type: "squareTableChairs",
			category: "Tables",
			variant: "chairs-02",
			svg_data: "<svg></svg>",
			width: 128,
			height: 160,
		});
		expect(parsed.variant).toBe("chairs-02");
	});

	it("accepts Games as a category", () => {
		const parsed = ObjectTemplateSchema.parse({
			_id: "507f1f77bcf86cd799439011",
			key: "poolTable/poolTable",
			name: "Pool Table",
			type: "poolTable",
			category: "Games",
			svg_data: "<svg></svg>",
			width: 144,
			height: 80,
		});
		expect(parsed.category).toBe("Games");
	});
});
