import {
	findResourcesTool,
	getApplicationOverviewTool,
	listLandscapesTool,
	searchApplicationsTool,
	whoamiTool,
} from './read-tools.js';
import type { EasyCmdbTool } from './tool-definition.js';
import {
	createApplicationTool,
	deactivateRecordTool,
	registerResourceTool,
	updateApplicationTool,
	updateResourceTool,
} from './write-tools.js';

export const ALL_TOOLS: readonly EasyCmdbTool[] = [
	whoamiTool,
	searchApplicationsTool,
	getApplicationOverviewTool,
	listLandscapesTool,
	findResourcesTool,
	createApplicationTool,
	updateApplicationTool,
	registerResourceTool,
	updateResourceTool,
	deactivateRecordTool,
];
