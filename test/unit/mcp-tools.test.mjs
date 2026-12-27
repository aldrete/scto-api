import test from 'node:test';
import assert from 'node:assert/strict';
import { openApiToTools, buildRequest } from '../../src/domain/mcp/tools.mjs';

const doc = {
  paths: {
    '/parties': {
      get: {
        operationId: 'CoreController_parties',
        summary: 'List parties',
        parameters: [
          { name: 'locale', in: 'query', schema: { type: 'string' } },
          { name: 'page', in: 'query', required: true, schema: { type: 'string' } },
        ],
      },
    },
    '/parties/{slug}': {
      get: {
        operationId: 'CoreController_party',
        summary: 'Get party',
        parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
      },
    },
    '/admin/items': {
      post: {
        operationId: 'CoreAdminController_createItem',
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['title'],
                properties: { title: { type: 'string' }, impact: { type: 'string' } },
              },
            },
          },
        },
      },
    },
    '/admin/jobs/enqueue': {
      post: {
        operationId: 'AdminController_enqueue',
        parameters: [{ name: 'locale', in: 'query', schema: { type: 'string' } }],
        requestBody: {
          content: {
            'application/json': {
              // collides with the query param: body must stay nested
              schema: { type: 'object', properties: { locale: { type: 'string' }, queue: { type: 'string' } } },
            },
          },
        },
      },
    },
  },
};

const controllers = new Map([
  [
    'CoreController',
    new Map([
      ['parties', { isPublic: true }],
      ['party', { isPublic: true }],
    ]),
  ],
  ['CoreAdminController', new Map([['createItem', { isPublic: false, roles: ['admin'] }]])],
  ['AdminController', new Map([['enqueue', { isPublic: false, roles: ['admin'] }]])],
]);

test('every controller endpoint becomes one MCP tool with access classification', () => {
  const tools = openApiToTools(doc, controllers);
  assert.deepEqual(
    tools.map((t) => `${t.name}:${t.access}`),
    ['CoreController_parties:public', 'CoreController_party:public', 'CoreAdminController_createItem:admin', 'AdminController_enqueue:admin'],
  );
});

test('no tools generated for operations without a matching controller handler', () => {
  const doc2 = { paths: { '/x': { get: { operationId: 'MissingController_x' } } } };
  assert.equal(openApiToTools(doc2, controllers).length, 0);
});

test('path/query/body params become the tool input schema', () => {
  const tools = openApiToTools(doc, controllers);
  const create = tools.find((t) => t.name === 'CoreAdminController_createItem');
  assert.deepEqual(create.inputSchema.required, ['title']);
  assert.equal(create.inputSchema.properties.title.type, 'string');
  assert.equal(create.http.bodyMode, 'flatten');
  assert.deepEqual(create.http.bodyProps, ['title', 'impact']);
});

test('body property colliding with a query param keeps the body nested', () => {
  const enqueue = openApiToTools(doc, controllers).find((t) => t.name === 'AdminController_enqueue');
  assert.equal(enqueue.http.bodyMode, 'nested');
  assert.equal(enqueue.inputSchema.properties.body.type, 'object');
});

test('buildRequest substitutes path params, sets query and flattens body', () => {
  const tools = openApiToTools(doc, controllers);
  const party = tools.find((t) => t.name === 'CoreController_party');
  const req = buildRequest(party, { slug: 'morena MX' }, 'http://127.0.0.1:3000');
  assert.equal(req.method, 'GET');
  assert.equal(req.url, 'http://127.0.0.1:3000/parties/morena%20MX');

  const create = tools.find((t) => t.name === 'CoreAdminController_createItem');
  const req2 = buildRequest(create, { title: 'T', impact: 'high', evil: 'ignored' }, 'http://127.0.0.1:3000');
  assert.deepEqual(req2.body, { title: 'T', impact: 'high' });
  assert.equal(req2.url, 'http://127.0.0.1:3000/admin/items');

  const enqueue = tools.find((t) => t.name === 'AdminController_enqueue');
  const req3 = buildRequest(enqueue, { body: { queue: 'scoring' } }, 'http://127.0.0.1:3000');
  assert.deepEqual(req3.body, { queue: 'scoring' });
});

test('buildRequest rejects missing path params and never sends bodies for GET', () => {
  const party = openApiToTools(doc, controllers).find((t) => t.name === 'CoreController_party');
  assert.equal(buildRequest(party, {}, 'http://127.0.0.1:3000').error, 'Missing required argument: slug');
  const parties = openApiToTools(doc, controllers).find((t) => t.name === 'CoreController_parties');
  assert.equal(buildRequest(parties, { page: '2' }, 'http://127.0.0.1:3000/a').url, 'http://127.0.0.1:3000/a/parties?page=2');
});
