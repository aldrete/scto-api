# Backend & API Development Guidelines

## 1. Naming Conventions & Quick Reference
- **Casing Format**:
  - Code Logic (TS/JS): `camelCase` (e.g., `calculateAssetDepreciation`)
  - Database Tables: `snake_case` plural/singular mapped via ORM (e.g., `asset_registries`)
  - Database Columns: `snake_case` (e.g., `tenant_id`, `created_at`)
  - Environment Variables: `UPPER_SNAKE_CASE` (e.g., `DATABASE_URL`)
  - API Paths: `kebab-case` plural nouns (e.g., `/api/v1/asset-categories`)
- **Standard Global Resource Pattern**: `<company>-<product>-<environment>-<purpose>-<region>-<sequence>` (e.g., `acme-billing-prod-api-use1-001`)

---

## 2. REST API Design & Standards
- **URI Formatting**: Use lowercase `kebab-case` for path segments. Use plural nouns for collections.
  - `GET /api/v1/assets`
  - `GET /api/v1/categories/:categoryId/statuses`
- **HTTP Methods**:
  - `GET`: Read resource/collection (Idempotent)
  - `POST`: Create resource
  - `PUT`: Complete resource replacement
  - `PATCH`: Partial resource update
  - `DELETE`: Remove resource
- **Pagination**: Use `page` and `limit` query parameters. Default: `page=1`, `limit=20`.
- **Filtering & Sorting**:
  - Filtering: `GET /api/v1/assets?status=active&category=hardware`
  - Sorting: `GET /api/v1/assets?sortBy=purchaseCost&sortOrder=desc`
- **API Versioning**: Prefix path explicitly with `/api/v1/`.

---

## 3. Multi-Tenant Isolation
- **Partitioning Key**: All tenant-owned tables must carry a mandatory `tenant_id` field.
- **Server-Side Extraction**: Extract `tenant_id` exclusively from the cryptographically verified JWT payload server-side—never accept or trust `tenant_id` from mutable client request bodies.
- **Mandatory Query Scoping**: Every database lookup, update, or deletion must be explicitly scoped by `tenant_id`:
```typescript
this.prisma.assetRegistry.findMany({
  where: {
    tenantId: currentTenantId,
    status: 'active'
  }
});
```

---

## 4. Database Schema & Column Standards
- **Mandatory Columns for Master Tables**: `id`, `tenant_id`, `status`, `row_version`, `created_at`, `updated_at`, `created_by`, `updated_by`, `deleted_at`.
- **Mandatory Columns for Transaction Tables**: `id`, `tenant_id`, `transaction_no`, `processed_at`, `created_at`, `updated_at`, `created_by`, `updated_by`, `deleted_at`.
- **Soft Deletes**: Direct SQL `DELETE` operations are strictly prohibited. Use nullable `deleted_at` timestamps for logical soft deletes.
- **Indexing Rule**: Lead with `tenant_id` on all composite lookup indexes (e.g., `@@index([tenantId, status], map: "idx_asset_registry_tenant_status")`).

---

## 5. Error Response Schema
All API failures must return a standardized JSON error shape:

```json
{
  "statusCode": 400,
  "timestamp": "2026-05-26T10:15:30.000Z",
  "path": "/api/v1/assets",
  "message": "Validation failed",
  "error": "Bad Request",
  "errors": [
    {
      "field": "purchaseCost",
      "message": "purchaseCost must be a positive number"
    }
  ]
}
```