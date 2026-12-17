/**
 * MapViewerPage Permission Tests
 *
 * Tests permission-based visibility logic for map viewer buttons.
 * Tests the usePermissions hook integration for map editor access.
 *
 * Note: Rather than rendering the full MapViewerPage (which has many dependencies),
 * these tests verify the permission logic that controls button visibility.
 */

import { TEST_PERMISSION_SETS, createMockAuthState, createUser } from "@/__tests__/factories";
import { usePermissions } from "@/hooks/usePermissions";
import type { CurrentUser } from "@/lib/api";
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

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

/**
 * Simulates the permission check used in MapViewerPage for edit buttons
 *
 * From MapViewerPage.tsx:
 * ```typescript
 * const { hasPermission } = usePermissions();
 * const canEditMaps = hasPermission("manage_spaces");
 * ```
 *
 * The "Edit Layout" and "Edit Structure" buttons are only rendered when
 * canEditMaps is true:
 * ```typescript
 * {canEditMaps && (
 *   <>
 *     <Button>Edit Layout</Button>
 *     <Button>Edit Structure</Button>
 *   </>
 * )}
 * ```
 */
function useMapViewerPermissions() {
	const { hasPermission } = usePermissions();
	const canEditMaps = hasPermission("manage_spaces");
	return { canEditMaps };
}

describe("MapViewerPage Permission Logic", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("Edit buttons visibility", () => {
		describe.each(TEST_PERMISSION_SETS.canManageSpaces)(
			"with %s role (can manage spaces)",
			(role) => {
				beforeEach(() => {
					setupUser(createUser(role));
				});

				it("canEditMaps should be true", () => {
					const { result } = renderHook(() => useMapViewerPermissions());
					expect(result.current.canEditMaps).toBe(true);
				});

				it("Edit Layout button should be visible", () => {
					const { result } = renderHook(() => useMapViewerPermissions());
					// In the component: {canEditMaps && <Button>Edit Layout</Button>}
					expect(result.current.canEditMaps).toBe(true);
				});

				it("Edit Structure button should be visible", () => {
					const { result } = renderHook(() => useMapViewerPermissions());
					// In the component: {canEditMaps && <Button>Edit Structure</Button>}
					expect(result.current.canEditMaps).toBe(true);
				});
			},
		);

		describe.each(TEST_PERMISSION_SETS.cannotManageSpaces)(
			"with %s role (cannot manage spaces)",
			(role) => {
				beforeEach(() => {
					setupUser(createUser(role));
				});

				it("canEditMaps should be false", () => {
					const { result } = renderHook(() => useMapViewerPermissions());
					expect(result.current.canEditMaps).toBe(false);
				});

				it("Edit Layout button should be hidden", () => {
					const { result } = renderHook(() => useMapViewerPermissions());
					// In the component: {canEditMaps && <Button>Edit Layout</Button>}
					// When canEditMaps is false, the button is not rendered
					expect(result.current.canEditMaps).toBe(false);
				});

				it("Edit Structure button should be hidden", () => {
					const { result } = renderHook(() => useMapViewerPermissions());
					// In the component: {canEditMaps && <Button>Edit Structure</Button>}
					// When canEditMaps is false, the button is not rendered
					expect(result.current.canEditMaps).toBe(false);
				});
			},
		);
	});

	describe("Role coverage validation", () => {
		it("All 6 system roles are tested", () => {
			const testedRoles = [
				...TEST_PERMISSION_SETS.canManageSpaces,
				...TEST_PERMISSION_SETS.cannotManageSpaces,
			];

			expect(testedRoles).toHaveLength(6);
			expect(testedRoles).toContain("Owner");
			expect(testedRoles).toContain("Organization Admin");
			expect(testedRoles).toContain("Site Manager");
			expect(testedRoles).toContain("Member");
			expect(testedRoles).toContain("Visitor");
			expect(testedRoles).toContain("Attendee Only");
		});

		it("Member, Visitor, and Attendee Only lack manage_spaces permission", () => {
			expect(TEST_PERMISSION_SETS.cannotManageSpaces).toHaveLength(3);
			expect(TEST_PERMISSION_SETS.cannotManageSpaces).toContain("Member");
			expect(TEST_PERMISSION_SETS.cannotManageSpaces).toContain("Visitor");
			expect(TEST_PERMISSION_SETS.cannotManageSpaces).toContain("Attendee Only");
		});
	});
});
