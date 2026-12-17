/**
 * Build a URL query string from an object of optional parameters.
 *
 * - `undefined` and `""` values are skipped.
 * - Numbers and booleans are converted to strings.
 * - Returns `""` (empty) when no params survive, or `"?key=val&..."` otherwise.
 */
export function buildQueryParams(
	params: Record<string, string | number | boolean | undefined>,
): string {
	const searchParams = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) {
		if (value !== undefined && value !== "") {
			searchParams.set(key, String(value));
		}
	}
	const qs = searchParams.toString();
	return qs ? `?${qs}` : "";
}
