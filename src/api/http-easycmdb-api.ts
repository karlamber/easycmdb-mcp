import type { AppConfig, Credentials } from '../config.js';
import type { ApiErrorBody } from './api-types.js';
import type { EasyCmdbApi, ResourceFilters } from './easycmdb-api.js';
import { EasyCmdbApiError } from './easycmdb-api-error.js';

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

type RequestOptions = {
	query?: Record<string, string | undefined>;
	body?: unknown;
};

/** Statuses worth one retry on a GET: the gateway or Lambda was briefly unavailable. */
const RETRYABLE_STATUSES = new Set([502, 503, 504]);

const RETRY_DELAY_MS = 300;

function authorizationHeader(credentials: Credentials): string {
	if (credentials.kind === 'bearer') {
		return `Bearer ${credentials.token}`;
	}
	const pair = `${credentials.username}:${credentials.password}`;
	return `Basic ${Buffer.from(pair, 'utf8').toString('base64')}`;
}

function includeInactiveQuery(
	includeInactive: boolean | undefined,
): Record<string, string | undefined> {
	return { include_inactive: includeInactive ? 'true' : undefined };
}

function isErrorBody(value: unknown): value is Partial<ApiErrorBody> {
	return typeof value === 'object' && value !== null && 'error' in value;
}

function delay(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * EasyCmdbApi over HTTP with `fetch`. GETs are retried once on network
 * errors and 502/503/504; writes are never retried, so a timeout can't
 * create a record twice.
 */
export class HttpEasyCmdbApi implements EasyCmdbApi {
	private readonly authorization: string;

	constructor(
		private readonly config: AppConfig,
		private readonly fetchImpl: typeof fetch = fetch,
	) {
		this.authorization = authorizationHeader(config.credentials);
	}

	me(): ReturnType<EasyCmdbApi['me']> {
		return this.request('GET', '/me');
	}

	listApplications(
		includeInactive?: boolean,
	): ReturnType<EasyCmdbApi['listApplications']> {
		return this.request('GET', '/applications', {
			query: includeInactiveQuery(includeInactive),
		});
	}

	getApplication(id: string): ReturnType<EasyCmdbApi['getApplication']> {
		return this.request('GET', `/applications/${encodeURIComponent(id)}`);
	}

	createApplication(
		body: Parameters<EasyCmdbApi['createApplication']>[0],
	): ReturnType<EasyCmdbApi['createApplication']> {
		return this.request('POST', '/applications', { body });
	}

	updateApplication(
		id: string,
		body: Parameters<EasyCmdbApi['updateApplication']>[1],
	): ReturnType<EasyCmdbApi['updateApplication']> {
		return this.request(
			'PATCH',
			`/applications/${encodeURIComponent(id)}`,
			{ body },
		);
	}

	deleteApplication(id: string): Promise<void> {
		return this.request(
			'DELETE',
			`/applications/${encodeURIComponent(id)}`,
		);
	}

	listLandscapes(
		includeInactive?: boolean,
	): ReturnType<EasyCmdbApi['listLandscapes']> {
		return this.request('GET', '/landscapes', {
			query: includeInactiveQuery(includeInactive),
		});
	}

	listLandscapeEnvironments(
		filters: Parameters<EasyCmdbApi['listLandscapeEnvironments']>[0] = {},
	): ReturnType<EasyCmdbApi['listLandscapeEnvironments']> {
		return this.request('GET', '/landscape-environments', {
			query: {
				...includeInactiveQuery(filters.includeInactive),
				landscape_id: filters.landscapeId,
			},
		});
	}

	listResources(
		filters: ResourceFilters = {},
	): ReturnType<EasyCmdbApi['listResources']> {
		return this.request('GET', '/resources', {
			query: {
				...includeInactiveQuery(filters.includeInactive),
				landscape_id: filters.landscapeId,
				landscape_environment_id: filters.landscapeEnvironmentId,
				application_id: filters.applicationId,
			},
		});
	}

	getResource(id: string): ReturnType<EasyCmdbApi['getResource']> {
		return this.request('GET', `/resources/${encodeURIComponent(id)}`);
	}

	createResource(
		body: Parameters<EasyCmdbApi['createResource']>[0],
	): ReturnType<EasyCmdbApi['createResource']> {
		return this.request('POST', '/resources', { body });
	}

	updateResource(
		id: string,
		body: Parameters<EasyCmdbApi['updateResource']>[1],
	): ReturnType<EasyCmdbApi['updateResource']> {
		return this.request('PATCH', `/resources/${encodeURIComponent(id)}`, {
			body,
		});
	}

	deleteResource(id: string): Promise<void> {
		return this.request('DELETE', `/resources/${encodeURIComponent(id)}`);
	}

	listHostingProviders(
		includeInactive?: boolean,
	): ReturnType<EasyCmdbApi['listHostingProviders']> {
		return this.request('GET', '/hosting-providers', {
			query: includeInactiveQuery(includeInactive),
		});
	}

	private async request<T>(
		method: HttpMethod,
		path: string,
		options: RequestOptions = {},
	): Promise<T> {
		const url = new URL(`${this.config.apiUrl}${path}`);
		for (const [key, value] of Object.entries(options.query ?? {})) {
			if (value !== undefined) url.searchParams.set(key, value);
		}
		const init: RequestInit = {
			method,
			headers: {
				accept: 'application/json',
				authorization: this.authorization,
				...(options.body === undefined
					? {}
					: { 'content-type': 'application/json' }),
			},
			body:
				options.body === undefined
					? undefined
					: JSON.stringify(options.body),
		};

		const response = await this.send(url, init, method === 'GET' ? 1 : 0);
		if (response.status === 204) {
			return undefined as T;
		}
		const text = await response.text();
		const parsed: unknown = text === '' ? undefined : safeJson(text);
		if (!response.ok) {
			throw new EasyCmdbApiError(
				isErrorBody(parsed) && parsed.error
					? parsed.error
					: `HTTP ${response.status}`,
				response.status,
				isErrorBody(parsed) ? parsed : {},
			);
		}
		return parsed as T;
	}

	private async send(
		url: URL,
		init: RequestInit,
		retriesLeft: number,
	): Promise<Response> {
		try {
			const response = await this.fetchImpl(url, {
				...init,
				signal: AbortSignal.timeout(this.config.timeoutMs),
			});
			if (retriesLeft > 0 && RETRYABLE_STATUSES.has(response.status)) {
				await delay(RETRY_DELAY_MS);
				return this.send(url, init, retriesLeft - 1);
			}
			return response;
		} catch (err) {
			if (retriesLeft > 0) {
				await delay(RETRY_DELAY_MS);
				return this.send(url, init, retriesLeft - 1);
			}
			const reason = err instanceof Error ? err.message : String(err);
			throw new EasyCmdbApiError(
				`Could not reach the easyCMDB API at ${this.config.apiUrl}: ${reason}`,
				0,
			);
		}
	}
}

function safeJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}
