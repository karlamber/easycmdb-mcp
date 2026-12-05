# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A local **stdio** MCP server (TypeScript, ESM, Node 24) that lets AI agents query and update the easyCMDB inventory through the easyCMDB HTTP API. It never touches the database; the API enforces roles (`viewer` < `app_editor` < `admin`) and audits every change against the configured credentials.

## Commands

```bash
npm run lint               # ESLint WITH --fix (CI runs `npx eslint . --ignore-pattern dist/` without --fix)
npx vitest run src/tools/__tests__/write-tools.test.ts   # one file
npx vitest run -t "registering a resource"               # tests matching a name
npm run api-types:check    # fail if src/generated/ is stale vs openapi/easycmdb-api.json
```

The pre-push hook (and CI) run: typecheck, prettier check, eslint, `api-types:check`, tests; CI also builds. Pre-commit runs lint-staged.

`src/config.ts` is the only module allowed to read `process.env`.

## Architecture

- **stdout is the MCP protocol.** Anything human-readable must go to stderr (`console.error`), never `console.log`.
- **Port/adapter split.** Tools depend only on the `EasyCmdbApi` type (`src/api/easycmdb-api.ts`). `HttpEasyCmdbApi` is the real implementation: GETs retry once on network errors and 502/503/504; writes are never retried. Tests use the in-memory fake in `src/tools/__tests__/fake-easycmdb-api.ts`; adding a method to the port means updating both.
- **`defineTool` (`src/tools/tool-definition.ts`)** is how every tool is built: zod raw-shape input, annotations (`READ_ONLY` or `WRITES`; destructive tools add `destructiveHint`), and a `run(input, api)` whose return value is JSON-stringified. It exposes `call(rawInput, api)`, which re-parses input and is what unit tests invoke directly, without an MCP client. New tools must also be added to `ALL_TOOLS` in `src/tools/all-tools.ts`.
- **Errors are results, not throws.** Any exception from `run` becomes `{ isError: true }` with a model-actionable message via `src/tools/tool-errors.ts` (`ToolInputError`, `ZodError`, `EasyCmdbApiError` by HTTP status). Throw `ToolInputError` for bad user references.
- **Names, not ids.** Tools accept landscape/environment names and `app_alias` (or numeric ids) and return names. The API has no joins or search, so `src/tools/catalog.ts` loads landscapes, environments and applications (including inactive) and resolves client-side: case-insensitive, preferring active rows, with "known values" hints on misses and ambiguity errors (e.g. an environment name present in several landscapes). `describeResource` maps ids back to names; write tools return before/after plus `changedFields`.
- **Server instructions and the data-model guide** live as strings in `src/server.ts`; keep them in sync with tool behavior.

### Generated API types

`openapi/easycmdb-api.json` is a vendored copy of the sibling repo's `easycmdb-api/openapi.json`; `src/generated/easycmdb-api.ts` is generated from it — never edit it by hand. After the API spec changes:

```bash
npm run api-types -- --from ../easycmdb-api/openapi.json
npm run typecheck
```

Use the friendly aliases in `src/api/api-types.ts` rather than `components['schemas'][...]`. Runtime enum lists for zod live in `src/api/enums.ts` and are wrapped in `exhaustive<T>()`, so a new enum value in the spec breaks compilation until it's added there.

## Conventions (from `.cursor/rules/`)

- Before non-trivial changes: restate the goal, ask clarifying questions (with a recommended answer), and present a brief plan; ask before expanding scope.
- `type` over `interface`; const assertions over `enum`; no `any`; explicit return types on functions; avoid reassignment, prefer pure functions and immutable data.
- Every production function should have a test, in a `__tests__` folder next to the code named `<file>.test.ts` (Vitest only discovers `src/**/__tests__/**/*.test.ts`). Test-writing conventions are in `.claude/rules/testing.md`.
