import { describe, expect, it } from "vitest";
import { DirectorySourceSchema, UserSchema, UserStatusSchema } from "../entities/user";

describe("UserStatusSchema", () => {
	it.each(["active", "suspended", "deleted"])("should accept valid status '%s'", (status) => {
		expect(UserStatusSchema.parse(status)).toBe(status);
	});

	it("should reject unknown status values", () => {
		expect(() => UserStatusSchema.parse("invited")).toThrow();
		expect(() => UserStatusSchema.parse("unverified")).toThrow();
		expect(() => UserStatusSchema.parse("banned")).toThrow();
		expect(() => UserStatusSchema.parse("")).toThrow();
		expect(() => UserStatusSchema.parse(123)).toThrow();
	});
});

describe("DirectorySourceSchema", () => {
	it.each(["access", "csv", "manual", "calendar"])("should accept source '%s'", (source) => {
		expect(DirectorySourceSchema.parse(source)).toBe(source);
	});

	it("should reject unknown sources", () => {
		expect(() => DirectorySourceSchema.parse("scim")).toThrow();
		expect(() => DirectorySourceSchema.parse("")).toThrow();
	});
});

describe("UserSchema lifecycle fields", () => {
	const baseUser = {
		_id: "507f1f77bcf86cd799439011",
		email: "test@example.com",
		createdAt: new Date("2026-01-01T00:00:00Z"),
		updatedAt: new Date("2026-01-01T00:00:00Z"),
	};

	it("should accept a minimal user with defaults", () => {
		const result = UserSchema.parse(baseUser);
		expect(result.status).toBe("active");
		expect(result.groupIds).toEqual([]);
		expect(result.followedUserIds).toEqual([]);
		expect(result.joinedAt).toBeUndefined();
		expect(result.deletedAt).toBeUndefined();
		expect(result.deletedBy).toBeUndefined();
	});

	it("should drop fields that no longer exist", () => {
		const result = UserSchema.parse({
			...baseUser,
			secondaryEmails: [],
			managedPlaceIds: ["x"],
			globalUserId: "g1",
		}) as Record<string, unknown>;
		expect(result.secondaryEmails).toBeUndefined();
		expect(result.managedPlaceIds).toBeUndefined();
		expect(result.globalUserId).toBeUndefined();
	});

	it("should accept deleted user fields", () => {
		const deletedAt = new Date();
		const result = UserSchema.parse({
			...baseUser,
			status: "deleted",
			deletedAt,
			deletedBy: "507f1f77bcf86cd799439033",
		});
		expect(result.status).toBe("deleted");
		expect(result.deletedAt).toEqual(deletedAt);
		expect(result.deletedBy).toBe("507f1f77bcf86cd799439033");
	});

	it("should accept joinedAt and a directory source", () => {
		const joinedAt = new Date();
		const result = UserSchema.parse({
			...baseUser,
			status: "active",
			directorySource: "csv",
			joinedAt,
		});
		expect(result.joinedAt).toEqual(joinedAt);
		expect(result.directorySource).toBe("csv");
	});
});
