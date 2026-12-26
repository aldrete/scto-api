import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Placeholder until the Nest app exposes /docs-json.
// Run the Nest server, then replace this with a fetch of /docs-json.
const dir = dirname(fileURLToPath(import.meta.url));
const monorepo = resolve(dir, '../../openapi/openapi.yaml');
const standalone = resolve(dir, '../openapi/openapi.yaml');
// monorepo when a workspace root exists above api/
const out = existsSync(resolve(dir, '../../pnpm-workspace.yaml')) ? monorepo : standalone;
mkdirSync(dirname(out), { recursive: true });
const stub = `openapi: "3.0.3"
info:
  title: SCTO API
  version: "0.1.0"
  description: "Placeholder contract. Replace by exporting /docs-json from the Nest app. MCP server: /mcp (bearer MCP_API_KEY)."
paths:
  /api/v1/health:
    get:
      summary: Health check
      responses:
        "200":
          description: OK
`;
if (existsSync(out) && !readFileSync(out, 'utf8').includes('Placeholder contract')) {
  console.log(`kept ${out} (draft contract; will be replaced by Nest /docs-json)`);
} else {
  writeFileSync(out, stub);
  console.log(`wrote ${out} (placeholder)`);
}
