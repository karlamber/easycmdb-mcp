import { describe, expect, it, vi } from 'vitest';

import type { AppConfig } from '../../config.js';
import { EasyCmdbApiError } from '../easycmdb-api-error.js';
import { HttpEasyCmdbApi } from '../http-easycmdb-api.js';

const BASIC_CONFIG: AppConfig = {
	apiUrl: 'http://api.test/api',
	credentials: { kind: 'basic', username: 'viewer', password: 'pw' },
	timeoutMs: 1000,
};

function jsonResponse(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' },
	});
}

function fetchReturning(
	...responses: Array<Response | Error>
): ReturnType<typeof vi.fn<typeof fetch>> {
	const fetchMock = vi.fn<typeof fetch>();
	for (const response of responses) {
		if (response instanceof Error) {
			fetchMock.mockRejectedValueOnce(response);
		} else {
			fetchMock.mockResolvedValueOnce(response);
		}
	}
	return fetchMock;
}

function requestOf(
	fetchMock: ReturnType<typeof vi.fn<typeof fetch>>,
	call: number,
): { url: string; init: RequestInit } {
	const [url, init] = fetchMock.mock.calls[call] ?? [];
	return { url: String(url), init: init ?? {} };
}

describe('HttpEasyCmdbApi', () => {
	it('given Basic credentials, when listing resources with filters, then it sends auth and only the set query params', async () => {
		// Arrange
		const fetchMock = fetchReturning(jsonResponse(200, []));
		const target = new HttpEasyCmdbApi(BASIC_CONFIG, fetchMock);

		// Act
		await target.listResources({ landscapeId: '2', includeInactive: true });

		// Assert
		const { url, init } = requestOf(fetchMock, 0);
		expect(url).toBe(
			'http://api.test/api/resources?include_inactive=true&landscape_id=2',
		);
		expect(init.headers).toMatchObject({
			authorization: `Basic ${Buffer.from('viewer:pw').toString('base64')}`,
		});
	});

	it('given a bearer token, when calling /me, then it sends a Bearer header', async () => {
		// Arrange
		const fetchMock = fetchReturning(
			jsonResponse(200, { user: 'a@example.com', role: 'admin' }),
		);
		const target = new HttpEasyCmdbApi(
			{ ...BASIC_CONFIG, credentials: { kind: 'bearer', token: 'tok' } },
			fetchMock,
		);

		// Act
		const me = await target.me();

		// Assert
		expect(me).toEqual({ user: 'a@example.com', role: 'admin' });
		expect(requestOf(fetchMock, 0).init.headers).toMatchObject({
			authorization: 'Bearer tok',
		});
	});

	it('given a create, when it succeeds, then the JSON body is sent with a content type', async () => {
		// Arrange
		const fetchMock = fetchReturning(jsonResponse(201, { id: '1' }));
		const target = new HttpEasyCmdbApi(BASIC_CONFIG, fetchMock);

		// Act
		await target.createApplication({ app_alias: 'billing' });

		// Assert
		const { init } = requestOf(fetchMock, 0);
		expect(init.method).toBe('POST');
		expect(init.body).toBe(JSON.stringify({ app_alias: 'billing' }));
		expect(init.headers).toMatchObject({
			'content-type': 'application/json',
		});
	});

	it('given a 204, when deleting, then it resolves without a body', async () => {
		// Arrange
		const fetchMock = fetchReturning(new Response(null, { status: 204 }));
		const target = new HttpEasyCmdbApi(BASIC_CONFIG, fetchMock);

		// Act
		const result = await target.deleteResource('4');

		// Assert
		expect(result).toBeUndefined();
		expect(requestOf(fetchMock, 0).init.method).toBe('DELETE');
	});

	it('given a 403 with an error body, when writing, then it throws EasyCmdbApiError with the code', async () => {
		// Arrange
		const fetchMock = fetchReturning(
			jsonResponse(403, {
				error: 'Forbidden',
				code: 'INSUFFICIENT_ROLE',
			}),
		);
		const target = new HttpEasyCmdbApi(BASIC_CONFIG, fetchMock);

		// Act
		const result = target.updateResource('4', { region: 'us-west-2' });

		// Assert
		await expect(result).rejects.toMatchObject({
			name: 'EasyCmdbApiError',
			status: 403,
			code: 'INSUFFICIENT_ROLE',
			message: 'Forbidden',
		});
	});

	it('given a 503 then a 200, when reading, then the GET is retried once', async () => {
		// Arrange
		const fetchMock = fetchReturning(
			jsonResponse(503, { error: 'Service Unavailable' }),
			jsonResponse(200, []),
		);
		const target = new HttpEasyCmdbApi(BASIC_CONFIG, fetchMock);

		// Act
		const rows = await target.listApplications();

		// Assert
		expect(rows).toEqual([]);
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it('given a network error, when writing, then it is not retried and reports status 0', async () => {
		// Arrange
		const fetchMock = fetchReturning(new TypeError('fetch failed'));
		const target = new HttpEasyCmdbApi(BASIC_CONFIG, fetchMock);

		// Act
		const result = target.createResource({
			landscape_id: '2',
			landscape_environment_id: '3',
			resource_scope: 'ENVIRONMENT',
			name: 'shared-vpc',
		});

		// Assert
		await expect(result).rejects.toBeInstanceOf(EasyCmdbApiError);
		await expect(result).rejects.toMatchObject({ status: 0 });
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});
});
