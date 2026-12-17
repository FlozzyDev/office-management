/** A failed send. `retryable` says whether trying again later can help. */
export class DeliveryError extends Error {
	constructor(
		message: string,
		readonly retryable: boolean,
	) {
		super(message);
	}
}

export const retryableStatus = (status: number) => status === 429 || status >= 500;

/** `fetch` that reports a network failure as a retryable DeliveryError. */
export async function deliveryFetch(url: string, init: RequestInit): Promise<Response> {
	try {
		return await fetch(url, init);
	} catch (err) {
		throw new DeliveryError(err instanceof Error ? err.message : String(err), true);
	}
}
