/**
 * Tests for NotificationSettingsPage Component
 *
 * Tests the admin notification settings UI in the organization settings.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { NotificationSettingsPage } from "../NotificationSettingsPage";
import type { OrgNotificationConfig } from "@/lib/api";

// Mock the API
const mockGetNotificationConfig = vi.fn();
const mockUpdateNotificationConfig = vi.fn();

vi.mock("@/hooks/useSetupStatus", () => ({
	useSetupStatus: () => ({ data: undefined }),
}));

vi.mock("@/lib/api", () => ({
	settingsApi: {
		getNotificationConfig: () => mockGetNotificationConfig(),
		updateNotificationConfig: (data: unknown) => mockUpdateNotificationConfig(data),
	},
}));

// Mock sonner toast
vi.mock("sonner", () => ({
	toast: {
		success: vi.fn(),
		error: vi.fn(),
	},
}));

// Helper to create mock config
function createMockConfig(overrides?: Partial<OrgNotificationConfig>): OrgNotificationConfig {
	return {
		eventRules: [],
		defaultReminderMinutes: "15",
		...overrides,
	};
}

// Wrapper with QueryClientProvider and Router
function renderWithProviders(ui: React.ReactElement) {
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: { retry: false },
			mutations: { retry: false },
		},
	});

	return render(
		<MemoryRouter>
			<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
		</MemoryRouter>,
	);
}

describe("NotificationSettingsPage", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		// Default: return empty config
		mockGetNotificationConfig.mockResolvedValue({
			config: createMockConfig(),
		});
		mockUpdateNotificationConfig.mockResolvedValue({ success: true });
	});

	describe("Loading State", () => {
		it("should show loading message while fetching config", () => {
			// Never resolve to keep loading state
			mockGetNotificationConfig.mockReturnValue(new Promise(() => {}));

			renderWithProviders(<NotificationSettingsPage />);

			expect(screen.getByText("Loading notification settings...")).toBeInTheDocument();
			expect(document.querySelector(".animate-pulse")).toBeInTheDocument();
		});
	});

	describe("Error State", () => {
		it("should show error message when fetch fails", async () => {
			mockGetNotificationConfig.mockRejectedValue(new Error("Failed to fetch config"));

			renderWithProviders(<NotificationSettingsPage />);

			await waitFor(() => {
				expect(screen.getByText("Failed to fetch config")).toBeInTheDocument();
			});
		});

		it("should show default error message for unknown errors", async () => {
			mockGetNotificationConfig.mockRejectedValue("unknown error");

			renderWithProviders(<NotificationSettingsPage />);

			await waitFor(() => {
				expect(screen.getByText("Failed to load notification settings")).toBeInTheDocument();
			});
		});
	});

	describe("Header and Navigation", () => {
		it("should display page title", async () => {
			renderWithProviders(<NotificationSettingsPage />);

			await waitFor(() => {
				expect(screen.getByText("Settings")).toBeInTheDocument();
			});
		});

		it("should display section title", async () => {
			renderWithProviders(<NotificationSettingsPage />);

			await waitFor(() => {
				expect(screen.getByText("Notification Settings")).toBeInTheDocument();
			});
		});
	});

	describe("Event Type Toggles", () => {
		it("should display all Phase 1 event types", async () => {
			renderWithProviders(<NotificationSettingsPage />);

			await waitFor(() => {
				expect(screen.getByText("Reservation Confirmed")).toBeInTheDocument();
			});

			expect(screen.getByText("Reservation Cancelled")).toBeInTheDocument();
			expect(screen.getByText("Reservation Updated")).toBeInTheDocument();
			expect(screen.getByText("Check-in Reminder")).toBeInTheDocument();
		});

		it("should display event descriptions", async () => {
			renderWithProviders(<NotificationSettingsPage />);

			await waitFor(() => {
				expect(screen.getByText("When a reservation is successfully booked")).toBeInTheDocument();
			});

			expect(screen.getByText("When a reservation is cancelled")).toBeInTheDocument();
			expect(screen.getByText("When a reservation is modified")).toBeInTheDocument();
			expect(screen.getByText("Reminder before reservations start")).toBeInTheDocument();
		});

		it("should show events as enabled by default", async () => {
			mockGetNotificationConfig.mockResolvedValue({
				config: createMockConfig({ eventRules: [] }),
			});

			renderWithProviders(<NotificationSettingsPage />);

			await waitFor(() => {
				expect(screen.getByText("Reservation Confirmed")).toBeInTheDocument();
			});

			// Toggle should be in enabled state (bg-pop-500 class)
			const toggleButton = screen.getByText("Reservation Confirmed").closest("button");
			const toggleSwitch = toggleButton?.querySelector(".bg-pop-500");
			expect(toggleSwitch).toBeInTheDocument();
		});

		it("should show event as disabled when rule is set to false", async () => {
			mockGetNotificationConfig.mockResolvedValue({
				config: createMockConfig({
					eventRules: [
						{
							eventType: "reservation_confirmed",
							enabled: false,
							channels: ["email"],
						},
					],
				}),
			});

			renderWithProviders(<NotificationSettingsPage />);

			await waitFor(() => {
				expect(screen.getByText("Reservation Confirmed")).toBeInTheDocument();
			});

			// Toggle should be in disabled state (not bg-pop-500)
			const toggleButton = screen.getByText("Reservation Confirmed").closest("button");
			// The toggle switch should not have bg-pop-500 when disabled
			const enabledToggle = toggleButton?.querySelector(".bg-pop-500");
			expect(enabledToggle).toBeNull();
		});

		it("should call updateNotificationConfig when event toggle is clicked", async () => {
			mockGetNotificationConfig.mockResolvedValue({
				config: createMockConfig({ eventRules: [] }),
			});

			renderWithProviders(<NotificationSettingsPage />);

			await waitFor(() => {
				expect(screen.getByText("Reservation Confirmed")).toBeInTheDocument();
			});

			// Click the Reservation Confirmed toggle
			const toggleButton = screen.getByText("Reservation Confirmed").closest("button");
			expect(toggleButton).toBeInTheDocument();
			if (toggleButton) fireEvent.click(toggleButton);

			await waitFor(() => {
				expect(mockUpdateNotificationConfig).toHaveBeenCalledWith({
					eventRules: [
						{
							eventType: "reservation_confirmed",
							enabled: false,
							channels: ["email"],
						},
					],
				});
			});
		});

		it("should enable a disabled event when toggled", async () => {
			mockGetNotificationConfig.mockResolvedValue({
				config: createMockConfig({
					eventRules: [
						{
							eventType: "reservation_cancelled",
							enabled: false,
							channels: ["email"],
						},
					],
				}),
			});

			renderWithProviders(<NotificationSettingsPage />);

			await waitFor(() => {
				expect(screen.getByText("Reservation Cancelled")).toBeInTheDocument();
			});

			const toggleButton = screen.getByText("Reservation Cancelled").closest("button");
			if (toggleButton) fireEvent.click(toggleButton);

			await waitFor(() => {
				expect(mockUpdateNotificationConfig).toHaveBeenCalledWith({
					eventRules: [
						{
							eventType: "reservation_cancelled",
							enabled: true,
							channels: ["email"],
						},
					],
				});
			});
		});
	});

	describe("Default Reminder Timing", () => {
		it("should display reminder timing dropdown", async () => {
			renderWithProviders(<NotificationSettingsPage />);

			await waitFor(() => {
				expect(screen.getByLabelText(/Reminder sent before reservation/i)).toBeInTheDocument();
			});
		});

		it("should show all reminder options", async () => {
			renderWithProviders(<NotificationSettingsPage />);

			await waitFor(() => {
				expect(screen.getByLabelText(/Reminder sent before reservation/i)).toBeInTheDocument();
			});

			const select = screen.getByLabelText(/Reminder sent before reservation/i);
			expect(select).toContainHTML("5 minutes");
			expect(select).toContainHTML("10 minutes");
			expect(select).toContainHTML("15 minutes");
			expect(select).toContainHTML("30 minutes");
			expect(select).toContainHTML("1 hour");
		});

		it("should display current reminder value", async () => {
			mockGetNotificationConfig.mockResolvedValue({
				config: createMockConfig({ defaultReminderMinutes: "30" }),
			});

			renderWithProviders(<NotificationSettingsPage />);

			await waitFor(() => {
				expect(screen.getByLabelText(/Reminder sent before reservation/i)).toBeInTheDocument();
			});

			const select = screen.getByLabelText(
				/Reminder sent before reservation/i,
			) as HTMLSelectElement;
			expect(select.value).toBe("30");
		});

		it("should call updateNotificationConfig when reminder is changed", async () => {
			renderWithProviders(<NotificationSettingsPage />);

			await waitFor(() => {
				expect(screen.getByLabelText(/Reminder sent before reservation/i)).toBeInTheDocument();
			});

			const select = screen.getByLabelText(/Reminder sent before reservation/i);
			fireEvent.change(select, { target: { value: "60" } });

			await waitFor(() => {
				expect(mockUpdateNotificationConfig).toHaveBeenCalledWith({
					defaultReminderMinutes: "60",
				});
			});
		});

		it("should show helper text about user customization", async () => {
			renderWithProviders(<NotificationSettingsPage />);

			await waitFor(() => {
				expect(
					screen.getByText("Users can customize their own reminder timing in their profile"),
				).toBeInTheDocument();
			});
		});
	});

	describe("User Preferences Info Box", () => {
		it("should display info about user preferences", async () => {
			renderWithProviders(<NotificationSettingsPage />);

			await waitFor(() => {
				expect(screen.getByText("Individual User Preferences")).toBeInTheDocument();
			});

			expect(
				screen.getByText(/Users can customize their own notification preferences/),
			).toBeInTheDocument();
		});
	});

	describe("Error Handling", () => {
		it("should show toast on update error", async () => {
			const { toast } = await import("sonner");

			mockUpdateNotificationConfig.mockRejectedValue(new Error("Network error"));

			renderWithProviders(<NotificationSettingsPage />);

			await waitFor(() => {
				expect(screen.getByText("Reservation Confirmed")).toBeInTheDocument();
			});

			// Click toggle
			const toggleButton = screen.getByText("Reservation Confirmed").closest("button");
			if (toggleButton) fireEvent.click(toggleButton);

			await waitFor(() => {
				expect(toast.error).toHaveBeenCalledWith("Network error");
			});
		});

		it("should show default error message for unknown errors", async () => {
			const { toast } = await import("sonner");

			mockUpdateNotificationConfig.mockRejectedValue("unknown error");

			renderWithProviders(<NotificationSettingsPage />);

			await waitFor(() => {
				expect(screen.getByText("Reservation Confirmed")).toBeInTheDocument();
			});

			const toggleButton = screen.getByText("Reservation Confirmed").closest("button");
			if (toggleButton) fireEvent.click(toggleButton);

			await waitFor(() => {
				expect(toast.error).toHaveBeenCalledWith("Failed to update settings");
			});
		});

		it("should show success toast on successful update", async () => {
			const { toast } = await import("sonner");

			renderWithProviders(<NotificationSettingsPage />);

			await waitFor(() => {
				expect(screen.getByText("Reservation Confirmed")).toBeInTheDocument();
			});

			const toggleButton = screen.getByText("Reservation Confirmed").closest("button");
			if (toggleButton) fireEvent.click(toggleButton);

			await waitFor(() => {
				expect(toast.success).toHaveBeenCalledWith("Notification settings updated");
			});
		});
	});
});
