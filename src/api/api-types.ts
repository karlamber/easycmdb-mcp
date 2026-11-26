import type { components } from '../generated/easycmdb-api.js';

/** Friendly names for the generated OpenAPI component schemas. */
type Schemas = components['schemas'];

export type Application = Schemas['Application'];
export type CreateApplicationRequest = Schemas['CreateApplicationRequest'];
export type UpdateApplicationRequest = Schemas['UpdateApplicationRequest'];
export type Landscape = Schemas['Landscape'];
export type LandscapeEnvironment = Schemas['LandscapeEnvironment'];
export type Resource = Schemas['Resource'];
export type CreateResourceRequest = Schemas['CreateResourceRequest'];
export type UpdateResourceRequest = Schemas['UpdateResourceRequest'];
export type HostingProvider = Schemas['HostingProvider'];
export type Me = Schemas['Me'];
export type ApiErrorBody = Schemas['Error'];
export type DataClass = Schemas['DataClass'];
export type ComplianceTag = Schemas['ComplianceTag'];
export type Role = Me['role'];
