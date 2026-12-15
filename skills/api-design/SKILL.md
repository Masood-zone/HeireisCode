---
name: api-design
description: Use when designing or building an HTTP/REST API or backend endpoints — routes, request validation, error responses, status codes, pagination, auth.
---

# API design

## Routes
- Nouns, plural, nested only one level: `GET /users`, `GET /users/{id}`, `GET /users/{id}/orders`.
- Methods: GET read, POST create, PATCH partial update, PUT replace, DELETE remove.
- Version when clients you don't control will depend on it: `/v1/...`.

## Status codes
| Code | When |
|---|---|
| 200 / 201 / 204 | OK / created (with `Location`) / no content |
| 400 | malformed or invalid input |
| 401 / 403 | not authenticated / not allowed |
| 404 | not found (also for resources the caller may not see) |
| 409 | conflict (duplicate, version mismatch) |
| 422 | valid JSON but fails business rules (pick 400 or 422 and stay consistent) |
| 429 | rate limited (send `Retry-After`) |
| 500 | unexpected server error (never leak stack traces) |

## One error shape everywhere
```json
{ "error": { "code": "validation_failed", "message": "email is required", "details": [{ "field": "email", "issue": "required" }] } }
```

## Validation
- Validate every input at the edge (zod, joi, pydantic, etc.). Reject unknown fields if strictness matters.
- Never build SQL or shell commands by string concatenation; use parameters.

## Lists
- Paginate everything that can grow: `?limit=20&cursor=...` (cursor) or `?page=2&per_page=20`. Return the next cursor.
- Allow filtering and sorting with explicit, allow-listed fields.

## Security basics
- Auth on every non-public route; check ownership of the resource, not just login.
- Secrets from environment variables; CORS restricted to known origins; rate-limit auth endpoints.

## Deliverables
- Route handlers + validation + consistent errors.
- A short API section in README (or OpenAPI spec) with example requests/responses.
- Tests for success, validation failure, auth failure and not-found for each endpoint.
