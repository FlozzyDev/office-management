/**
 * True when a keyboard event originated from a text-entry element, meaning
 * canvas hotkeys (space-pan, tool keys) must not react to it. Keydown
 * handlers should guard with this; keyup handlers should stay unguarded so
 * held-key state can never stick when focus moves mid-press.
 */
export function isTextInputTarget(target: EventTarget | null): boolean {
	return (
		target instanceof HTMLInputElement ||
		target instanceof HTMLTextAreaElement ||
		target instanceof HTMLSelectElement ||
		(target instanceof HTMLElement && target.isContentEditable)
	);
}
