/**
 * Tests for DashboardHeader Component
 *
 * Tests period navigation, offset limits, and loading indicator.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { DashboardHeader } from "../DashboardHeader";

// Render helper with router context
function renderHeader(props: Partial<Parameters<typeof DashboardHeader>[0]> = {}) {
	const defaultProps = {
		viewMode: "week" as const,
		onViewModeChange: vi.fn(),
		periodOffset: 0,
		onPeriodOffsetChange: vi.fn(),
		isFetching: false,
	};

	return render(
		<MemoryRouter>
			<DashboardHeader {...defaultProps} {...props} />
		</MemoryRouter>,
	);
}

describe("DashboardHeader", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("View mode toggle", () => {
		it("should render week and month options", () => {
			renderHeader();

			expect(screen.getByText("Week")).toBeInTheDocument();
			expect(screen.getByText("Month")).toBeInTheDocument();
		});
	});

	describe("Date range label", () => {
		it("should show date range for week view", () => {
			renderHeader({ viewMode: "week", periodOffset: 0 });

			// Should contain a date range like "Feb 8 - Feb 14"
			const label = screen.getByText(/\w+ \d+ - \w+ \d+/);
			expect(label).toBeInTheDocument();
		});

		it("should show month and year for month view", () => {
			renderHeader({ viewMode: "month", periodOffset: 0 });

			// Should contain current month name and year (the greeting subtitle
			// also contains the month, so match on "Month YYYY" specifically)
			const now = new Date();
			const expectedLabel = now.toLocaleDateString("en-US", {
				month: "long",
				year: "numeric",
			});
			expect(screen.getByText(expectedLabel)).toBeInTheDocument();
		});
	});

	describe("Period navigation", () => {
		it("should call onPeriodOffsetChange with offset-1 when previous is clicked", () => {
			const onPeriodOffsetChange = vi.fn();
			renderHeader({ periodOffset: 3, onPeriodOffsetChange });

			const prevButton = screen.getByTitle("Previous week");
			fireEvent.click(prevButton);

			expect(onPeriodOffsetChange).toHaveBeenCalledWith(2);
		});

		it("should call onPeriodOffsetChange with offset+1 when next is clicked", () => {
			const onPeriodOffsetChange = vi.fn();
			renderHeader({ periodOffset: 3, onPeriodOffsetChange });

			const nextButton = screen.getByTitle("Next week");
			fireEvent.click(nextButton);

			expect(onPeriodOffsetChange).toHaveBeenCalledWith(4);
		});

		it("should show Today button when offset is not 0", () => {
			renderHeader({ periodOffset: 5 });

			expect(screen.getByText("Today")).toBeInTheDocument();
		});

		it("should call onPeriodOffsetChange(0) when Today is clicked", () => {
			const onPeriodOffsetChange = vi.fn();
			renderHeader({ periodOffset: 5, onPeriodOffsetChange });

			fireEvent.click(screen.getByText("Today"));

			expect(onPeriodOffsetChange).toHaveBeenCalledWith(0);
		});
	});

	describe("This Week / This Month badge", () => {
		it("should show 'This Week' badge when offset is 0 in week view", () => {
			renderHeader({ viewMode: "week", periodOffset: 0 });

			expect(screen.getByText("This Week")).toBeInTheDocument();
		});

		it("should show 'This Month' badge when offset is 0 in month view", () => {
			renderHeader({ viewMode: "month", periodOffset: 0 });

			expect(screen.getByText("This Month")).toBeInTheDocument();
		});

		it("should not show badge when offset is not 0", () => {
			renderHeader({ viewMode: "week", periodOffset: 3 });

			expect(screen.queryByText("This Week")).not.toBeInTheDocument();
		});
	});

	describe("Navigation limits", () => {
		it("should disable previous button at -52 in week view", () => {
			const onPeriodOffsetChange = vi.fn();
			renderHeader({
				viewMode: "week",
				periodOffset: -52,
				onPeriodOffsetChange,
			});

			const prevButton = screen.getByTitle("Previous week");
			expect(prevButton).toBeDisabled();

			fireEvent.click(prevButton);
			expect(onPeriodOffsetChange).not.toHaveBeenCalled();
		});

		it("should disable next button at +52 in week view", () => {
			const onPeriodOffsetChange = vi.fn();
			renderHeader({
				viewMode: "week",
				periodOffset: 52,
				onPeriodOffsetChange,
			});

			const nextButton = screen.getByTitle("Next week");
			expect(nextButton).toBeDisabled();

			fireEvent.click(nextButton);
			expect(onPeriodOffsetChange).not.toHaveBeenCalled();
		});

		it("should disable previous button at -12 in month view", () => {
			const onPeriodOffsetChange = vi.fn();
			renderHeader({
				viewMode: "month",
				periodOffset: -12,
				onPeriodOffsetChange,
			});

			const prevButton = screen.getByTitle("Previous month");
			expect(prevButton).toBeDisabled();

			fireEvent.click(prevButton);
			expect(onPeriodOffsetChange).not.toHaveBeenCalled();
		});

		it("should disable next button at +12 in month view", () => {
			const onPeriodOffsetChange = vi.fn();
			renderHeader({
				viewMode: "month",
				periodOffset: 12,
				onPeriodOffsetChange,
			});

			const nextButton = screen.getByTitle("Next month");
			expect(nextButton).toBeDisabled();

			fireEvent.click(nextButton);
			expect(onPeriodOffsetChange).not.toHaveBeenCalled();
		});

		it("should not disable buttons within limits", () => {
			renderHeader({ viewMode: "week", periodOffset: 10 });

			expect(screen.getByTitle("Previous week")).not.toBeDisabled();
			expect(screen.getByTitle("Next week")).not.toBeDisabled();
		});
	});

	describe("Loading indicator", () => {
		it("should show loading spinner when isFetching is true", () => {
			renderHeader({ isFetching: true });

			expect(screen.getByLabelText("Loading")).toBeInTheDocument();
		});

		it("should not show loading spinner when isFetching is false", () => {
			renderHeader({ isFetching: false });

			expect(screen.queryByLabelText("Loading")).not.toBeInTheDocument();
		});
	});
});
