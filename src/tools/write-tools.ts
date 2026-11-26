import { z } from 'zod';

import { COMPLIANCE_TAGS, DATA_CLASSES } from '../api/enums.js';
import {
	changedFields,
	describeResource,
	findApplication,
	findEnvironment,
	findLandscape,
	loadCatalog,
} from './catalog.js';
import { defineTool, WRITES } from './tool-definition.js';
import { ToolInputError } from './tool-input-error.js';

const nullableText = (
	description: string,
): z.ZodType<string | null | undefined> =>
	z.string().trim().nullable().optional().describe(description);

/** Application fields a client may set. Audit fields are never accepted. */
const applicationFields = {
	business_name: nullableText('Human-friendly name.'),
	description: nullableText('What the application does.'),
	data_class: z
		.enum(DATA_CLASSES)
		.nullable()
		.optional()
		.describe(
			'Data sensitivity, least to most: PUBLIC, INTERNAL, CONFIDENTIAL, RESTRICTED.',
		),
	compliance: z
		.array(z.enum(COMPLIANCE_TAGS))
		.optional()
		.describe('Full replacement list of compliance tags (not merged).'),
	business_contact: nullableText('Business owner contact.'),
	development_contact: nullableText('Development team contact.'),
	support_contact: nullableText('Support team contact.'),
	source_repository: nullableText('Source repository URL.'),
	prod_url: nullableText('Production URL.'),
	runbook_url: nullableText('Runbook URL.'),
};

const resourceFields = {
	description: nullableText('What the resource is for.'),
	region: nullableText('Provider region, e.g. us-east-1.'),
	service: nullableText('Provider service, e.g. RDS, Lambda, S3.'),
	resource_type: nullableText('Type within the service, e.g. db-instance.'),
	provider_resource_id: nullableText(
		'Provider-native id such as an ARN. Must be unique within the environment.',
	),
};

function requireChanges(changes: object): void {
	if (Object.keys(changes).length === 0) {
		throw new ToolInputError(
			'No changes given. Pass at least one field to change.',
		);
	}
}

export const createApplicationTool = defineTool({
	name: 'create_application',
	title: 'Create application',
	description:
		'Register a new application. app_alias must be unique. Requires the app_editor or admin role (check with whoami). Returns the created record.',
	inputSchema: {
		app_alias: z
			.string()
			.trim()
			.min(1)
			.describe('Short technical alias, unique across applications.'),
		...applicationFields,
	},
	annotations: WRITES,
	async run(input, api) {
		const created = await api.createApplication(input);
		return { created };
	},
});

export const updateApplicationTool = defineTool({
	name: 'update_application',
	title: 'Update application',
	description:
		'Change fields on an existing application. Only the fields in `changes` are touched. Set is_active true to restore a deactivated application. Requires app_editor or admin. Returns the record before and after.',
	inputSchema: {
		application: z
			.string()
			.trim()
			.min(1)
			.describe('app_alias, business name, or numeric id.'),
		changes: z
			.object({
				app_alias: z.string().trim().min(1).optional(),
				...applicationFields,
				is_active: z.boolean().optional(),
			})
			.strict(),
	},
	annotations: WRITES,
	async run(input, api) {
		requireChanges(input.changes);
		const catalog = await loadCatalog(api);
		const before = findApplication(catalog, input.application);
		const after = await api.updateApplication(before.id, input.changes);
		return { changed_fields: changedFields(before, after), before, after };
	},
});

export const registerResourceTool = defineTool({
	name: 'register_resource',
	title: 'Register resource',
	description:
		'Add a resource to an environment. Give the landscape and environment by name. With `application`, the resource is owned by that application (scope APPLICATION); without it, it is shared by the environment (scope ENVIRONMENT). Requires the admin role. Returns the created resource with names filled in.',
	inputSchema: {
		landscape: z.string().trim().min(1).describe('Landscape name or id.'),
		environment: z
			.string()
			.trim()
			.min(1)
			.describe(
				'Environment name (e.g. dev) or id, within the landscape.',
			),
		application: z
			.string()
			.trim()
			.min(1)
			.optional()
			.describe(
				'Owning application alias, name, or id. Omit for shared resources.',
			),
		name: z.string().trim().min(1),
		...resourceFields,
	},
	annotations: WRITES,
	async run(input, api) {
		const catalog = await loadCatalog(api);
		const landscape = findLandscape(catalog, input.landscape);
		const environment = findEnvironment(
			catalog,
			input.environment,
			landscape.id,
		);
		const application =
			input.application === undefined
				? undefined
				: findApplication(catalog, input.application);
		const created = await api.createResource({
			name: input.name,
			description: input.description,
			region: input.region,
			service: input.service,
			resource_type: input.resource_type,
			provider_resource_id: input.provider_resource_id,
			landscape_id: landscape.id,
			landscape_environment_id: environment.id,
			application_id: application?.id ?? null,
			resource_scope: application ? 'APPLICATION' : 'ENVIRONMENT',
		});
		return { created: describeResource(catalog, created) };
	},
});

export const updateResourceTool = defineTool({
	name: 'update_resource',
	title: 'Update resource',
	description:
		'Change fields on an existing resource by id (find ids with find_resources). Only the fields in `changes` are touched. Set is_active true to restore a deactivated resource. Moving a resource to another environment or owner is not supported here. Requires admin. Returns the resource before and after.',
	inputSchema: {
		resource_id: z.string().regex(/^\d+$/, 'resource_id must be numeric'),
		changes: z
			.object({
				name: z.string().trim().min(1).optional(),
				...resourceFields,
				is_active: z.boolean().optional(),
			})
			.strict(),
	},
	annotations: WRITES,
	async run(input, api) {
		requireChanges(input.changes);
		const [catalog, before] = await Promise.all([
			loadCatalog(api),
			api.getResource(input.resource_id),
		]);
		const after = await api.updateResource(
			input.resource_id,
			input.changes,
		);
		return {
			changed_fields: changedFields(before, after),
			before: describeResource(catalog, before),
			after: describeResource(catalog, after),
		};
	},
});

export const deactivateRecordTool = defineTool({
	name: 'deactivate_record',
	title: 'Deactivate record',
	description:
		'Soft-delete an application or a resource: it is marked inactive and hidden from lists, but kept. Undo with update_application or update_resource and is_active true. Deactivating an application does not deactivate its resources. Applications need app_editor or admin; resources need admin.',
	inputSchema: {
		kind: z.enum(['application', 'resource']),
		ref: z
			.string()
			.trim()
			.min(1)
			.describe('Resource id, or application alias, name, or id.'),
	},
	annotations: {
		...WRITES,
		destructiveHint: true,
		idempotentHint: true,
	},
	async run(input, api) {
		if (input.kind === 'application') {
			const catalog = await loadCatalog(api);
			const app = findApplication(catalog, input.ref);
			await api.deleteApplication(app.id);
			return {
				deactivated: 'application',
				id: app.id,
				app_alias: app.app_alias,
				was_active: app.is_active,
				undo: `update_application with application "${app.app_alias}" and changes {"is_active": true}`,
			};
		}
		if (!/^\d+$/.test(input.ref)) {
			throw new ToolInputError(
				'For resources, ref must be the numeric id. Use find_resources to look it up.',
			);
		}
		const resource = await api.getResource(input.ref);
		await api.deleteResource(resource.id);
		return {
			deactivated: 'resource',
			id: resource.id,
			name: resource.name,
			was_active: resource.is_active,
			undo: `update_resource with resource_id "${resource.id}" and changes {"is_active": true}`,
		};
	},
});
