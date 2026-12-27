# SCTO API

NestJS 12 REST API + official MCP server for SCTO (Solar & CFE Tariff Optimizer): pure tariff engine (`src/engine/tarifas.ts`), Prisma/MySQL 8.4, BullMQ-style jobs, receipt upload to S3-compatible storage, and an optional AI chat backend (`src/integrations/ai/chat-client.ts`).

## Structure

- `src/modules/` — chat, marketplace, recibos, tariff endpoints
- `src/mcp/` — MCP server exposing API tools (`MCP.md` has the tool map)
- `prisma/` — schema and migrations
- `docker/` — Caddy proxy, MySQL config, backup jobs
- `test/` — unit and integration tests

## Run

```bash
cp ../.env.example .env   # set strong values (MYSQL_PASSWORD, SESSION_SECRET, MCP_API_KEY, ...)
docker compose up -d --build   # from the workspace root
```

Read `API_GUIDELINES.md` and `SECURITY.md` before changes. Single tenant is out of scope: identity is `tenant_id` (hogar) via path/header until auth exists.
