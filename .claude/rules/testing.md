---
paths:
    - 'src/**/__tests__/**'
---

# Test conventions (from `.cursor/rules/`)

- Test names in given/when/then form.
- `// Arrange`, `// Act`, `// Assert` comments in every test.
- System under test named `target`; mocks suffixed `Mock`, spies `Spy`.
- Prefer `toHaveBeenNthCalledWith` over `toHaveBeenCalledWith`.
- Tools are exercised via `tool.call(rawInput, apiMock)` against the in-memory fake in `src/tools/__tests__/fake-easycmdb-api.ts`; end-to-end MCP behavior uses a real client over an in-memory transport (`src/__tests__/server.test.ts`).
