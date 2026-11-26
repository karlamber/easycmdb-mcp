import { z } from 'zod';

import { COMPLIANCE_TAGS, DATA_CLASSES } from '../api/enums.js';
import {
	describeResource,
	findApplication,
	findEnvironments,
	findLandscape,
	loadCatalog,
	summarizeApplication,
} from './catalog.js';
import { defineTool, READ_ONLY } from './tool-definition.js';

const includeInactive = z
	.boolean()
	.default(false)
	.describe('Also return soft-deleted (inactive) records.');

function contains(value: string | null, needle: string): boolean {
	return value !== null && value.toLowerCase().includes(needle);
}

export const whoamiTool = defineTool({
	name: 'whoami',
	title: 'Who am I',
	description:
		'Returns the user and role the easyCMDB server is connected as, and what that role may change. Call this before any write.',
	inputSchema: {},
	annotations: READ_ONLY,
	async run(_input, api) {
		const me = await api.me();
		return {
			...me,
			can_write: {
				applications: me.role === 'app_editor' || me.role === 'admin',
				landscapes_environments_resources: me.role === 'admin',
			},
		};
	},
});

export const searchApplicationsTool = defineTool({
	name: 'search_applications',
	title: 'Search applications',
	description:
		'Find applications by text (matched against alias, name, description, contacts and repository), data class, or compliance tag. With no filters, lists every application. Returns short summaries; use get_application_overview for one application in full.',
	inputSchema: {
		query: z
			.string()
			.trim()
			.min(1)
			.optional()
			.describe('Case-insensitive text to look for.'),
		data_class: z.enum(DATA_CLASSES).optional(),
		compliance_tag: z
			.enum(COMPLIANCE_TAGS)
			.optional()
			.describe('Only applications carrying this tag.'),
		include_inactive: includeInactive,
	},
	annotations: READ_ONLY,
	async run(input, api) {
		const apps = await api.listApplications(input.include_inactive);
		const needle = input.query?.toLowerCase();
		const matches = apps.filter(
			(app) =>
				(needle === undefined ||
					[
						app.app_alias,
						app.business_name,
						app.description,
						app.business_contact,
						app.development_contact,
						app.support_contact,
						app.source_repository,
					].some((value) => contains(value, needle))) &&
				(input.data_class === undefined ||
					app.data_class === input.data_class) &&
				(input.compliance_tag === undefined ||
					app.compliance.includes(input.compliance_tag)),
		);
		return {
			total: matches.length,
			applications: matches.map(summarizeApplication),
		};
	},
});

export const getApplicationOverviewTool = defineTool({
	name: 'get_application_overview',
	title: 'Application overview',
	description:
		'One application in full, plus every resource it owns grouped by landscape and environment (with the hosting provider and account). Use this to answer "what does X run on" or "where is X deployed".',
	inputSchema: {
		application: z
			.string()
			.trim()
			.min(1)
			.describe('app_alias, business name, or numeric id.'),
		include_inactive: includeInactive,
	},
	annotations: READ_ONLY,
	async run(input, api) {
		const catalog = await loadCatalog(api);
		const app = findApplication(catalog, input.application);
		const resources = await api.listResources({
			applicationId: app.id,
			includeInactive: input.include_inactive,
		});

		const groups = new Map<
			string,
			{
				landscape: string;
				environment: string;
				hosting_provider: string | null;
				provider_account_name: string | null;
				resources: ReturnType<typeof describeResource>[];
			}
		>();
		for (const resource of resources) {
			const view = describeResource(catalog, resource);
			const env = catalog.environments.find(
				(row) => row.id === resource.landscape_environment_id,
			);
			const group = groups.get(resource.landscape_environment_id) ?? {
				landscape: view.landscape,
				environment: view.environment,
				hosting_provider: env?.hosting_provider ?? null,
				provider_account_name: env?.provider_account_name ?? null,
				resources: [],
			};
			group.resources.push(view);
			groups.set(resource.landscape_environment_id, group);
		}

		return {
			application: app,
			total_resources: resources.length,
			environments: [...groups.values()],
		};
	},
});

export const listLandscapesTool = defineTool({
	name: 'list_landscapes',
	title: 'List landscapes',
	description:
		'Every landscape with its environments (hosting provider, account) and how many resources each environment holds, split into application-owned and shared. Use this to learn the layout before searching for resources.',
	inputSchema: {
		include_inactive: includeInactive,
	},
	annotations: READ_ONLY,
	async run(input, api) {
		const [landscapes, environments, resources] = await Promise.all([
			api.listLandscapes(input.include_inactive),
			api.listLandscapeEnvironments({
				includeInactive: input.include_inactive,
			}),
			api.listResources({ includeInactive: input.include_inactive }),
		]);
		return landscapes.map((landscape) => ({
			id: landscape.id,
			name: landscape.name,
			organization: landscape.organization,
			data_class: landscape.data_class,
			is_active: landscape.is_active,
			environments: environments
				.filter((env) => env.landscape_id === landscape.id)
				.map((env) => {
					const inEnv = resources.filter(
						(row) => row.landscape_environment_id === env.id,
					);
					return {
						id: env.id,
						name: env.environment_name,
						hosting_provider: env.hosting_provider,
						provider_account_name: env.provider_account_name,
						is_active: env.is_active,
						resources: {
							application_owned: inEnv.filter(
								(row) => row.resource_scope === 'APPLICATION',
							).length,
							shared: inEnv.filter(
								(row) => row.resource_scope === 'ENVIRONMENT',
							).length,
						},
					};
				}),
		}));
	},
});

export const findResourcesTool = defineTool({
	name: 'find_resources',
	title: 'Find resources',
	description:
		'Search resources by landscape, environment, owning application, service, region, or free text (name, description, type, provider id). Names are accepted everywhere ids are. Results show names, not ids, for landscape, environment and application.',
	inputSchema: {
		landscape: z.string().trim().min(1).optional(),
		environment: z
			.string()
			.trim()
			.min(1)
			.optional()
			.describe('Environment name such as dev or prod, or its id.'),
		application: z
			.string()
			.trim()
			.min(1)
			.optional()
			.describe('Owning application alias, name, or id.'),
		service: z
			.string()
			.trim()
			.min(1)
			.optional()
			.describe('Exact service, case-insensitive, e.g. RDS.'),
		region: z.string().trim().min(1).optional(),
		text: z.string().trim().min(1).optional(),
		include_inactive: includeInactive,
		limit: z.number().int().min(1).max(500).default(50),
	},
	annotations: READ_ONLY,
	async run(input, api) {
		const catalog = await loadCatalog(api);
		const landscape =
			input.landscape === undefined
				? undefined
				: findLandscape(catalog, input.landscape);
		const environmentIds =
			input.environment === undefined
				? undefined
				: findEnvironments(
						catalog,
						input.environment,
						landscape?.id,
					).map((row) => row.id);
		const application =
			input.application === undefined
				? undefined
				: findApplication(catalog, input.application);

		const rows = await api.listResources({
			landscapeId: landscape?.id,
			landscapeEnvironmentId:
				environmentIds?.length === 1 ? environmentIds[0] : undefined,
			applicationId: application?.id,
			includeInactive: input.include_inactive,
		});
		const text = input.text?.toLowerCase();
		const matches = rows.filter(
			(row) =>
				(environmentIds === undefined ||
					environmentIds.includes(row.landscape_environment_id)) &&
				(input.service === undefined ||
					row.service?.toLowerCase() ===
						input.service.toLowerCase()) &&
				(input.region === undefined ||
					row.region?.toLowerCase() === input.region.toLowerCase()) &&
				(text === undefined ||
					[
						row.name,
						row.description,
						row.resource_type,
						row.provider_resource_id,
					].some((value) => contains(value, text))),
		);
		return {
			total: matches.length,
			returned: Math.min(matches.length, input.limit),
			resources: matches
				.slice(0, input.limit)
				.map((row) => describeResource(catalog, row)),
		};
	},
});
