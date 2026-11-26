import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

import type { EasyCmdbApi } from './api/easycmdb-api.js';
import { ALL_TOOLS } from './tools/all-tools.js';

export const SERVER_NAME = 'easycmdb';
export const SERVER_VERSION = '0.1.0';

/**
 * Sent to the client at connect time. Clients typically add it to the
 * model's context, so it explains the data model and the house rules.
 */
const INSTRUCTIONS = `easyCMDB is a configuration inventory.

Data model:
- A landscape (e.g. delphi) groups environments.
- An environment (dev, tst, prod, ...) lives in one landscape and one hosting provider account (AWS, AZURE, ...).
- A resource (database, function, bucket, ...) lives in one environment. It is either owned by one application (scope APPLICATION) or shared by the environment (scope ENVIRONMENT).
- An application is a piece of software with contacts, a data class, and compliance tags.

How to work:
- Tools accept names (landscape name, environment name, app_alias) wherever ids are accepted.
- Start with list_landscapes or search_applications to learn what exists, then narrow down.
- Before writing, call whoami: viewer can only read, app_editor can also write applications, admin can write everything.
- Deletes are soft (deactivate_record) and can be undone with an update that sets is_active to true.
- Confirm with the user before any write unless they asked for that exact change.`;

const DATA_MODEL_GUIDE = `# easyCMDB data model

| Entity | Belongs to | Key rules |
|---|---|---|
| Landscape | - | name is unique |
| Landscape environment | a landscape, a hosting provider code | environment_name unique within the landscape; hosting provider + account number unique |
| Resource | a landscape and an environment in that landscape; optionally an application | APPLICATION scope needs application_id; ENVIRONMENT scope must not have one; provider_resource_id unique within the environment |
| Application | - | app_alias is unique; compliance is a set of tags |
| Hosting provider | - | code (AWS, AZURE, ...) is immutable |

Every record has is_active, created_at/updated_at, and created_by/updated_by/deleted_by. Audit fields come from the caller's identity; they cannot be set.

Roles: viewer reads everything; app_editor can also create, update and deactivate applications; admin can write everything.
`;

export type ServerResources = {
	/** The OpenAPI document of the API, as JSON text. */
	openApiDocument: string;
};

export function createServer(
	api: EasyCmdbApi,
	resources: ServerResources,
): McpServer {
	const server = new McpServer(
		{ name: SERVER_NAME, version: SERVER_VERSION },
		{ instructions: INSTRUCTIONS },
	);

	for (const tool of ALL_TOOLS) {
		tool.register(server, api);
	}

	server.registerResource(
		'data-model',
		'easycmdb://guide/data-model',
		{
			title: 'easyCMDB data model',
			description:
				'How landscapes, environments, resources and applications relate, and the rules writes must follow.',
			mimeType: 'text/markdown',
		},
		(uri) => ({
			contents: [
				{
					uri: uri.href,
					mimeType: 'text/markdown',
					text: DATA_MODEL_GUIDE,
				},
			],
		}),
	);

	server.registerResource(
		'openapi',
		'easycmdb://api/openapi.json',
		{
			title: 'easyCMDB API OpenAPI document',
			description:
				'The full HTTP API description these tools are built on, including every field description.',
			mimeType: 'application/json',
		},
		(uri) => ({
			contents: [
				{
					uri: uri.href,
					mimeType: 'application/json',
					text: resources.openApiDocument,
				},
			],
		}),
	);

	return server;
}
