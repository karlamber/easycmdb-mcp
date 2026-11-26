import type {
	McpServer,
	ToolCallback,
} from '@modelcontextprotocol/sdk/server/mcp.js';
import type {
	CallToolResult,
	ToolAnnotations,
} from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';

import type { EasyCmdbApi } from '../api/easycmdb-api.js';
import { toErrorResult } from './tool-errors.js';

export type ToolSpec<Shape extends z.ZodRawShape> = {
	name: string;
	title: string;
	description: string;
	inputSchema: Shape;
	annotations: ToolAnnotations;
	run(
		input: z.output<z.ZodObject<Shape>>,
		api: EasyCmdbApi,
	): Promise<unknown>;
};

/**
 * A tool with its input type erased, so tools with different inputs can sit
 * in one list. `call` validates raw input itself, which is also what tests
 * use to exercise a tool without an MCP client.
 */
export type EasyCmdbTool = {
	name: string;
	annotations: ToolAnnotations;
	call(rawInput: unknown, api: EasyCmdbApi): Promise<CallToolResult>;
	register(server: McpServer, api: EasyCmdbApi): void;
};

function textResult(value: unknown): CallToolResult {
	return {
		content: [{ type: 'text', text: JSON.stringify(value, null, 2) }],
	};
}

/**
 * The SDK has already validated the arguments against the schema; `call`
 * parses again so transforms and defaults apply the same way whether the tool
 * is reached through MCP or a test. The SDK's callback type is a conditional
 * type over the schema, which TypeScript can't resolve for a generic Shape,
 * hence the cast.
 */
function handlerFor<Shape extends z.ZodRawShape>(
	call: EasyCmdbTool['call'],
	api: EasyCmdbApi,
): ToolCallback<Shape> {
	const handler = (input: unknown): Promise<CallToolResult> =>
		call(input, api);
	return handler as unknown as ToolCallback<Shape>;
}

export function defineTool<Shape extends z.ZodRawShape>(
	spec: ToolSpec<Shape>,
): EasyCmdbTool {
	const schema = z.object(spec.inputSchema);

	async function call(
		rawInput: unknown,
		api: EasyCmdbApi,
	): Promise<CallToolResult> {
		try {
			const input = schema.parse(rawInput ?? {});
			return textResult(await spec.run(input, api));
		} catch (err) {
			return toErrorResult(err);
		}
	}

	return {
		name: spec.name,
		annotations: spec.annotations,
		call,
		register(server, api): void {
			server.registerTool(
				spec.name,
				{
					title: spec.title,
					description: spec.description,
					inputSchema: spec.inputSchema,
					annotations: { title: spec.title, ...spec.annotations },
				},
				handlerFor(call, api),
			);
		},
	};
}

/** Annotations for tools that only read. */
export const READ_ONLY: ToolAnnotations = {
	readOnlyHint: true,
	openWorldHint: false,
};

/** Annotations for tools that create or change records. */
export const WRITES: ToolAnnotations = {
	readOnlyHint: false,
	destructiveHint: false,
	idempotentHint: false,
	openWorldHint: false,
};
