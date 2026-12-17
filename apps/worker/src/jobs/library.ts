import { syncLibrary } from "../db/library";
import { registerCronTask } from "./cron";

// The art ships inside the Worker, so a new deploy can carry new pieces. This
// brings the template tables up to date without anyone pressing a button.
registerCronTask({
	name: "library.sync",
	everyMinutes: 24 * 60,
	async run(_env, db) {
		await syncLibrary(db);
	},
});
