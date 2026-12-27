import { Injectable, UseGuards } from '@nestjs/common';
import { McpRegistry } from '@nestjs/mcp';
import { fromJsonSchema } from '@modelcontextprotocol/server';
import { openApiToTools, buildRequest, type McpTool } from '../domain/mcp/tools.mjs';
import { selfOrigin } from '../common/self-origin.js';
import { ApiKeyGuard } from '../common/apikey.guard.js';
import { Public } from '../common/public.decorator.js';

// Auto-registers one MCP tool per controller endpoint from the OpenAPI document
// (built in main.ts, the same one behind /docs), alongside the hand-written
// curated tools in tariffs.tools.ts / simulation.tools.ts. Execution is an
// internal HTTP call to this API so validation and rate limiting behave exactly
// as for normal requests. All SCTO endpoints are public reads; the chat loop
// reuses execute() the same way. Guards run per tool call, so the auth
// decorators live here (same pattern as the curated tools): session AuthGuard
// is skipped via @Public(), ApiKeyGuard (bearer MCP_API_KEY) applies instead.
@Injectable()
@Public()
@UseGuards(ApiKeyGuard)
export class EndpointToolsService {
  constructor(private readonly registry: McpRegistry) {}

  private tools: McpTool[] = [];

  setOpenApiDocument(doc: any, controllers: Array<{ className: string; prototype: Record<string, any> }>) {
    const meta = new Map<string, Map<string, { isPublic: boolean; roles?: string[] }>>();
    for (const { className, prototype } of controllers) {
      const methods = new Map<string, { isPublic: boolean; roles?: string[] }>();
      for (const methodKey of Object.getOwnPropertyNames(prototype)) {
        if (methodKey === 'constructor') continue;
        const handler = prototype[methodKey];
        if (typeof handler !== 'function') continue;
        const isPublic = Reflect.getMetadata('isPublic', handler) === true;
        const roles = Reflect.getMetadata('roles', handler);
        methods.set(methodKey, { isPublic, roles });
      }
      meta.set(className, methods);
    }
    this.tools = openApiToTools(doc, meta);
    // The chat endpoint is not a data tool (a chat tool that starts a chat loop is recursion).
    this.tools = this.tools.filter((t) => !t.name.startsWith('ChatController_'));

    for (const tool of this.tools) {
      this.registry.register({
        kind: 'tool',
        name: tool.name,
        options: { description: tool.description, inputSchema: fromJsonSchema(tool.inputSchema as any) },
        host: EndpointToolsService,
        handler: (input: unknown) => this.execute(tool.name, input),
      });
    }
  }

  listTools(): McpTool[] {
    return this.tools;
  }

  get(name: string): McpTool | undefined {
    return this.tools.find((t) => t.name === name);
  }

  async execute(name: string, args: unknown): Promise<{ ok: boolean; status: number; data: unknown }> {
    const tool = this.get(name);
    if (!tool) return { ok: false, status: 404, data: { error: `Unknown tool: ${name}` } };
    const req = buildRequest(tool, args, selfOrigin());
    if ('error' in req) return { ok: false, status: 400, data: { error: req.error } };

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'x-scto-internal': process.env.INTERNAL_API_SECRET || 'scto-internal-dev',
    };
    if (req.body !== undefined) headers['Content-Type'] = 'application/json';
    try {
      const res = await fetch(req.url, {
        method: req.method,
        headers,
        body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
      });
      const text = await res.text();
      let data: unknown = text;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        /* keep raw text */
      }
      return { ok: res.ok, status: res.status, data };
    } catch (err: any) {
      return { ok: false, status: 0, data: { error: `Internal request failed: ${err?.message || err}` } };
    }
  }
}
