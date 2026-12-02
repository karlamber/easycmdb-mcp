import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { describe, expect, it } from 'vitest';

import {
	findResourcesTool,
	getApplicationOverviewTool,
	listLandscapesTool,
	searchApplicationsTool,
	whoamiTool,
} from '../read-tools.js';
import { createFakeApi, sampleData } from './fake-easycmdb-api.js';

function textOf(result: CallToolResult): string {
	const [block] = result.content;
	return block?.type === 'text' ? block.text : '';
}

function jsonOf(result: CallToolResult): unknown {
	expect(result.isError).toBeFalsy();
	return JSON.parse(textOf(result));
}

describe('read tools', () => {
	it('given an app_editor, when whoami is called, then it reports application writes only', async () => {
		// Arrange
		const apiMock = createFakeApi(undefined, 'app_editor');

		// Act
		const result = await whoamiTool.call({}, apiMock);

		// Assert
		expect(jsonOf(result)).toMatchObject({
			role: 'app_editor',
			can_write: {
				applications: true,
				landscapes_environments_resources: false,
			},
		});
	});

	it('given a text query and a compliance tag, when searching applications, then only matches come back', async () => {
		// Arrange
		const apiMock = createFakeApi();

		// Act
		const result = await searchApplicationsTool.call(
			{ query: 'BILLING-TEAM', compliance_tag: 'PII' },
			apiMock,
		);

		// Assert
		expect(jsonOf(result)).toMatchObject({
			total: 1,
			applications: [{ app_alias: 'billing' }],
		});
	});

	it('given an application tagged PCI_DSS, when searching by that tag, then only it comes back', async () => {
		// Arrange
		const data = sampleData();
		data.applications = data.applications.map((app) =>
			app.app_alias === 'portal'
				? { ...app, compliance: ['PCI_DSS'] }
				: app,
		);
		const apiMock = createFakeApi(data);

		// Act
		const result = await searchApplicationsTool.call(
			{ compliance_tag: 'PCI_DSS' },
			apiMock,
		);

		// Assert
		expect(jsonOf(result)).toMatchObject({
			total: 1,
			applications: [{ app_alias: 'portal', compliance: ['PCI_DSS'] }],
		});
	});

	it('given an application name, when getting its overview, then resources are grouped per environment with names', async () => {
		// Arrange
		const apiMock = createFakeApi();

		// Act
		const result = await getApplicationOverviewTool.call(
			{ application: 'Billing Service' },
			apiMock,
		);

		// Assert
		const body = jsonOf(result) as {
			total_resources: number;
			environments: Array<{
				landscape: string;
				environment: string;
				resources: Array<{ name: string }>;
			}>;
		};
		expect(body.total_resources).toBe(2);
		expect(
			body.environments.map((env) => [
				env.landscape,
				env.environment,
				env.resources.map((res) => res.name),
			]),
		).toEqual([
			['delphi', 'dev', ['billing-db']],
			['delphi', 'prod', ['billing-db-prod']],
		]);
	});

	it('given an unknown application, when getting its overview, then the error points to search_applications', async () => {
		// Arrange
		const apiMock = createFakeApi();

		// Act
		const result = await getApplicationOverviewTool.call(
			{ application: 'nope' },
			apiMock,
		);

		// Assert
		expect(result.isError).toBe(true);
		expect(textOf(result)).toContain('search_applications');
	});

	it('given landscapes with environments, when listing, then resource counts are split by scope', async () => {
		// Arrange
		const apiMock = createFakeApi();

		// Act
		const result = await listLandscapesTool.call({}, apiMock);

		// Assert
		const [delphi] = jsonOf(result) as Array<{
			name: string;
			environments: Array<{
				name: string;
				resources: { application_owned: number; shared: number };
			}>;
		}>;
		expect(delphi?.name).toBe('delphi');
		expect(delphi?.environments[0]).toMatchObject({
			name: 'dev',
			resources: { application_owned: 1, shared: 1 },
		});
	});

	it('given an environment name shared by two landscapes, when finding resources, then both environments are searched', async () => {
		// Arrange
		const apiMock = createFakeApi();

		// Act
		const result = await findResourcesTool.call(
			{ environment: 'dev' },
			apiMock,
		);

		// Assert
		const body = jsonOf(result) as { resources: Array<{ name: string }> };
		expect(body.resources.map((res) => res.name).sort()).toEqual([
			'billing-db',
			'pythia-bucket',
			'shared-vpc',
		]);
	});

	it('given a landscape, environment and service, when finding resources, then the API filter and client filter combine', async () => {
		// Arrange
		const apiMock = createFakeApi();

		// Act
		const result = await findResourcesTool.call(
			{ landscape: 'delphi', environment: 'dev', service: 'rds' },
			apiMock,
		);

		// Assert
		expect(jsonOf(result)).toMatchObject({
			total: 1,
			resources: [
				{
					name: 'billing-db',
					landscape: 'delphi',
					environment: 'dev',
					application: 'billing',
				},
			],
		});
		expect(apiMock.listResources).toHaveBeenNthCalledWith(1, {
			landscapeId: '1',
			landscapeEnvironmentId: '10',
			applicationId: undefined,
			includeInactive: false,
		});
	});
});
