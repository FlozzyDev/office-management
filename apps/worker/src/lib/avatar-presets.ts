// The built-in avatars. The images ship with the web app in /avatars.
// Order here is display order.
export const AVATAR_PRESETS = [
	{ id: "bear-brown-plain", label: "Brown bear" },
	{ id: "bear-black-orangescarf", label: "Black bear with orange scarf" },
	{ id: "bear-black-safarihat", label: "Black bear with safari hat" },
	{ id: "bear-black-yellowhat-bird", label: "Black bear with yellow hat and bird" },
	{ id: "bear-pompom-redscarf", label: "Bear with pompom hat and red scarf" },
	{ id: "bear-red-pompom-floral", label: "Bear with red pompom hat and floral pattern" },
	{ id: "fox-plaidscarf", label: "Fox with plaid scarf" },
	{ id: "fox-bluescarf-sleepy", label: "Sleepy fox with blue scarf" },
	{ id: "fox-glasses-sweater", label: "Fox with glasses and sweater" },
	{ id: "owl-white-fedora", label: "White owl with fedora" },
	{ id: "owl-fedora-glasses", label: "Owl with fedora and glasses" },
	{ id: "owl-brown-redscarf", label: "Brown owl with red scarf" },
	{ id: "owl-black-bowler", label: "Black owl with bowler hat" },
	{ id: "owl-black-safari-leaves", label: "Black owl with safari leaves" },
	{ id: "hare-grey-striped", label: "Grey hare with striped sweater" },
	{ id: "hare-olive-coat", label: "Hare with olive coat" },
	{ id: "rabbit-grey-plaid", label: "Grey rabbit with plaid" },
	{ id: "rabbit-white-glasses-coat", label: "White rabbit with glasses and coat" },
	{ id: "deer-antlers-plaid", label: "Deer with plaid scarf" },
	{ id: "gorilla-fedora-glasses", label: "Gorilla with fedora and glasses" },
] as const;

const IDS = new Set<string>(AVATAR_PRESETS.map((p) => p.id));

export function isValidAvatarPresetId(id: string): boolean {
	return IDS.has(id);
}

export function getPresetUrl(id: string): string {
	return `/avatars/avatar_${id}.png`;
}

export function listAvatarPresets(): { id: string; label: string; url: string }[] {
	return AVATAR_PRESETS.map((p) => ({ id: p.id, label: p.label, url: getPresetUrl(p.id) }));
}
