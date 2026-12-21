# Phase 14: Login e cadastro com conta Google (Gmail) - Pattern Map

**Mapped:** 2026-12-21
**Files analyzed:** 33 new/modified
**Analogs found:** 31 / 33 (all analog paths verified as git-tracked source, none under a gitignored mirror)

Line numbers below were read this session; planner should re-grep a symbol if a file moves before execution.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `apps/web/app/auth/google/route.ts` (GET start) | route handler | request-response (redirect) | `apps/web/app/auth/confirm/route.ts` (`see()`, POST body) + `apps/web/app/auth/blocked/route.ts` | role-match |
| `apps/web/app/auth/google/callback/route.ts` (GET return, platform host) | route handler | request-response (redirect) | `apps/web/app/auth/confirm/route.ts` GET (inert, no client, no cookie) | role-match |
| `apps/web/app/auth/google/concluir/route.ts` (GET redeem, tenant host) | route handler | request-response + cookie write | `apps/web/app/auth/confirm/route.ts` POST (`verifyOtp`, `see`, cookies) | exact on verifyOtp half |
| `apps/web/lib/google-bind.ts` (+ test) | utility | transform | `apps/web/lib/link-return.ts` (cookie name/options) + `apps/web/lib/auth-confirm.ts` (pure helpers) | role-match |
| `apps/web/app/(auth)/GoogleButton.tsx`, `GoogleMark.tsx` | component | request-response (plain link) | `apps/web/app/(auth)/LinkButton.tsx` | role-match |
| `apps/web/app/(auth)/entrar/page.tsx` (modify) | page | request-response | itself (form 197-236, "ou" divider + `LinkButton` 238-251) | exact |
| `apps/web/app/(auth)/cadastro/[slug]/page.tsx` (modify, incl. "já tem conta" state) | page | request-response | itself (`existingState`, `erro` alert chain ~148-221) | exact |
| `apps/web/app/(auth)/participar/page.tsx` (modify: name prefill) | page | request-response | itself (`claims.email` read at ~139; "joinable" form) | exact |
| `apps/web/messages/pt-BR/google.json` (+ `login.json`, `join.json` notices) | config (catalog) | n/a | `apps/web/messages/pt-BR/login.json`, `join.json` | exact |
| `packages/contracts/src/google.ts` | model (zod schemas) | request-response | `packages/contracts/src/join.ts` (`joinStateSchema`) + `hosts.ts` | role-match |
| `packages/contracts/src/hosts.ts` (modify: `googleEnabled`) | model | request-response | itself: `app: hostAppSchema.nullable().optional()` line ~157, `.strict()` ~162 | exact |
| `apps/api/src/routes/google.ts` (start / callback / redeem) | route | request-response | `apps/api/src/routes/public.ts` (`createOpenApiApp`, `createRoute`, no auth) | exact |
| `apps/api/src/app.ts` (modify: mount) | config | n/a | line 71 `.route('/v1/public', publicRoutes)` | exact |
| `apps/api/src/routes/public.ts` (modify: by-host adds `googleEnabled`) | route | request-response | itself, by-host handler (`...(resolved.supabaseUrl ...)`, `app:`) | exact |
| `packages/core/server/auth/google-oidc.ts` | service | request-response (outbound HTTP + JWT verify) | `packages/core/server/auth/require-auth.ts` `verifyBearer` (jose) + `auth/jwks.ts` | role-match |
| `packages/core/server/auth/google-ticket.ts` | utility | transform | `packages/core/server/secrets/sealed.ts` (`seal`/`open`, AAD) | exact |
| `packages/core/server/tenancy/google-identity.ts` | service | CRUD (admin API per project) | `packages/core/server/tenancy/signup.ts` (`signupMember`, `existingIdentityForEmail`) | exact |
| `packages/core/server/auth/require-identity.ts` (modify, D-1068) | middleware | request-response | `packages/core/server/auth/require-auth.ts` (`verificationProjectOf`, `resolveRequestHost`, held-host switch) | exact |
| `packages/core/server/env.ts` (modify: GOOGLE_*) | config | n/a | MUX group (`env.ts:60-67`) + `assertProductionEnv` (all-or-none, 235-245) | exact |
| `.env.example`, `scripts/local-env.sh`, `scripts/supabase.sh` | config | n/a | `PLATFORM_HOST=` lines (`.env.example:26`, `local-env.sh:62`) | role-match |
| `.github/workflows/deploy-api.yml` (modify) | config | n/a | `env_vars` (PLATFORM_HOST ~223/297/349) and `secrets: |-` (MUX_* ~314-319, 368-373) | exact |
| `scripts/check-workflows.sh` (modify: stub guard) | config / guard | batch | `check_e2e_loopback_flag` (lines ~359-390) + self-test `flag_case` (~125-150) | exact |
| `docs/deploy/` (new doc or section) | docs | n/a | `docs/deploy/auth-mail.md` | role-match |
| `apps/api/tests/isolation-inventory.ts` (modify) | test inventory | n/a | `'POST /v1/public/signup/:slug'` entry (line 53) | exact |
| `apps/api/tests/admin-lane-inventory/*` (modify, if redeem uses `withAdminTx`) | test inventory | n/a | existing entries for `signup.ts` | role-match |
| `apps/api/tests/integration/google.test.ts` + stub OIDC server (`tests/fixtures/`) | test | request-response | `apps/api/tests/integration/gotrue-signup-disabled.test.ts` (`required()` env helper) + `signup.test.ts` | role-match |
| `apps/api/tests/integration/auth-middleware.test.ts`, `join.test.ts` (modify) | test | request-response | themselves | exact |
| `apps/web/e2e/google.spec.ts` + fixture | test (Playwright) | request-response | `apps/web/e2e/auth-pages.spec.ts` | role-match |
| `apps/web/app/auth/google/*/route.test.ts` | test | request-response | `apps/web/app/auth/confirm/route.test.ts` (hoisted `vi.mock` of `@/lib/supabase/server`, `next/headers`, `next/navigation`) | exact |
| `scripts/guard-identity-removed.sh` (planned in 09.2-26) | guard script | batch | `scripts/guard-auth-hooks.sh` (+ `guard-auth-hooks.test.sh`) | exact |
| `.planning/phases/09.2-.../09.2-26-PLAN.md` (amend, D-1068) | planning doc | n/a | itself, lines 8, 63, 73, 88, 146, 159, 168 | exact |
| `packages/core/server/tenancy/signup.ts` (read-only reuse; maybe export helper) | service | CRUD | itself | exact |

## Pattern Assignments

### Web route handlers: `apps/web/app/auth/google/{route,callback/route,concluir/route}.ts`

**Analog:** `apps/web/app/auth/confirm/route.ts`

**Imports and 303 helper** (confirm/route.ts 1-13, 56-60). Copy `see()` verbatim; every answer is a relative or absolute 303 with `cache-control: no-store`:
```typescript
import { cookies } from 'next/headers';
import { type NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

function see(path: string): NextResponse {
  return new NextResponse(null, {
    status: 303,
    headers: { location: path, 'cache-control': 'no-store' },
  });
}
```

**Redeem half (concluir)** copy the POST body at confirm/route.ts ~84-103: `createClient()` -> `supabase.auth.verifyOtp({ type: 'magiclink', token_hash })`, cookie write via `(await cookies()).set(...)` BEFORE building the answer (Next merges cookies into the response), and `isAllowlistRejection(error)` -> `see('/entrar?erro=nao-liberado')` winning over the generic failure:
```typescript
const supabase = await createClient();
const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
if (!error) { (await cookies()).set(LINK_RETURN_COOKIE, marker, linkReturnCookieOptions); return see(safeNext); }
if (isAllowlistRejection(error)) return see('/entrar?erro=nao-liberado');
```
`'magiclink'` is already in `OTP_TYPES` (`apps/web/lib/auth-confirm.ts:58-64`). After success, honour the CONTINUE cookie exactly as login does (`apps/web/app/(auth)/entrar/actions.ts` ~60+: `CONTINUE_COOKIE`, `safeContinuePath`, cookie spent either way) and default to `/inicio`.

**Callback half** copy the confirm GET shape (inert: header comment lines 36-45): no Supabase client, no cookie write, never log `code`/`state`; forward to the API, 303 to whatever it answers; never echo Google's `error` text (D-1061, answer is `/entrar?erro=google` or `/cadastro/<slug>?erro=google`).

**Start half** (`GET /auth/google`): host check via `getHostTenant()` (`apps/web/lib/tenant-host.ts:149-159`, returns `{mode:'tenant'|'platform'|'generic'}`); anything but `mode === 'tenant'` goes to `/entrar?erro=google`. Cookie options: spread `sessionCookieOptions` from `apps/web/lib/supabase/cookie-options.ts` (path `/`, `sameSite: 'lax'`, `httpOnly: true`, `secure` in production) and override `maxAge: 600, path: '/auth/google'`, as `linkReturnCookieOptions` does (`link-return.ts`: `{ ...sessionCookieOptions, maxAge: LINK_RETURN_MAX_AGE_S }`). The cookie must be host-only (no `Domain`): that is what binds the ticket to the browser that started.

**API call from a route handler:** plain `fetch(`${env.API_URL}/v1/public/...`, { cache: 'no-store' })` as `participar/page.tsx` does for `/v1/public/tenants/${slug}` (`env` from `@/lib/env`); pass `x-tenant-host` for redeem (`TENANT_HOST_HEADER`, normalised host). The web does not use `apiFetch` here because there is no session yet (`apps/web/lib/api.ts:45` attaches auth + host headers).

**Platform host caveat:** callback runs on the platform host; `apps/web/proxy.ts:34` lists `/^\/auth\//` as PUBLIC, so no new proxy entry is needed, but the `.vercel.app` generic-host 307 (proxy.ts ~196-208) preserves path + query, so a return hitting the deployment alias is forwarded to `PLATFORM_HOST` intact. Add a proxy/route test that `/auth/google/callback` is reachable signed out.

**Test analog:** `apps/web/app/auth/confirm/route.test.ts` lines 1-30 (hoisted mocks: `vi.hoisted(() => vi.fn())`, `vi.mock('@/lib/supabase/server')`, `vi.mock('next/headers')`, `vi.mock('next/navigation')`).

---

### `apps/web/lib/google-bind.ts`

**Analog:** `apps/web/lib/link-return.ts` (whole file header 1-40 + options). Pure module, imports nothing but `sessionCookieOptions`; export `GOOGLE_BIND_COOKIE = 'google_bind'`, `googleBindCookieOptions`, `sha256b64url(b)`, `newBind()` (`randomBytes(32).toString('base64url')`). Header comment style: why HttpOnly and host-only, and that forging it gains nothing without the sealed ticket. Keep it free of `lib/push` and UI imports (link-return.ts states why: route handler and root layout both import it).

---

### `apps/web/app/(auth)/GoogleButton.tsx`, `GoogleMark.tsx`

**Analog:** `apps/web/app/(auth)/LinkButton.tsx` (used in entrar/page.tsx 238-251: `<LinkButton href=... variant="outline" size="lg" fullWidth>`). The button MUST be a plain anchor (`href="/auth/google?origem=entrar"`), never a form: `form-action 'self'` (`apps/web/lib/csp.ts:110`) is untouched. Do not use `next/link` prefetch for it (it hits a route handler that writes a cookie); use a real `<a>` or `prefetch={false}`. Artwork per UI-SPEC UI-D-1055 (copy Google's G geometry once into `GoogleMark`).

---

### `apps/web/app/(auth)/entrar/page.tsx` and `cadastro/[slug]/page.tsx` (modify)

**Analog:** same files.

**Placement pattern** (entrar/page.tsx ~238-251): the "ou" divider and outline `LinkButton` under the form, gated by a boolean from the shell:
```tsx
{shell.signupHref ? (<>
  <div className="flex w-full items-center gap-4">
    <span className="h-px flex-1 bg-border" />
    <span aria-hidden="true" className="text-sm text-text-tertiary">{tc('or')}</span>
    <span className="h-px flex-1 bg-border" />
  </div>
  <LinkButton href={shell.signupHref} variant="outline" size="lg" fullWidth>{t('createAccount')}</LinkButton>
</>) : null}
```
Render `GoogleButton` only when `shell.mode === 'tenant'` AND `googleEnabled` from the by-host answer (D-1055, Pattern 1). `googleEnabled` reaches the page through `getHostBrand()` / `resolveHostTenant` (`apps/web/lib/tenant-host.ts:93-130`: `hostTenantSchema.safeParse(...)` result is spread into the tenant record, so the new key flows once the schema accepts it). Check `HostTenantFacts` and the `x-tenant-*` header budget (lines 32-44): a boolean must come from the parsed record, not a new request header, unless the shell already carries it.

**Notice pattern** (entrar/page.tsx 187-196 for `erro === 'nao-liberado'`, 217ff for `erro === 'credenciais'`): add `erro === 'google'` -> a single `role="alert"` paragraph with the D-1061 copy; add `erro` branch in cadastro's alert chain (`cadastro/[slug]/page.tsx` 156-167: `senha`, `recusado`, `validacao`, `consentimento`, `falha`). `nao-liberado` from the redeem reuses the existing `AccessNotice` unchanged (D-495).

**"já tem conta" state** (`cadastro/[slug]/page.tsx` 148-221, `estado === 'ja-tem-conta'`, `readJoinDraft()`): add the Google button under the password form beside the existing `existing.forgot` link (UI-D-1072..1075 amended). Not a separate variant (D-1060).

---

### `apps/web/app/(auth)/participar/page.tsx` (modify: prefill)

**Analog:** same file. `claims` come from `supabase.auth.getClaims()` (line ~100), email read at ~139. The joinable form currently renders the name field EMPTY (docstring D-311). Prefill only when `claims.app_metadata?.google_sub` is a string (server-controlled marker, Pitfall 4; `provider` is rewritten by GoTrue to `email` so do not test it); value from `claims.user_metadata?.name`. Everything else (consent fields via `ConsentFields`, `join` action, `declineJoin`) stays. The page already redirects 404 -> `/auth/host-mismatch` (API predating `/v1/join`); keep it.

---

### `packages/contracts/src/google.ts` and `hosts.ts`

**Analog:** `packages/contracts/src/hosts.ts` lines 140-162. The additive-key idiom to copy verbatim:
```typescript
// 13-03 (D-611, T-13-06): the native-app facts. ADDITIVE: `.nullable().optional()` keeps this strict
// answer parsing an API revision that does not send it yet (rolling deploy) ...
// A web older than the API still rejects the key (it is strict), so the web deploys before the API.
app: hostAppSchema.nullable().optional(),
...
.strict();
```
Add `googleEnabled: z.boolean().optional()` after `app`. The planner must schedule the web release (strict parse) BEFORE the API release that sends it, and record that order in the deploy doc and plan (Pitfall 9). Add a unit assertion in the same place `hosts.test.ts` pins the key set (public.ts comments reference it).

`google.ts`: zod request/response schemas (`GoogleOrigem = z.enum(['entrar','cadastro'])`, start `{host, origem, bindHash}`, callback `{code?, state?, error?}`, redeem `{ticket, bind}`; redeem answer discriminated on `outcome: 'ok'|'not_allowed'|'refused'`). Style analog: `packages/contracts/src/join.ts` (`joinStateSchema`, exported via `@rede-social/contracts/join` subpath, imported in routes/join.ts line 3-7). Add the subpath export to the package's `exports` the same way `join` is exposed.

---

### `apps/api/src/routes/google.ts` and mounting

**Analog:** `apps/api/src/routes/public.ts` (unauthenticated, `createOpenApiApp()`, `createRoute`, per-status `responses` with `apiErrorEnvelopeSchema`, `c.header('Cache-Control', 'no-store')`, `ApiError` throws).

**Imports** (public.ts 1-15):
```typescript
import { createRoute, z } from '@hono/zod-openapi';
import { apiErrorEnvelopeSchema, normalizeHost } from '@rede-social/contracts';
import { ApiError } from '@rede-social/core/server/http/api-error';
import { resolveTenantHost } from '@rede-social/core/server/tenancy/tenant-host';
import { createOpenApiApp } from '../http/openapi';
```
**Mount:** `apps/api/src/app.ts:71` `.route('/v1/public', publicRoutes)` sits BEFORE `/v1/me` with no auth middleware (comment line 64). Mount the new routes under `/v1/public/auth/google` (research Pattern 1) either via a nested `googleRoutes` route in app.ts or `.route('/auth/google', ...)` inside publicRoutes; keep it before any auth middleware.

**Host resolution (redeem):** `normalizeHost(c.req.header(TENANT_HOST_HEADER))` then `resolveTenantHost(host)`; `kind !== 'tenant'` -> `ApiError(404, 'TENANT_NOT_FOUND')` (by-host handler lines 55-58). Held hosts: reuse the `status` switch from `requireAuth` (suspended / preparing / unavailable / updating) rather than a new one. Never read `Host`/`X-Forwarded-Host`.

**Client IP / UA:** `const CLIENT_IP_HEADER = 'X-Client-IP'` (public.ts line 31) set by the web hop; log it on refusals like `signup.duplicate_email` does. Do not log `code`, `state`, `ticket`, `id_token`, `hashed_token` or the e-mail.

**Rate limiting:** none exists on `/v1/public/signup/:slug` (research A5); record as an accepted risk, do not invent a limiter.

**By-host change** (public.ts 76-93): add `googleEnabled: googleConfigured() && resolved.status === 'active'` using the same spread/additive style as the `supabaseUrl`/`app:` keys, and update `hostTenantSchema` first.

---

### `packages/core/server/auth/google-ticket.ts`

**Analog:** `packages/core/server/secrets/sealed.ts` exports (lines 182-188):
```typescript
export const seal = (plain: string, aad: string): string => { const { ring, currentId } = processKeyring(); return sealWith(ring, currentId, plain, aad); };
export const open = (sealed: string, aad: string): string => openWith(processKeyring().ring, sealed, aad);
```
`open` throws `Error('sealed value unreadable')` on any failure; wrap into a typed `GoogleTicketError` and map to the redirect `?erro=google`, never a 500. Two AADs: `'google_state'` and `'google_ticket'` (a state cannot be replayed as a ticket). Payload JSON carries `exp` (epoch ms); check `exp` AFTER `open`; state 10 min, ticket 90 s. Compare `sha256(bind)` to `bindHash` with `crypto.timingSafeEqual` on equal-length buffers. Note `processKeyring()` needs `PLATFORM_MASTER_KEYS` (env.ts ~129: not required by `assertProductionEnv` because project 0 never needed it); the Google flow now needs it in production, so decide whether Google-on requires it and add it to the all-or-none check below.

---

### `packages/core/server/auth/google-oidc.ts`

**Analog:** `packages/core/server/auth/require-auth.ts` `verifyBearer` (lines ~38-60) for the jose idiom:
```typescript
const { payload } = await jwtVerify(token, jwksFor(project.apiUrl), {
  issuer: issuerFor(project.apiUrl), audience: 'authenticated', algorithms: ['ES256'],
});
```
and `auth/jwks.ts` (62 lines) for a cached `createRemoteJWKSet` map; copy that caching shape for Google's JWKS (keyed by the stub/real `jwksUri`). Use the research "Code Examples" `verifyGoogleIdToken` (issuer array, `audience: clientId`, `algorithms: ['RS256']`, nonce equality, `email_verified === true`, lower-cased e-mail). Endpoints come from ONE resolved config object (Pattern 5); the `GOOGLE_OIDC_STUB_URL` swap must be unreachable in production (see env section).

---

### `packages/core/server/tenancy/google-identity.ts`

**Analog:** `packages/core/server/tenancy/signup.ts` (298 lines).

**Project resolution, ONE project for every call** (signup.ts ~228):
```typescript
const authAdmin = supabaseAdminFor(await resolveProject(tenantId)).auth.admin;
```
Imports to copy from the top of signup.ts (not re-read here): `supabaseAdminFor` (`packages/core/server/supabase-admin.ts`), `resolveProject`, `withAdminTx`, `isAccessGateOn`/`hasTenantAccess`, `ApiError`, `isAllowlistRejection`, `isDuplicateEmail`.

**Gate before create** (signup.ts ~190-208): copy exactly, with the same warn line shape:
```typescript
const allowed = await withAdminTx({ tenantId }, async (tx) => {
  if (!(await isAccessGateOn(tx, tenantId))) return true;
  return (await hasTenantAccess(tx, tenantId, body.email)) === 'active';
});
if (!allowed) { log.warn({ event: 'signup.not_allowed', attemptedTenantId: tenantId, ip, userAgent }, '...'); }
```
For Google the refusal is the outcome `not_allowed`, not an exception (the web maps it to `?erro=nao-liberado`), and nothing is created.

**Existing user lookup:** `existingIdentityForEmail(email, tenantId)` (signup.ts 141-168): `withAdminTx({ tenantId }, ...)` select from `users` where `lower(email) = lower($1)`; it swallows errors and returns `null` (a diagnostic helper). For redeem a lookup failure must NOT be treated as "no user" (that would attempt a create); write a sibling that throws on DB error, then `authAdmin.getUserById(id)` for `email_confirmed_at`, `invited_at`, `last_sign_in_at`, and read the membership role/status in the same `withAdminTx`.

**Create** (signup.ts 235-243 shape, with the research example):
```typescript
await authAdmin.createUser({ email, email_confirm: true,
  user_metadata: { name, full_name: name }, app_metadata: { google_sub: sub } }); // NO password
```
Error handling: `created.error` -> `isAllowlistRejection` -> `not_allowed`; duplicate (`isDuplicateEmail` or `email_exists`) -> re-read and take the "confirmed" row (concurrency, signup.ts 250-262 reclassification idiom); otherwise `log.error({event:'google.create_user_failed', err})` and `ApiError(500,'INTERNAL')`.

**Squatter delete** (D-1069): `authAdmin.deleteUser(userId)`; pattern for the compensation log is signup.ts 276-289 (`deleted.error?.message`). Guard exactly: unconfirmed AND `invited_at` null AND `last_sign_in_at` null AND membership absent or a plain `member`; otherwise outcome `refused`. Add an integration case that signs up (unconfirmed) then runs the Google path and proves the cascade (research A4) and that the squatter password no longer logs in.

**Mint:** `authAdmin.generateLink({ type: 'magiclink', email })` -> `data.properties.hashed_token`; return `{ outcome: 'ok', tokenHash }`; never log it.

---

### `packages/core/server/auth/require-identity.ts` (D-1068 fix)

**Analog:** `packages/core/server/auth/require-auth.ts`. Current code (require-identity.ts 17-30) verifies against the central project BEFORE resolving the host:
```typescript
const payload = await verifyBearer(c, { apiUrl: env.SUPABASE_URL });
const { host, hostTenant } = await resolveRequestHost(c);
```
Change the order to host first, then `verifyBearer(c, verificationProjectOf(hostTenant))` (require-auth.ts exports `verificationProjectOf` ~65-70 and `resolveRequestHost` ~78-86; the header comment of `requireAuth` documents the fixed order "bearer present -> resolve host -> host status gate -> verify against the host's project"). Use `assertBearerPresent(c)` first so a missing header stays `401 UNAUTHENTICATED` before any DB lookup, and copy the held-host switch from `requireAuth` so a suspended/preparing/unavailable/updating host answers as it does there. Update the comment that says "the identity lane (removed in plan 26)". Add integration cases on a tenant-project host and on project 0 (assumption A9), and one for the latent `joinFromSignup` break noted in Pattern 4.

---

### `packages/core/server/env.ts` (modify)

**Analog:** MUX block (env.ts 60-67, `z.string().min(1).optional()` each) and `assertProductionEnv` (lines 187-245: `Pick<KernelEnv, ...>` union of keys, `missing.push(`${key} (required when ...)`)`).

Add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` (optional), `GOOGLE_OIDC_STUB_URL` (optional). Extend the `Pick` union, then:
- all-or-none: if any of the three is set, all three required (copy the Mux loop shape; MEDIA-03 comment style) and applies in every environment, not only production;
- `GOOGLE_OIDC_STUB_URL` set while `e.NODE_ENV === 'production'` -> `missing.push('GOOGLE_OIDC_STUB_URL (must not be set in production)')` (copy the `PROJECT_PROVIDER === 'fake'` refusal at ~280);
- Google off when `GOOGLE_CLIENT_ID` is unset (Pitfall 9).
Unit test next to the existing `assertProductionEnv` tests (grep `assertProductionEnv` in `packages/core/tests`).

---

### `.env.example`, `scripts/local-env.sh`, `scripts/supabase.sh`

**Analog:** `PLATFORM_HOST=rede-social.localhost` at `.env.example:26` and `scripts/local-env.sh:62`. Add blank `GOOGLE_CLIENT_ID=`, `GOOGLE_CLIENT_SECRET=`, `GOOGLE_REDIRECT_URI=http://localhost:3000/auth/google/callback` placeholders (default: Google off). The e2e flag precedent forbids the stub variable from carrying a value in any `.env.example` (see check-workflows below), so keep `GOOGLE_OIDC_STUB_URL` out of `.env.example`/docs tables and set it only in the local e2e env wiring (e.g. `scripts/local-env.sh` e2e branch or Playwright `webServer.env`). `scripts/supabase.sh` had no `MUX`/`VAPID` mention in grep: touch only if it needs an env passthrough.

---

### `.github/workflows/deploy-api.yml` (modify)

**Analog:** same file. Client id is a literal in `env_vars` (next to `PLATFORM_HOST=...` at lines ~223/297/349, three blocks: migrate job, api, worker; edit the one(s) that run the API service only). The secret goes in `secrets: |-` as `GOOGLE_CLIENT_SECRET=google-client-secret-prod:latest` (shape of `MUX_WEBHOOK_SECRET=mux-webhook-secret-prod:latest`, lines ~319/373). `GOOGLE_REDIRECT_URI=https://rede-social-apogeu-93yz.vercel.app/auth/google/callback` as a literal. ORDER: ship code with Google off, mount the secret only after Igor created `google-client-secret-prod` (a missing secret fails the revision after migrations). `GOOGLE_OIDC_STUB_URL` must not appear here (check-workflows).

---

### `scripts/check-workflows.sh` (modify)

**Analog:** `check_e2e_loopback_flag` (lines ~359-390) and its self-test `flag_case`/`make_root`/`run_guard_flag` (~125-150). Clone the function as `check_google_stub_flag` with `GOOGLE_OIDC_STUB_URL`: error prefix `google-stub:` for any occurrence (comments included) in `deploy-api.yml` and `deploy-hml.yml`, and a value being set in any `.env.example` (`FLAG_ASSIGN`-style regex `NAME["'\`]?[[:space:]]*[=:]`) and in `docs/DEPLOY.md`/`docs/deploy/*` table rows. Add self-test mutations through `flag_case <case> <file> <line>` asserting the output contains `google-stub:`. Update the final `echo "check-workflows: ok (... e2e-flag scan)"` line.

---

### `scripts/guard-identity-removed.sh` (planned, 09.2-26 Task 1) and the 09.2-26 amendment

**Analog for the script:** `scripts/guard-auth-hooks.sh` (header-comment style lines 1-30: Why / what / Usage / Env / Exit codes 0,1,2; `set -euo pipefail`, `cd "$(dirname "$0")/.."`, `WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT`, offenders file, sorted stderr output, never a pass by absence) and `scripts/guard-auth-hooks.test.sh` for the self-test harness. 09.2-26 specifies flags `--scope api|sql|web|all`, `--self-test`, `git grep -nE` of retired identifiers, `package.json` `guard:identity`.

**Amendment the Phase 14 plan must carry (D-1068)** in `09.2-26-PLAN.md`:
- Task 1 guard identifier list (action text, line ~168): REMOVE from the retired set the identity guard/context names (`requireIdentity`, `IdentityContext`), the join routes path `/v1/join` and the join kernel identifiers (`joinState`, `joinTenant`); KEEP retired: picker (`/v1/join/communities`, `communitiesOf`, `communitiesSchema`), choice header (`TENANT_CHOICE_HEADER`, `x-tenant-choice`, `pickGenericMembership`), existing-identity invite (`deliverExistingIdentityInvite`, `invite-existing`), `hasOpenInviteAnywhere`, `identityHasPassword`.
- `files:` front matter (line 8 and 159) and `must_haves` truths (lines 63, 73-88, 146): stop listing `routes/join.ts`, `tenancy/join.ts`, `auth/require-identity.ts` for deletion; the "D-533 (the flows are gone)" truth must no longer say `GET /v1/join/state` answers 404; the isolation-inventory step (action ~"remove the three join entries") keeps `GET /v1/join/state` and `POST /v1/join` entries and removes only `GET /v1/join/communities`; the `auth-middleware.test.ts` 404 assertion drops `/v1/join/state` and keeps `/v1/me/invite`.
- Task 4 (SQL contract) already drops `app.identity_has_password`; Phase 14 needs no such fact (Pitfall 3, Open Question 1 answered), no conflict. Still verify `joinState` does not call it (grep before the plan runs).
- Add a note in 09.2-26's SUMMARY template or top of PLAN pointing to Phase 14 (`D-1068`); the precondition `contract_gate: open` is unchanged.
- The Phase 14 plan's Wave 0/Task 1 for require-identity must be ordered so that, if 09.2-26 runs first, `requireIdentity` is not deleted; the Phase 14 guard test must fail if `routes/join.ts` disappears.

---

### Isolation / admin-lane inventories

**Analog:** `apps/api/tests/isolation-inventory.ts` lines 39-56: every mounted route needs a key `'POST /v1/public/signup/:slug': { case: ... }` or a `{ reason }` entry; unmounted/unlisted routes fail `apps/api/tests/unit/isolation-inventory.test.ts`. Add keys for `POST /v1/public/auth/google/start`, `.../callback`, `.../redeem` with the same style of prose reason ("unauthenticated; writes only into the host's own tenant project; google.test.ts proves the refusals"). Lines 107-112 list the `/v1/join` entries 09.2-26 would remove; leave them (D-1068). If `google-identity.ts` calls `withAdminTx`, also register it per `apps/api/tests/unit/admin-lane-inventory.test.ts` (read its source-scan rule when planning, not read here).

---

### Test fixtures: stub OIDC server and integration/e2e

**Stub server** (new, in `apps/api/tests/fixtures/` or `apps/web/e2e/fixtures/`): `jose` `generateKeyPair('RS256')` + `exportJWK`, `node:http` serving `/authorize` (302 straight back to `redirect_uri` with `code=<scenario>&state=...`), `/token` (signs an ID token from the scenario table: `new`, `existing`, `unconfirmed`, `unverified-email`, `wrong-nonce`, `cancelled`), `/jwks`. Point the API at it with `GOOGLE_OIDC_STUB_URL`.

**Integration analog:** `apps/api/tests/integration/gotrue-signup-disabled.test.ts` (env helper `required(name)` throwing "see scripts/local-env.sh", real fetch against the local stack) and `signup.test.ts` for seeding. Local access hook pitfall (Pitfall 6): a brand-new Google person needs an active `access_grants` row for the stub e-mail or the hook disabled for the e2e stack. Keep `gotrue-signup-disabled.test.ts` green (CR-02: never open GoTrue signup). Remember local integration notes from memory: run pgTAP before integration, DB commands need `--local`.

**e2e analog:** `apps/web/e2e/auth-pages.spec.ts`; use the seeded tenant host `rede-demo.localhost:3000` (generic hosts get no button, D-1055). One real-Google round trip and the iOS installed-app row are UAT, not automated (D-1066, Pitfall 10).

## Shared Patterns

### Open-redirect and handoff target
**Source:** `apps/web/lib/auth-confirm.ts` `sameOriginPath` (lines ~20-38) and `apps/web/lib/continue-path.ts` `safeContinuePath`. **Apply to:** `concluir/route.ts` (post-login destination). The handoff URL to the tenant host is rebuilt ONLY in the API from `resolveTenantHost` (never from request input); `origem` is a two-value enum.

### Cookie policy
**Source:** `apps/web/lib/supabase/cookie-options.ts` (`sessionCookieOptions`). **Apply to:** `google_bind` and any cookie the Google routes write. HttpOnly, Lax, `secure` in production, host-only.

### Error envelope and refusal style
**Source:** `ApiError(status, 'CODE', details?)` in `packages/core/server/http/api-error.ts` with `apiErrorEnvelopeSchema` in route `responses`. **Apply to:** all three API routes. Refusals carry no details and never name another community (D-302, D-04).

### Auth-mail/GoTrue constraints
**Source:** `docs/deploy/auth-mail.md`; `buildAuthConfigBody` (`packages/core/server/projects/auth-config.ts:64-86`) stays UNTOUCHED (`disable_signup: true`, no `external_google_*`); `ALLOW_LIST_ENTRY` (`domains/auth-allow-list.ts:61`) untouched because no GoTrue redirect happens.

### Logging
**Source:** `signup.ts` logger idiom (`input.logger.child({ name: 'signup' })`, `log.warn({ event: 'signup.not_allowed', attemptedTenantId, ip, userAgent }, msg)`). **Apply to:** `google.*` events. Never log code, state, ticket, id_token, hashed_token, e-mail.

### Dynamic rendering
**Source:** `scripts/check-static-routes.sh` (every host-branded or auth route must be dynamic). **Apply to:** the new route handlers (they read `cookies()`/`headers()`, so they stay dynamic) and the modified pages; run `pnpm check:static-routes` after the web build.

## No Analog Found

| File | Role | Data Flow | Reason |
|---|---|---|---|
| ID-token verification against Google's JWKS (inside `google-oidc.ts`) | service | outbound OIDC | No outbound OIDC client exists; only bearer verification of Supabase tokens. Use RESEARCH "Code Examples" plus the `verifyBearer`/`jwks.ts` idiom. |
| Stub OIDC server | test fixture | request-response | No in-process identity-provider stub exists (precedents are `VIDEO_PROVIDER=fake`, `PUSH_TRANSPORT=fake` env-selected fakes, which are provider adapters, not an HTTP server). Use RESEARCH Pattern 5. |

## Metadata

**Analog search scope:** `apps/web/app/auth`, `apps/web/app/(auth)`, `apps/web/lib`, `apps/api/src/routes`, `apps/api/tests`, `packages/core/server/{auth,tenancy,secrets}`, `packages/contracts/src`, `scripts`, `.github/workflows`, 09.2-26-PLAN.md.
**Files scanned:** ~45 read or grepped.
**Pattern extraction date:** 2026-12-21
**Open items for the planner:** (1) `/auth/continuar` is a page, not a route handler (the interstitial lives elsewhere); the POST-with-cookies analog is `auth/confirm/route.ts`. (2) `PLATFORM_MASTER_KEYS` must be present wherever Google is on (seal/open). (3) `googleEnabled` reaches pages through the parsed by-host record; confirm `HostTenantFacts`/`getHostBrand` expose it before UI plans. (4) Deploy order: web (strict schema) before API; secret created before the workflow mount.
