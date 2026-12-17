import {
	runAutoCheckout,
	runAutoRelease,
	runCheckInReminders,
} from "../services/reservations/jobs";
import { registerCronTask } from "./cron";

registerCronTask({
	name: "reservations.auto-release",
	everyMinutes: 5,
	async run(env, db, now) {
		await runAutoRelease(env, db, now);
		await runAutoCheckout(db, now);
	},
});

registerCronTask({
	name: "reservations.check-in-reminders",
	everyMinutes: 5,
	async run(env, db, now) {
		await runCheckInReminders(env, db, now);
	},
});
