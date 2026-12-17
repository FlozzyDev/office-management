import { BookingPolicyFieldsSchema, SPACE_GROUP_COLOR_HEXES } from "@app/core-domain";
import { z } from "zod";

// Dates arrive as ISO strings in JSON.
const date = z.union([z.string(), z.date()]).pipe(z.coerce.date());

export const AssignmentBody = z.object({
	assignment_id: z.string(),
	label: z.string().optional(),
	start_date: date.optional(),
	end_date: date.optional(),
	user_ids: z.array(z.string()),
	user_group_ids: z.array(z.string()),
	user_department_ids: z.array(z.string()),
});

export const SpaceOwnerBody = z.object({
	user_id: z.string(),
	restriction_disabled: z.boolean().default(false),
	scheduled_releases: z
		.array(z.object({ start_date: date, end_date: date.optional() }))
		.default([]),
});

export const AssignmentOverrideBody = z.object({
	label: z.string().optional(),
	start_date: date,
	end_date: date.optional(),
	assignments: z.array(AssignmentBody),
});

export const BookingPolicyBody = BookingPolicyFieldsSchema;

export const GroupColorBody = z
	.string()
	.refine((hex) => SPACE_GROUP_COLOR_HEXES.includes(hex), "Color must be one of the presets");
