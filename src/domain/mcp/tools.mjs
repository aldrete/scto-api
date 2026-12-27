// MCP tool generation from an OpenAPI document (pure, no Nest/DB).
// Every controller endpoint becomes exactly one MCP tool; execution is a plain
// HTTP call to the API itself so guards, validation and audit always run.

const TOOL_NAME_RE = /[^a-zA-Z0-9_-]/g;

/**
 * @typedef {{
 *   name: string,
 *   description: string,
 *   inputSchema: object,
 *   access: 'public' | 'admin',
 *   http: {
 *     method: string,
 *     pathTemplate: string,
 *     pathParams: string[],
 *     queryParams: string[],
 *     bodyMode: 'flatten' | 'nested' | 'none',
 *     bodyProps: string[],
 *   },
 * }} McpTool
 */

function toolDescription(operation, method, path) {
  const parts = [];
  if (operation.summary) parts.push(operation.summary);
  if (operation.description) parts.push(operation.description);
  parts.push(`Executes ${method.toUpperCase()} ${path} on the CIPA API.`);
  return parts.join('\n');
}

// Builds a JSON Schema for the tool input from path/query params and the body
// schema. Flat object bodies are flattened into top-level properties; if any
// body property collides with a path/query param, the whole body stays under
// the reserved "body" property so both can be expressed.
function buildInputSchema(operation) {
  const properties = {};
  const required = [];
  const pathParams = [];
  const queryParams = [];

  for (const param of operation.parameters || []) {
    if (!param || !param.in || !param.name) continue;
    const schema = param.schema || { type: 'string' };
    const prop = { ...schema, description: param.description || schema.description };
    properties[param.name] = prop;
    // Path params are structural and always required. Query params follow the
    // doc's `required` flag EXCEPT that @nestjs/swagger cannot see TS optionality
    // (`@Query('x') x?: string` looks required), so queries stay optional: the
    // endpoint's own validation remains the enforcement point.
    if (param.required && param.in === 'path') required.push(param.name);
    (param.in === 'path' ? pathParams : queryParams).push(param.name);
  }

  let bodyMode = 'none';
  let bodyProps = [];
  const bodySchema = operation.requestBody?.content?.['application/json']?.schema;
  if (bodySchema && bodySchema.type === 'object' && bodySchema.properties) {
    const conflicts = Object.keys(bodySchema.properties).filter(
      (name) => name === 'body' || properties[name] !== undefined,
    );
    if (conflicts.length) {
      bodyMode = 'nested';
      properties.body = { type: 'object', description: 'Request body', additionalProperties: true };
      required.push('body');
    } else {
      bodyMode = 'flatten';
      for (const [name, schema] of Object.entries(bodySchema.properties)) {
        properties[name] = { ...schema };
      }
      for (const name of bodySchema.required || []) {
        if (!required.includes(name)) required.push(name);
      }
      bodyProps = Object.keys(bodySchema.properties);
    }
  } else if (bodySchema) {
    bodyMode = 'nested';
    properties.body = { type: 'object', description: 'Request body', additionalProperties: true };
    required.push('body');
  }

  const inputSchema = { type: 'object', properties };
  if (required.length) inputSchema.required = required;
  return { inputSchema, pathParams, queryParams, bodyMode, bodyProps };
}

// openApiToTools(doc, controllers) -> tool list.
// controllers: Map<controllerClassName, Map<methodName, { isPublic, roles }>>
// taken from the same reflector keys the auth guards use.
export function openApiToTools(doc, controllers) {
  /** @type {McpTool[]} */
  const tools = [];
  for (const [path, pathItem] of Object.entries(doc.paths || {})) {
    for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
      const operation = pathItem[method];
      if (!operation) continue;
      const operationId = String(operation.operationId || '');
      const sep = operationId.indexOf('_');
      const className = sep > 0 ? operationId.slice(0, sep) : '';
      const methodKey = sep > 0 ? operationId.slice(sep + 1) : '';
      const methods = controllers.get(className)?.get(methodKey);
      if (!methods) continue; // no matching controller handler: skip

      const { inputSchema, pathParams, queryParams, bodyMode, bodyProps } = buildInputSchema(operation);
      tools.push({
        name: operationId.replace(TOOL_NAME_RE, '_').slice(0, 64),
        description: toolDescription(operation, method, path),
        inputSchema,
        access: methods.isPublic ? 'public' : 'admin',
        http: {
          method: method.toUpperCase(),
          pathTemplate: path,
          pathParams,
          queryParams,
          bodyMode,
          bodyProps,
        },
      });
    }
  }
  return tools;
}

// buildRequest(tool, args, origin) -> { method, url, body? } or { error }.
/**
 * @param {McpTool} tool
 * @returns {{ method: string, url: string, body?: unknown, error?: string }}
 */
export function buildRequest(tool, args, origin) {
  const { method, pathTemplate, pathParams, queryParams, bodyMode, bodyProps } = tool.http;
  const a = args && typeof args === 'object' ? args : {};
  let path = pathTemplate;
  for (const name of pathParams) {
    if (a[name] === undefined || a[name] === null || a[name] === '') {
      return { error: `Missing required argument: ${name}` };
    }
    path = path.replace(`{${name}}`, encodeURIComponent(String(a[name])));
  }
  const query = new URLSearchParams();
  for (const name of queryParams) {
    if (a[name] !== undefined && a[name] !== null && a[name] !== '') {
      query.set(name, String(a[name]));
    }
  }
  const qs = query.toString();
  const url = `${origin}${path}${qs ? `?${qs}` : ''}`;

  let body;
  if (method !== 'GET' && method !== 'DELETE') {
    if (bodyMode === 'flatten') {
      body = {};
      for (const name of bodyProps) {
        if (a[name] !== undefined) body[name] = a[name];
      }
    } else if (bodyMode === 'nested') {
      body = a.body;
    }
  }
  const result = { method, url };
  if (body !== undefined) result.body = body;
  return result;
}
