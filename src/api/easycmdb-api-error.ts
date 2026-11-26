import type { ApiErrorBody } from './api-types.js';

/**
 * A non-2xx response from the easyCMDB API, or a request that never got one
 * (network failure, timeout). `status` is 0 when there was no response.
 */
export class EasyCmdbApiError extends Error {
	readonly status: number;
	readonly code: ApiErrorBody['code'] | undefined;
	readonly details: ApiErrorBody['details'] | undefined;
	readonly requestId: string | undefined;

	constructor(
		message: string,
		status: number,
		body: Partial<ApiErrorBody> = {},
	) {
		super(message);
		this.name = 'EasyCmdbApiError';
		this.status = status;
		this.code = body.code;
		this.details = body.details;
		this.requestId = body.requestId;
	}
}
