import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { ZodError } from 'zod';

import { EasyCmdbApiError } from '../api/easycmdb-api-error.js';
import { ToolInputError } from './tool-input-error.js';

function messageFor(err: unknown): string {
	if (err instanceof ToolInputError) {
		return err.message;
	}
	if (err instanceof ZodError) {
		const issues = err.issues
			.map(
				(issue) =>
					`${issue.path.join('.') || '(input)'}: ${issue.message}`,
			)
			.join('; ');
		return `Invalid tool input: ${issues}`;
	}
	if (err instanceof EasyCmdbApiError) {
		return apiErrorMessage(err);
	}
	const reason = err instanceof Error ? err.message : String(err);
	return `Unexpected error: ${reason}`;
}

function apiErrorMessage(err: EasyCmdbApiError): string {
	switch (err.status) {
		case 0:
			return err.message;
		case 400: {
			const fields = Object.entries(err.details?.fieldErrors ?? {})
				.map(([field, messages]) => `${field}: ${messages.join(', ')}`)
				.join('; ');
			return fields
				? `The API rejected the request (400): ${err.message}. ${fields}`
				: `The API rejected the request (400): ${err.message}`;
		}
		case 401:
			return 'The API rejected the configured credentials (401). Check EASYCMDB_USERNAME and EASYCMDB_PASSWORD, or EASYCMDB_BEARER_TOKEN, in the MCP server configuration.';
		case 403:
			return 'The configured credentials do not have a role that may make this change (403 INSUFFICIENT_ROLE). Call whoami to see the role. app_editor can write applications; only admin can write resources.';
		case 404:
			return `Not found (404): ${err.message}`;
		case 409:
			return `Conflict (409): ${err.message}. A record with the same unique value probably exists already.`;
		default:
			return err.requestId
				? `The API failed (${err.status}): ${err.message}. Request id: ${err.requestId}`
				: `The API failed (${err.status}): ${err.message}`;
	}
}

/**
 * Turn any failure into a tool result with isError set. MCP expects tool
 * failures in the result (so the model can read them and recover), not as
 * protocol errors.
 */
export function toErrorResult(err: unknown): CallToolResult {
	return {
		isError: true,
		content: [{ type: 'text', text: messageFor(err) }],
	};
}
