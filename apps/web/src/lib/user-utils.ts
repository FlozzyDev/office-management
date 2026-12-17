/**
 * Get a display name for a user, handling all edge cases.
 *
 * Re-exported from `@app/map-core`.
 * Priority: firstName + lastName → either alone → name → email local part.
 */
export { getUserDisplayName } from "@app/map-core";
