import { afterEach, describe, expect, it, vi } from "vitest";
import { confirmNavigation, hasNavigationGuard, setNavigationGuard } from "../navigation-guard";

describe("navigation guard", () => {
	afterEach(() => setNavigationGuard(null));

	it("allows everything when no guard is installed", async () => {
		expect(hasNavigationGuard()).toBe(false);
		await expect(confirmNavigation("/maps")).resolves.toBe(true);
	});

	it("asks the installed guard and passes the destination through", async () => {
		const guard = vi.fn(async (to: string) => to !== "/home");
		setNavigationGuard(guard);

		await expect(confirmNavigation("/maps")).resolves.toBe(true);
		await expect(confirmNavigation("/home")).resolves.toBe(false);
		expect(guard).toHaveBeenCalledWith("/maps");
		expect(guard).toHaveBeenCalledWith("/home");
	});

	it("accepts a synchronous guard", async () => {
		setNavigationGuard(() => false);
		await expect(confirmNavigation("/maps")).resolves.toBe(false);
	});

	it("never traps the user behind a guard that throws", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		setNavigationGuard(() => {
			throw new Error("boom");
		});
		await expect(confirmNavigation("/maps")).resolves.toBe(true);
		error.mockRestore();
	});

	it("removing the guard restores free navigation", async () => {
		setNavigationGuard(() => false);
		setNavigationGuard(null);
		await expect(confirmNavigation("/maps")).resolves.toBe(true);
	});
});
