# Phase 14: Login e cadastro com conta Google (Gmail) - Research

**Researched:** 2026-12-21
**Domain:** Google sign-in (OIDC) on a multi-tenant, one-Supabase-project-per-tenant platform (Next.js BFF + Hono API + GoTrue)
**Confidence:** HIGH on the repo facts and the GoTrue behaviour (read in code and proved on the local stack); MEDIUM on Google console and iOS PWA behaviour (docs read, nothing run against real Google)

> **D-1064 VERDICT (read this first): A WAY EXISTS. No manual step per new tenant in Google's console.**
> Google's console needs only **one return address, on the platform's web host** (`https://<PLATFORM_HOST>/auth/google/callback`), plus one for local development. The Supabase-native route (`signInWithOAuth`) cannot do this: every project has its own fixed `https://<ref>.supabase.co/auth/v1/callback`, the Management API has no `external_google_redirect_uri` key, and Google compares redirect URIs character for character with no wildcards. So native Google would cost **one manual console entry per tenant project** (and a PATCH per project). The way out is to **run the Google round trip ourselves** (our API holds the client id and secret, verifies Google's ID token with `jose`) and **mint the tenant session through GoTrue's admin API** (`createUser` + `generateLink` + `verifyOtp`), which already works with signup disabled. **Igor's total manual work is one-time and platform-wide** (see "Igor's one-time steps"). **The orchestrator does NOT have to stop before planning on D-1064**, but this verdict **replaces the mechanism of D-1063** and changes three other defaults (see "Decisions this research asks to amend"), so Igor should be told in one plain paragraph before `/gsd-plan-phase`.
>
> **Two things the orchestrator must raise with Igor, because they touch approved text:** (1) D-1063 (keys pushed to every project) disappears: nothing is pushed to any tenant project; (2) the approved UI-SPEC "já tem conta" Google variant (UI-D-1072..1075) cannot be driven by a trustworthy "this account has no password" fact (proved below), so the research recommends one combined state instead.

## User Constraints (from CONTEXT.md)

### Locked Decisions

(Copied verbatim from `14-CONTEXT.md` `## Implementation Decisions`. The CONTEXT itself says D-1054..D-1066 are Claude's defaults, reopenable before planning; D-1053 is the owner's own words.)

**What the person sees**
- **D-1053:** **Two buttons and nothing more.** "Criar conta com Google" on `/cadastro` and "Entrar com Google" on `/entrar`, beside the existing form, which stays as it is. This is the owner's own request. Any Google account works, not only `@gmail.com`, so the copy says "Google", never "Gmail", and the button follows Google's own button guidelines (logo, wording, colours) inside the tenant's brand. — **Reversibility:** reversible — two buttons and their copy.
- **D-1054:** **Both buttons start the same sign-in.** The only differences are the label and the page a failure returns to. A person with no account who taps "Entrar com Google" is not refused, they continue as a new person (D-1056), which matches D-305 (a correct password without a membership leads to "Participar").
- **D-1055:** **The button shows only on tenant hosts**, never on the platform host. The platform host serves `super_admin` only (D-21) and stays e-mail and password. Generic hosts (Preview, localhost) show it when their project has Google on. — **Reversibility:** reversible — one condition in the page.

**A new person**
- **D-1056:** **A Google identity without a membership on the host's tenant lands on the existing "Participar" screen.** It shows the name filled from Google, both consent boxes (rules and platform terms) and one confirm, and the membership is created by `POST /v1/join`. No new consent screen is built. The `/cadastro` page does not need its boxes ticked before the Google button works; the person is asked once, on "Participar". — **Reversibility:** reversible — a later phase can carry the ticks through the Google round trip and skip "Participar".
- **D-1057:** **Google proves the e-mail.** A Google account is created confirmed: no "Verifique seu e-mail" step, and the admin's "e-mail não confirmado" badge never shows for it.
- **D-1058:** **A membership is created only by the API after the consents and the access gate pass.** A Google sign-in alone never creates a member, not by a trigger, not by GoTrue, not by the callback. Whatever mechanism the research picks, a person who skipped the consents or the gate ends with no membership. — **Reversibility:** one-way — this is the existing invariant (signup.ts and join.ts are the only writers); relaxing it would need a migration and a rewrite of the gate.

**A person who already has an account**
- **D-1059:** **Same e-mail as a password account in the same tenant project becomes one account.** The person who made an account with e-mail and password and later taps Google with the same address gets the same member, not a second one (Supabase links by verified e-mail). The research must first prove that an unconfirmed password account cannot be used to take over the address (password signups are created unconfirmed today); if it can, the unconfirmed account's password is cleared before the link. — **Reversibility:** costly — a linked identity cannot be silently undone, support would have to delete the identity by hand.
- **D-1060:** **A Google-only account has no password and must not be trapped.** The "Você já tem uma conta, digite sua senha" step (D-301) and `app.identity_has_password` must handle an account that has no password: the person is told to use "Entrar com Google" or to set a password through "Esqueci minha senha". The answer still never names another community (D-302). Exact copy belongs to the UI contract.
- **D-1061:** **A Google failure returns to the page the person came from.** Cancelling on Google's screen, a Google error or an expired round trip returns to `/entrar` or `/cadastro` with one pt-BR notice ("Não foi possível entrar com o Google. Tente de novo ou use seu e-mail e senha."), never the provider's own error text.

**Who turns Google on**
- **D-1062:** **One Google app for the whole platform, created once by Igor.** It is an external step in Google Cloud that Claude cannot do, and the phase's release notes list it. The client id and secret live **once per environment** (Secret Manager in production, the local env file for development), never per tenant and not in the panel in this phase. Google's consent screen shows the platform's name, not the tenant's. — **Reversibility:** costly — tenants that later want their own Google app need the per-tenant keys of the Deferred list.
- **D-1063:** **Every tenant project gets Google switched on by the push that already configures it.** Provisioning's `PATCH config/auth` (Phase 09.2 and 09.4, `buildAuthConfigBody`) carries the Google keys, and the tenants that already exist get them through a reconcile run like the allow-list reconcile. A customer-owned project uses its own sealed token (the D-569 permission list already includes Project Settings read-write). There is **no per-tenant switch**: the button shows wherever the project has Google on. — **Reversibility:** reversible — a switch can be added later without a migration of what is stored.
- **D-1064:** **The goal is no manual step per new tenant in Google's console.** Each Supabase project has its own return address that Google must know, so N tenants could mean N manual entries. The research must find a way that does not need one (candidates, and the planner picks after the research, are a single return address on the platform domain with a one-time handoff to the tenant's host; the identity-token flow, which uses no Supabase redirect; a custom auth domain). If none exists, **stop and tell Igor the manual cost before planning**. — **Reversibility:** one-way — the return address is registered in Google and the redirect shape is a published contract once tenants use it.

**Database**
- **D-1065:** **Migrations are only what the research proves necessary, all expand-only.** Known candidates, each with a pgTAP case where a function or policy changes. The `on_auth_user_created` mirror reads `raw_user_meta_data->>'name'` and Google sends `name` and `full_name`, so the mirror falls back to them. `app.identity_has_password` and the join state cope with an account that has no password (D-1060). The e-mail-unconfirmed helper treats a Google identity as confirmed (D-1057). No new table and no provider column are planned, because Supabase's own `auth.identities` already records the provider; one is added only if research shows a read the API needs. — **Reversibility:** reversible — expand-only, nothing rewritten.

**Test posture**
- **D-1066:** **Google cannot be driven by Playwright or CI.** The e2e suite stubs the provider's return (a test identity token or a stubbed callback) and proves the web, API and database sides; the one real Google round trip is a UAT row Igor runs on a real tenant host with a real Google account. Local development needs a real Google app pointed at the local stack to try it by hand.

**Carried forward (locked before this discussion, do not re-open)**
- **D-23 [informational] (Phase 1):** the membership is the authority and the host can only deny (`TENANT_HOST_MISMATCH`). A Google session without a membership on the host gets no tenant data.
- **D-03 [informational] (Phase 1):** sign-up needs the tenant's rules and the platform terms as two separate consents, recorded per tenant.
- **D-04 [informational] (Phase 1):** answers never reveal an account in another community.
- **D-302 [informational] (08.1):** the sign-up may say the e-mail has an account on the platform, never in which community.
- **D-533 [informational] (09.2):** one account per tenant, each tenant's accounts live in its own Supabase project. Google links inside one project only.
- **D-495 [informational] (09.1):** the access gate lives in the API. A Google person without access sees the same "Seu acesso ainda não foi liberado" notice and "Assinar" button as an e-mail sign-up, and a payment cut or an admin block behaves as today.
- **D-10 [informational] (Phase 1):** a session lives in HttpOnly cookies set by the web server, never in `localStorage`.
- **D-21 [informational] (Phase 1):** the platform host serves `super_admin` only.

### Claude's Discretion
- Where the button sits (below the form after an "ou" divider, as the existing "Criar nova conta" button sits, or above it) and its exact pt-BR copy, in the UI contract.
- How the sign-in is started and returned (route handler, `state`, PKCE cookie) and which of the D-1064 candidates is used.
- How `/cadastro` and `/entrar` tell apart a Google error from a bad password.
- The name of the migrations, the notice code, and the e2e stub for Google (D-1066).

### Deferred Ideas (OUT OF SCOPE)
- The native app (Phase 13). Google refuses OAuth inside an embedded WebView; Phase 13 decides to hide the button in the shell or use the system browser.
- A per-tenant on/off switch for the Google button, and a Google app of the tenant's own (its own client id and secret, sealed like the project credentials, D-539).
- "Vincular conta Google" in Perfil, unlinking it, adding a password to a Google-only account from Perfil.
- The Google photo as the avatar and the Google name as the display name beyond the prefill of D-1056.
- Carrying the two consent ticks through the Google round trip so `/cadastro` skips "Participar".
- Other providers (Apple, Facebook, Microsoft) and Google One Tap.
- A "Google" field in the platform panel for the client id and secret, instead of once per environment (D-1062).

## Project Constraints (from CLAUDE.md)

Extracted from `/Users/igorvboas/Library/Developer/TRIA/rede_social/.claude/CLAUDE.md` and `apps/web/AGENTS.md`; the planner treats them as locked:
- Next.js 16 App Router; `proxy.ts` (never `middleware.ts`); async `params`/`cookies()`/`headers()`. `apps/web/AGENTS.md` says this is **not the Next.js the model knows**: read the relevant guide in `apps/web/node_modules/next/dist/docs/` (route handlers: `01-app/03-api-reference/03-file-conventions/route.md`) before writing a route handler.
- Backend API is Node/TypeScript on Cloud Run (Hono); **all business logic goes through the API**. The two sanctioned frontend-to-Supabase paths are Supabase Auth login/refresh/recovery via `@supabase/ssr` in the Next server, and read-only Realtime. Phase 14 uses the first one (`verifyOtp` in a route handler) and adds nothing to the browser.
- Sessions in HttpOnly cookies set by the Next server; tokens never in `localStorage` (D-10). No browser Supabase client.
- Zod 4 shared contracts in `packages/contracts`; env validated in `packages/core/server/env.ts` (`@t3-oss/env-core`); pino logs, **never a code, ticket, token or e-mail in a log line**.
- Multi-tenant, `tenant_id` + RLS everywhere; **expand-only migrations**, every function/policy change has a pgTAP case; every new API route has an `isolation-inventory.ts` entry and every new web route handler a `route-handlers.inventory.ts` entry (both enforced by unit tests).
- pt-BR UI, strings in the catalogs (`apps/web/messages/pt-BR/`), never inlined.
- Commits carry **no Co-Authored-By / tool trailer** (memory: public repo, identity igor.vboas noreply) even though the harness reminder says otherwise; the project rule wins.
- GSD: file edits go through a GSD command; Igor wants UI-first plain pt-BR answers and nothing to edit per tenant.

<phase_requirements>
## Phase Requirements

ROADMAP maps no ids (`**Requirements**: TBD`). Proposed new ids, prefix `GOOG` (checked: `grep -c "GOOG-" .planning/REQUIREMENTS.md` = 0). The planner claims them in `REQUIREMENTS.md` and the plans' frontmatter.

| ID | Description | Research Support |
|----|-------------|------------------|
| GOOG-01 | "Entrar com Google" on `/entrar` and "Criar conta com Google" on `/cadastro` render only on a tenant host that is not held out and only when Google is configured; absent otherwise, never disabled (D-1053, D-1055) | `googleEnabled` on the by-host answer (additive), UI-SPEC UI-D-1060 |
| GOOG-02 | The start is a plain GET link; the API seals `state` (host, origem, PKCE verifier, nonce, browser binding, expiry) so nothing secret reaches the browser or Google in the clear | Architecture Pattern 1, 2 |
| GOOG-03 | ONE return address on the platform web host; the person is handed to the tenant host with a short-lived ticket bound to a cookie the start wrote on that host | Pattern 2 (the D-1064 mechanism) |
| GOOG-04 | The API verifies Google's ID token (signature via Google's JWKS, `iss`, `aud`, `exp`, `nonce`, `email_verified === true`) before anything is created or minted | Code Examples |
| GOOG-05 | A new Google person is created confirmed, with no password, through the admin API, with GoTrue signup left OFF; no membership, no consent row is written (D-1057, D-1058) | Pattern 3, probe E1 |
| GOOG-06 | A confirmed password account with the same e-mail is the same account, same member (D-1059) | Pattern 3 |
| GOOG-07 | An UNCONFIRMED password account with the same e-mail is deleted and recreated, so the squatter's password and membership die; an unconfirmed invited account is refused | Pitfall 1, probe A/B |
| GOOG-08 | A newcomer with no access (gate on) creates nothing and sees the existing no-access notice; an existing member is judged by the existing gate (D-495) | Pattern 3 step 2 |
| GOOG-09 | Any Google failure returns to the starting page with `?erro=google`, never the provider's text; a provider error never reaches the user (D-1061) | Pattern 2 |
| GOOG-10 | `/v1/join/state` and `POST /v1/join` accept a session of the HOST's own project, so a Google person on a tenant-project host can reach and use "Participar" (D-1056); the name is prefilled | Pitfall 2, Architecture (requireIdentity fix) |
| GOOG-11 | A person whose e-mail already exists is never trapped: the "já tem conta" state offers the Google button beside the password (D-1060) | Open Question 1 |
| GOOG-12 | The session cookies are HttpOnly, no token touches `localStorage` or a URL except the 90-second ticket; ticket and state are AES-GCM sealed with the platform keyring (D-10) | Security Domain |
| GOOG-13 | E-mail and password sign-up, sign-in, recovery and confirmation behave exactly as before (regression suites stay green) | Validation Architecture |
| GOOG-14 | `TENANT_HOST_MISMATCH` still refuses a session whose membership is not the host's tenant; new routes are in the isolation and route-handler inventories with a cross-tenant case (TENANT-05) | Validation Architecture |
| GOOG-15 | The whole chain runs in CI against a stub OIDC provider (no real Google), refused outside non-production (D-1066) | Validation Architecture, Pattern 5 |
| GOOG-16 | Configuration: `GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI` as an all-or-none set, secret in Secret Manager, workflows, `.env.example`, local script, boot refusal of a half set | Standard Stack, Environment |
| GOOG-17 | The real Google round trip on a real tenant host, and the iOS home-screen app, are recorded UAT rows run by Igor | Validation Architecture (manual) |
</phase_requirements>

## Summary

Phase 14 is small on screen and delicate underneath. The decisive findings, all proved this session:

1. **The native Supabase Google provider is the wrong tool here.** It needs a manual Google-console entry per tenant project (fixed per-project callback, no override key in the Management API), a `PATCH` per project, an allow-list extension, and it still refuses brand-new people because `disable_signup=true` makes GoTrue answer `signup_disabled` ("Signups not allowed for this instance") in the very branch that creates an account from an external identity. Opening signup would let anyone mint accounts that skip consents and the gate (the CR-02 reason `enable_signup=false` exists).
2. **The route that works is a thin OIDC client in our own API plus GoTrue's admin API.** The tenant host starts the sign-in; Google returns to ONE address on the platform web host; the API exchanges the code, verifies the ID token and produces a 90-second sealed ticket; the browser is sent back to the tenant host, which redeems the ticket (checking a cookie only that browser holds) and gets a one-time token from `admin.generateLink({type:'magiclink'})`, exchanged with `verifyOtp` exactly like `/auth/confirm` already does. Probe on the local GoTrue v2.197.0: `createUser` with `email_confirm:true` and no password works with signup disabled, `email_confirmed_at` is set, the `public.users` mirror takes `user_metadata.name`, `generateLink` + `verify` returns a session.
3. **The pre-hijack the CONTEXT asked about is real and is exactly the thing our own minting would create.** Proved: minting a magic link for an UNCONFIRMED password account confirms it and leaves the squatter's password valid ("ATTACKER password login after victim's magiclink -> SESSION ISSUED (takeover)"). GoTrue's native linking prevents it by nulling the password of an unconfirmed account (`RemoveUnconfirmedIdentities`), but it does not touch our membership and consent rows, which the squatter's signup already created (`signup.ts` inserts the membership at signup, "inert because an unconfirmed identity has no session"). The exact mitigation is **delete the unconfirmed account (the foreign keys cascade) and create a fresh confirmed one**, and refuse (not delete) an unconfirmed account that was invited.
4. **"Participar" is not reachable today for a tenant-project session.** `requireIdentity` verifies every bearer against the central project (`packages/core/server/auth/require-identity.ts:18-19`). One-line-class fix: verify against the host's project. Plan 09.2-26 (not executed, `contract_gate: closed`) would delete that whole lane, so it must be amended.
5. **No database migration is proven necessary.** The mirror takes the name we put in `user_metadata.name`; a Google account is created confirmed so `app.membership_email_unconfirmed` already reads false; account lookup by e-mail needs only the existing mirror plus `admin.getUserById`. Only the "this account has no password" fact is unobtainable, because GoTrue stores a random 60-character hash for a password-less admin-created user (`app.identity_has_password` returns `t` for it), so the research recommends not needing it.

**Primary recommendation:** Build the Google round trip as an API-owned OIDC code flow (PKCE + nonce, sealed state) with ONE return address on the platform web host, hand the person to the tenant host with a 90-second cookie-bound ticket, create or find the user with the tenant project's admin API (delete-and-recreate an unconfirmed password squatter, refuse an unconfirmed invitee), mint the session with `generateLink(magiclink)` + `verifyOtp`, and leave GoTrue signup, every tenant project's configuration and the redirect allow-list untouched. Fix `requireIdentity` to verify against the host's project so "Participar" works. Add no package and no migration unless planning finds a new need.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Google button, failure line, "já tem conta" state, Participar prefill | Frontend Server (SSR, `(auth)` pages) | Browser (button spinner state only) | Pages read host facts server-side; button is an `<a>`, no JS needed to navigate |
| Start of sign-in, binding cookie, 303 to Google | Frontend Server (route handler on the TENANT host) | API (builds the authorize URL and sealed state) | Cookie must live on the tenant host; secrets (client id, verifier) stay in the API |
| Return address | Frontend Server (route handler on the PLATFORM host) | API (all token work) | Only a web route can be a browser-facing redirect target; it holds no secret and passes `code` + `state` through |
| Code exchange, ID-token verification, state/ticket sealing | API / Backend | — | Client secret is a Secret Manager value that must never reach Vercel (CLAUDE.md: only publishable keys in Vercel) |
| Find/create/delete the Auth user, mint the one-time token | API / Backend (admin API of the host's project) | Database (mirror trigger fills `public.users`) | Same place and same project-pairing rule as `signup.ts` (D-539) |
| Session cookies | Frontend Server (`verifyOtp` in a route handler) | — | `@supabase/ssr` writes the HttpOnly cookies; identical to `/auth/confirm` |
| Membership + consents | API (`POST /v1/join`) | Database | Existing invariant D-1058; unchanged |
| Access gate | API | — | D-495; unchanged |
| "Google configured" fact | API (by-host answer) | Frontend Server | One source of truth, no per-tenant switch |

## Standard Stack

### Core (all already in the repo; Phase 14 adds NO package)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `jose` | 6.2.12 (pinned in `apps/api/package.json:54`, `packages/core/package.json:35`) | Verify Google's ID token against Google's JWKS (`createRemoteJWKSet`, `jwtVerify`) | Already the repo's JWT verifier (`require-auth.ts`); no new dependency |
| `@supabase/supabase-js` | 2.116.0 | `auth.admin.createUser`, `getUserById`, `deleteUser`, `generateLink` on the host's project (`supabaseAdminFor`) | Same calls `signup.ts` and `invites.ts` already make |
| `@supabase/ssr` | 0.12.7 | `verifyOtp` in the tenant-host route handler, writes HttpOnly cookies | Same as `app/auth/confirm/route.ts` |
| `node:crypto` (via `packages/core/server/secrets/sealed.ts`) | built in | AES-256-GCM `seal(plain, aad)` / `open(sealed, aad)` for state and ticket | Already custody for project credentials; keyring rotates |
| Hono + `@hono/zod-openapi`, Zod 4 | 4.13.7 / existing | Three public routes, contracts | Existing pattern (`routes/public.ts`) |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| API-owned OIDC code flow + admin-minted session (**recommended**) | Supabase-native `signInWithOAuth` | **N manual Google-console entries** (one `https://<ref>.supabase.co/auth/v1/callback` per project, no wildcard, no API to add them), a `PATCH config/auth` + reconcile per project (D-1063), allow-list writer change, **and** new people refused by `signup_disabled` unless signup is opened. Rejected: violates D-1064 and D-1058 |
| same | `signInWithIdToken` behind a platform-host broker | Needs `external_google_*` per project, still refused for a new person while signup is off, so we would pre-create the user with the admin API anyway; GoTrue then only mints the session, which `generateLink` does with less config. Viable fallback if Igor wants an `auth.identities` row for Google (we create none, see Pitfall 5) |
| same | Google's `signInWithIdToken` from the browser (GIS button / One Tap) | Google requires every tenant origin as an "Authorized JavaScript origin" (N entries again) and One Tap is deferred |
| same | A central login project that holds Google people and bridges to the tenant | Puts member identities in the control plane (against D-540/D-533) and double-stores PII. Rejected |
| same | Redirect back through a proxy that rewrites the callback per project | Depends on GoTrue's undocumented `state` content; fragile. Rejected |
| `jose` + `fetch` | `google-auth-library`, `arctic`, `openid-client` | Extra dependency for three HTTP calls; `[ASSUMED]` none is needed. Not recommended |

**Installation:** none. `pnpm` lockfile unchanged.

**Version verification:** `jose 6.2.12` read from the two `package.json` files this session (installed, not new). Seam output for it: `SUS`, reason `too-new` (its LATEST release was published 2026-12-08, weekly downloads 263,123,908, repo `github.com/panva/jose`); the repo pins the existing version, so this is not a new install and needs no checkpoint.

## Package Legitimacy Audit

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| `jose` (already pinned 6.2.12) | npm | years (existing dependency) | 263M/wk | github.com/panva/jose | SUS (`too-new`, only because of its latest publish date) | Existing pin, **not installed by this phase**; no checkpoint |

**Packages removed due to SLOP verdict:** none (no package is added).
**Packages flagged as suspicious:** none newly introduced.

## Architecture Patterns

### System Architecture Diagram

```
 TENANT HOST (https://comunidade.cliente.com.br)               PLATFORM HOST (https://<PLATFORM_HOST>)             API (Cloud Run)               GOOGLE
 ───────────────────────────────────────────────               ───────────────────────────────────────             ───────────────               ──────
 /entrar or /cadastro
   <a href="/auth/google?origem=entrar">  (plain GET, no form → CSP form-action untouched)
        │
        ▼
 GET /auth/google  (route handler, tenant host only)
   1 mint random b ──► Set-Cookie google_bind=b (HttpOnly, Lax, 10 min, path /auth/google)
   2 POST /v1/public/auth/google/start {host, origem, bindHash=sha256(b)} ─────────────────────────────────────►  validate host = verified, not held
                                                                                                                  build verifier+nonce+state
                                                                                                                  state = seal{host,origem,verifier,nonce,bindHash,exp 10min}
   ◄────────────────────────────────────────────────────────────────────────────────── { url: accounts.google.com/o/oauth2/v2/auth?…&redirect_uri=PLATFORM…/auth/google/callback&state=…&nonce=…&code_challenge=… }
   3 303 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────►  user picks account / consents
                                                                                                                                                          │
                                         GET /auth/google/callback?code&state  ◄────────────────────────────────────────────────────────────────────────┘
                                           (route handler: holds no secret)
                                           POST /v1/public/auth/google/callback {code,state} ───────────►  open(state) ─ exp ─ exchange code (client secret, verifier)
                                                                                                         jwtVerify(id_token: Google JWKS, iss, aud, exp, nonce)
                                                                                                         email_verified === true ? else fail
                                                                                                         re-resolve host (verified, active)
                                                                                                         ticket = seal{tenantId,host,origem,sub,email,name,bindHash,exp 90s}
                                           ◄──────────── { redirectTo: https://<tenant host>/auth/google/concluir?ticket=… | …/<origem>?erro=google }
                                           303 ───────────────┐
 ┌─────────────────────────────────────────────────────────────┘
 ▼
 GET /auth/google/concluir?ticket   (tenant host; Cookie: google_bind=b)
   POST /v1/public/auth/google/redeem {ticket, bind=b}, x-tenant-host ───────────────────────────────────►  open(ticket), exp, sha256(b)==bindHash, host==x-tenant-host
                                                                                                          gate? lookup by e-mail (mirror) → getUserById
                                                                                                          none → [gate] createUser(confirmed, no pw)
                                                                                                          confirmed → same account
                                                                                                          unconfirmed squatter → deleteUser + createUser
                                                                                                          unconfirmed invitee → refuse
                                                                                                          admin.generateLink(magiclink) → hashed_token
   ◄──────────────────────────────────────────────────────────────────────────────────── { outcome:'ok', tokenHash } | { outcome:'not_allowed' | 'refused' }
   supabase.auth.verifyOtp({type:'magiclink', token_hash})  → HttpOnly sb-*-auth-token cookies
   delete google_bind; 303 → /inicio  (or the CONTINUE cookie target, as login does)
        │
        ▼
   requireBootstrap → GET /v1/me/bootstrap → 403 TENANT_HOST_MISMATCH (no membership) → /participar
   /participar: GET /v1/join/state (bearer of THE HOST'S PROJECT, needs the requireIdentity fix) → joinable → name prefilled, both consents → POST /v1/join → membership
```

### Recommended Project Structure

```
apps/web/app/auth/google/
├── route.ts                 # GET start (tenant host only) — sets google_bind, 303 to Google
├── callback/route.ts        # GET return address (platform host in prod): code+state → API → 303
└── concluir/route.ts        # GET redeem (tenant host): ticket + cookie → API → verifyOtp → 303
apps/web/app/(auth)/GoogleButton.tsx, GoogleMark.tsx           # UI-SPEC UI-D-1053/1055
apps/web/lib/google-bind.ts                                    # cookie name/options/hash helpers (pure, unit-tested)
apps/web/messages/pt-BR/google.json                            # UI-SPEC catalog namespace
apps/api/src/routes/google.ts                                  # POST start | callback | redeem, mounted /v1/public/auth/google
packages/core/server/auth/google-oidc.ts                       # authorize URL, code exchange, ID-token verify, stub-able endpoints
packages/core/server/auth/google-ticket.ts                     # seal/open state + ticket (AAD 'google_state' / 'google_ticket')
packages/core/server/tenancy/google-identity.ts                # lookup / create / delete-squatter / generateLink, per project
packages/contracts/src/google.ts                               # request/response schemas, `GoogleOrigem`
```

### Pattern 1: Start (tenant host, plain link)

**What:** `GET /auth/google?origem=entrar|cadastro`. The route handler reads the host with `getHostTenant()`; anything other than a non-held tenant host redirects to `/entrar?erro=google` (platform and generic hosts get no Google, so the open-redirect surface is only verified tenant hosts). It writes the binding cookie and asks the API for the authorize URL.
**When:** every click on the button. A link, not a form: `form-action 'self'` (`apps/web/lib/csp.ts:110`, quoted: `"form-action 'self'",`) governs form submissions (MDN: "restricts the URLs which can be used as the target of form submissions"), so a same-origin link whose handler answers a redirect to `accounts.google.com` needs **no CSP change**. Only a form POST that redirects would be at risk (MDN: Chrome blocks redirects after a form submission, Firefox 57 did not). `connect-src` is irrelevant: no browser JS calls Google. The service worker already treats `/auth/` as network-only (`apps/web/lib/sw-rules.ts:15`: `NETWORK_ONLY_PREFIXES = ['/auth/', '/v1/', '/api/', '/m/', '/serwist/']`).
**Example:**
```typescript
// apps/web/app/auth/google/route.ts — shape only (planner finalises; read Next 16 route.md first)
export async function GET(request: NextRequest) {
  const origem = request.nextUrl.searchParams.get('origem') === 'cadastro' ? 'cadastro' : 'entrar';
  const shell = await getHostTenant();
  if (shell.mode !== 'tenant') return see('/entrar?erro=google'); // never on platform or generic hosts
  const bind = randomBytes(32).toString('base64url');
  const res = await fetch(`${env.API_URL}/v1/public/auth/google/start`, {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ host: shell.host, origem, bindHash: sha256b64url(bind) }),
  }).catch(() => null);
  const body = res?.ok ? await res.json().catch(() => null) : null;
  if (!body?.url) return see(`/${origem}?erro=google`);
  (await cookies()).set('google_bind', bind, bindCookieOptions); // HttpOnly, Lax, Secure in prod, 600 s, path /auth/google
  return new NextResponse(null, { status: 303, headers: { location: body.url, 'cache-control': 'no-store' } });
}
```

### Pattern 2: ONE return address, handoff with a bound ticket (the D-1064 mechanism)

- **Redirect URI** = `GOOGLE_REDIRECT_URI` env of the API, `https://<PLATFORM_HOST>/auth/google/callback` in production (`PLATFORM_HOST` is a literal in `.github/workflows/deploy-api.yml` today: `PLATFORM_HOST=rede-social-apogeu-93yz.vercel.app`). Google's rule: HTTPS, no wildcard, no fragment, exact match; `localhost` is exempt from HTTPS.
- The callback route handler is public already (`proxy.ts` PUBLIC list has `/^\/auth\//`), is **network-only in the service worker**, and holds no secret: it forwards `code`, `state` (and Google's `error` if any) to the API and 303s to whatever the API answers. It must never echo Google's `error` text to the user (D-1061).
- **Why a cookie binding:** the ticket travels in a URL across hosts. Without a binding, an attacker who starts a flow with their own Google account could send the victim the final URL (login CSRF: the victim lands signed in as the attacker). The ticket holds `bindHash = sha256(b)`; only the browser that ran the start holds `b` (the tenant-host cookie). TTL 90 s; the cookie is deleted on success, so the URL is dead afterwards. This is the same defence pattern as `join_draft` / `link_return` (HttpOnly cookies on one host).
- **State and ticket are sealed, not signed:** `seal(JSON, aad)` of `packages/core/server/secrets/sealed.ts` (AES-256-GCM, 12-byte IV, keyring `PLATFORM_MASTER_KEYS`, AAD binds the purpose). The PKCE verifier and nonce sit inside the sealed state so they are never visible to the browser or Google. Use two AADs (`google_state`, `google_ticket`) so one cannot be replayed as the other. `[VERIFIED: sealed.ts header, read this session]`.
- **Handoff target** is rebuilt by the API from the verified tenant host (`resolveTenantHost`) and the scheme rule used elsewhere (`publicWebOrigin(host)`), never from a request value; `origem` is a two-value enum.

### Pattern 3: Redeem — who is this person? (the part that must not be wrong)

Order is load-bearing (all e-mail comparisons lower-cased; the project is resolved ONCE and used for every call, the `signup.ts:228` rule):

1. Open the ticket (exp, AAD), compare `sha256(bind)` with `bindHash` in constant time, `host === normalizeHost(x-tenant-host)`, re-run `resolveTenantHost(host)`: tenant, `status` active (a held host answers the existing held outcome), else `refused`.
2. `existing = existingIdentityForEmail(email, tenantId)` (mirror lookup, `signup.ts`). Then, if found, `authAdmin.getUserById(existing.userId)` for `email_confirmed_at`, `invited_at`, `last_sign_in_at`.
3. Decide:

| Situation | Action |
|-----------|--------|
| no user | **Gate first** (`isAccessGateOn` + `hasTenantAccess`, as `signup.ts` b2): gate on and e-mail not `active` → `not_allowed`, **create nothing**. Else `createUser({ email, email_confirm: true, user_metadata: { name, full_name }, app_metadata: { google_sub } })`, **no password**, no membership (D-1058). A concurrent duplicate (`email_exists`) → re-read and take the "confirmed" row |
| user, `email_confirmed_at` set | Same account (D-1059). No gate check here: an existing member is judged by `requireAuth` exactly as with a password (cut → `/assinatura-pendente`, blocked → `/auth/blocked`); a membership-less one is judged by `joinState` |
| user, UNCONFIRMED, `invited_at` null, `last_sign_in_at` null, membership (if any) is a plain active `member` | **Delete the account** (`authAdmin.deleteUser`: `memberships`, `consent_records` and `public.users` cascade, see below) and continue as "no user" (gate included). This is the pre-hijack mitigation |
| user, UNCONFIRMED and invited (`invited_at` set, or membership `invited` / staff role) | `refused` (generic failure). The invitee uses the invite mail; deleting would destroy the first-admin invite |

4. `authAdmin.generateLink({ type: 'magiclink', email })` → `properties.hashed_token`; return `{ outcome: 'ok', tokenHash }`. The token is created and consumed in one request chain; it never sits in a URL.
5. The web route runs `verifyOtp({ type: 'magiclink', token_hash })` (`'magiclink'` is already in `OTP_TYPES`, `apps/web/lib/auth-confirm.ts:58-64`). An allow-list rejection (`isAllowlistRejection`, only possible where the access hooks are enabled, i.e. local) maps to `?erro=nao-liberado`.

### Pattern 4: Make "Participar" reachable (surprise 4, proved)

`requireIdentity` today: `const payload = await verifyBearer(c, { apiUrl: env.SUPABASE_URL });` (`packages/core/server/auth/require-identity.ts:19`, comment on line 18: "the identity lane (removed in plan 26) verifies against the central project explicitly"). A Google person's session is signed by the **tenant project**, so on a tenant-project host `/v1/join/state` answers `401 INVALID_TOKEN`. `requireAuth` already does the right thing: `verifyBearer(c, verificationProjectOf(hostTenant))` plus the held-host switch. The fix is to resolve the host first and use `verificationProjectOf(hostTenant)` (and the same `suspended / preparing / unavailable / updating` switch) in `requireIdentity`. Everything behind it is already per tenant: `joinState`/`joinTenant` use `withAdminTx({ tenantId })`, `emailOfUser` reads the tenant database's `public.users`. Side effect worth a test: the existing "já tem conta" `joinFromSignup` (`cadastro/[slug]/actions.ts`) calls `/v1/join` with the tenant-project token and is **broken the same way today** on a tenant-project host (latent, unreachable in practice because a same-project duplicate e-mail already has a membership).

**Plan 09.2-26 conflict (read, as asked).** It has a PLAN and no SUMMARY; it is gated by `contract_gate: closed` in `09.2-HOSTED-PROOFS.md` (front matter: `status: pending`, `contract_gate: closed`). Its Task 1 deletes `routes/join.ts`, `tenancy/join.ts`, `auth/require-identity.ts` and the `/v1/join` mount because D-533 says "Participar de [B]" no longer applies. Phase 14 reintroduces "Participar" for a different reason. **The plan 26 (or a superseding note in its SUMMARY when it runs) must keep `GET /v1/join/state` and `POST /v1/join`, the identity lane and `joinState/joinTenant`, and remove only the picker (`/v1/join/communities`), the existing-identity invite and the choice header.** Its Task 4 also drops `app.identity_has_password`, which Phase 14 does not need (Open Question 1).

### Pattern 5: The stubbed provider (D-1066)

`google-oidc.ts` takes its four endpoints (authorize, token, JWKS, issuer list) from one resolved config object. The default is Google's (`https://accounts.google.com/o/oauth2/v2/auth`, `https://oauth2.googleapis.com/token`, JWKS from the discovery document `https://accounts.google.com/.well-known/openid-configuration`, issuers `https://accounts.google.com` and `accounts.google.com`). A test-only env (`GOOGLE_OIDC_STUB_URL`) swaps all four for a tiny in-process OIDC server (`jose` `generateKeyPair` + `exportJWK`, `/authorize` redirects straight back with `code=<scenario>`, `/token` returns a signed ID token for a scenario table such as `new`, `existing`, `unconfirmed`, `unverified-email`, `wrong-nonce`, `cancelled`). **Guard:** the stub variable is refused when `NODE_ENV === 'production'` (boot refusal in `assertProductionEnv`) and `scripts/check-workflows.sh` fails if a deploy workflow mentions it (precedent: `NEXT_PUBLIC_E2E_LOOPBACK_ORIGINS`, "e2e-only, with a guard in check-workflows.sh"). The whole chain (web start, stub, web callback, API, tenant redirect, redeem, `verifyOtp`, cookies, Participar) then runs for real except Google itself.

### Anti-Patterns to Avoid
- **Opening GoTrue signup** (`enable_signup=true`, `disable_signup:false`) to let OAuth create users: it also opens `POST /auth/v1/signup` to anyone holding the publishable key (CR-02, pinned by `gotrue-signup-disabled.test.ts`).
- **Minting a session for an existing UNCONFIRMED password account** without deleting it: proved takeover (Pitfall 1).
- **Trusting `app_metadata.provider` in the JWT** to know "came from Google": GoTrue rewrites it to `email` on `verify` (probe), only custom keys survive.
- **Putting the Google client secret in Vercel/web env.** It lives in Secret Manager and the API only.
- **Building the handoff URL from request input** (open redirect). Only verified `tenant_domains` hosts, rebuilt server-side.
- **Logging `code`, `state`, `ticket`, `id_token`, `hashed_token` or the e-mail.**

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| JWT/ID-token signature verification | A manual RS256 check or an unverified decode | `jose` `createRemoteJWKSet` + `jwtVerify` (issuer, audience, algorithms) | Key rotation, `kid` matching, clock skew; already the repo's verifier |
| Sealing state and tickets | Home-made HMAC strings | `seal`/`open` in `secrets/sealed.ts` (AES-256-GCM + AAD + rotating keyring) | Authenticated encryption, purpose-bound AAD, key rotation, already reviewed |
| Session issuance | Writing `auth.users`/`auth.sessions` rows or minting JWTs | `admin.generateLink(magiclink)` + `verifyOtp` | GoTrue owns session, refresh-token rotation, hooks, cookies by `@supabase/ssr` |
| User creation | Direct inserts into `auth.users` | `admin.createUser` | Fires the `on_auth_user_created` mirror, hashes, identities |
| Constant-time compare | `===` on hashes | `crypto.timingSafeEqual` | Binding check |
| Open-redirect guard | Regex on `next` | The repo's `sameOriginPath`/`safeContinuePath`; handoff host from `tenant_domains` only | WR-10 history |
| Google button artwork | Redrawing the "G" | The standard geometry copied once into `GoogleMark` (UI-SPEC UI-D-1055) | Google branding rules |

**Key insight:** the only genuinely new security-critical code is (a) the ID-token verification and (b) the "who is this e-mail" decision table; both are small, pure and fully unit-testable against the stub provider. Everything else reuses a shipped mechanism.

## Runtime State Inventory

Not a rename/refactor/migration phase: skipped. (Nothing stored under a renamed key; the phase adds code, one env set and a Google-side registration. Verified by scope read.)

## Common Pitfalls

### Pitfall 1: Pre-hijacking through an unconfirmed password account (D-1059) — **proved**
**What goes wrong:** An attacker signs up with the victim's e-mail and a password; `signupMember` creates an UNCONFIRMED auth user, an `active` membership, the attacker-typed `member_profiles.display_name` and two consent rows (`signup.ts:228-` and `insertMembershipAndConsents`). The victim later taps Google. If the code simply mints a session for that user, GoTrue confirms the account and **the attacker's password keeps working**.
**Proof (local GoTrue v2.197.0, probe 2026-12-21, hooks enabled, a temporary `access_grants` row so the token hook passed, rows removed afterwards):**
```
== A. unconfirmed password account (attacker), victim e-mail; magiclink minted for it and exchanged
verify -> {'access_token': '<present>', 'token_type': 'bearer', ... 'user': '<present>'}
ATTACKER password login after victim's magiclink -> SESSION ISSUED (takeover)
== B. mitigation: delete the unconfirmed user, create a fresh confirmed one, mint session
delete -> 200
verify fresh google user -> {'access_token': '<present>', ...}
attacker password login on the fresh account -> invalid_credentials
```
**What GoTrue's own native linking does** (for reference, `internal/models/user.go` `RemoveUnconfirmedIdentities`, source read this session): "user is unconfirmed so the password should be reset" `u.EncryptedPassword = nil`, "existing user_metadata should be overwritten", every identity except the current one destroyed. Native linking links an unconfirmed user (the linking decision does not check confirmation), then clears it. It does **not** touch our `memberships` / `member_profiles` / `consent_records`.
**How to avoid:** delete-and-recreate (Pattern 3). Clearing only the password would leave the squatter's membership, profile name and consent evidence on the real person, who never accepted anything (D-1058). The foreign keys make the delete complete: read from the local catalog this session, `memberships_user_id_users_id_fk` → `confdeltype c`, `users_id_users_id_fk` → `auth.users` `c`, `consent_records_user_id_users_id_fk` `c` (CASCADE all three). Guard the delete: `invited_at` null AND `last_sign_in_at` null AND membership is a plain `member`; otherwise refuse.
**Warning signs:** a test where the squatter's password still logs in; a Google user holding a membership they did not create.

### Pitfall 2: "Participar" answers 401 for a tenant-project session
See Pattern 4. **Warning sign:** a Google person on a tenant-project host loops `/participar` → `/entrar`.

### Pitfall 3: A Google-created account looks like it HAS a password
`admin.createUser` with no password stores a random 60-character bcrypt hash. Probe: `after createUser: enc_pw_len=60 invited_at=null confirmed=true` and `identity_has_password: t`. So `app.identity_has_password` (migration `20261006215630`) cannot tell "Google-only" apart, and nothing can after the person sets a password through recovery. **How to avoid:** do not build a feature on that fact (Open Question 1).

### Pitfall 4: GoTrue rewrites `app_metadata.provider`
After `verify`, the JWT reads `app_metadata: {'google_sub': '1234567890', 'provider': 'email', 'providers': ['email']}` even though `createUser` was given `provider:'google'`. **How to avoid:** the marker for "came from Google" (Participar prefill, UI-D-1076) is the custom key `app_metadata.google_sub`, which survives; `app_metadata` is server-controlled (a signed-in user cannot edit it, unlike `user_metadata`). The prefill value comes from `user_metadata.name` (user-editable, harmless: it only fills their own field).

### Pitfall 5: No `auth.identities` row for Google
An admin-created user has one identity, `provider: email` (probe: `['email']`). CONTEXT D-1065 assumed `auth.identities` would record Google. It will not. Nothing in the repo reads `identities`; `google_sub` in `app_metadata` is the durable record. If Igor later wants Supabase to show "Google" in the dashboard or wants `unlinkIdentity`, that is the `signInWithIdToken` fallback (needs per-project `external_google_*`).

### Pitfall 6: The access hooks refuse a person with no membership anywhere (local, and production if the hooks are ever enabled)
Probe: for a membership-less Google user, `verify` answered `{'code': 403, 'error_code': 'unknown', 'msg': 'EMAIL_NOT_ALLOWED'}` locally, because `public.hook_custom_access_token_allowlist` admits only a platform admin, an e-mail with an active `access_grants` row, or a user with a live staff / ungated-tenant membership (`supabase/migrations/20261020230440_access_hooks.sql`). Production and tenant projects ship the hooks **disabled** (`buildAuthConfigBody`: `hook_custom_access_token_enabled: false`, `auth-config.ts:84`; `config.toml [remotes.production.auth.hook.custom_access_token] enabled = false`), so hosted behaviour is "token issued, then `TENANT_HOST_MISMATCH` → Participar". **Consequences:** (a) every local/CI test of a brand-new Google person needs an active `access_grants` row for the stub e-mail (or the hook disabled for the e2e stack); (b) when Igor runs the "enable the access hooks" rollout (09.1-18), a brand-new person can never reach "Participar" even for an ungated tenant, for Google and for any other path. Record this in the plan as a known interaction, not a Phase 14 fix.

### Pitfall 7: Shared egress IP and GoTrue rate limits
`verifyOtp` calls come from the Vercel server, so GoTrue's per-IP limits (`token_verifications = 30` per 5 minutes in `config.toml [auth.rate_limit]`) are shared across all Google sign-ins on that egress, as they already are for `/auth/confirm` and password sign-in. `[ASSUMED]` acceptable for the pilot; flag it.

### Pitfall 8: Mail-scanner precedent does not apply, but the replay one does
`/auth/confirm` needed an inert GET because scanners fetch mailed links. Nothing is mailed here. The equivalent risk is a stolen URL: handled by the cookie binding, the 90 s TTL and deleting the cookie on success. Do not add a "Continuar" interstitial (extra click for no gain).

### Pitfall 9: Deploying a workflow that mounts a missing secret
`deploy-api.yml` comments state "Cloud Run fails a revision whose secret is missing" and that failure lands after the migrations. Ship the code with Google **off when `GOOGLE_CLIENT_ID` is unset**, add the secret mount only after Igor created the Secret Manager secret, and order the web before the API for the by-host contract (strict schema, the 13-03 precedent).

### Pitfall 10: iOS home-screen app
`[ASSUMED]` Leaving the PWA scope to Google and returning may land the session in the in-app browser sheet's cookie jar instead of the installed app's. UI-D-1064 asserts it "returns to the app"; nothing here proves it. Make it a recorded UAT row on a real iPhone with the app installed (ledger item), and keep the existing install-gate behaviour in mind (`link_return` / `lib/install-gate.ts` handle the analogous mail-link case).

## Code Examples

### ID-token verification (the one security-critical function)
```typescript
// packages/core/server/auth/google-oidc.ts — shape; endpoints come from one resolved config (Pattern 5)
import { createRemoteJWKSet, jwtVerify } from 'jose';

export async function verifyGoogleIdToken(idToken: string, expect: { nonce: string; clientId: string }) {
  const { payload } = await jwtVerify(idToken, jwks(), {   // jwks = createRemoteJWKSet(new URL(config.jwksUri))
    issuer: ['https://accounts.google.com', 'accounts.google.com'], // Google: iss is one of these two
    audience: expect.clientId,
    algorithms: ['RS256'],
  });
  if (payload.nonce !== expect.nonce) throw new GoogleAuthError('nonce');
  if (payload.email_verified !== true || typeof payload.email !== 'string') throw new GoogleAuthError('email_unverified');
  if (typeof payload.sub !== 'string') throw new GoogleAuthError('sub');
  return { sub: payload.sub, email: payload.email.trim().toLowerCase(), name: typeof payload.name === 'string' ? payload.name : '' };
}
// Source: https://developers.google.com/identity/openid-connect/openid-connect (iss, aud, exp, nonce, email_verified, sub);
// Google says `sub` is "unique among all Google Accounts and never reused" and the e-mail "may ... change over time".
```

### Create and mint (admin API of the host's project, probe-verified)
```typescript
const authAdmin = supabaseAdminFor(await resolveProject(tenantId)).auth.admin; // ONE project for create, delete and link (D-539)
const created = await authAdmin.createUser({
  email,
  email_confirm: true, // D-1057: GoTrue sets email_confirmed_at; mirror takes user_metadata.name
  user_metadata: { name, full_name: name },
  app_metadata: { google_sub: sub }, // survives `verify`; provider/providers are rewritten by GoTrue
});
const link = await authAdmin.generateLink({ type: 'magiclink', email }); // never sends mail; returns properties.hashed_token
// web: supabase.auth.verifyOtp({ type: 'magiclink', token_hash: link.data.properties.hashed_token })
```
Local probe output backing it: `{'id': …, 'email_confirmed_at': '2026-12-21T15:51:49.15385884Z', 'app_metadata': {'provider': 'google', 'providers': ['google']}, 'user_metadata': {'email_verified': True, 'full_name': 'Fulana Google', 'name': 'Fulana Google'}} ['email']`; mirror: `mirror: Fulana`; `membership_email_unconfirmed-like: f`.

## Don't-do list for the redirect allow-list and config (surprises 2, 8)

- **Surprise 2 (allow-list):** `ALLOW_LIST_ENTRY = /^https:\/\/[a-z0-9.-]+\/auth\/confirm\*\*$/` (`packages/core/server/domains/auth-allow-list.ts:61`). With this design **no GoTrue redirect happens**: nothing passes `redirect_to`, the one-time token is exchanged by a server POST (`verifyOtp`), and the handoff between hosts is our own 303. The writer, the runtime list and `supabase config push` are untouched. (If the native route were chosen instead, the writer would have to admit `/auth/google/callback**` per host and the reconcile would have to re-add it after every config push.)
- **Surprise 8 (config):** `buildAuthConfigBody` (`packages/core/server/projects/auth-config.ts:64-86`) keeps `disable_signup: true` and gains **no** `external_google_*` key. No reconcile run, no customer-owned-project permission question (the 09.4 token needs nothing new; the API uses the project's existing sealed service key through `supabaseAdminFor`), no `[auth.external.google]` block in `supabase/config.toml`. The Management API schema confirms the native route's limits: `UpdateAuthConfigBody` offers `external_google_enabled`, `external_google_client_id`, `external_google_email_optional`, `external_google_secret`, `external_google_additional_client_ids`, `external_google_skip_nonce_check` and **no redirect-URI key** [VERIFIED: https://api.supabase.com/api/v1-json fetched 2026-12-21].
- **Local stack:** nothing to add to `supabase/config.toml`; the existing local `GOTRUE_DISABLE_SIGNUP=true`, hooks enabled and `GOTRUE_URI_ALLOW_LIST` are all compatible (probe ran against exactly that container, image `public.ecr.aws/supabase/gotrue:v2.197.0`).

## Configuration, secrets and environments (surprise 7)

| Item | Where | Value / note |
|------|-------|--------------|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | `packages/core/server/env.ts` (zod, optional all-or-none; a half set refuses boot, like the Mux pair) | API only. Redirect URI prod = `https://<PLATFORM_HOST>/auth/google/callback`; dev = `http://localhost:3000/auth/google/callback` |
| Secret | GCP Secret Manager `google-client-secret-prod`, mounted on `api` in `deploy-api.yml` `secrets:` (pattern: `MUX_WEBHOOK_SECRET=mux-webhook-secret-prod:latest`) | Created by Igor BEFORE the workflow edit that mounts it (Pitfall 9). Client id is not secret: a literal in `env_vars` |
| `.env.example`, `scripts/local-env.sh` | blank placeholders; local default = Google off | Igor sets his own pair to try by hand |
| Web | none | `googleEnabled` arrives in the by-host answer |
| `hostTenantSchema` | add `googleEnabled: z.boolean().optional()` after `app` (`packages/contracts/src/hosts.ts:160`, the schema is `.strict()` at line 162) | API computes: configured AND tenant not held. **Deploy the web first** (strict parse), the 13-03 order |
| Stub for tests | `GOOGLE_OIDC_STUB_URL`, refused when `NODE_ENV=production`, guarded in `scripts/check-workflows.sh` | Pattern 5 |
| `PLATFORM_HOST` | already an API env | the return address host; generic hosts get no button (see amendments) |
| Homolog / other environment | one more redirect URI in the same Google client | Moving environments (as on 2026-12-15) = one added URI, never one per tenant |

### Igor's one-time steps (platform-wide, none per tenant)
1. Google Cloud: create a project, configure the OAuth consent screen as **External**, scopes `openid email profile` only, and press **Publish app** (Testing mode caps sign-in at 100 listed test users; basic-scope apps in production show no warning and need no scope review).
2. Create an OAuth client of type **Web application**. Authorized redirect URIs: `https://<PLATFORM_HOST>/auth/google/callback` and `http://localhost:3000/auth/google/callback` (Google accepts `localhost`, not `*.localhost`; the e2e stub does not care).
3. Put the client secret in Secret Manager (`google-client-secret-prod`), the client id in the API env.
4. Recommended: use a real platform domain, not `*.vercel.app`, before inviting members. Google shows the app name and logo on the consent screen only after brand verification, which needs a domain the owner can verify; a `vercel.app` host cannot be verified. `[CITED: support.google.com/cloud/answer/15549945 summary via search]`.
5. Each future environment move or hml adds one redirect URI. Propagation after a console change can take minutes to hours.

## State of the Art

| Old approach | Current approach | When changed | Impact |
|--------------|------------------|--------------|--------|
| Implicit/Google Sign-In JS library | Authorization code + PKCE + OIDC nonce; GIS for in-page buttons | Google deprecated the legacy platform library | We use code flow with PKCE (Google lists `code_challenge_methods_supported: ["plain","S256"]` in its discovery document) |
| `GOTRUE` native OAuth per project | Own OIDC client when the per-project callback cannot be pre-registered | n/a | The reason for this design |

**Deprecated/outdated:** Supabase `magiclink` OTP type is a legacy alias of `email` in newer SDK docs but is accepted by GoTrue v2.197.0 (probe) and by the repo's `OTP_TYPES`.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | The iOS installed PWA keeps the session after the Google round trip (UI-D-1064 says it does) | Pitfall 10 | Google login "works" in Safari but not in the home-screen app; needs a recorded real-device row and maybe an in-app instruction |
| A2 | Google marks `email_verified: true` only for addresses Google itself verified, so trusting it for non-Gmail addresses is as safe as GoTrue's own native linking | Pattern 3 | An unverified e-mail would be refused (we require `=== true`), so the risk is takeover through a mis-verified domain address; the same trust GoTrue applies |
| A3 | Hosted Supabase GoTrue behaves like the local v2.197.0 for `createUser(email_confirm)`, `generateLink(magiclink)`, `verifyOtp(magiclink)` with `disable_signup=true` | Pattern 3 | Hosted refusal would break the chain; prove once on homolog/production project 0 before the UAT (add a hosted proof row, like 09.2 H-rows) |
| A4 | Deleting an unconfirmed never-signed-in account cascades cleanly (only `memberships`, `consent_records`, `users` verified; the other of the 39 `public.users` FKs unverified) | Pitfall 1 | `deleteUser` could fail on a restrict FK; the redeem must then answer `refused` and log; add an integration case that signs up, then runs the Google path |
| A5 | No rate limiter on the three new public routes is acceptable for the pilot (none exists on `/v1/public/signup/:slug`) | Security | Cheap CPU/abuse; consider the signup precedent "rate limiting and/or CAPTCHA ... a pending product decision" |
| A6 | PKCE `code_challenge` is accepted for a confidential web client at Google's token endpoint | Pattern 2 | If rejected, drop PKCE and keep state+nonce (still safe for a confidential client); found immediately in the real-Google UAT |
| A7 | `*.vercel.app` redirect URI is accepted by Google's console today | Igor's steps | Console refusal would force a custom platform domain earlier |
| A8 | Recovery mail then Google sign-in invalidates the pending recovery link (magiclink and recovery share GoTrue's one-time-token slot; `Confirm` clears the user's one-time tokens) | Pitfall (minor) | A person who asked for a reset and then signed in with Google must ask again; harmless |
| A9 | Tenants on project 0 (central) and on their own project both work with the same code because `verificationProjectOf` and `supabaseAdminFor` already abstract the project | Pattern 4 | A project-specific gap in plan 09.2-26's removal; prove with integration cases on both |

> **Reconciled 2026-12-21:** the owner accepted this section's recommendations; `14-CONTEXT.md` was amended in place (D-1055, D-1060, D-1062, D-1064, D-1065 amended; D-1063 superseded; D-1067, D-1068, D-1069 added) and `14-UI-SPEC.md` was amended (UI-D-1072..UI-D-1075). Open Question 1 and 2 are answered (one "já tem conta" state; plan 09.2-26 keeps the identity lane).

## Decisions this research asks to amend (surface to Igor in plain pt-BR before planning)

1. **D-1063 (keys pushed to every project) is replaced.** Nothing is configured per tenant project, so there is no reconcile and no customer-owned-project question. D-1062 (one Google app, keys once per environment) stands, and the keys live only in the API.
2. **D-1055 (generic hosts show the button).** Recommend tenant hosts only. A generic host (localhost, Preview) has no verified tenant domain, so there is no safe handoff target; local development and e2e use the seeded tenant hosts (`rede-demo.localhost:3000`). This also removes the open-redirect surface.
3. **D-1065 (migrations).** Likely **zero migrations**: the mirror takes `user_metadata.name` (we write it), the e-mail-unconfirmed helper already reads false for a confirmed Google user (probe), lookup uses the mirror + `getUserById`. The candidates "mirror falls back to `full_name`" and "unconfirmed helper treats Google as confirmed" are not needed. If Open Question 1 is answered the other way, one new `SECURITY DEFINER` function plus pgTAP is needed.
4. **D-1060 / UI-SPEC UI-D-1072..1075 (a separate Google variant of "já tem conta").** Needs the fact "this e-mail's account has no password", which is not obtainable (Pitfall 3) and would also reveal the sign-in method to an unauthenticated visitor. Recommend one state (Open Question 1).
5. **Roadmap line "the Google provider has to be switched on in each project"** becomes obsolete; and the ROADMAP/CONTEXT wording "Supabase Auth Google provider" is no longer literally true (the provider is our API; Supabase Auth only mints the session).

## Open Questions

1. **How is the "já tem conta" state shown to a person who has a Google-only account? (the orchestrator should decide with Igor before planning)**
   - What we know: a duplicate sign-up e-mail answers the detail-less 409 and `/cadastro` then shows the password form; a Google-created account cannot be told apart from a password account (random hash, `identity_has_password` = `t`); UI-D-1075 already forbids `/entrar` from saying "esta conta usa o Google".
   - What's unclear: whether Igor accepts one extra state instead of the approved variant.
   - **Recommendation:** keep ONE "já tem conta" state and add the Google button under the password and consents (label "Entrar com Google", `origem=cadastro`), plus the existing "Esqueceu a senha?". No oracle about the sign-in method, no migration, no new server fact, the person is never trapped (D-1060 satisfied). It amends UI-SPEC UI-D-1072..1075 and the Google-variant strings; the UI-SPEC checker should re-run on that delta.
   - If Igor insists on the separate variant: a new definer function keyed by e-mail (returns `google_sub` present AND "password never changed"), plus a post-recovery marker written when a Google-created person sets a password, plus an extension of the 409 details with the method (a new enumeration signal on a public route). Not recommended.
2. **Does plan 09.2-26 still run as written?** It deletes `requireIdentity` and `/v1/join`; Phase 14 needs both. Recommend the orchestrator records, before planning, that 09.2-26 keeps `state` and `join` (Pattern 4). The planner of Phase 14 must not assume the lane survives otherwise.
3. **Who sends the person back after "Participar" with a `?next`?** Login honours a `CONTINUE_COOKIE` (shared `/post/{id}` link). Recommend the same `safeContinuePath` in `/auth/google/concluir`. Minor.
4. **Rate limiting the three public routes.** None exists for sign-up either (comment in `signup.ts`). Defer to a product decision; note only.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Docker + local Supabase stack (GoTrue, Postgres, Mailpit) | integration tests, e2e, the probes | yes (containers up 5-6 weeks) | GoTrue `public.ecr.aws/supabase/gotrue:v2.197.0` | none needed |
| `psql`, `curl`, `python3`, `node`, `pnpm` | probes, tests | yes | n/a | n/a |
| Local GoTrue env | design assumptions | `GOTRUE_DISABLE_SIGNUP=true`, `GOTRUE_HOOK_BEFORE_USER_CREATED_ENABLED=true`, `GOTRUE_HOOK_CUSTOM_ACCESS_TOKEN_ENABLED=true`, `GOTRUE_MAILER_AUTOCONFIRM=false`, `GOTRUE_SECURITY_MANUAL_LINKING_ENABLED=false`, `GOTRUE_URI_ALLOW_LIST=http://localhost:3000/**,http://*.localhost:3000/**` (read from the container, secrets not printed) | | |
| Google Cloud project, OAuth client, consent screen | real round trip, UAT | **no (Igor)** | — | the stub provider covers CI and e2e; the real round trip is blocked until Igor finishes "Igor's one-time steps" |
| Real Google account on a real tenant host + iPhone with the installed app | UAT rows | **no (Igor)** | — | none: recorded `human_needed` rows |
| A hosted tenant project (or project 0) for the hosted proof of A3 | homolog/production proof | n/a in this session | — | run the same four admin calls once on a hosted project before UAT |

**Missing dependencies with no fallback:** the Google app itself (Igor), for anything that is not the stub.
**Missing dependencies with fallback:** none.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 5 (units in `apps/api/tests/unit`, `packages/core/tests`, `apps/web` colocated `*.test.ts(x)`), API integration against the local stack (`apps/api/tests/integration`), Playwright 1.63 e2e (`apps/web/e2e`, `playwright.config.ts`, CSP `enforce`), pgTAP only if a migration is added |
| Config file | `apps/api/vitest.config.ts`, `apps/web/vitest.config.ts`, `apps/web/playwright.config.ts` |
| Quick run command | `pnpm --filter @rede-social/api exec vitest run tests/unit/<file>` ; `pnpm --filter @rede-social/web exec vitest run lib/google-bind.test.ts` |
| Full suite command | `pnpm turbo typecheck test` (units) ; `pnpm test:integration` ; `pnpm e2e` (needs `SEED_PASSWORD`, the seeded stack) |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| GOOG-01 | Button only on non-held tenant host with Google on; absent otherwise | web unit (page render) + component | `pnpm --filter @rede-social/web exec vitest run "app/(auth)/entrar/page.test.tsx" "app/(auth)/cadastro/[slug]/page.test.tsx"` | extend existing |
| GOOG-02/03 | State sealed (host, origem, verifier, nonce, bindHash, exp); expiry; tamper; wrong AAD; ticket 90 s; handoff host only from `tenant_domains` | core unit | `pnpm --filter @rede-social/core exec vitest run tests/google-ticket.test.ts` | Wave 0 |
| GOOG-04 | ID token: bad signature, wrong `iss`, wrong `aud`, expired, wrong nonce, `email_verified:false`, missing sub | core unit with stub keys | `... tests/google-oidc.test.ts` | Wave 0 |
| GOOG-05/06/07/08 | New person created confirmed with no password and no membership; confirmed password account reused; UNCONFIRMED squatter deleted and the squatter's password dead; unconfirmed invitee refused; gated newcomer creates nothing; races | API integration (local stack, hook-aware fixtures: active `access_grants` row for the stub e-mail) | `pnpm --filter @rede-social/api exec vitest run tests/integration/google.test.ts` | Wave 0 |
| GOOG-09 | Every failure path lands on `/<origem>?erro=google`, no provider text in the URL or body | route-handler unit + e2e | `pnpm --filter @rede-social/web exec vitest run app/auth/google` | Wave 0 |
| GOOG-10 | `GET /v1/join/state` and `POST /v1/join` accept a bearer of the HOST's project (project 0 tenant and own-project tenant), refuse a bearer of another project; prefill from `user_metadata.name`, trimmed/collapsed/cut | API integration + web unit | `... tests/integration/join.test.ts` (extend) ; `app/(auth)/participar/page.test.tsx` | extend existing |
| GOOG-11 | "já tem conta" state offers the Google button, no method oracle | web unit | `app/(auth)/cadastro/[slug]/page.test.tsx` | extend existing |
| GOOG-12 | Cookies HttpOnly, no token in any URL except the ticket, ticket dead after success, replay without the cookie refused | API integration + e2e | `tests/integration/google.test.ts`, `e2e/google.spec.ts` | Wave 0 |
| GOOG-13 | Password flows unchanged | existing suites | `pnpm test:integration` (`signup.test.ts`, `auth-middleware.test.ts`, `gotrue-signup-disabled.test.ts`), `e2e/login.spec.ts`, `e2e/signup.spec.ts` | existing |
| GOOG-14 | `TENANT_HOST_MISMATCH` for a Google session of another tenant; routes in both inventories with a cross-tenant case | unit gates + integration | `pnpm --filter @rede-social/api exec vitest run tests/unit/isolation-inventory.test.ts`; `pnpm --filter @rede-social/web exec vitest run lib/route-handlers.inventory.test.ts` | add entries |
| GOOG-15 | Full chain with the stub provider; stub refused in production env | e2e + core unit + `scripts/check-workflows.sh` | `pnpm e2e -- google.spec.ts` | Wave 0 |
| GOOG-16 | All-or-none env refusal; `.env.example`; workflow guard | core unit | `... tests/env.test.ts` (extend) | extend |
| GOOG-17 | Real Google round trip; installed iPhone app | **manual-only** | UAT rows for Igor (not automatable: real Google, real device) | recorded `human_needed` |

### Sampling Rate
- **Per task commit:** the touched unit file(s).
- **Per wave merge:** `pnpm turbo typecheck test` + the new integration file + `join.test.ts` + `auth-middleware.test.ts`.
- **Phase gate:** full units, `pnpm test:integration` (after `pnpm db:reset && pnpm db:seed`; memory: run pgTAP first, `test:integration -- x` does not filter), `google.spec.ts` + `login.spec.ts` + `signup.spec.ts` e2e green before `/gsd-verify-work`.

### Wave 0 Gaps
- [ ] `packages/core/tests/google-ticket.test.ts`, `google-oidc.test.ts` (stub keys, no network)
- [ ] `apps/api/tests/integration/google.test.ts` (+ a fixtures helper creating an unconfirmed squatter through `signupMember`, an invitee, and the temporary `access_grants` row for the hook)
- [ ] `apps/web/e2e/google.spec.ts` + the in-process stub OIDC server started by the Playwright `webServer` list; `GOOGLE_OIDC_STUB_URL` plus the `GOOGLE_*` trio exported for the API/web servers
- [ ] `apps/web/app/auth/google/*.test.ts`, `lib/google-bind.test.ts`
- [ ] `packages/ui/tests/tokens.test.ts` assertions for the Google token group (UI-SPEC)
- [ ] `e2e/affected-map.json` mapping for the new files
- No pgTAP file unless a migration is added.

## Security Domain

`security_enforcement` is enabled (config `workflow.security_enforcement: true`, `security_asvs_level: 1`, `security_block_on: high`).

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes | OIDC code flow with PKCE + nonce; ID-token verification with `jose`; Google `sub` stored; session minted only by GoTrue |
| V3 Session Management | yes | HttpOnly SameSite=Lax cookies written by `@supabase/ssr`; no token in `localStorage`; binding cookie deleted after use |
| V4 Access Control | yes | Membership stays the authority (D-23); `TENANT_HOST_MISMATCH`; gate in the API (D-495); identity lane verifies against the HOST's project |
| V5 Input Validation | yes | Zod for the three bodies; `origem` two-value enum; Google name trimmed/collapsed/cut server-side and rendered as a plain value attribute |
| V6 Cryptography | yes | AES-256-GCM `seal/open` with AAD and rotating keyring; `timingSafeEqual`; never hand-rolled |
| V7 Errors and logging | yes | No code/state/ticket/token/e-mail in logs; provider error text never shown |
| V8 Data protection | yes | Client secret only in Secret Manager/API; Google payload kept to `sub`, `email`, `name` |
| V13 API | yes | Three public routes registered in `isolation-inventory.ts`; web handlers in `route-handlers.inventory.ts` |

### Known Threat Patterns

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Login CSRF (attacker's ticket delivered to the victim) | Spoofing | Ticket bound to the `google_bind` cookie hash; 90 s TTL; cookie deleted on success |
| Authorization code interception / injection | Tampering | PKCE verifier and nonce inside the sealed state; nonce checked in the ID token |
| Open redirect via `next`/host/return parameters | Tampering | No free-form return parameter; handoff host rebuilt from verified `tenant_domains`; `origem` enum; failures redirect to a path on the tenant host |
| Pre-hijack through an unconfirmed password account | Elevation of privilege | Delete-and-recreate the unconfirmed squatter; refuse an unconfirmed invitee; proved by probe A/B (Pitfall 1) |
| Takeover through an unverified Google e-mail | Spoofing | Require `email_verified === true`; key the audit on `sub` |
| Account enumeration (D-04, D-302) | Information disclosure | `/entrar` message unchanged ("Email ou senha incorretos."); Google start returns the same redirect for every outcome; no new method oracle (Open Question 1) |
| State/ticket forgery or cross-use | Tampering | AES-GCM authenticated encryption; AAD `google_state` vs `google_ticket` |
| Replay of the ticket | Replay | TTL 90 s + binding cookie deleted after the first success |
| Token leakage in logs, referrers, history | Information disclosure | The one-time token never leaves the server pair; the ticket URL lands on a path that immediately 303s; `Referrer-Policy` of the app applies; `cache-control: no-store` on every answer |
| Orphan identities (a Google sign-in that never reaches Participar) | DoS (storage) | Accepted: one confirmed, membership-less user per verified Google e-mail; a repeat sign-in reuses it |
| Stub provider active in production | Spoofing | Boot refusal in production env + workflow guard (Pattern 5) |
| Brute force on the public routes | DoS | None today for sign-up either (A5); note only |

## Sources

### Primary (HIGH confidence)
- Repo files read this session with line citations above: `apps/web/proxy.ts`, `apps/web/lib/csp.ts` (line 110), `apps/web/lib/auth-confirm.ts` (58-64), `apps/web/lib/sw-rules.ts` (15), `apps/web/app/auth/confirm/route.ts`, `apps/web/lib/bootstrap.ts`, `apps/web/app/(auth)/{entrar,participar,cadastro/[slug]}/*`, `apps/web/lib/join-draft.ts`, `apps/web/lib/tenant-host.ts`, `packages/core/server/auth/{require-identity,require-auth}.ts`, `packages/core/server/tenancy/{signup,join}.ts`, `packages/core/server/domains/auth-allow-list.ts` (61), `packages/core/server/projects/auth-config.ts` (64-91), `packages/core/server/secrets/sealed.ts`, `packages/core/server/supabase-admin.ts`, `packages/contracts/src/hosts.ts` (130-162), `apps/api/src/routes/{join,public}.ts`, `supabase/config.toml` (252, 256, 378-405, 439-453, 549-620), migrations `20260912031030_auth_user_mirror.sql`, `20261006215630_identity_has_password.sql`, `20261007152755_membership_email_unconfirmed.sql`, `20261020230440_access_hooks.sql`, `.github/workflows/deploy-api.yml`, `09.2-26-PLAN.md`, `09.2-HOSTED-PROOFS.md` front matter.
- Local probes 2026-12-21 against `supabase_auth_rede-social` (GoTrue v2.197.0): scripts in the session scratchpad (`probe.sh`, `probe2.sh`, `probe3.sh`); all test users and the temporary `access_grants` rows were deleted (`leftover auth users: 0`, `leftover grants: 0`).
- GoTrue source (supabase/auth master), read via raw GitHub: `internal/api/external.go` (the `DisableSignup` / `ErrorCodeSignupDisabled` branch of `createAccountFromExternalIdentity`, the `!user.IsConfirmed()` call to `RemoveUnconfirmedIdentities`), `internal/models/user.go` (`RemoveUnconfirmedIdentities` sets `u.EncryptedPassword = nil`; `Confirm` sets `EmailConfirmedAt`), `internal/api/token_oidc.go` (client-id audiences, nonce rule).
- Supabase Management API spec https://api.supabase.com/api/v1-json (the `external_google_*` keys listed; no redirect-URI key).
- https://developers.google.com/identity/protocols/oauth2/web-server (redirect URI validation rules: HTTPS, no wildcard, no fragment, exact match; token endpoint; no stated redirect-URI limit).
- https://developers.google.com/identity/openid-connect/openid-connect (discovery document, `iss`, `aud`, `exp`, `nonce`, `sub` vs `email`, `email_verified`).
- https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/form-action (form submissions; redirect-after-submit inconsistency).

### Secondary (MEDIUM confidence)
- https://supabase.com/docs/guides/auth/social-login/auth-google (callback URL per project, `signInWithIdToken`, nonce, `external_google_*`; the page says nothing about signup-disabled).
- https://supabase.com/docs/guides/auth/auth-identity-linking (automatic linking by e-mail; manual linking beta; the page does not cover unconfirmed accounts, so GoTrue source was read instead).
- Google console help (search summaries): publishing status and basic scopes https://support.google.com/cloud/answer/15549945 and https://developers.google.com/identity/protocols/oauth2/production-readiness/overview ; PKCE `S256` in the discovery document https://developers.google.com/identity/openid-connect/reference.

### Tertiary (LOW confidence)
- iOS home-screen PWA behaviour with an external IdP (A1) and `*.vercel.app` acceptance by Google (A7): `[ASSUMED]`.

### Note on fetched content
Two fetched Supabase pages contained text addressed to AI agents asking to file a feedback report with Supabase. That is not part of this task and was ignored.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — nothing new; every library read from the repo's own `package.json` files.
- Architecture (the D-1064 mechanism): HIGH on the GoTrue half (proved locally), MEDIUM on the Google half (docs only, no real round trip possible here).
- Pitfalls: HIGH for 1-4, 6, 9 (proved or read in code); MEDIUM for 7; LOW for 10.

**Research date:** 2026-12-21
**Valid until:** 2027-01-20 (Google console wording and GoTrue linking are stable; re-check if Supabase upgrades GoTrue before planning executes)
