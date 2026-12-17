/**
 * Tests for useEffectiveFavoriteFloor — the "favorite floor" resolution rule:
 * explicit favorite wins; a 1-site/1-building/1-floor org defaults to its
 * sole floor; anything else resolves to undefined.
 */

import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockUseUserFavorites = vi.fn();
const mockUsePlaces = vi.fn();

vi.mock("../useUserFavorites", () => ({
	useUserFavorites: () => mockUseUserFavorites(),
}));
vi.mock("@/hooks/usePlaces", () => ({
	usePlaces: () => mockUsePlaces(),
}));

import { useEffectiveFavoriteFloor } from "../useEffectiveFavoriteFloor";

function place(id: string) {
	return { _id: id };
}

describe("useEffectiveFavoriteFloor", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockUseUserFavorites.mockReturnValue({ favorites: {} });
		mockUsePlaces.mockReturnValue({
			sites: [place("site-1")],
			buildings: [place("bldg-1")],
			floors: [place("floor-1")],
		});
	});

	it("explicit favorite wins, even in a single-floor org", () => {
		mockUseUserFavorites.mockReturnValue({ favorites: { placeId: "floor-starred" } });

		const { result } = renderHook(() => useEffectiveFavoriteFloor());

		expect(result.current.effectiveFloorId).toBe("floor-starred");
		expect(result.current.isExplicit).toBe(true);
	});

	it("defaults to the sole floor in a 1/1/1 org with no favorite", () => {
		const { result } = renderHook(() => useEffectiveFavoriteFloor());

		expect(result.current.effectiveFloorId).toBe("floor-1");
		expect(result.current.isExplicit).toBe(false);
	});

	it("resolves to undefined in a multi-floor org with no favorite", () => {
		mockUsePlaces.mockReturnValue({
			sites: [place("site-1")],
			buildings: [place("bldg-1")],
			floors: [place("floor-1"), place("floor-2")],
		});

		const { result } = renderHook(() => useEffectiveFavoriteFloor());

		expect(result.current.effectiveFloorId).toBeUndefined();
		expect(result.current.isExplicit).toBe(false);
	});

	it("resolves to undefined when the org has one floor but multiple buildings", () => {
		mockUsePlaces.mockReturnValue({
			sites: [place("site-1")],
			buildings: [place("bldg-1"), place("bldg-2")],
			floors: [place("floor-1")],
		});

		const { result } = renderHook(() => useEffectiveFavoriteFloor());

		expect(result.current.effectiveFloorId).toBeUndefined();
	});
});
