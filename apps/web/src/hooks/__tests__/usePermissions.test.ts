/**
 * usePermissions Hook Tests
 *
 * Tests the permission checking hook for all system roles.
 * Uses factory functions and describe.each() for comprehensive coverage.
 */

import { TEST_PERMISSION_SETS, createMockAuthState, createUser } from "@/__tests__/factories";
import type { CurrentUser } from "@/lib/api";
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePermissions } from "../usePermissions";

// Mock the auth store
vi.mock("@/lib/store", () => ({
	useAuthStore: vi.fn(),
}));

import { useAuthStore } from "@/lib/store";

/**
 * Helper to set up the mock auth store with a user
 */
function setupUser(user: CurrentUser | null) {
	vi.mocked(useAuthStore).mockReturnValue(createMockAuthState(user));
}

describe("usePermissions", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("with no user (logged out)", () => {
		beforeEach(() => {
			setupUser(null);
		});

		it("returns empty permissions array", () => {
			const { result } = renderHook(() => usePermissions());
			expect(result.current.permissions).toEqual([]);
		});

		it("hasPermission returns false for any permission", () => {
			const { result } = renderHook(() => usePermissions());
			expect(result.current.hasPermission("manage_spaces")).toBe(false);
			expect(result.current.hasPermission("view_admin")).toBe(false);
		});

		it("canAccessAdminDashboard is false", () => {
			const { result } = renderHook(() => usePermissions());
			expect(result.current.canAccessAdminDashboard).toBe(false);
		});

		it("isOwner is false", () => {
			const { result } = renderHook(() => usePermissions());
			expect(result.current.isOwner).toBe(false);
		});

		it("isAdmin is false", () => {
			const { result } = renderHook(() => usePermissions());
			expect(result.current.isAdmin).toBe(false);
		});
	});

	describe.each([
		// [role, canManageSpaces, canManageOrganization, isOwner, isAdmin, hasViewAdmin]
		["Owner", true, true, true, true, true],
		["Organization Admin", true, false, false, true, true],
		["Site Manager", true, false, false, false, true],
		["Member", false, false, false, false, false],
		["Visitor", false, false, false, false, false],
	] as const)(
		"with %s role",
		(role, canManageSpaces, canManageOrganization, isOwner, isAdmin, hasViewAdmin) => {
			beforeEach(() => {
				setupUser(createUser(role));
			});

			it(`hasPermission("manage_spaces") = ${canManageSpaces}`, () => {
				const { result } = renderHook(() => usePermissions());
				expect(result.current.hasPermission("manage_spaces")).toBe(canManageSpaces);
			});

			it(`hasPermission("manage_organization") = ${canManageOrganization}`, () => {
				const { result } = renderHook(() => usePermissions());
				expect(result.current.hasPermission("manage_organization")).toBe(canManageOrganization);
			});

			it(`isOwner = ${isOwner}`, () => {
				const { result } = renderHook(() => usePermissions());
				expect(result.current.isOwner).toBe(isOwner);
			});

			it(`isAdmin = ${isAdmin}`, () => {
				const { result } = renderHook(() => usePermissions());
				expect(result.current.isAdmin).toBe(isAdmin);
			});

			it(`canAccessAdminDashboard = ${hasViewAdmin}`, () => {
				const { result } = renderHook(() => usePermissions());
				expect(result.current.canAccessAdminDashboard).toBe(hasViewAdmin);
			});

			it(`roleName = "${role}"`, () => {
				const { result } = renderHook(() => usePermissions());
				expect(result.current.roleName).toBe(role);
			});
		},
	);

	describe("hasAnyPermission", () => {
		it("returns true if user has any of the permissions", () => {
			setupUser(createUser("Member")); // Member has book_spaces, view_maps
			const { result } = renderHook(() => usePermissions());
			expect(result.current.hasAnyPermission("book_spaces", "manage_spaces")).toBe(true);
		});

		it("returns false if user has none of the permissions", () => {
			setupUser(createUser("Member"));
			const { result } = renderHook(() => usePermissions());
			expect(result.current.hasAnyPermission("manage_spaces", "manage_organization")).toBe(false);
		});
	});

	describe("hasAllPermissions", () => {
		it("returns true if user has all of the permissions", () => {
			setupUser(createUser("Owner")); // Owner has all permissions
			const { result } = renderHook(() => usePermissions());
			expect(result.current.hasAllPermissions("manage_spaces", "manage_organization")).toBe(true);
		});

		it("returns false if user is missing any permission", () => {
			setupUser(createUser("Site Manager")); // Has manage_spaces but not manage_organization
			const { result } = renderHook(() => usePermissions());
			expect(result.current.hasAllPermissions("manage_spaces", "manage_organization")).toBe(false);
		});
	});

	describe("TEST_PERMISSION_SETS validation", () => {
		it("canManageSpaces matches expected roles", () => {
			expect(TEST_PERMISSION_SETS.canManageSpaces).toEqual([
				"Owner",
				"Organization Admin",
				"Site Manager",
			]);
		});

		it("cannotManageSpaces contains Member, Visitor, and Attendee Only", () => {
			expect(TEST_PERMISSION_SETS.cannotManageSpaces).toEqual([
				"Member",
				"Visitor",
				"Attendee Only",
			]);
		});

		it("adminAccess matches expected roles", () => {
			expect(TEST_PERMISSION_SETS.adminAccess).toEqual([
				"Owner",
				"Organization Admin",
				"Site Manager",
			]);
		});

		it("adminRoles matches expected roles", () => {
			expect(TEST_PERMISSION_SETS.adminRoles).toEqual(["Owner", "Organization Admin"]);
		});
	});
});
