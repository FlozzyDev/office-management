import { apiFetch, toApiError } from "./client";

/** Uploads a file as multipart/form-data. */
export async function uploadFile<T = { url: string }>(
	endpoint: string,
	file: File | FormData,
	options?: {
		/** Field name when wrapping a File in FormData (default "file") */
		fieldName?: string;
		fallbackError?: string;
	},
): Promise<T> {
	let body: FormData;
	if (file instanceof FormData) {
		body = file;
	} else {
		body = new FormData();
		body.append(options?.fieldName ?? "file", file);
	}

	const response = await apiFetch(endpoint, { method: "POST", body });
	if (!response.ok) throw await toApiError(response, options?.fallbackError ?? "Upload failed");
	return response.json();
}
