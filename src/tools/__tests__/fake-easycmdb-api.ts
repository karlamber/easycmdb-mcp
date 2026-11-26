import { vi } from 'vitest';

import type {
	Application,
	Landscape,
	LandscapeEnvironment,
	Resource,
} from '../../api/api-types.js';
import type { EasyCmdbApi } from '../../api/easycmdb-api.js';
import { EasyCmdbApiError } from '../../api/easycmdb-api-error.js';

const AUDIT = {
	is_active: true,
	created_at: '2026-01-01T00:00:00.000Z',
	updated_at: '2026-01-01T00:00:00.000Z',
	created_by: 'admin',
	updated_by: 'admin',
	deleted_by: null,
};

export function landscape(id: string, name: string): Landscape {
	return {
		id,
		name,
		description: null,
		organization: null,
		devops_contact: null,
		data_class: null,
		runbook_url: null,
		iac_repository: null,
		...AUDIT,
	};
}

export function environment(
	id: string,
	landscapeId: string,
	name: string,
): LandscapeEnvironment {
	return {
		id,
		landscape_id: landscapeId,
		environment_name: name,
		hosting_provider: 'AWS',
		provider_account_name: `${name}-account`,
		provider_account_number: null,
		direct_link: null,
		...AUDIT,
	};
}

export function application(
	id: string,
	alias: string,
	overrides: Partial<Application> = {},
): Application {
	return {
		id,
		app_alias: alias,
		business_name: null,
		description: null,
		data_class: null,
		compliance: [],
		business_contact: null,
		development_contact: null,
		support_contact: null,
		source_repository: null,
		prod_url: null,
		runbook_url: null,
		...AUDIT,
		...overrides,
	};
}

export function resource(
	id: string,
	envId: string,
	landscapeId: string,
	name: string,
	overrides: Partial<Resource> = {},
): Resource {
	return {
		id,
		landscape_id: landscapeId,
		landscape_environment_id: envId,
		application_id: null,
		resource_scope: 'ENVIRONMENT',
		name,
		description: null,
		region: 'us-east-1',
		service: null,
		resource_type: null,
		provider_resource_id: null,
		...AUDIT,
		...overrides,
	};
}

export type FakeData = {
	landscapes: Landscape[];
	environments: LandscapeEnvironment[];
	applications: Application[];
	resources: Resource[];
};

/** Two landscapes that both have a "dev" environment, to exercise ambiguity. */
export function sampleData(): FakeData {
	return {
		landscapes: [landscape('1', 'delphi'), landscape('2', 'pythia')],
		environments: [
			environment('10', '1', 'dev'),
			environment('11', '1', 'prod'),
			environment('20', '2', 'dev'),
		],
		applications: [
			application('100', 'billing', {
				business_name: 'Billing Service',
				data_class: 'CONFIDENTIAL',
				compliance: ['PII', 'SOC2'],
				development_contact: 'billing-team@example.com',
			}),
			application('101', 'portal', { data_class: 'PUBLIC' }),
		],
		resources: [
			resource('1000', '10', '1', 'billing-db', {
				application_id: '100',
				resource_scope: 'APPLICATION',
				service: 'RDS',
			}),
			resource('1001', '11', '1', 'billing-db-prod', {
				application_id: '100',
				resource_scope: 'APPLICATION',
				service: 'RDS',
			}),
			resource('1002', '10', '1', 'shared-vpc', { service: 'VPC' }),
			resource('2000', '20', '2', 'pythia-bucket', { service: 'S3' }),
		],
	};
}

function notFound(what: string, id: string): EasyCmdbApiError {
	return new EasyCmdbApiError(`${what} not found: ${id}`, 404, {
		code: 'NOT_FOUND',
	});
}

function active<T extends { is_active: boolean }>(
	rows: T[],
	includeInactive?: boolean,
): T[] {
	return includeInactive ? rows : rows.filter((row) => row.is_active);
}

/**
 * An in-memory EasyCmdbApi with the same filtering semantics as the real
 * API. Every method is a vi.fn spy, so tests can assert calls.
 */
export function createFakeApi(
	data: FakeData = sampleData(),
	role: 'viewer' | 'app_editor' | 'admin' = 'admin',
): EasyCmdbApi {
	return {
		me: vi.fn(async () => ({ user: `${role}@example.com`, role })),
		listApplications: vi.fn(async (includeInactive) =>
			active(data.applications, includeInactive),
		),
		getApplication: vi.fn(async (id) => {
			const row = data.applications.find((app) => app.id === id);
			if (!row) throw notFound('application', id);
			return row;
		}),
		createApplication: vi.fn(async (body) =>
			application('999', body.app_alias, {
				...body,
				compliance: body.compliance ?? [],
			} as Partial<Application>),
		),
		updateApplication: vi.fn(async (id, body) => {
			const row = data.applications.find((app) => app.id === id);
			if (!row) throw notFound('application', id);
			return { ...row, ...body } as Application;
		}),
		deleteApplication: vi.fn(async () => undefined),
		listLandscapes: vi.fn(async (includeInactive) =>
			active(data.landscapes, includeInactive),
		),
		listLandscapeEnvironments: vi.fn(async (filters = {}) =>
			active(data.environments, filters.includeInactive).filter(
				(env) =>
					filters.landscapeId === undefined ||
					env.landscape_id === filters.landscapeId,
			),
		),
		listResources: vi.fn(async (filters = {}) =>
			active(data.resources, filters.includeInactive).filter(
				(row) =>
					(filters.landscapeId === undefined ||
						row.landscape_id === filters.landscapeId) &&
					(filters.landscapeEnvironmentId === undefined ||
						row.landscape_environment_id ===
							filters.landscapeEnvironmentId) &&
					(filters.applicationId === undefined ||
						row.application_id === filters.applicationId),
			),
		),
		getResource: vi.fn(async (id) => {
			const row = data.resources.find((res) => res.id === id);
			if (!row) throw notFound('resource', id);
			return row;
		}),
		createResource: vi.fn(async (body) =>
			resource(
				'9999',
				body.landscape_environment_id,
				body.landscape_id,
				body.name,
				body as Partial<Resource>,
			),
		),
		updateResource: vi.fn(async (id, body) => {
			const row = data.resources.find((res) => res.id === id);
			if (!row) throw notFound('resource', id);
			return { ...row, ...body } as Resource;
		}),
		deleteResource: vi.fn(async () => undefined),
		listHostingProviders: vi.fn(async () => []),
	};
}
