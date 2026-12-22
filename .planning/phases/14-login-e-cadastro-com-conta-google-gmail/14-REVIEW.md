---
phase: 14-login-e-cadastro-com-conta-google-gmail
reviewed: 2026-12-22T00:00:00Z
depth: standard
files_reviewed: 68
files_reviewed_list:
  - .env.example
  - .github/workflows/deploy-api.yml
  - apps/api/package.json
  - apps/api/src/app.ts
  - apps/api/src/routes/google.ts
  - apps/api/src/routes/public.ts
  - apps/api/tests/admin-lane-inventory/tenancy.ts
  - apps/api/tests/fixtures/google-oidc-stub-server.ts
  - apps/api/tests/fixtures/google-oidc-stub.ts
  - apps/api/tests/integration/google-identity.test.ts
  - apps/api/tests/integration/google.test.ts
  - apps/api/tests/integration/hosts.test.ts
  - apps/api/tests/integration/join.test.ts
  - apps/api/tests/isolation-inventory.ts
  - apps/api/tests/unit/google-oidc-stub.test.ts
  - apps/api/tests/unit/identity-lane-kept.test.ts
  - apps/api/vitest.config.ts
  - apps/web/app/(auth)/GoogleButton.test.tsx
  - apps/web/app/(auth)/GoogleButton.tsx
  - apps/web/app/(auth)/GoogleMark.tsx
  - apps/web/app/(auth)/cadastro/[slug]/page.google.test.tsx
  - apps/web/app/(auth)/cadastro/[slug]/page.tsx
  - apps/web/app/(auth)/entrar/page.google.test.tsx
  - apps/web/app/(auth)/entrar/page.tsx
  - apps/web/app/(auth)/google-start-href.test.ts
  - apps/web/app/(auth)/google-start-href.ts
  - apps/web/app/(auth)/participar/page.google.test.tsx
  - apps/web/app/(auth)/participar/page.tsx
  - apps/web/app/auth/google/callback/route.test.ts
  - apps/web/app/auth/google/callback/route.ts
  - apps/web/app/auth/google/chain.test.ts
  - apps/web/app/auth/google/concluir/route.test.ts
  - apps/web/app/auth/google/concluir/route.ts
  - apps/web/app/auth/google/route.test.ts
  - apps/web/app/auth/google/route.ts
  - apps/web/e2e/admin.ts
  - apps/web/e2e/affected-map.json
  - apps/web/e2e/google-env.ts
  - apps/web/e2e/google.spec.ts
  - apps/web/i18n/google-messages.test.ts
  - apps/web/lib/google-bind.test.ts
  - apps/web/lib/google-bind.ts
  - apps/web/lib/google-surfaces-kept.test.ts
  - apps/web/lib/route-handlers.inventory.ts
  - apps/web/messages/pt-BR/google.json
  - apps/web/playwright.config.ts
  - apps/web/proxy.test.ts
  - apps/web/scripts/google-e2e-env.test.ts
  - docs/DEPLOY.md
  - docs/deploy/google-login.md
  - packages/contracts/package.json
  - packages/contracts/src/google.ts
  - packages/contracts/src/hosts.ts
  - packages/contracts/tests/google.test.ts
  - packages/contracts/tests/hosts.test.ts
  - packages/contracts/tests/join-lane-kept.test.ts
  - packages/core/server/auth/google-config.ts
  - packages/core/server/auth/google-oidc.ts
  - packages/core/server/auth/google-ticket.ts
  - packages/core/server/auth/require-identity.ts
  - packages/core/server/env.ts
  - packages/core/server/tenancy/google-identity.ts
  - packages/core/tests/google-env.test.ts
  - packages/core/tests/google-oidc.test.ts
  - packages/core/tests/google-ticket.test.ts
  - packages/core/tests/require-identity.test.ts
  - packages/ui/src/styles/tokens.css
  - packages/ui/tests/tokens.test.ts
  - scripts/check-release-env.sh
  - scripts/check-workflows.sh
  - scripts/local-env.sh
findings:
  critical: 0
  warning: 5
  info: 5
  total: 10
status: issues_found
---

# Phase 14: Code Review Report

**Reviewed:** 2026-12-22
**Depth:** standard (source files read in full; the cross-file chain start, callback, redeem, concluir traced end to end; test files and fixtures skimmed for reliability only)
**Files Reviewed:** 68
**Status:** issues_found

## Summary

The authentication chain is built carefully and I could not prove a blocker in it. What I traced and found sound:

- **Open redirect.** The callback address is built by the API from the state's re-resolved verified host. The web follows it only when the scheme is http(s), there is no userinfo, the path is one of three fixed paths, and the host classifies as a tenant. Failure paths use the validated `origem` enum.
- **State, nonce, PKCE.** The state is AES-GCM sealed under its own AAD. The PKCE verifier never leaves the server, because it rides inside the sealed state. The nonce is checked against the ID token. The signature is RS256 only, with `iss`, `aud` and `exp` enforced. `email_verified` must be the boolean `true`.
- **Login CSRF.** The ticket is bound to the SHA-256 of a host-only HttpOnly `google_bind` cookie, with a constant-time compare. The ticket also carries the host and tenant, and both are re-checked at redeem.
- **Spending the bind cookie.** Every exit of `concluir` that is reached spends the cookie.
- **Unconfirmed squatter.** The gate runs before the delete. The `invited` and `signed_in` guards are correct, and they work off the Auth user, not the mirror row.
- **Tokens in URLs and logs.** The token hash never reaches a URL, cookie or log. Logs carry reason codes only.
- **Stub guard.** The stand-in is refused in production at boot and at runtime, and the repository guard keeps it out of deploy files.
- **Secrets.** No Google client secret is committed. The only `GOCSPX-` literal is an 18-character dummy in a unit test.

The remaining findings are defense-in-depth gaps and robustness issues. The most important are WR-01 (the e-mail alone links to existing and staff accounts, while the stored `sub` is never used) and WR-02 (an unauthenticated amplifier toward Google's token endpoint).

## Warnings

### WR-01: An existing confirmed account (staff included) is entered on e-mail match alone; the stored `google_sub` is never compared

**File:** `packages/core/server/tenancy/google-identity.ts:166-168, 225-235, 270-275`
**Issue:** On a CONFIRMED account the table mints a session for the e-mail without looking at the account's `app_metadata.google_sub`.

- `sub` is written only when an account is created.
- It is never compared afterwards, so the header's "durable record of this account came from Google" is dead data.
- A Google account that re-acquires an e-mail address (a lapsed or re-registered Workspace domain, a recycled corporate mailbox) has a different `sub`. It still gets a session for the previous owner's account. That account may be an `admin_tenant` or `support_tenant` one.
- The same goes for an account that was first created through Google and is later reached by a different `sub` with the same e-mail.

D-1059 accepts the e-mail match, but not checking a `sub` that is already stored is a gap, and the match is the weakest for privileged roles.

**Fix:**
```ts
// classifyAccount: carry the stored link
const linked = (user.app_metadata as { google_sub?: unknown } | undefined)?.google_sub;
if (typeof linked === 'string' && linked !== sub) return { kind: 'refused', userId };

// optionally, for staff roles (known.memberships.some(m => m.role !== 'member' && m.tenantId === tenantId)):
// require linked === sub, and write app_metadata.google_sub only from a path that has proven control
// (for example after a password or recovery login), never from this one.
```
Pass `sub` into `classifyAccount`. Log `google.refused` with `reason: 'sub_mismatch'`.

### WR-02: An unauthenticated caller can make the API hit Google's token endpoint with the client secret, with no throttle

**File:** `apps/api/src/routes/google.ts:154-193` (and `:108-130`)
**Issue:** Any internet caller can get a valid sealed state for free from `POST /start`, which needs only a verified host and a 43-character `bindHash`. They can then replay `POST /callback` with that state and an arbitrary `code`, as often as they like. Each call makes the API `POST` the client secret and a garbage code to `oauth2.googleapis.com/token`, 10 s timeout.

- The "cheap, stateless" justification in the header (A5, T-14-12) does not hold for `/callback`, because it performs an outbound call that is billed against one client for the whole platform.
- Repeated `invalid_grant` from one `client_id` is the pattern Google throttles or flags.
- That would turn a trivial flood into "login with Google is down for every tenant".
- The state is reusable until its 10-minute expiry, so one state serves thousands of attempts.

**Fix:** Add a small per-IP (and per-state-hash) limiter in front of the `/callback` exchange only (in-memory token bucket is enough for one Cloud Run service). Alternatively make the state single-use inside the process with a bounded TTL set of its `exp`+nonce, and refuse a `/callback` that repeats a nonce already exchanged. Either one removes the amplification without touching the happy path.

### WR-03: The squatter is deleted unconditionally after a stale classification (confirmed-in-between data loss)

**File:** `packages/core/server/tenancy/google-identity.ts:137-184, 245-268`
**Issue:** The verdict `squatter` (unconfirmed, never signed in) is read in `classifyAccount`. Then the access gate runs (a database transaction), and only then `deleteUser` is called. `deleteUser` is a hard delete that cascades `memberships`, `consent_records`, `member_profiles` and `public.users`.

- If the legitimate owner clicks the confirmation e-mail between the classification and the delete, a CONFIRMED account with a membership is destroyed.
- The window is small but real. The common case is the owner opening Google sign-in and the mail link at about the same time.

**Fix:** Re-read the Auth user immediately before the delete and drop to the `confirmed` branch if anything changed.
```ts
const fresh = await authAdmin.getUserById(verdict.userId);
if (fresh.error || !fresh.data.user) return { outcome: 'refused' };
if (fresh.data.user.email_confirmed_at) return sameAccount({ kind: 'confirmed', userId: verdict.userId, email: fresh.data.user.email ?? email });
if (fresh.data.user.last_sign_in_at || fresh.data.user.invited_at) return { outcome: 'refused' };
const deleted = await authAdmin.deleteUser(verdict.userId);
```

### WR-04: Ticket schema counts UTF-16 units while the name is capped in code points; a long emoji name makes every redeem fail silently

**File:** `packages/core/server/auth/google-ticket.ts:74`, `packages/contracts/src/google.ts:92-97`
**Issue:** `normalizeGoogleName` cuts at `GOOGLE_NAME_MAX` (120) CODE POINTS. The ticket schema validates `name: z.string().max(GOOGLE_NAME_MAX)`, and Zod counts UTF-16 code units.

- A Google display name with more than 60 characters outside the BMP (emoji, some CJK extensions) passes the cut at the callback.
- It then fails `openGoogleTicket` with reason `shape`, and the person gets the generic "could not sign in" forever.
- The failing branch in `/redeem` returns `refused` without logging anything (see IN-01), so nothing explains it.

**Fix:** Validate the ticket name with the same rule (a `.refine((s) => Array.from(s).length <= GOOGLE_NAME_MAX)`), or drop the redundant `max` since `normalizeGoogleName` is the single cleaner. Add a test with a 120-emoji name.

### WR-05: `concluir` can leave a valid ticket and bind cookie behind on an exception, and returns a 500 page where its own contract promises the failure line

**File:** `apps/web/app/auth/google/concluir/route.ts:98-107`
**Issue:** `createClient()` and `verifyOtp` run outside any `try`. The header says everything else ends on `/<origem>?erro=google` and the bind cookie is spent on every outcome. A throw from either call (cookie store failure, an unexpected client error) bypasses `leave()`.

- The route answers a framework 500.
- The `google_bind` cookie stays for up to 10 minutes.
- The ticket stays valid for its 90 seconds, so a reload can re-redeem it.

**Fix:**
```ts
let error: unknown = null;
try {
  const supabase = await createClient();
  ({ error } = await supabase.auth.verifyOtp({ type: 'magiclink', token_hash: answer.tokenHash }));
} catch {
  return leave(`/${page}?erro=google`);
}
```

## Info

### IN-01: `/redeem` refusals are not logged at all; `/callback` logs a reason, `/redeem` does not

**File:** `apps/api/src/routes/google.ts:246-259`
**Issue:** The no-host, unreadable-ticket, host-mismatch, bind-mismatch and tenant-mismatch branches all return `refused` with no log line.

- Together with WR-04 this makes a real production failure undiagnosable.
- A sealed-key rotation that makes every ticket unreadable would look the same way.

**Fix:** Log `{ event: 'google.redeem_refused', reason }` with fixed reason codes (`host_missing`, `ticket_<reason>`, `host_mismatch`, `bind_mismatch`, `tenant_mismatch`). Never log the ticket, bind or host value from the request.

### IN-02: The ticket is not single-use on the API; the docs and comments call it "one-time"

**File:** `packages/core/server/auth/google-ticket.ts:25-29`, `apps/api/src/routes/google.ts:51-52`
**Issue:** A sealed stateless ticket can be redeemed any number of times inside its 90 seconds by whoever also holds the bind secret. Each redeem mints a fresh GoTrue token hash.

- Practical risk is low: the bind is a spent HttpOnly cookie.
- The "one-time" wording overstates the guarantee, and the comment in the module admits "one-time-looking".

**Fix:** Either say "short-lived and browser-bound" in the comments and docs, or keep a bounded in-memory set of redeemed ticket nonces until `exp`.

### IN-03: A flaky by-host lookup in the web callback throws away a valid sign-in and drops the tenant context

**File:** `apps/web/app/auth/google/callback/route.ts:42-72`
**Issue:** `followable` calls `resolveHostTenant` (2 s timeout, falls back to `generic` on a transient failure). On a blip the callback discards the API's valid redirect, with the Google code already spent.

- The person lands on `/entrar?erro=google` of the platform host, which has no tenant branding and no Google button.
- They also lose the origin page.

**Fix:** The API already re-resolved the host, so a cheaper check is enough: compare the redirect's host to the by-host `lastGood` cache, or retry the lookup once. At least log a `google.callback_unfollowable` line (no URL) so the situation is visible.

### IN-04: Web redeem failures always send the person to `/entrar`, even when they came from `/cadastro`

**File:** `apps/web/app/auth/google/concluir/route.ts:89-93`
**Issue:** When the API answers non-2xx (for example the `INTERNAL` 500 from a GoTrue failure) or off-contract, `leave('/entrar?erro=google')` is used, because the origin page is only known from a successful answer. A person who started on sign-up lands on sign-in.

**Fix:** Cosmetic. If it matters, carry `origem` in a second short-lived cookie set at start, or accept it as is and note it in the header.

### IN-05: Release and docs hygiene

- **Hard-coded duplicates.** `.github/workflows/deploy-api.yml:316-319` hard-codes `GOOGLE_CLIENT_ID` and a `GOOGLE_REDIRECT_URI` host literal. The host duplicates the `PLATFORM_HOST` literal in the same file. They can drift: a changed `PLATFORM_HOST` produces a `redirect_uri_mismatch` that only shows at the first real tap. Build the URI from one variable, or add a check in `scripts/check-workflows.sh` that the two hosts agree.
- **Permanent `--with-google` preflight.** `--with-google` is now unconditional in the production workflow. A missing or disabled `google-client-secret-prod` blocks every release, hotfixes and the rollback redeploy included. Consider making it conditional on a repository variable.
- **Localhost redirect on the production OAuth client.** `docs/deploy/google-login.md` step 6 registers `http://localhost:3000/auth/google/callback` on the production OAuth client. This widens the redirect allow-list of the production client. Prefer a separate development client.
- **Secret-scanner literal.** `packages/core/tests/google-oidc.test.ts:23` uses a `GOCSPX-` prefixed 18-character dummy. It does not match Google's 28-character pattern, but it can still trip generic scanners. Use `test-client-secret` instead.

---

_Reviewed: 2026-12-22_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
