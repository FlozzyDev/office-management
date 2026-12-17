/**
 * Tests for useReservationEdit Hook
 *
 * Tests the edit modal state and the update mutation.
 */

import { createMockReservation } from "@/__tests__/factories";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useReservationEdit } from "../useReservationEdit";

// Mock the API
const mockUpdate = vi.fn();

vi.mock("@/lib/api", () => ({
	reservationsApi: {
		update: (...args: unknown[]) => mockUpdate(...args),
	},
}));

// Mock sonner toast
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();

vi.mock("sonner", () => ({
	toast: {
		success: (...args: unknown[]) => mockToastSuccess(...args),
		error: (...args: unknown[]) => mockToastError(...args),
	},
}));

// Mock parseDateTimeInTimezone
vi.mock("@/lib/utils", () => ({
	parseDateTimeInTimezone: (date: string, time: string) => {
		return new Date(`${date}T${time}:00Z`);
	},
}));

function createWrapper() {
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: { retry: false },
			mutations: { retry: false },
		},
	});
	return ({ children }: { children: React.ReactNode }) =>
		createElement(QueryClientProvider, { client: queryClient }, children);
}

describe("useReservationEdit", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockUpdate.mockResolvedValue({ success: true });
	});

	// ── Initial State ─────────────────────────────────────────────────

	it("initial state: modal closed, no reservation", () => {
		const { result } = renderHook(() => useReservationEdit(), {
			wrapper: createWrapper(),
		});

		expect(result.current.isEditModalOpen).toBe(false);
		expect(result.current.editingReservation).toBeNull();
		expect(result.current.isLoading).toBe(false);
	});

	// ── startEdit ─────────────────────────────────────────────────────

	it("startEdit opens the edit modal", () => {
		const { result } = renderHook(() => useReservationEdit(), {
			wrapper: createWrapper(),
		});
		const singleReservation = createMockReservation();

		act(() => {
			result.current.startEdit(singleReservation);
		});

		expect(result.current.isEditModalOpen).toBe(true);
		expect(result.current.editingReservation).toBe(singleReservation);
	});

	// ── closeAll ──────────────────────────────────────────────────────

	it("closeAll resets all state", () => {
		const { result } = renderHook(() => useReservationEdit(), {
			wrapper: createWrapper(),
		});
		act(() => {
			result.current.startEdit(createMockReservation());
		});

		// Now close all
		act(() => {
			result.current.closeAll();
		});

		expect(result.current.isEditModalOpen).toBe(false);
		expect(result.current.editingReservation).toBeNull();
	});

	// ── handleEditSave ────────────────────────────────────────────────

	const baseFormData = {
		title: "Updated Title",
		isAllDay: false,
		date: "2026-01-15",
		startTime: "09:00",
		endTime: "10:00",
		timezone: "America/New_York",
	};

	it("handleEditSave calls reservationsApi.update", async () => {
		const { result } = renderHook(() => useReservationEdit(), {
			wrapper: createWrapper(),
		});
		const singleReservation = createMockReservation();

		act(() => {
			result.current.startEdit(singleReservation);
		});

		act(() => {
			result.current.handleEditSave(baseFormData);
		});

		await waitFor(() => {
			expect(mockUpdate).toHaveBeenCalledTimes(1);
			expect(mockUpdate).toHaveBeenCalledWith(
				"res-123",
				expect.objectContaining({
					title: "Updated Title",
					date: "2026-01-15",
					is_all_day: false,
				}),
			);
		});
	});

	// ── Success / Error handlers ──────────────────────────────────────

	it("success on update shows toast.success", async () => {
		const { result } = renderHook(() => useReservationEdit(), {
			wrapper: createWrapper(),
		});
		const singleReservation = createMockReservation();

		act(() => {
			result.current.startEdit(singleReservation);
		});
		act(() => {
			result.current.handleEditSave(baseFormData);
		});

		await waitFor(() => {
			expect(mockToastSuccess).toHaveBeenCalledWith("Reservation updated");
		});
	});

	it("error on update shows toast.error", async () => {
		mockUpdate.mockRejectedValue(new Error(""));

		const { result } = renderHook(() => useReservationEdit(), {
			wrapper: createWrapper(),
		});
		const singleReservation = createMockReservation();

		act(() => {
			result.current.startEdit(singleReservation);
		});
		act(() => {
			result.current.handleEditSave(baseFormData);
		});

		await waitFor(() => {
			expect(mockToastError).toHaveBeenCalledWith("Failed to update reservation");
		});
	});

	// ── handleEditSave with no editing reservation ────────────────────

	it("handleEditSave does nothing when editingReservation is null", () => {
		const { result } = renderHook(() => useReservationEdit(), {
			wrapper: createWrapper(),
		});

		act(() => {
			result.current.handleEditSave(baseFormData);
		});

		expect(mockUpdate).not.toHaveBeenCalled();
	});
});
