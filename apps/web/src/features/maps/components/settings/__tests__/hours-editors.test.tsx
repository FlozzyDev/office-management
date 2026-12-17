import type { WorkingHoursConfig } from "@/lib/api";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ExceptionsEditor } from "../ExceptionsEditor";
import { WorkingHoursEditor } from "../WorkingHoursEditor";

const DAY = { isOpen: true, start: "07:00", end: "21:00" };
const CLOSED = { isOpen: false };
const BUILDING_HOURS: WorkingHoursConfig = {
	timezone: "America/Denver",
	inherits: false,
	schedule: {
		sunday: CLOSED,
		monday: DAY,
		tuesday: DAY,
		wednesday: DAY,
		thursday: DAY,
		friday: DAY,
		saturday: CLOSED,
	},
	exceptions: [],
};
const BUILDING = { _id: "b1", name: "Creative Campus", type: "Building" };

describe("WorkingHoursEditor", () => {
	it("shows a floor where its hours come from and offers no switch", () => {
		const onChange = vi.fn();
		render(
			<WorkingHoursEditor
				config={{ ...BUILDING_HOURS, inherits: true }}
				inheritedFrom={BUILDING}
				parentConfig={BUILDING_HOURS}
				alwaysInherits
				onChange={onChange}
			/>,
		);

		expect(screen.getByTestId("floor-hours-source")).toHaveTextContent(
			"Hours set on Creative Campus (Building)",
		);
		expect(screen.queryByText("Inherit schedule from parent")).not.toBeInTheDocument();
		expect(screen.getAllByDisplayValue("07:00")).toHaveLength(5);
		for (const input of screen.getAllByDisplayValue("07:00")) expect(input).toBeDisabled();
		for (const button of screen.getAllByRole("button")) {
			expect(button).toBeDisabled();
			fireEvent.click(button);
		}
		expect(onChange).not.toHaveBeenCalled();
	});

	it("keeps a floor inheriting when a stored config says otherwise", () => {
		render(
			<WorkingHoursEditor
				config={{
					...BUILDING_HOURS,
					schedule: BUILDING_HOURS.schedule && {
						...BUILDING_HOURS.schedule,
						monday: { isOpen: true, start: "05:00", end: "06:00" },
					},
				}}
				inheritedFrom={BUILDING}
				parentConfig={BUILDING_HOURS}
				alwaysInherits
				onChange={() => {}}
			/>,
		);

		expect(screen.queryByDisplayValue("05:00")).not.toBeInTheDocument();
		expect(screen.getAllByDisplayValue("07:00")).toHaveLength(5);
	});

	it("names the default when nothing above the floor sets hours", () => {
		render(
			<WorkingHoursEditor
				config={undefined}
				inheritedFrom={null}
				alwaysInherits
				onChange={() => {}}
			/>,
		);

		expect(screen.getByTestId("floor-hours-source")).toHaveTextContent("Default hours");
	});

	it("lets a building switch between the site's hours and its own", () => {
		const onChange = vi.fn();
		render(
			<WorkingHoursEditor
				config={{ timezone: "America/Denver", inherits: true, exceptions: [] }}
				inheritedFrom={{ _id: "s1", name: "Main Site", type: "Site" }}
				parentConfig={BUILDING_HOURS}
				onChange={onChange}
			/>,
		);

		expect(screen.queryByTestId("floor-hours-source")).not.toBeInTheDocument();
		expect(screen.getByText("Using hours from Main Site")).toBeInTheDocument();

		fireEvent.click(screen.getAllByRole("button")[0]);

		expect(onChange).toHaveBeenCalledWith({ inherits: false, schedule: BUILDING_HOURS.schedule });
	});
});

describe("ExceptionsEditor", () => {
	const exceptions = [
		{ date: "2099-12-25", type: "closed" as const, description: "Christmas Day" },
	];

	it("lists exceptions without add or remove when read-only", () => {
		render(
			<ExceptionsEditor exceptions={exceptions} onAdd={() => {}} onRemove={() => {}} readOnly />,
		);

		expect(screen.getByText("Christmas Day")).toBeInTheDocument();
		expect(screen.queryByText("Add Exception")).not.toBeInTheDocument();
		expect(screen.queryByTitle("Remove exception")).not.toBeInTheDocument();
	});

	it("offers add and remove otherwise", () => {
		const onRemove = vi.fn();
		render(<ExceptionsEditor exceptions={exceptions} onAdd={() => {}} onRemove={onRemove} />);

		expect(screen.getByText("Add Exception")).toBeInTheDocument();
		fireEvent.click(screen.getByTitle("Remove exception"));
		expect(onRemove).toHaveBeenCalledWith("2099-12-25");
	});
});
