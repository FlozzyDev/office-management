import { DEFAULT_MAP_METRICS } from "@app/map-core";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { ROOM_SPACE, makeFloor, spaceTypes } from "../../../lib/__tests__/floor-fixture";
import { useMapDraftStore } from "../../../store/map-draft-store";
import { ZoneTitleFields } from "../ZoneTitleFields";

const SECTION = "section_room1";

function Harness() {
	const space = useMapDraftStore((s) => s.doc.spaces.find((x) => x._id === ROOM_SPACE));
	const section = useMapDraftStore((s) => s.doc.sections.get(SECTION));
	if (!space || !section) return null;
	return <ZoneTitleFields space={space} section={section} metrics={DEFAULT_MAP_METRICS} />;
}

const store = () => useMapDraftStore.getState();
const room = () => store().doc.spaces.find((x) => x._id === ROOM_SPACE);
const label = () => store().doc.sections.get(SECTION)?.label;
const text = () => screen.getByTestId("zone-title-text") as HTMLTextAreaElement;
const size = () => screen.getByTestId("zone-title-size") as HTMLInputElement;

describe("ZoneTitleFields", () => {
	beforeEach(() => {
		store().load(makeFloor(), spaceTypes);
	});

	it("breaks the title over lines and keeps the name on one", () => {
		render(<Harness />);
		expect(text().value).toBe("Boardroom");
		fireEvent.change(text(), { target: { value: "Board\nroom" } });
		expect(room()).toMatchObject({ label: "Board room", label_lines: ["Board", "room"] });
		expect(text().value).toBe("Board\nroom");
		expect(text().rows).toBe(2);
	});

	it("leaves the title alone while the field is empty and puts it back on blur", () => {
		render(<Harness />);
		fireEvent.change(text(), { target: { value: "" } });
		expect(room()?.label).toBe("Boardroom");
		expect(store().doc).toBe(store().base);
		fireEvent.blur(text());
		expect(text().value).toBe("Boardroom");
	});

	it("holds the text to three lines", () => {
		render(<Harness />);
		fireEvent.change(text(), { target: { value: "a\nb\nc\nd" } });
		expect(text().value).toBe("a\nb\nc d");
		expect(room()?.label_lines).toEqual(["a", "b", "c d"]);
	});

	it("starts on Auto, takes a size from the slider as one undo step, and resets", () => {
		render(<Harness />);
		expect(screen.getByTestId("zone-title-size-mode").textContent).toContain("Auto");
		expect(screen.getByTestId("zone-title-size-auto")).toBeDisabled();

		const slider = screen.getByTestId("zone-title-size-slider");
		fireEvent.change(slider, { target: { value: "30" } });
		fireEvent.change(slider, { target: { value: "36" } });
		fireEvent.change(slider, { target: { value: "42" } });
		expect(label()).toMatchObject({ fontSize: 42, sizeOverride: true });
		expect(size().value).toBe("42");
		expect(store().past).toHaveLength(1);

		fireEvent.click(screen.getByTestId("zone-title-size-up"));
		expect(label()?.fontSize).toBe(43);

		store().undo();
		expect(label()).toEqual({ x: 100, y: 75, fontSize: 16 });
	});

	it("holds a typed size inside the limits and hands it back to auto", () => {
		render(<Harness />);
		fireEvent.change(size(), { target: { value: "3" } });
		fireEvent.blur(size());
		expect(label()).toMatchObject({ fontSize: 8, sizeOverride: true });
		expect(screen.getByTestId("zone-title-size-down")).toBeDisabled();

		fireEvent.change(size(), { target: { value: "500" } });
		fireEvent.blur(size());
		expect(label()?.fontSize).toBe(84);
		expect(screen.getByTestId("zone-title-size-up")).toBeDisabled();

		fireEvent.click(screen.getByTestId("zone-title-size-auto"));
		expect(label()).toEqual({ x: 100, y: 75, fontSize: 16 });
		expect(screen.getByTestId("zone-title-size-mode").textContent).toContain("Auto");
	});
});
