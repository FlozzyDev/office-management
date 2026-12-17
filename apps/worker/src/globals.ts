import type { Env as Bindings } from "./env";

declare global {
	namespace Cloudflare {
		interface GlobalProps {
			mainModule: typeof import("./index");
			durableNamespaces: "FloorRoom";
		}
		interface Env extends Bindings {}
	}
}
