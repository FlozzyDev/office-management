import { describe, expect, it } from "vitest";
import {
	AmenitySchema,
	PlaceSchema,
	PlaceTypeSchema,
	SpaceSchema,
	SpaceTypeSchema,
	SpaceVisualObjectSchema,
	TraceSchema,
	TraceSectionTypeSchema,
	TraceVisualObjectSchema,
	UserSchema,
} from "../entities";

// MongoDB ObjectId-like strings for tests
const mongoId = {
	user1: "507f1f77bcf86cd799439011",
	user2: "507f1f77bcf86cd799439012",
	place1: "507f1f77bcf86cd799439013",
	space1: "507f1f77bcf86cd799439014",
	trace1: "507f1f77bcf86cd799439015",
	spaceType1: "507f1f77bcf86cd799439016",
};

describe("User Entities", () => {
	describe("UserSchema", () => {
		it("should validate a complete user", () => {
			const user = {
				_id: mongoId.user1,
				email: "test@example.com",
				name: "Test User",
				createdAt: new Date(),
				updatedAt: new Date(),
			};

			const result = UserSchema.parse(user);
			expect(result.email).toBe("test@example.com");
			expect(result.name).toBe("Test User");
		});

		it("should allow optional name fields", () => {
			const user = {
				_id: mongoId.user1,
				email: "test@example.com",
				createdAt: new Date(),
				updatedAt: new Date(),
			};

			const result = UserSchema.parse(user);
			expect(result.name).toBeUndefined();
			expect(result.firstName).toBeUndefined();
		});

		it("should reject invalid email", () => {
			const user = {
				_id: mongoId.user1,
				email: "not-an-email",
				createdAt: new Date(),
				updatedAt: new Date(),
			};

			expect(() => UserSchema.parse(user)).toThrow();
		});

		it("should allow optional roleId for RBAC", () => {
			const user = {
				_id: mongoId.user1,
				email: "admin@example.com",
				roleId: "role_123",
				createdAt: new Date(),
				updatedAt: new Date(),
			};

			const result = UserSchema.parse(user);
			expect(result.roleId).toBe("role_123");
		});
	});
});

describe("Place Entities", () => {
	describe("PlaceTypeSchema", () => {
		it("should accept valid place types", () => {
			expect(PlaceTypeSchema.parse("Site")).toBe("Site");
			expect(PlaceTypeSchema.parse("Building")).toBe("Building");
			expect(PlaceTypeSchema.parse("Floor")).toBe("Floor");
		});

		it("should reject invalid place types", () => {
			expect(() => PlaceTypeSchema.parse("room")).toThrow();
			expect(() => PlaceTypeSchema.parse("hallway")).toThrow();
		});
	});

	describe("PlaceSchema", () => {
		it("should validate a site place", () => {
			const place = {
				_id: mongoId.place1,
				name: "Main Site",
				type: "Site",
				parent_id: null,
				orderKey: "a0",
				is_hidden: false,
				is_available: true,
				created_at: new Date(),
				updated_at: new Date(),
			};

			const result = PlaceSchema.parse(place);
			expect(result.name).toBe("Main Site");
			expect(result.type).toBe("Site");
			expect(result.parent_id).toBeNull();
		});

		it("should validate a building with parent", () => {
			const place = {
				_id: mongoId.place1,
				name: "Tech Hub",
				type: "Building",
				parent_id: "site_id",
				orderKey: "a1",
				is_hidden: false,
				is_available: true,
				created_at: new Date(),
				updated_at: new Date(),
			};

			const result = PlaceSchema.parse(place);
			expect(result.type).toBe("Building");
			expect(result.parent_id).toBe("site_id");
		});

		it("should validate a floor", () => {
			const place = {
				_id: mongoId.place1,
				name: "Floor 1",
				type: "Floor",
				parent_id: "building_id",
				orderKey: "a2",
				is_hidden: false,
				is_available: true,
				created_at: new Date(),
				updated_at: new Date(),
			};

			const result = PlaceSchema.parse(place);
			expect(result.type).toBe("Floor");
			expect(result.parent_id).toBe("building_id");
		});
	});
});

describe("Trace Entities", () => {
	describe("TraceSectionTypeSchema", () => {
		it("should accept valid section types", () => {
			expect(TraceSectionTypeSchema.parse("space-area")).toBe("space-area");
		});

		it("should reject removed section types", () => {
			expect(() => TraceSectionTypeSchema.parse("fill")).toThrow();
			expect(() => TraceSectionTypeSchema.parse("area-of-interest")).toThrow();
			expect(() => TraceSectionTypeSchema.parse("undefined")).toThrow();
		});

		it("should reject invalid section types", () => {
			expect(() => TraceSectionTypeSchema.parse("room")).toThrow();
			expect(() => TraceSectionTypeSchema.parse("desk")).toThrow();
			expect(() => TraceSectionTypeSchema.parse("Reservable Space")).toThrow();
			expect(() => TraceSectionTypeSchema.parse("Meeting Space")).toThrow();
		});
	});

	describe("TraceSchema", () => {
		it("should validate a trace with sections", () => {
			const trace = {
				_id: mongoId.trace1,
				place_id: mongoId.place1,
				foundation: {
					vertices: [{ id: "v0", x: 0, y: 0 }],
					edges: [],
					strokeColor: "#000000",
				},
				sections: [
					{
						section_id: "section_1",
						type: "space-area",
						polygon_coordinates: [
							[0, 0],
							[100, 0],
							[100, 100],
							[0, 100],
						] as [number, number][],
						linked_space_id: mongoId.space1,
						created_at: new Date(),
					},
				],
				created_at: new Date(),
				updated_at: new Date(),
			};

			const result = TraceSchema.parse(trace);
			expect(result.place_id).toBe(mongoId.place1);
			expect(result.sections).toHaveLength(1);
			expect(result.sections[0].type).toBe("space-area");
		});

		it("should allow optional background image", () => {
			const trace = {
				_id: mongoId.trace1,
				place_id: mongoId.place1,
				foundation: {
					vertices: [{ id: "v0", x: 0, y: 0 }],
					edges: [],
					strokeColor: "#000000",
				},
				background_image_url: "https://example.com/floor.png",
				created_at: new Date(),
				updated_at: new Date(),
			};

			const result = TraceSchema.parse(trace);
			expect(result.background_image_url).toBe("https://example.com/floor.png");
		});
	});
});

describe("Space Entities", () => {
	describe("SpaceSchema", () => {
		it("should validate a reservable space", () => {
			const space = {
				_id: mongoId.space1,
				place_id: mongoId.place1,
				name: "Desk 42",
				label: "D-042",
				orderKey: "a0",
				space_type_id: mongoId.spaceType1,
				capacity: null,
				amenity_ids: [],
				is_reservable: true,
				is_active: true,
				assignments: [],
				created_at: new Date(),
				updated_at: new Date(),
			};

			const result = SpaceSchema.parse(space);
			expect(result.name).toBe("Desk 42");
			expect(result.label).toBe("D-042");
			expect(result.is_reservable).toBe(true);
			expect(result.capacity).toBeNull();
		});

		it("should validate a meeting room with capacity", () => {
			const space = {
				_id: mongoId.space1,
				place_id: mongoId.place1,
				name: "Conference Room A",
				label: "MR-001",
				orderKey: "a1",
				space_type_id: mongoId.spaceType1,
				capacity: 10,
				amenity_ids: ["amenity_1", "amenity_2"],
				is_reservable: true,
				is_active: true,
				assignments: [],
				created_at: new Date(),
				updated_at: new Date(),
			};

			const result = SpaceSchema.parse(space);
			expect(result.capacity).toBe(10);
			expect(result.amenity_ids).toHaveLength(2);
			expect(result.label).toBe("MR-001");
		});

		it("should validate a space with space owner", () => {
			const space = {
				_id: mongoId.space1,
				place_id: mongoId.place1,
				name: "Executive Desk",
				label: "D-001",
				orderKey: "a2",
				space_type_id: mongoId.spaceType1,
				capacity: null,
				amenity_ids: [],
				is_reservable: true,
				space_owner: {
					user_id: mongoId.user1,
					restriction_disabled: false,
					scheduled_releases: [],
				},
				is_active: true,
				assignments: [],
				created_at: new Date(),
				updated_at: new Date(),
			};

			const result = SpaceSchema.parse(space);
			expect(result.space_owner?.user_id).toBe(mongoId.user1);
			expect(result.space_owner?.restriction_disabled).toBe(false);
		});
	});
});

describe("SpaceType Entities", () => {
	describe("SpaceTypeSchema", () => {
		it("should validate a space type", () => {
			const spaceType = {
				_id: mongoId.spaceType1,
				name: "Desk",
				prefix: "D",
				category: "workspace",
				description: "Individual workstation",
				is_single_capacity: true,
				is_reservable_default: true,
				created_at: new Date(),
				updated_at: new Date(),
			};

			const result = SpaceTypeSchema.parse(spaceType);
			expect(result.name).toBe("Desk");
			expect(result.prefix).toBe("D");
			expect(result.category).toBe("workspace");
			expect(result.is_single_capacity).toBe(true);
		});

		it("should reject a space type without a category", () => {
			const spaceType = {
				_id: mongoId.spaceType1,
				name: "Desk",
				prefix: "D",
				description: "Individual workstation",
				created_at: new Date(),
				updated_at: new Date(),
			};

			expect(() => SpaceTypeSchema.parse(spaceType)).toThrow();
		});

		it("should reject invalid prefix", () => {
			const spaceType = {
				_id: mongoId.spaceType1,
				name: "Desk",
				prefix: "desk", // lowercase not allowed
				created_at: new Date(),
				updated_at: new Date(),
			};

			expect(() => SpaceTypeSchema.parse(spaceType)).toThrow();
		});
	});
});

describe("Amenity Entities", () => {
	describe("AmenitySchema", () => {
		it("should validate an amenity", () => {
			const amenity = {
				_id: "amenity_1",
				name: "Monitor",
				description: "External display available",
				created_at: new Date(),
				updated_at: new Date(),
			};

			const result = AmenitySchema.parse(amenity);
			expect(result.name).toBe("Monitor");
			expect(result.description).toBe("External display available");
		});
	});
});

describe("Visual Object Entities", () => {
	describe("SpaceVisualObjectSchema", () => {
		it("should validate a space visual object", () => {
			const obj = {
				_id: "svo_1",
				key: "desk/wide",
				name: "Wide Desk",
				family: "desk",
				family_name: "Desk",
				variant: "wide",
				category: "Desk",
				order: 10,
				space_type_id: mongoId.spaceType1,
				svg_data: '<rect width="60" height="40" />',
				width: 60,
				height: 40,
				seat_anchor: { x: 0, y: -20 },
				reservable_option: true,
				created_at: new Date(),
				updated_at: new Date(),
			};

			const result = SpaceVisualObjectSchema.parse(obj);
			expect(result.name).toBe("Wide Desk");
			expect(result.variant).toBe("wide");
			expect(result.seat_anchor).toEqual({ x: 0, y: -20 });
			expect(result.width).toBe(60);
			expect(result.height).toBe(40);
			expect(result.space_type_id).toBe(mongoId.spaceType1);
		});

		it("should reject missing required fields", () => {
			const obj = {
				_id: "svo_1",
				name: "Desk",
				// Missing space_type_id, svg_data, width, height
				created_at: new Date(),
				updated_at: new Date(),
			};

			expect(() => SpaceVisualObjectSchema.parse(obj)).toThrow();
		});
	});

	describe("TraceVisualObjectSchema", () => {
		it("should validate a trace visual object", () => {
			const obj = {
				_id: "tvo_1",
				name: "Chair",
				svg_data: '<circle r="15" />',
				width: 30,
				height: 30,
				created_at: new Date(),
				updated_at: new Date(),
			};

			const result = TraceVisualObjectSchema.parse(obj);
			expect(result.name).toBe("Chair");
			expect(result.height).toBe(30);
		});
	});
});
