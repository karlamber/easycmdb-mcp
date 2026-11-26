import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';

import { createServer } from '../server.js';
import { createFakeApi } from '../tools/__tests__/fake-easycmdb-api.js';

/** Connects a real MCP client to the server over an in-memory transport. */
async function connectedClient(): Promise<Client> {
	const server = createServer(createFakeApi(), {
		openApiDocument: '{"openapi":"3.1.0"}',
	});
	const [clientTransport, serverTransport] =
		InMemoryTransport.createLinkedPair();
	const client = new Client({ name: 'test-client', version: '0.0.0' });
	await Promise.all([
		server.connect(serverTransport),
		client.connect(clientTransport),
	]);
	return client;
}

describe('createServer over MCP', () => {
	it('given a connected client, when listing tools, then all ten are offered with read/write hints', async () => {
		// Arrange
		const target = await connectedClient();

		// Act
		const { tools } = await target.listTools();

		// Assert
		expect(tools).toHaveLength(10);
		const hints = Object.fromEntries(
			tools.map((tool) => [tool.name, tool.annotations?.readOnlyHint]),
		);
		expect(hints).toMatchObject({
			whoami: true,
			find_resources: true,
			register_resource: false,
			deactivate_record: false,
		});
		const deactivate = tools.find(
			(tool) => tool.name === 'deactivate_record',
		);
		expect(deactivate?.annotations?.destructiveHint).toBe(true);
	});

	it('given a connected client, when calling a tool with schema-invalid input, then it gets an error result', async () => {
		// Arrange
		const target = await connectedClient();

		// Act
		const result = await target.callTool({
			name: 'update_resource',
			arguments: { resource_id: 'abc', changes: { region: 'x' } },
		});

		// Assert
		expect(result.isError).toBe(true);
	});

	it('given a connected client, when calling whoami, then it gets the role as JSON text', async () => {
		// Arrange
		const target = await connectedClient();

		// Act
		const result = await target.callTool({ name: 'whoami', arguments: {} });

		// Assert
		const [block] = result.content as Array<{ type: string; text: string }>;
		expect(JSON.parse(block?.text ?? '')).toMatchObject({ role: 'admin' });
	});

	it('given a connected client, when reading the resources, then the guide and OpenAPI document are served', async () => {
		// Arrange
		const target = await connectedClient();

		// Act
		const { resources } = await target.listResources();
		const openapi = await target.readResource({
			uri: 'easycmdb://api/openapi.json',
		});

		// Assert
		expect(resources.map((res) => res.uri).sort()).toEqual([
			'easycmdb://api/openapi.json',
			'easycmdb://guide/data-model',
		]);
		expect(openapi.contents[0]).toMatchObject({
			text: '{"openapi":"3.1.0"}',
		});
	});
});
