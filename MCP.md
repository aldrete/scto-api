# MCP on the SCTO API

SCTO's API serves an MCP (Model Context Protocol) server at **`/mcp`** (Streamable HTTP, stateless) from the same NestJS app. It exposes two complementary tool families:

1. **Curated tools** (`src/mcp/tariffs.tools.ts`, `src/mcp/simulation.tools.ts`) — hand-written, zod-validated, with richer descriptions and an MCP resource (`tariffs://catalog`). For external assistants.
2. **Auto-generated tools** (`src/mcp/endpoint-tools.service.ts`) — **one tool per REST controller endpoint**, generated from the OpenAPI document that powers `/docs` (names = `ControllerClass_method`). New endpoints become MCP/chat-usable with zero extra work.

## How the auto-generated tools work

`main.ts` (after `await app.init()`):

1. Builds the OpenAPI document (`SwaggerModule.createDocument`) — the same one at `/docs`.
2. Collects every controller's prototype from the Nest container (they carry the `@Public()`/`Roles` metadata the guards read).
3. `EndpointToolsService.setOpenApiDocument(doc, controllers)` converts each operation into a tool (`src/domain/mcp/tools.mjs`, pure logic, tested in `test/unit/mcp-tools.test.mjs`) and registers it at runtime through **`McpRegistry.register()`** of `@nestjs/mcp` — same server, same `/mcp` endpoint, alongside the curated tools.

Execution is a plain HTTP call to the API itself (`http://127.0.0.1:$PORT/api/v1/...`), so the validation pipe, rate limiter and any guards run exactly as for a normal request. All SCTO endpoints are public reads, so no session is forwarded.

Tool names follow the controller method (e.g. `TariffsController_listTarifas`); the curated tools keep their friendlier names (`list_tariffs`, `get_tramos`, …). No collisions — the generator skips operations without a matching controller handler.

## Auth model

- **MCP clients** authenticate with the bearer key: `Authorization: Bearer $MCP_API_KEY` (enforced by `ApiKeyGuard` on the `/mcp` endpoint and per curated tool). Generated tools are registered on the same guarded endpoint, so the key protects the whole server.
- **The in-app chat** (`POST /api/v1/chat`) is public like the rest of the API and executes only the generated REST tools internally; it never exposes `MCP_API_KEY` and no key is needed for its internal self-calls (rate-limit exempted via `x-scto-internal: $INTERNAL_API_SECRET` — this only bypasses the rate limiter, never auth; set a strong value in production).

## Environment

| Variable | Purpose | Default |
|---|---|---|
| `MCP_API_KEY` | Bearer key for MCP clients on `/mcp` | — (required for MCP) |
| `AI_API_KEY` | Provider key for the in-app chat loop; empty → `/api/v1/chat` answers 503 | — |
| `AI_BASE_URL` | OpenAI-compatible base URL | `https://api.openai.com/v1` |
| `AI_MODEL` | Chat model | `gpt-4o-mini` |
| `INTERNAL_API_SECRET` | Self-call rate-limit bypass header | `scto-internal-dev` (dev only) |
| `PORT` | Self-call origin port | `3000` |

## Connecting an MCP client

```json
{
  "mcpServers": {
    "scto": {
      "type": "remote",
      "url": "http://localhost:3000/mcp",
      "headers": { "Authorization": "Bearer change-me-long-random-mcp-key" }
    }
  }
}
```

(already set up in the project root `mcp.json`)

Notes: the endpoint is POST-only Streamable HTTP with JSON responses (no SSE stream). CORS is disabled (`origin: false`) by design — browser clients should use the in-app chat.

## In-app chat (`POST /api/v1/chat`)

`src/modules/chat/` runs the tool loop server-side:

1. Validates history (Zod, max 24 messages × 16k chars).
2. Calls the LLM with the generated REST tools as function definitions; the system prompt enforces es-MX plain language (see `AGENTS.md` hard language rule) and "estimates from versioned seed data" honesty.
3. Executes `tool_calls` via `EndpointToolsService.execute(...)` (internal HTTP, guarded), up to 6 rounds.
4. Returns `{ reply, toolCalls: [{ name, status }] }`.

## Files

- `src/domain/mcp/tools.mjs` — pure OpenAPI→tool generation (+ `test/unit/mcp-tools.test.mjs`)
- `src/mcp/endpoint-tools.service.ts` — registry of generated tools + internal executor
- `src/mcp/mcp.module.ts` — `@nestjs/mcp` server (transport, guards, curated tools)
- `src/modules/chat/` — server-side chat loop
- `src/integrations/ai/chat-client.ts` — OpenAI-compatible fetch client
- `src/common/rate-limit.interceptor.ts` — `x-scto-internal` bypass
