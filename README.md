# easycmdb-mcp

An [MCP](https://modelcontextprotocol.io) server that lets AI agents (Claude Code, Claude Desktop, or any MCP client) query and update the easyCMDB inventory.

It runs locally over **stdio** and talks to the easyCMDB API over HTTP with credentials you configure. It never connects to the database, so the API still enforces roles and records every change against the configured user.

```
MCP client ──stdio──▶ easycmdb-mcp ──HTTPS + Basic/Bearer──▶ easyCMDB API ──▶ Postgres
```

## Tools

The tools are built around tasks rather than mirroring the CRUD endpoints. They accept names (landscape name, environment name, `app_alias`) wherever the API wants ids, and return names instead of ids.

| Tool                       | Kind               | What it does                                                                                         |
| -------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------- |
| `whoami`                   | read               | The connected user and role, and what that role may change                                           |
| `search_applications`      | read               | Find applications by text, data class, or compliance tag                                             |
| `get_application_overview` | read               | One application plus its resources, grouped by landscape and environment                             |
| `list_landscapes`          | read               | Every landscape with its environments and resource counts                                            |
| `find_resources`           | read               | Filter resources by landscape, environment, application, service, region, or text                    |
| `create_application`       | write              | Register an application (`app_editor` or `admin`)                                                    |
| `update_application`       | write              | Change application fields; returns before and after (`app_editor` or `admin`)                        |
| `register_resource`        | write              | Add a resource to an environment by name; scope comes from whether an application is given (`admin`) |
| `update_resource`          | write              | Change resource fields; returns before and after (`admin`)                                           |
| `deactivate_record`        | write, destructive | Soft-delete an application or resource; reversible with an update setting `is_active` to true        |

Write tools carry `readOnlyHint: false`, and `deactivate_record` also carries `destructiveHint: true`, so clients can ask for approval before running them. Server instructions also tell the model to confirm writes with the user.

**The credentials' role is the real limit.** With a `viewer` login, every write fails with a clear 403 message. Use `viewer` unless you want the agent to make changes.

The server also exposes two **resources**: a data-model guide (`easycmdb://guide/data-model`) and the API's OpenAPI document (`easycmdb://api/openapi.json`).

## Setup

To run it against a local database, API, and web app, [Running easyCMDB on your own machine](https://github.com/karlamber/easycmdb-api/blob/main/docs/local-poc.md) walks through the whole stack.

Node 24 (`.nvmrc`).

```bash
npm ci
npm run build
```

### Configuration

All configuration comes from environment variables, which the MCP client passes when it starts the server. See [.env.example](.env.example).

| Variable                                  | Required | Meaning                                                                 |
| ----------------------------------------- | -------- | ----------------------------------------------------------------------- |
| `EASYCMDB_API_URL`                        | yes      | API base URL including `/api`, e.g. `http://127.0.0.1:3000/api` locally |
| `EASYCMDB_USERNAME` / `EASYCMDB_PASSWORD` | one of   | HTTP Basic credentials (API `AUTH_MODE` `basic` or `both`)              |
| `EASYCMDB_BEARER_TOKEN`                   | one of   | A Cognito access or ID token (API `AUTH_MODE` `cognito` or `both`)      |
| `EASYCMDB_TIMEOUT_MS`                     | no       | Per-request timeout, default 15000                                      |

Cognito tokens expire (typically after an hour) and this server does not refresh them, so Basic credentials are easier for local use. Refresh handling arrives with the remote version.

### Claude Code

```bash
claude mcp add easycmdb \
  -e EASYCMDB_API_URL=http://127.0.0.1:3000/api \
  -e EASYCMDB_USERNAME=viewer \
  -e EASYCMDB_PASSWORD=viewer \
  -- node /absolute/path/to/easycmdb-mcp/dist/index.js
```

Then ask things like "which applications handle PII?" or "what does billing run on in prod?".

### Claude Desktop

Add this to `claude_desktop_config.json`:

```json
{
	"mcpServers": {
		"easycmdb": {
			"command": "node",
			"args": ["/absolute/path/to/easycmdb-mcp/dist/index.js"],
			"env": {
				"EASYCMDB_API_URL": "http://127.0.0.1:3000/api",
				"EASYCMDB_USERNAME": "viewer",
				"EASYCMDB_PASSWORD": "viewer"
			}
		}
	}
}
```

### MCP Inspector

Use the Inspector to call tools by hand and see the raw protocol messages:

```bash
EASYCMDB_API_URL=http://127.0.0.1:3000/api EASYCMDB_USERNAME=viewer EASYCMDB_PASSWORD=viewer npm run inspect
```

## Development

```bash
npm run typecheck
npm run lint            # ESLint with --fix
npm run prettier
npm test                # vitest
npm run api-types:check # generated API types match the vendored spec
```

### Layout

```
src/
  index.ts                 stdio entry point (stdout is the protocol; logs go to stderr)
  server.ts                McpServer: instructions, tools, resources
  config.ts                zod-parsed env; the only place that reads process.env
  api/
    easycmdb-api.ts        EasyCmdbApi port: what the tools need from the API
    http-easycmdb-api.ts   fetch implementation (GETs retried once; writes never)
    api-types.ts           friendly aliases over the generated types
    enums.ts               runtime enum values, checked against the generated types
  tools/
    tool-definition.ts     defineTool: zod input, annotations, error-to-result mapping
    catalog.ts             name to id resolution and id to name views
    read-tools.ts          read tools
    write-tools.ts         write tools
  generated/
    easycmdb-api.ts        generated from openapi/easycmdb-api.json; do not edit
```

Tools depend on the `EasyCmdbApi` type, not on HTTP. Tests use a hand-written in-memory fake ([fake-easycmdb-api.ts](src/tools/__tests__/fake-easycmdb-api.ts)) and connect a real MCP client over an in-memory transport ([server.test.ts](src/__tests__/server.test.ts)).

### When the API changes

`openapi/easycmdb-api.json` is a copy of `easycmdb-api/openapi.json`. It's vendored so CI doesn't need the API repo. After the API spec changes:

```bash
npm run api-types -- --from ../easycmdb-api/openapi.json
npm run typecheck
```

If the API added an enum value, `src/api/enums.ts` stops compiling until you add it there.

Tool failures come back as results with `isError: true` and a message the model can act on, not as protocol errors. The mapping is in [tool-errors.ts](src/tools/tool-errors.ts).

## Not yet

- A remote version over streamable HTTP, with OAuth through Cognito
- Write tools for landscapes, environments, and hosting providers
- Token refresh for bearer credentials
