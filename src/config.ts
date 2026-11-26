import { z } from 'zod';

/**
 * Environment configuration. This is the only module that reads process.env.
 *
 * Exactly one credential style must be set: a Basic username and password,
 * or a bearer token (a Cognito access or ID token). The role behind the
 * credentials decides which tools succeed; the API enforces it.
 */

const envSchema = z
	.object({
		EASYCMDB_API_URL: z
			.url()
			.transform((url) => url.replace(/\/+$/, ''))
			.describe('Base URL including the /api prefix.'),
		EASYCMDB_USERNAME: z.string().min(1).optional(),
		EASYCMDB_PASSWORD: z.string().min(1).optional(),
		EASYCMDB_BEARER_TOKEN: z.string().min(1).optional(),
		EASYCMDB_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),
	})
	.superRefine((env, ctx) => {
		const hasBasic =
			env.EASYCMDB_USERNAME !== undefined ||
			env.EASYCMDB_PASSWORD !== undefined;
		const hasBearer = env.EASYCMDB_BEARER_TOKEN !== undefined;
		if (hasBasic && hasBearer) {
			ctx.addIssue({
				code: 'custom',
				message:
					'Set either EASYCMDB_USERNAME/EASYCMDB_PASSWORD or EASYCMDB_BEARER_TOKEN, not both.',
			});
		}
		if (!hasBasic && !hasBearer) {
			ctx.addIssue({
				code: 'custom',
				message:
					'Set EASYCMDB_USERNAME and EASYCMDB_PASSWORD, or EASYCMDB_BEARER_TOKEN.',
			});
		}
		if (
			hasBasic &&
			(env.EASYCMDB_USERNAME === undefined ||
				env.EASYCMDB_PASSWORD === undefined)
		) {
			ctx.addIssue({
				code: 'custom',
				message:
					'EASYCMDB_USERNAME and EASYCMDB_PASSWORD must be set together.',
			});
		}
	});

export type Credentials =
	| { kind: 'basic'; username: string; password: string }
	| { kind: 'bearer'; token: string };

export type AppConfig = {
	apiUrl: string;
	credentials: Credentials;
	timeoutMs: number;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
	const parsed = envSchema.parse(env);
	const credentials: Credentials =
		parsed.EASYCMDB_BEARER_TOKEN !== undefined
			? { kind: 'bearer', token: parsed.EASYCMDB_BEARER_TOKEN }
			: {
					kind: 'basic',
					username: parsed.EASYCMDB_USERNAME ?? '',
					password: parsed.EASYCMDB_PASSWORD ?? '',
				};
	return {
		apiUrl: parsed.EASYCMDB_API_URL,
		credentials,
		timeoutMs: parsed.EASYCMDB_TIMEOUT_MS,
	};
}
