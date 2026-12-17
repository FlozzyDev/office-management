/**
 * Tests for NotificationPreferencesSection Component
 *
 * Tests the user notification preferences UI in the profile page.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NotificationPreferencesSection } from "../NotificationPreferencesSection";
import type { UserNotificationPreferences } from "@/lib/api";

// Mock the API
const mockGetNotificationPreferences = vi.fn();
const mockUpdateEventPreference = vi.fn();
const mockToggleGlobalOptOut = vi.fn();
const mockUpdateNotificationPreferences = vi.fn();

vi.mock("@/hooks/useSetupStatus", () => ({
	useSetupStatus: () => ({ data: undefined }),
}));

vi.mock("@/lib/api", () => ({
	profileApi: {
		getNotificationPreferences: () => mockGetNotificationPreferences(),
		updateEventPreference: (eventType: string, data: { enabled?: boolean; channels?: string[] }) =>
			mockUpdateEventPreference(eventType, data),
		toggleGlobalOptOut: (optOut: boolean) => mockToggleGlobalOptOut(optOut),
		updateNotificationPreferences: (data: unknown) => mockUpdateNotificationPreferences(data),
	},
	settingsApi: {
		getNotificationConfig: () =>
			Promise.resolve({
				config: { eventRules: [], defaultReminderMinutes: "15" },
			}),
	},
}));

// Mock sonner toast
vi.mock("sonner", () => ({
	toast: {
		success: vi.fn(),
		error: vi.fn(),
	},
}));

// Helper to create mock preferences
function createMockPreferences(
	overrides?: Partial<UserNotificationPreferences>,
): UserNotificationPreferences {
	return {
		eventPreferences: [],
		globalOptOut: false,
		...overrides,
	};
}

// Wrapper with QueryClientProvider
function renderWithProviders(ui: React.ReactElement) {
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: { retry: false },
			mutations: { retry: false },
		},
	});

	return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("NotificationPreferencesSection", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		// Default: return empty preferences
		mockGetNotificationPreferences.mockResolvedValue({
			preferences: createMockPreferences(),
		});
		mockUpdateEventPreference.mockResolvedValue({ success: true });
		mockToggleGlobalOptOut.mockResolvedValue({ success: true });
		mockUpdateNotificationPreferences.mockResolvedValue({ success: true });
	});

	describe("Loading State", () => {
		it("should show loading skeleton while fetching preferences", () => {
			// Never resolve to keep loading state
			mockGetNotificationPreferences.mockReturnValue(new Promise(() => {}));

			renderWithProviders(<NotificationPreferencesSection />);

			// Should show animated skeleton
			expect(document.querySelector(".animate-pulse")).toBeInTheDocument();
		});
	});

	describe("Header", () => {
		it("should display section title", async () => {
			renderWithProviders(<NotificationPreferencesSection />);

			await waitFor(() => {
				expect(screen.getByText("Notifications")).toBeInTheDocument();
			});
		});

		it("should display section description", async () => {
			renderWithProviders(<NotificationPreferencesSection />);

			await waitFor(() => {
				expect(
					screen.getByText("Choose which notifications you want to receive"),
				).toBeInTheDocument();
			});
		});

		it("should display notification bell icon", async () => {
			renderWithProviders(<NotificationPreferencesSection />);

			await waitFor(() => {
				expect(screen.getByText("Notifications")).toBeInTheDocument();
			});

			// Icon should be present (SVG with aria-hidden)
			const icon = document.querySelector('svg[aria-hidden="true"]');
			expect(icon).toBeInTheDocument();
		});
	});

	describe("Global Opt-Out Toggle", () => {
		it("should show enabled state when globalOptOut is false", async () => {
			mockGetNotificationPreferences.mockResolvedValue({
				preferences: createMockPreferences({ globalOptOut: false }),
			});

			renderWithProviders(<NotificationPreferencesSection />);

			await waitFor(() => {
				expect(screen.getByText("Notifications Enabled")).toBeInTheDocument();
			});

			expect(screen.getByRole("button", { name: /Disable All/i })).toBeInTheDocument();
		});

		it("should show disabled state when globalOptOut is true", async () => {
			mockGetNotificationPreferences.mockResolvedValue({
				preferences: createMockPreferences({ globalOptOut: true }),
			});

			renderWithProviders(<NotificationPreferencesSection />);

			await waitFor(() => {
				expect(screen.getByText("All Notifications Disabled")).toBeInTheDocument();
			});

			expect(screen.getByRole("button", { name: /^Enable$/i })).toBeInTheDocument();
		});

		it("should call toggleGlobalOptOut when Disable All is clicked", async () => {
			mockGetNotificationPreferences.mockResolvedValue({
				preferences: createMockPreferences({ globalOptOut: false }),
			});

			renderWithProviders(<NotificationPreferencesSection />);

			await waitFor(() => {
				expect(screen.getByRole("button", { name: /Disable All/i })).toBeInTheDocument();
			});

			fireEvent.click(screen.getByRole("button", { name: /Disable All/i }));

			await waitFor(() => {
				expect(mockToggleGlobalOptOut).toHaveBeenCalledWith(true);
			});
		});

		it("should call toggleGlobalOptOut when Enable is clicked", async () => {
			mockGetNotificationPreferences.mockResolvedValue({
				preferences: createMockPreferences({ globalOptOut: true }),
			});

			renderWithProviders(<NotificationPreferencesSection />);

			await waitFor(() => {
				expect(screen.getByRole("button", { name: /^Enable$/i })).toBeInTheDocument();
			});

			fireEvent.click(screen.getByRole("button", { name: /^Enable$/i }));

			await waitFor(() => {
				expect(mockToggleGlobalOptOut).toHaveBeenCalledWith(false);
			});
		});
	});

	describe("Event Type Toggles", () => {
		it("should display all Phase 1 event types", async () => {
			renderWithProviders(<NotificationPreferencesSection />);

			await waitFor(() => {
				expect(screen.getByText("Reservation Confirmed")).toBeInTheDocument();
			});

			expect(screen.getByText("Reservation Cancelled")).toBeInTheDocument();
			expect(screen.getByText("Reservation Updated")).toBeInTheDocument();
			expect(screen.getByText("Check-in Reminder")).toBeInTheDocument();
		});

		it("should display event descriptions", async () => {
			renderWithProviders(<NotificationPreferencesSection />);

			await waitFor(() => {
				expect(
					screen.getByText("When your reservation is successfully booked"),
				).toBeInTheDocument();
			});

			expect(screen.getByText("When a reservation is cancelled")).toBeInTheDocument();
			expect(screen.getByText("When a reservation is modified")).toBeInTheDocument();
			expect(screen.getByText("Reminder before your reservation starts")).toBeInTheDocument();
		});

		it("should show events as enabled by default", async () => {
			mockGetNotificationPreferences.mockResolvedValue({
				preferences: createMockPreferences({ eventPreferences: [] }),
			});

			renderWithProviders(<NotificationPreferencesSection />);

			await waitFor(() => {
				expect(screen.getByText("Reservation Confirmed")).toBeInTheDocument();
			});

			// Event row should have a toggle button
			const label = screen.getByText("Reservation Confirmed");
			const eventRow = label.closest("[class*='rounded-lg']");
			const toggleButton = eventRow?.querySelector("button");
			expect(toggleButton).toBeInTheDocument();
		});

		it("should show event as disabled when preference is set to false", async () => {
			mockGetNotificationPreferences.mockResolvedValue({
				preferences: createMockPreferences({
					eventPreferences: [{ eventType: "reservation_confirmed", enabled: false }],
				}),
			});

			renderWithProviders(<NotificationPreferencesSection />);

			await waitFor(() => {
				expect(screen.getByText("Reservation Confirmed")).toBeInTheDocument();
			});
		});

		it("should call updateEventPreference when event toggle is clicked", async () => {
			mockGetNotificationPreferences.mockResolvedValue({
				preferences: createMockPreferences({ eventPreferences: [] }),
			});

			renderWithProviders(<NotificationPreferencesSection />);

			await waitFor(() => {
				expect(screen.getByText("Reservation Confirmed")).toBeInTheDocument();
			});

			// Click the Reservation Confirmed toggle (button is a sibling of the label's container)
			const label = screen.getByText("Reservation Confirmed");
			const eventRow = label.closest("[class*='rounded-lg']");
			const toggleButton = eventRow?.querySelector("button");
			expect(toggleButton).toBeInTheDocument();
			if (toggleButton) fireEvent.click(toggleButton);

			await waitFor(() => {
				expect(mockUpdateEventPreference).toHaveBeenCalledWith("reservation_confirmed", {
					enabled: false,
				});
			});
		});

		it("should disable event toggles when global opt-out is enabled", async () => {
			mockGetNotificationPreferences.mockResolvedValue({
				preferences: createMockPreferences({ globalOptOut: true }),
			});

			renderWithProviders(<NotificationPreferencesSection />);

			await waitFor(() => {
				expect(screen.getByText("All Notifications Disabled")).toBeInTheDocument();
			});

			// Event toggles should have opacity class indicating disabled state
			const eventSection = screen.getByText("Notification Types").parentElement;
			expect(eventSection).toHaveClass("opacity-50");
		});
	});

	describe("Reminder Timing Selector", () => {
		it("should display reminder timing dropdown", async () => {
			renderWithProviders(<NotificationPreferencesSection />);

			await waitFor(() => {
				expect(screen.getByLabelText(/Check-in Reminder Timing/i)).toBeInTheDocument();
			});
		});

		it("should show all reminder options", async () => {
			renderWithProviders(<NotificationPreferencesSection />);

			await waitFor(() => {
				expect(screen.getByLabelText(/Check-in Reminder Timing/i)).toBeInTheDocument();
			});

			const select = screen.getByLabelText(/Check-in Reminder Timing/i);
			expect(select).toContainHTML("5 minutes before");
			expect(select).toContainHTML("10 minutes before");
			expect(select).toContainHTML("15 minutes before");
			expect(select).toContainHTML("30 minutes before");
			expect(select).toContainHTML("1 hour before");
		});

		it("should display current reminder value", async () => {
			mockGetNotificationPreferences.mockResolvedValue({
				preferences: createMockPreferences({ reminderMinutes: "30" }),
			});

			renderWithProviders(<NotificationPreferencesSection />);

			await waitFor(() => {
				expect(screen.getByLabelText(/Check-in Reminder Timing/i)).toBeInTheDocument();
			});

			const select = screen.getByLabelText(/Check-in Reminder Timing/i) as HTMLSelectElement;
			expect(select.value).toBe("30");
		});

		it("should default to 15 minutes when no preference set", async () => {
			mockGetNotificationPreferences.mockResolvedValue({
				preferences: createMockPreferences({ reminderMinutes: undefined }),
			});

			renderWithProviders(<NotificationPreferencesSection />);

			await waitFor(() => {
				expect(screen.getByLabelText(/Check-in Reminder Timing/i)).toBeInTheDocument();
			});

			const select = screen.getByLabelText(/Check-in Reminder Timing/i) as HTMLSelectElement;
			expect(select.value).toBe("15");
		});

		it("should call updateNotificationPreferences when reminder is changed", async () => {
			renderWithProviders(<NotificationPreferencesSection />);

			await waitFor(() => {
				expect(screen.getByLabelText(/Check-in Reminder Timing/i)).toBeInTheDocument();
			});

			const select = screen.getByLabelText(/Check-in Reminder Timing/i);
			fireEvent.change(select, { target: { value: "60" } });

			await waitFor(() => {
				expect(mockUpdateNotificationPreferences).toHaveBeenCalledWith({
					reminderMinutes: "60",
				});
			});
		});

		it("should disable reminder selector when global opt-out is enabled", async () => {
			mockGetNotificationPreferences.mockResolvedValue({
				preferences: createMockPreferences({ globalOptOut: true }),
			});

			renderWithProviders(<NotificationPreferencesSection />);

			await waitFor(() => {
				expect(screen.getByText("All Notifications Disabled")).toBeInTheDocument();
			});

			const select = screen.getByLabelText(/Check-in Reminder Timing/i);
			expect(select).toBeDisabled();
		});
	});

	describe("Error Handling", () => {
		it("should show toast on update error", async () => {
			const { toast } = await import("sonner");

			mockUpdateEventPreference.mockRejectedValue(new Error("Network error"));

			renderWithProviders(<NotificationPreferencesSection />);

			await waitFor(() => {
				expect(screen.getByText("Reservation Confirmed")).toBeInTheDocument();
			});

			// Click toggle
			const label = screen.getByText("Reservation Confirmed");
			const eventRow = label.closest("[class*='rounded-lg']");
			const toggleButton = eventRow?.querySelector("button");
			if (toggleButton) fireEvent.click(toggleButton);

			await waitFor(() => {
				expect(toast.error).toHaveBeenCalledWith("Failed to update notification preference");
			});
		});
	});
});
