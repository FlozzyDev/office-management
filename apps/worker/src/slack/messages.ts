import {
	type MessageContext,
	eventSentence,
	eventTitle,
	locationText,
	spaceDisplayName,
} from "../services/notification-text";
import type { SlackBlock } from "./client";

const LINK_LABEL: Record<string, string> = {
	reservation_cancelled: "Book another space",
	reservation_released: "Book again",
	space_deleted: "Open the map",
};

const header = (text: string): SlackBlock => ({
	type: "header",
	text: { type: "plain_text", text, emoji: true },
});

const section = (text: string): SlackBlock => ({ type: "section", text: { type: "mrkdwn", text } });

// Slack reads &, < and > as markup.
const escapeMrkdwn = (text: string) =>
	text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function slackMessage(
	event: string,
	ctx: MessageContext,
	orgName: string,
): { text: string; blocks: SlackBlock[] } {
	const sentence = eventSentence(event, ctx);
	const when = [ctx.dateText, ctx.timeText].filter(Boolean).join(", ");
	const text = when && event !== "space_deleted" ? `${sentence} ${when}` : sentence;

	const blocks: SlackBlock[] = [header(eventTitle(event)), section(escapeMrkdwn(sentence))];
	if (event !== "space_deleted") {
		const location = locationText(ctx);
		blocks.push(
			section(
				`*${escapeMrkdwn(spaceDisplayName(ctx))}*${location ? `\n${escapeMrkdwn(location)}` : ""}`,
			),
		);
		const details = [
			ctx.dateText && `*Date:* ${escapeMrkdwn(ctx.dateText)}`,
			ctx.timeText && `*Time:* ${escapeMrkdwn(ctx.timeText)}`,
			ctx.cancellationReason && `*Reason:* ${escapeMrkdwn(ctx.cancellationReason)}`,
		].filter(Boolean);
		if (details.length > 0) blocks.push(section(details.join("\n")));
	}
	if (ctx.viewUrl) {
		blocks.push({
			type: "actions",
			elements: [
				{
					type: "button",
					text: { type: "plain_text", text: LINK_LABEL[event] ?? "Open in app", emoji: true },
					url: ctx.viewUrl,
				},
			],
		});
	}
	blocks.push({
		type: "context",
		elements: [{ type: "mrkdwn", text: `Sent by ${escapeMrkdwn(orgName)}` }],
	});
	return { text, blocks };
}
