import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { describe, expect, it, vi } from 'vitest';

import { EasyCmdbApiError } from '../../api/easycmdb-api-error.js';
import {
	createApplicationTool,
	deactivateRecordTool,
	registerResourceTool,
	updateApplicationTool,
	updateResourceTool,
} from '../write-tools.js';
import { createFakeApi } from './fake-easycmdb-api.js';

function textOf(result: CallToolResult): string {
	const [block] = result.content;
	return block?.type === 'text' ? block.text : '';
}

describe('write tools', () => {
	it('given an application, when registering a resource by names, then ids and APPLICATION scope are derived', async () => {
		// Arrange
		const apiMock = createFakeApi();

		// Act
		const result = await registerResourceTool.call(
			{
				landscape: 'delphi',
				environment: 'prod',
				application: 'billing',
				name: 'billing-queue',
				service: 'SQS',
			},
			apiMock,
		);

		// Assert
		expect(result.isError).toBeFalsy();
		expect(apiMock.createResource).toHaveBeenNthCalledWith(1, {
			name: 'billing-queue',
			service: 'SQS',
			landscape_id: '1',
			landscape_environment_id: '11',
			application_id: '100',
			resource_scope: 'APPLICATION',
		});
		expect(JSON.parse(textOf(result))).toMatchObject({
			created: {
				landscape: 'delphi',
				environment: 'prod',
				application: 'billing',
			},
		});
	});

	it('given no application, when registering a resource, then it is shared with ENVIRONMENT scope', async () => {
		// Arrange
		const apiMock = createFakeApi();

		// Act
		await registerResourceTool.call(
			{ landscape: 'pythia', environment: 'dev', name: 'nat-gw' },
			apiMock,
		);

		// Assert
		expect(apiMock.createResource).toHaveBeenNthCalledWith(
			1,
			expect.objectContaining({
				landscape_environment_id: '20',
				application_id: null,
				resource_scope: 'ENVIRONMENT',
			}),
		);
	});

	it('given an unknown environment, when registering a resource, then nothing is written and known names are listed', async () => {
		// Arrange
		const apiMock = createFakeApi();

		// Act
		const result = await registerResourceTool.call(
			{ landscape: 'delphi', environment: 'qa', name: 'x' },
			apiMock,
		);

		// Assert
		expect(result.isError).toBe(true);
		expect(textOf(result)).toContain('Known environments: dev, prod');
		expect(apiMock.createResource).not.toHaveBeenCalled();
	});

	it('given changes, when updating an application, then before, after and changed fields are returned', async () => {
		// Arrange
		const apiMock = createFakeApi();

		// Act
		const result = await updateApplicationTool.call(
			{ application: 'billing', changes: { data_class: 'RESTRICTED' } },
			apiMock,
		);

		// Assert
		expect(apiMock.updateApplication).toHaveBeenNthCalledWith(1, '100', {
			data_class: 'RESTRICTED',
		});
		expect(JSON.parse(textOf(result))).toMatchObject({
			changed_fields: ['data_class'],
			before: { data_class: 'CONFIDENTIAL' },
			after: { data_class: 'RESTRICTED' },
		});
	});

	it('given no changes, when updating a resource, then it refuses without calling the API', async () => {
		// Arrange
		const apiMock = createFakeApi();

		// Act
		const result = await updateResourceTool.call(
			{ resource_id: '1000', changes: {} },
			apiMock,
		);

		// Assert
		expect(result.isError).toBe(true);
		expect(apiMock.updateResource).not.toHaveBeenCalled();
	});

	it('given an audit field in changes, when updating an application, then the input is rejected', async () => {
		// Arrange
		const apiMock = createFakeApi();

		// Act
		const result = await updateApplicationTool.call(
			{ application: 'billing', changes: { created_by: 'someone' } },
			apiMock,
		);

		// Assert
		expect(result.isError).toBe(true);
		expect(textOf(result)).toContain('Invalid tool input');
		expect(apiMock.updateApplication).not.toHaveBeenCalled();
	});

	it('given a viewer, when creating an application, then the 403 becomes a hint to call whoami', async () => {
		// Arrange
		const apiMock = createFakeApi(undefined, 'viewer');
		vi.mocked(apiMock.createApplication).mockRejectedValueOnce(
			new EasyCmdbApiError('Forbidden', 403, {
				code: 'INSUFFICIENT_ROLE',
			}),
		);

		// Act
		const result = await createApplicationTool.call(
			{ app_alias: 'new-app' },
			apiMock,
		);

		// Assert
		expect(result.isError).toBe(true);
		expect(textOf(result)).toContain('whoami');
	});

	it('given a resource name instead of an id, when deactivating, then it asks for the id', async () => {
		// Arrange
		const apiMock = createFakeApi();

		// Act
		const result = await deactivateRecordTool.call(
			{ kind: 'resource', ref: 'billing-db' },
			apiMock,
		);

		// Assert
		expect(result.isError).toBe(true);
		expect(apiMock.deleteResource).not.toHaveBeenCalled();
	});

	it('given an application alias, when deactivating, then it soft-deletes and explains the undo', async () => {
		// Arrange
		const apiMock = createFakeApi();

		// Act
		const result = await deactivateRecordTool.call(
			{ kind: 'application', ref: 'portal' },
			apiMock,
		);

		// Assert
		expect(apiMock.deleteApplication).toHaveBeenNthCalledWith(1, '101');
		expect(JSON.parse(textOf(result))).toMatchObject({
			deactivated: 'application',
			app_alias: 'portal',
			undo: expect.stringContaining('is_active'),
		});
	});
});
