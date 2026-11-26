/**
 * The tool was called with something it can't act on (an unknown name, an
 * ambiguous match, an empty change set). The message goes back to the model
 * as-is, so write it as guidance on what to try next.
 */
export class ToolInputError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'ToolInputError';
	}
}
