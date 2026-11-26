import type {
	Application,
	CreateApplicationRequest,
	CreateResourceRequest,
	HostingProvider,
	Landscape,
	LandscapeEnvironment,
	Me,
	Resource,
	UpdateApplicationRequest,
	UpdateResourceRequest,
} from './api-types.js';

export type ResourceFilters = {
	landscapeId?: string;
	landscapeEnvironmentId?: string;
	applicationId?: string;
	includeInactive?: boolean;
};

/**
 * The slice of the easyCMDB API the tools use. Tools depend on this type, not
 * on the HTTP client, so tests can pass a hand-rolled fake.
 */
export type EasyCmdbApi = {
	me(): Promise<Me>;
	listApplications(includeInactive?: boolean): Promise<Application[]>;
	getApplication(id: string): Promise<Application>;
	createApplication(body: CreateApplicationRequest): Promise<Application>;
	updateApplication(
		id: string,
		body: UpdateApplicationRequest,
	): Promise<Application>;
	deleteApplication(id: string): Promise<void>;
	listLandscapes(includeInactive?: boolean): Promise<Landscape[]>;
	listLandscapeEnvironments(filters?: {
		landscapeId?: string;
		includeInactive?: boolean;
	}): Promise<LandscapeEnvironment[]>;
	listResources(filters?: ResourceFilters): Promise<Resource[]>;
	getResource(id: string): Promise<Resource>;
	createResource(body: CreateResourceRequest): Promise<Resource>;
	updateResource(id: string, body: UpdateResourceRequest): Promise<Resource>;
	deleteResource(id: string): Promise<void>;
	listHostingProviders(includeInactive?: boolean): Promise<HostingProvider[]>;
};
