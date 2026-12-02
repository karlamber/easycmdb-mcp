import type { ComplianceTag, DataClass, Role } from './api-types.js';

/**
 * Runtime copies of the API's enums, for zod input schemas. The generated
 * types only exist at compile time. `exhaustive` makes the compiler fail if
 * a regenerated spec adds a value these lists don't have.
 */
function exhaustive<T extends string>() {
	return <const Values extends readonly T[]>(
		values: Values & ([T] extends [Values[number]] ? unknown : never),
	): Values => values;
}

export const DATA_CLASSES = exhaustive<DataClass>()([
	'PUBLIC',
	'INTERNAL',
	'CONFIDENTIAL',
	'RESTRICTED',
]);

export const COMPLIANCE_TAGS = exhaustive<ComplianceTag>()([
	'PII',
	'PHI',
	'SEALED',
	'NDA',
	'HIPAA',
	'CJIS',
	'CMMC',
	'CCPA',
	'SOC2',
	'PCI_DSS',
	'GDPR',
]);

export const ROLES = exhaustive<Role>()(['viewer', 'app_editor', 'admin']);
