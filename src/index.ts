#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ZodError } from 'zod';

import { HttpEasyCmdbApi } from './api/http-easycmdb-api.js';
import { loadConfig } from './config.js';
import { createServer } from './server.js';

/**
 * Stdio entry point. The MCP client starts this process and speaks JSON-RPC
 * over stdin/stdout, so stdout is reserved for the protocol: everything
 * human-readable goes to stderr.
 */
async function main(): Promise<void> {
	const config = loadConfig();
	const openApiDocument = await readFile(
		new URL('../openapi/easycmdb-api.json', import.meta.url),
		'utf8',
	);
	const server = createServer(new HttpEasyCmdbApi(config), {
		openApiDocument,
	});
	await server.connect(new StdioServerTransport());
	console.error(`easycmdb-mcp connected; API at ${config.apiUrl}`);
}

main().catch((err: unknown) => {
	if (err instanceof ZodError) {
		const issues = err.issues
			.map(
				(issue) =>
					`  - ${issue.path.join('.') || 'env'}: ${issue.message}`,
			)
			.join('\n');
		console.error(
			`easycmdb-mcp: invalid configuration\n${issues}\nSee .env.example.`,
		);
	} else {
		console.error('easycmdb-mcp failed to start:', err);
	}
	process.exit(1);
});
