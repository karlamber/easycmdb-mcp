import { describe, expect, it } from 'vitest';

import { loadConfig } from '../config.js';

describe('loadConfig', () => {
	it('given Basic credentials, when loaded, then it trims the trailing slash and defaults the timeout', () => {
		// Act
		const target = loadConfig({
			EASYCMDB_API_URL: 'http://127.0.0.1:3000/api/',
			EASYCMDB_USERNAME: 'viewer',
			EASYCMDB_PASSWORD: 'viewer',
		});

		// Assert
		expect(target).toEqual({
			apiUrl: 'http://127.0.0.1:3000/api',
			credentials: {
				kind: 'basic',
				username: 'viewer',
				password: 'viewer',
			},
			timeoutMs: 15_000,
		});
	});

	it('given a bearer token, when loaded, then it uses bearer credentials', () => {
		// Act
		const target = loadConfig({
			EASYCMDB_API_URL: 'https://cmdb.example.com/api',
			EASYCMDB_BEARER_TOKEN: 'tok',
			EASYCMDB_TIMEOUT_MS: '5000',
		});

		// Assert
		expect(target.credentials).toEqual({ kind: 'bearer', token: 'tok' });
		expect(target.timeoutMs).toBe(5000);
	});

	it.each([
		['no credentials', {}],
		[
			'both styles',
			{
				EASYCMDB_USERNAME: 'u',
				EASYCMDB_PASSWORD: 'p',
				EASYCMDB_BEARER_TOKEN: 't',
			},
		],
		['a username without a password', { EASYCMDB_USERNAME: 'u' }],
	])('given %s, when loaded, then it throws', (_label, credentials) => {
		// Act
		const act = (): unknown =>
			loadConfig({
				EASYCMDB_API_URL: 'http://127.0.0.1:3000/api',
				...credentials,
			});

		// Assert
		expect(act).toThrow();
	});
});
