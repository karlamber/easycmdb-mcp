import type {
	Application,
	Landscape,
	LandscapeEnvironment,
	Resource,
} from '../api/api-types.js';
import type { EasyCmdbApi } from '../api/easycmdb-api.js';
import { ToolInputError } from './tool-input-error.js';

/**
 * The small lookup tables (landscapes, environments, applications) that
 * tools need to turn names into ids and ids back into names. The API has no
 * joins or search, so tools load these and work client-side. Inactive rows
 * are included so a lookup by name still finds a soft-deleted record.
 */
export type Catalog = {
	landscapes: Landscape[];
	environments: LandscapeEnvironment[];
	applications: Application[];
};

export async function loadCatalog(api: EasyCmdbApi): Promise<Catalog> {
	const [landscapes, environments, applications] = await Promise.all([
		api.listLandscapes(true),
		api.listLandscapeEnvironments({ includeInactive: true }),
		api.listApplications(true),
	]);
	return { landscapes, environments, applications };
}

const ID_PATTERN = /^\d+$/;

function sameText(a: string | null, b: string): boolean {
	return a !== null && a.trim().toLowerCase() === b.trim().toLowerCase();
}

function preferActive<T extends { is_active: boolean }>(matches: T[]): T[] {
	const active = matches.filter((row) => row.is_active);
	return active.length > 0 ? active : matches;
}

function listNames(names: string[]): string {
	return names.length === 0 ? '(none)' : names.sort().join(', ');
}

export function findLandscape(catalog: Catalog, ref: string): Landscape {
	const matches = ID_PATTERN.test(ref)
		? catalog.landscapes.filter((row) => row.id === ref)
		: preferActive(
				catalog.landscapes.filter((row) => sameText(row.name, ref)),
			);
	const [match] = matches;
	if (!match) {
		throw new ToolInputError(
			`No landscape "${ref}". Known landscapes: ${listNames(catalog.landscapes.map((row) => row.name))}.`,
		);
	}
	return match;
}

export function findEnvironments(
	catalog: Catalog,
	ref: string,
	landscapeId?: string,
): LandscapeEnvironment[] {
	const inLandscape = catalog.environments.filter(
		(row) => landscapeId === undefined || row.landscape_id === landscapeId,
	);
	const matches = ID_PATTERN.test(ref)
		? inLandscape.filter((row) => row.id === ref)
		: preferActive(
				inLandscape.filter((row) =>
					sameText(row.environment_name, ref),
				),
			);
	if (matches.length === 0) {
		const scope =
			landscapeId === undefined
				? ''
				: ` in landscape ${landscapeName(catalog, landscapeId)}`;
		throw new ToolInputError(
			`No environment "${ref}"${scope}. Known environments: ${listNames([
				...new Set(inLandscape.map((row) => row.environment_name)),
			])}.`,
		);
	}
	return matches;
}

/** Exactly one environment, or an error asking for the landscape. */
export function findEnvironment(
	catalog: Catalog,
	ref: string,
	landscapeId?: string,
): LandscapeEnvironment {
	const matches = findEnvironments(catalog, ref, landscapeId);
	const [match] = matches;
	if (matches.length > 1 || !match) {
		throw new ToolInputError(
			`Environment "${ref}" exists in several landscapes (${listNames(
				matches.map((row) => landscapeName(catalog, row.landscape_id)),
			)}). Say which landscape.`,
		);
	}
	return match;
}

export function findApplication(catalog: Catalog, ref: string): Application {
	const matches = ID_PATTERN.test(ref)
		? catalog.applications.filter((row) => row.id === ref)
		: preferActive(
				catalog.applications.filter(
					(row) =>
						sameText(row.app_alias, ref) ||
						sameText(row.business_name, ref),
				),
			);
	const [match] = matches;
	if (matches.length > 1 || !match) {
		const hint =
			matches.length > 1
				? `"${ref}" matches several applications (${listNames(matches.map((row) => row.app_alias))}). Use the app_alias.`
				: `No application "${ref}". Use search_applications to find the app_alias.`;
		throw new ToolInputError(hint);
	}
	return match;
}

export function landscapeName(catalog: Catalog, id: string): string {
	return catalog.landscapes.find((row) => row.id === id)?.name ?? `#${id}`;
}

export type ResourceView = {
	id: string;
	name: string;
	landscape: string;
	environment: string;
	application: string | null;
	resource_scope: Resource['resource_scope'];
	service: string | null;
	resource_type: string | null;
	region: string | null;
	provider_resource_id: string | null;
	description: string | null;
	is_active: boolean;
};

/** A resource with its ids replaced by names, which is what a model reasons with. */
export function describeResource(
	catalog: Catalog,
	resource: Resource,
): ResourceView {
	const environment = catalog.environments.find(
		(row) => row.id === resource.landscape_environment_id,
	);
	const application =
		resource.application_id === null
			? undefined
			: catalog.applications.find(
					(row) => row.id === resource.application_id,
				);
	return {
		id: resource.id,
		name: resource.name,
		landscape: landscapeName(catalog, resource.landscape_id),
		environment:
			environment?.environment_name ??
			`#${resource.landscape_environment_id}`,
		application:
			resource.application_id === null
				? null
				: (application?.app_alias ?? `#${resource.application_id}`),
		resource_scope: resource.resource_scope,
		service: resource.service,
		resource_type: resource.resource_type,
		region: resource.region,
		provider_resource_id: resource.provider_resource_id,
		description: resource.description,
		is_active: resource.is_active,
	};
}

export type ApplicationSummary = Pick<
	Application,
	| 'id'
	| 'app_alias'
	| 'business_name'
	| 'data_class'
	| 'compliance'
	| 'development_contact'
	| 'is_active'
>;

export function summarizeApplication(app: Application): ApplicationSummary {
	return {
		id: app.id,
		app_alias: app.app_alias,
		business_name: app.business_name,
		data_class: app.data_class,
		compliance: app.compliance,
		development_contact: app.development_contact,
		is_active: app.is_active,
	};
}

/** Field names whose values differ, for before/after write results. */
export function changedFields<T extends object>(before: T, after: T): string[] {
	return (Object.keys(after) as Array<keyof T>)
		.filter(
			(key) =>
				key !== 'updated_at' &&
				key !== 'updated_by' &&
				JSON.stringify(before[key]) !== JSON.stringify(after[key]),
		)
		.map(String);
}
