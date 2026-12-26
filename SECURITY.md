# Security Guidelines — API service

> SCTO API service (reference stack: NestJS 11, Prisma, MySQL,
> Redis/BullMQ). Fill in the profile and gaps, keep the rules. Pair it
> with the UI doc so both sides agree on the session and tenancy contract.
>
> **How to adapt:** replace §1–§2 with the project's own facts; adjust
> stack-specific commands (§12); edit the gap table (§13). Leave §3–§11 as the
> rules every change must follow. When a rule changes here, change the matching
> contract in the UI repo in the same change.

---

## 1. Project profile (fill in)

| Field | Value |
| --- | --- |
| Service | SCTO API (Solar & CFE Tariff Optimizer) |
| Stack / runtime | NestJS + Prisma + MySQL (+ Redis if used) |
| Deploy target | `<CloudFront/ALB/ECS/...>` |
| API base path | `/api/v1` |
| Public surfaces | `<login, OTP, refresh, <public product surface>, webhooks>` |
| Data stores | `<MySQL schema, Redis queues, S3 buckets>` |
| Auth model | `<cookie session + JWT, API key, ...>` |
| Owner / last review | `<team>` / `<YYYY-MM-DD>` |

## 2. What this service does (fill in)

Keep this to the facts a reviewer needs to judge risk. Cover:

- **Staff workspace** — what authenticated users can do, which roles exist.
- **Business modules** — the domain this API owns (e.g. conversations, cases,
  orders, workloads).
- **Anonymous/public surface** — what an unauthenticated caller can reach.
- **Integrations** — providers called inbound (webhooks) and outbound (email,
  SMS, payments, AI).
- **Background work** — queues, scheduled jobs, retries, what they touch.
- **Data zones** — anonymous visitor → tenant subdomain → authenticated staff →
  server-side provider credentials.

---

## 3. Rules: authentication

- Prefer an **HttpOnly cookie session** over tokens in JavaScript reachable
  storage. Reference stack: `accessToken` cookie, `httpOnly`, `SameSite=Lax`,
  `Secure` in production, `path=/`.
- The JWT is a pointer, not the authority: require a live server-side session
  row (reference: `cor_sessions` keyed by `sid` + employee + tenant). Refresh
  validates the signature and then the row.
- Store session/refresh/OTP values **hashed** at rest. Never look a raw secret
  up by value.
- Verifying a new login must revoke older active sessions for that employee.
- Secrets are mandatory in production. A dev fallback is allowed only when
  `NODE_ENV` is not production/staging; never ship one that fails open.
- **Authenticated by default.** Register the auth guard globally; every new
  route is protected unless it explicitly opts out.
- `@Public()` (or equivalent) is for endpoints that cannot carry a session
  (login, OTP, refresh, public product endpoints, provider webhooks). It must
  be justified in review.
- Never read identity from `Authorization` headers, query strings or bodies
  when a cookie/session exists. Never return a token in a response body.

---

## 4. Rules: authorization and multi-tenancy

- Declare a permission on every authenticated route (reference:
  `@RequirePermissions(module, action)` with `view / edit / resolve`). Roles are
  a coarser gate; permissions are the default.
- **`tenant_id` is never accepted from the client.** Derive it from the
  verified session and propagate it through request context
  (`AsyncLocalStorage` reference).
- Enforce tenancy twice: a guard rejects missing/invalid tenant context, and the
  data layer filters tenant-scoped models automatically. New models must be
  added to that list or the query must filter explicitly.
- Cross-tenant reads should look like "not found", not "forbidden", where that
  avoids confirming record existence.
- Anonymous product access uses an unguessable, non-enumerable token (reference:
  conversation GUID). Any privileged sub-action (media push, transcript,
  attachment) needs an additional capability token derived from a server secret.
- Do not let an anonymous token act on another anonymous record; always resolve
  the record by token and verify ownership.

### Route checklist
- [ ] Permission (or justified `@Public()`).
- [ ] `tenant_id` from session, never from input.
- [ ] Model is tenant-scoped or the query filters explicitly.
- [ ] DTO validates every field; no `any` from the request.
- [ ] Side effects (mail, SMS, payment, file write) authorized and audited.
- [ ] Response contains only what the caller needs.

---

## 5. Rules: secrets and configuration

- Configuration comes from environment variables per environment. Never commit
  real values; `.env.example` lists names only.
- Provider credentials (AI, email, SMS, payments, cloud) are stored per tenant,
  encrypted at rest (reference: AES-256-GCM, `enc:v1:` prefix, key from
  `CONFIG_ENCRYPTION_KEY`).
- Gate every secret write with a capability check (reference:
  `canEncryptSecrets()`). If the key is missing, refuse to store the secret —
  never fall back to plaintext.
- Rotation: rotating the JWT secret invalidates all sessions; re-encrypt data
  when rotating the encryption key; rotate provider keys in the provider
  console and update tenant config.
- Secrets never appear in logs, errors, Swagger examples or Git.

---

## 6. Rules: API hardening

- **Validation:** global `ValidationPipe` with `whitelist` and
  `forbidNonWhitelisted`; DTOs for every input; explicit max lengths. Unknown
  fields are a 400, not silently dropped.
- **Body limits:** set a small JSON/urlencoded limit (reference: 300 kb) and a
  separate, explicit limit for uploads. The two must agree with the client.
- **Rate limiting:** tight per-IP bucket for anonymous abuse (login, OTP,
  public conversation start, recovery). Identity-bound, permission-checked
  polling may be exempt; say why in a comment.
- **CORS:** allowlist only, `credentials: true`, https in production. Never
  reflect the request origin. Missing `Origin` may be allowed for
  server-to-server callers; browsers send it on credentialed cross-site
  requests.
- **CSRF:** `SameSite=Lax` cookies + JSON-only bodies. Do not switch to
  `SameSite=None` without a token-based defence.
- **Headers:** `helmet` in production, `x-powered-by` disabled,
  `trust proxy` set to the real hop count.
- **Docs:** Swagger/OpenAPI disabled in production.
- **Errors:** a global filter returns generic messages. Stack traces, provider
  errors and SQL must not reach the client.
- **Uploads:** enforce size at the interceptor, validate type (not just the
  header), never build a filesystem path from a user filename, store outside
  the web root or private S3 with signed URLs.

---

## 7. Rules: data protection

- Write down the PII inventory for this service (contacts, transcripts,
  recordings, documents, billing, employees). Add new PII to that list in the
  PR that introduces it.
- Never log tokens, passwords, OTPs, full message bodies or contact details.
  Log IDs; redact when a value is needed to debug.
- Audit tables (`*_audit_logs`, usage logs) must not become a second PII store.
- Define and enforce retention for transcripts, media/recordings and closed
  records; make them purgeable.
- Telemetry/analytics never receives message content or contact details.
- Database accounts are least-privilege; do not broaden rights to make tooling
  pass.

---

## 8. Rules: AI features (skip if the service has none)

- **Prompt injection is expected.** Visitor text, retrieved documents, emails
  and webhook payloads are untrusted: they may change wording, never policy.
- Tool/permission decisions are server-side from a fixed registry. The model
  cannot invent a tool, choose a tenant, or bypass required inputs.
- Actions with real-world side effects (mail, call, charge) confirm the stored
  contact/details first; generate the read-back deterministically, not by the
  model.
- Per-tenant agent configuration and provider keys are isolated; never fall back
  to another tenant's key or prompt.
- Use server-side provider keys with timeouts and quotas; record usage; send
  the minimum PII.
- RAG retrieval filters by tenant **before** ranking, not after.

---

## 9. Rules: webhooks and integrations

- Verify the provider signature before parsing the body. Reference mechanisms:
  Stripe `constructEvent` with the endpoint secret, Twilio HMAC-SHA1
  (`X-Twilio-Signature`), cloud providers' request signing.
- Reject unsigned or mismatched requests; do not fall back to "trusted IP only".
- Handlers must be idempotent; providers retry.
- Inbound `From`/`Reply-To`/caller IDs are claims, not proof of identity. Never
  elevate privileges from them.
- Outbound calls use tenant-configured credentials only.

---

## 10. Rules: logging, monitoring, incident response

Alert on: repeated 401/403, rate-limit saturation, cross-tenant denials, webhook
signature failures, secret decryption failures, provider auth errors.

Incident runbook (short form):
1. Rotate the JWT secret to invalidate sessions; restart the service.
2. Revoke affected session rows.
3. Rotate the compromised provider key; update tenant config.
4. Check audit logs and access logs for scope.
5. Notify the tenant owner; record the incident and the fix.

---

## 11. Rules: secure development workflow

- No new dependency for something the platform provides. New dependencies need
  a reason and a passing audit.
- Lockfile changes are reviewed; `audit fix` output is verified, not trusted.
- Add a spec for every new branch handling auth, tenancy, money or PII.
- Schema changes: prefer versioned migrations. If the repo uses
  `prisma db push`, additive nullable columns are safe; destructive changes need
  explicit approval and a backup — and drift must be fixed, not forced.
- `build` and `test` stay green. A skipped test is a documented risk.
- PR checklist: auth, permissions, tenant scope, DTO validation, no PII/secrets
  in logs, signature checks, tests.

---

## 12. Commands (adjust to the repo)

```
npm run build      # must pass
npm test           # must pass
npm run prisma:push   # only additive, non-destructive changes
```

---

## 13. Known gaps (record yours)

| Gap | Impact | Mitigation / next step |
| --- | --- | --- |
| `<gap>` | `<what breaks>` | `<owner, date>` |

Common gaps to check on adoption:

- Logout clears the cookie but does not revoke the session row.
- Refresh creates a new session row per call (growth, revocation ambiguity).
- A dev fallback secret can be reached by a staging deploy with a misspelled
  `NODE_ENV`.
- Upload limits differ between client, body parser and DTO.
- Long-lived media/recordings are never cleared.
- Large lists (closed records, exports) are unpaginated.
- Schema drift blocks `db push`, or there is no migrations directory.
- Swagger or a health/debug endpoint is exposed in production.

---

## 14. Review checklist (copy into the PR)

- [ ] New route: auth + permission + tenant scope verified.
- [ ] Input validated by DTO; unknown fields rejected.
- [ ] No secret, token or PII added to logs, URLs or responses.
- [ ] Side effects idempotent and audited.
- [ ] Webhook signature verified before parsing.
- [ ] Tests added for the security-relevant path.
- [ ] Build and tests pass.
