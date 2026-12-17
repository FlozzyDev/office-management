/**
 * Display names + deterministic initials avatars.
 *
 * `getInitialsAvatarUrl` returns an inline SVG data URI — no network request,
 * no DOM, identical output for the same seed — so it works as an `<img src>`,
 * or a PixiJS texture source.
 */

import type { ParticipantLike, UserLike } from "./types";

/**
 * Get a display name for a user, handling all edge cases.
 *
 * Priority:
 * 1. firstName + lastName (if both present)
 * 2. firstName or lastName alone
 * 3. name field
 * 4. email local part (before @)
 */
export function getUserDisplayName(user: {
	firstName?: string;
	lastName?: string;
	name?: string;
	email: string;
}): string {
	if (user.firstName && user.lastName) {
		return `${user.firstName} ${user.lastName}`;
	}
	if (user.firstName || user.lastName) {
		return (user.firstName ?? user.lastName) as string;
	}
	if (user.name) {
		return user.name;
	}
	return user.email.split("@")[0];
}

/**
 * Brand colors used as initials-avatar backgrounds. All chosen for strong
 * contrast against white text (WCAG AA at 18pt). Mirrors the colour tokens
 * in the web app's styles — keep in sync when the palette shifts.
 */
const INITIALS_AVATAR_COLORS = [
	"#4A7A55", // pop-600
	"#327168", // green-600
	"#8E4D38", // red-600
	"#9E702C", // orange-700
	"#49748A", // blue-600
	"#4A4843", // gray-700
];

function hashSeed(seed: string): number {
	let hash = 0;
	for (let i = 0; i < seed.length; i++) {
		hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
	}
	return hash;
}

function extractInitials(displayName?: string | null, email?: string | null): string {
	const name = displayName?.trim();
	if (name) {
		const parts = name.split(/\s+/).filter(Boolean);
		if (parts.length >= 2) {
			return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
		}
		if (parts.length === 1) {
			return parts[0].slice(0, 2).toUpperCase();
		}
	}
	const local = email?.split("@")[0];
	if (local) return local.slice(0, 2).toUpperCase();
	return "?";
}

/**
 * Generate an inline SVG data URL with the user's initials over a deterministic
 * background color drawn from the brand palette. Letters are always white.
 */
export function getInitialsAvatarUrl(displayName?: string | null, email?: string | null): string {
	const initials = extractInitials(displayName, email);
	const seed = (displayName || email || "user").toLowerCase();
	const bg = INITIALS_AVATAR_COLORS[hashSeed(seed) % INITIALS_AVATAR_COLORS.length];

	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><rect width="100" height="100" fill="${bg}"/><text x="50" y="54" text-anchor="middle" dominant-baseline="middle" font-family="DM Sans, system-ui, sans-serif" font-size="44" font-weight="600" fill="#ffffff">${initials}</text></svg>`;
	return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Generate an initials-avatar data URL for a user. Returns undefined if no
 * user is provided so callers can still distinguish "no user" from "user with
 * no custom avatar".
 */
export function getUserInitialsAvatarUrl(user: UserLike | undefined): string | undefined {
	if (!user) return undefined;
	return getInitialsAvatarUrl(getUserDisplayName(user), user.email);
}

/**
 * Avatar URL precedence for a user: a real custom/preset URL wins, otherwise
 * the deterministic initials data-URI. Returns undefined for no user.
 */
export function resolveUserAvatarUrl(user: UserLike | undefined): string | undefined {
	const avatar = user?.avatar;
	if (avatar && (avatar.type === "custom" || avatar.type === "preset") && avatar.url) {
		return avatar.url;
	}
	return getUserInitialsAvatarUrl(user);
}

/**
 * Avatar URL precedence for a reservation participant (organizer / attendee),
 * matching the desk pipeline: a real custom/preset URL wins, otherwise a
 * deterministic initials data-URI keyed on display name + email.
 */
export function resolveParticipantAvatarUrl(participant: ParticipantLike): string {
	const { avatar } = participant;
	if (avatar && (avatar.type === "custom" || avatar.type === "preset") && avatar.url) {
		return avatar.url;
	}
	return getInitialsAvatarUrl(participant.display_name ?? participant.email, participant.email);
}
