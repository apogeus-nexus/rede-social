# Phase 14: Login e cadastro com conta Google (Gmail) - Context

**Gathered:** 2026-12-21
**Status:** Ready for planning

> Decision numbering continues from Phase 12.12 and its UI contract (up to UI-D-1052); this phase owns **D-1053 onward**.
>
> **How these decisions were made.** The owner's request was "algo simples. só quero adicionar um botão na tela de cadastro para criar conta com gmail e outro botão na tela de login para logar com gmail" (2026-12-21). He declined the four gray areas offered (who turns Google on, first access, same e-mail with a password account, button and errors) and asked for the simple path. The decisions below are therefore **Claude's defaults chosen for the simplest result, not answers the owner gave one by one**. D-1053 is the owner's own words. Any of the others can be reopened before `/gsd-plan-phase 14`.

<domain>
## Phase Boundary

A person can create an account and sign in with a Google account, beside e-mail and password, on the tenant's own host. Two buttons and nothing more: **"Criar conta com Google"** on `/cadastro` and **"Entrar com Google"** on `/entrar`. The e-mail and password flow works exactly as before.

The three layers the owner named:
- **Front:** the two buttons, the return from Google, the pt-BR notices.
- **Back:** the Google provider on every tenant's Supabase project, the start and return of the sign-in through the web server, and the link to the host's tenant and its rules (consents, access gate).
- **Database:** only the migrations the Google identity proves necessary (D-1065).

Out: a per-tenant on/off switch, linking or unlinking Google from Perfil, the Google photo as avatar, other providers (Apple, Facebook), Google One Tap, the native app (Phase 13), and any change to how e-mail and password sign in. See Deferred.

</domain>

<decisions>
## Implementation Decisions

### What the person sees
- **D-1053:** **Two buttons and nothing more.** "Criar conta com Google" on `/cadastro` and "Entrar com Google" on `/entrar`, beside the existing form, which stays as it is. This is the owner's own request. Any Google account works, not only `@gmail.com`, so the copy says "Google", never "Gmail", and the button follows Google's own button guidelines (logo, wording, colours) inside the tenant's brand. — **Reversibility:** reversible — two buttons and their copy.
- **D-1054:** **Both buttons start the same sign-in.** The only differences are the label and the page a failure returns to. A person with no account who taps "Entrar com Google" is not refused, they continue as a new person (D-1056), which matches D-305 (a correct password without a membership leads to "Participar").
- **D-1055:** **The button shows only on tenant hosts**, never on the platform host. The platform host serves `super_admin` only (D-21) and stays e-mail and password. Generic hosts (Preview, localhost) show it when their project has Google on. — **Reversibility:** reversible — one condition in the page.

### A new person
- **D-1056:** **A Google identity without a membership on the host's tenant lands on the existing "Participar" screen.** It shows the name filled from Google, both consent boxes (rules and platform terms) and one confirm, and the membership is created by `POST /v1/join`. No new consent screen is built. The `/cadastro` page does not need its boxes ticked before the Google button works; the person is asked once, on "Participar". — **Reversibility:** reversible — a later phase can carry the ticks through the Google round trip and skip "Participar".
- **D-1057:** **Google proves the e-mail.** A Google account is created confirmed: no "Verifique seu e-mail" step, and the admin's "e-mail não confirmado" badge never shows for it.
- **D-1058:** **A membership is created only by the API after the consents and the access gate pass.** A Google sign-in alone never creates a member, not by a trigger, not by GoTrue, not by the callback. Whatever mechanism the research picks, a person who skipped the consents or the gate ends with no membership. — **Reversibility:** one-way — this is the existing invariant (signup.ts and join.ts are the only writers); relaxing it would need a migration and a rewrite of the gate.

### A person who already has an account
- **D-1059:** **Same e-mail as a password account in the same tenant project becomes one account.** The person who made an account with e-mail and password and later taps Google with the same address gets the same member, not a second one (Supabase links by verified e-mail). The research must first prove that an unconfirmed password account cannot be used to take over the address (password signups are created unconfirmed today); if it can, the unconfirmed account's password is cleared before the link. — **Reversibility:** costly — a linked identity cannot be silently undone, support would have to delete the identity by hand.
- **D-1060:** **A Google-only account has no password and must not be trapped.** The "Você já tem uma conta, digite sua senha" step (D-301) and `app.identity_has_password` must handle an account that has no password: the person is told to use "Entrar com Google" or to set a password through "Esqueci minha senha". The answer still never names another community (D-302). Exact copy belongs to the UI contract.
- **D-1061:** **A Google failure returns to the page the person came from.** Cancelling on Google's screen, a Google error or an expired round trip returns to `/entrar` or `/cadastro` with one pt-BR notice ("Não foi possível entrar com o Google. Tente de novo ou use seu e-mail e senha."), never the provider's own error text.

### Who turns Google on
- **D-1062:** **One Google app for the whole platform, created once by Igor.** It is an external step in Google Cloud that Claude cannot do, and the phase's release notes list it. The client id and secret live **once per environment** (Secret Manager in production, the local env file for development), never per tenant and not in the panel in this phase. Google's consent screen shows the platform's name, not the tenant's. — **Reversibility:** costly — tenants that later want their own Google app need the per-tenant keys of the Deferred list.
- **D-1063:** **Every tenant project gets Google switched on by the push that already configures it.** Provisioning's `PATCH config/auth` (Phase 09.2 and 09.4, `buildAuthConfigBody`) carries the Google keys, and the tenants that already exist get them through a reconcile run like the allow-list reconcile. A customer-owned project uses its own sealed token (the D-569 permission list already includes Project Settings read-write). There is **no per-tenant switch**: the button shows wherever the project has Google on. — **Reversibility:** reversible — a switch can be added later without a migration of what is stored.
- **D-1064:** **The goal is no manual step per new tenant in Google's console.** Each Supabase project has its own return address that Google must know, so N tenants could mean N manual entries. The research must find a way that does not need one (candidates, and the planner picks after the research, are a single return address on the platform domain with a one-time handoff to the tenant's host; the identity-token flow, which uses no Supabase redirect; a custom auth domain). If none exists, **stop and tell Igor the manual cost before planning**. — **Reversibility:** one-way — the return address is registered in Google and the redirect shape is a published contract once tenants use it.

### Database
- **D-1065:** **Migrations are only what the research proves necessary, all expand-only.** Known candidates, each with a pgTAP case where a function or policy changes. The `on_auth_user_created` mirror reads `raw_user_meta_data->>'name'` and Google sends `name` and `full_name`, so the mirror falls back to them. `app.identity_has_password` and the join state cope with an account that has no password (D-1060). The e-mail-unconfirmed helper treats a Google identity as confirmed (D-1057). No new table and no provider column are planned, because Supabase's own `auth.identities` already records the provider; one is added only if research shows a read the API needs. — **Reversibility:** reversible — expand-only, nothing rewritten.

### Test posture
- **D-1066:** **Google cannot be driven by Playwright or CI.** The e2e suite stubs the provider's return (a test identity token or a stubbed callback) and proves the web, API and database sides; the one real Google round trip is a UAT row Igor runs on a real tenant host with a real Google account. Local development needs a real Google app pointed at the local stack to try it by hand.

### Carried forward (locked before this discussion, do not re-open)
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

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### This phase
- `.planning/ROADMAP.md` Phase 14 block — the goal, scope and dependencies (Phase 1, 08.1, 09.2, 09.4; not Phase 13).
- `.planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-CONTEXT.md` — this file.

### Earlier decisions that still hold
- `.planning/phases/01-foundation-kernel-tenancy-auth-ci-cd/01-CONTEXT.md` D-01..D-04, D-06, D-10, D-13, D-21..D-23 — sign-up fields, the two consents, no enumeration, tenant from host, HttpOnly cookies.
- `.planning/phases/08.1-multi-tenant-identity/08.1-CONTEXT.md` D-301..D-311 — "já tem conta", the join screen ("Participar"), membership selection by host, per-community profile.
- `.planning/phases/09.1-acesso-por-gateway-de-pagamento/09.1-CONTEXT.md` D-485..D-497 — the access gate, the messages, the hooks that stay coarse, "Assinatura pendente".
- `.planning/phases/09.2-banco-por-tenant-projeto-supabase-dedicado-por-tenant/09.2-CONTEXT.md` D-533, D-539, D-541, D-542 — one account per tenant, sealed credentials, the bootstrap steps.
- `.planning/phases/09.4-projeto-do-tenant-no-supabase-do-cliente/09.4-CONTEXT.md` D-566..D-576 — customer-owned projects, the scoped token and its permission list.
- `.planning/phases/13-app-nativo-ios-e-android-por-tenant-white-label/13-RESEARCH.md` NATIVE-01 — the native shell opens only the tenant's primary host, anything else goes to the system browser (relevant to Deferred).
- `.planning/phases/12-formulario-de-perfil-do-tenant/` — the profile form gate (`PROFILE_FORM_PENDING`, `/completar-perfil`) still applies to a Google account.

### Operations and conventions
- `docs/deploy/auth-mail.md` — auth mail, the Send Email hook, and the warning that `supabase config push` wipes the runtime redirect allow-list.
- `packages/core/docs/SCHEMA-CONVENTIONS.md` — `tenant_id` first, RLS on every table, expand-only.
- `.planning/REQUIREMENTS.md` — AUTH-* and TENANT-* requirement ids; new ids for this phase are written by research and planning.
- Supabase docs the researcher must read first (Context7 or the site): "Login with Google" (`signInWithOAuth` and `signInWithIdToken`), "Identity linking" (automatic linking by verified e-mail, pre-hijacking), "Redirect URLs", and the Management API `PATCH /v1/projects/{ref}/config/auth` keys `external_google_*`.

</canonical_refs>

<code_context>
## Existing Code Insights

*From a read-only map of the e-mail and password flow on 2026-12-21. There is no Google or OAuth code anywhere today.*

### Reusable Assets
- `apps/web/app/(auth)/entrar/page.tsx` (form 197-236, "Criar nova conta" button 238-251, `?erro=` notices 187-196) and `apps/web/app/(auth)/cadastro/[slug]/page.tsx` — where the two buttons go.
- `apps/web/app/(auth)/participar/*` — the "Participar" screen (name plus both consents, `POST /v1/join`); D-1056 reuses it. `apps/web/lib/bootstrap.ts` already turns `TENANT_HOST_MISMATCH` into `/participar`.
- `apps/web/app/(auth)/ConsentFields.tsx` — the two-checkbox component.
- `packages/core/server/tenancy/join.ts` (`joinState`, `joinTenant`) and `apps/api/src/routes/join.ts` — the one place a membership is created for an existing identity.
- `apps/web/app/auth/confirm/route.ts` and `/auth/continuar` — the pattern for an inert GET plus a POST route handler that sets cookies (mail scanners burn links).
- `packages/core/server/projects/auth-config.ts` (`buildAuthConfigBody`) and `steps.ts:397-428` — the one `PATCH config/auth` per project, where the Google keys are added; `packages/core/server/domains/auth-allow-list.ts` and its reconcile — the model for D-1063.
- `join_draft` HttpOnly cookie (`cadastro/[slug]/actions.ts`) — precedent for carrying state across a round trip.

### Established Patterns
- The web talks to GoTrue directly with `@supabase/ssr` 0.12.7 (`flowType` pkce by default) through `createClient()` built from the host's project coordinates; the API only verifies the bearer and owns signup and join. There is no browser Supabase client and no `/auth/callback`.
- Membership is created only by the API insert (`signup.ts`, `join.ts`); a mirror trigger fills `public.users` and `member_profiles`.
- Public auth paths are pt-BR; `proxy.ts` treats `/auth/` as public (line 34) and clears stale `sb-*-auth-token` cookies of another project.

### Integration Points and surprises for the researcher
1. **GoTrue signup is off in every project** (`enable_signup=false` in `supabase/config.toml:252`, `disable_signup` in tenant projects, pinned by `apps/api/tests/integration/gotrue-signup-disabled.test.ts`). This normally blocks a brand-new Google user too, and D-1058 forbids opening it without the gate. Prove the mechanism.
2. **The redirect allow-list writer only admits `https://<host>/auth/confirm**`** (`ALLOW_LIST_ENTRY`, `auth-allow-list.ts:61`) and `supabase config push` wipes the runtime list. A Google return address outside `/auth/confirm` needs the writer and the reconcile extended.
3. **`form-action 'self'` is in the CSP** (`apps/web/lib/csp.ts:110`). A form POST that redirects to Google may be blocked, so start the sign-in with a link or allow Google's host there.
4. **`/v1/join/*` verifies the bearer against the central project only** (`require-identity.ts:18-19`, plan 09.2-26 has a plan and no summary). Prove that a Google person on a tenant-project host can reach "Participar", and fix the verification per project if not.
5. **The access hooks are disabled in production and in tenant projects** and enabled locally, so local and hosted behave differently; the gate for a Google person lives in the API (D-495).
6. **Linking with an unconfirmed password account is untested** and `enable_manual_linking=false` (`config.toml:256`).
7. **The platform's production `site_url` is a Vercel host**, and `[auth.external.google]` is absent from `config.toml`; no Google env var exists in `.env.example`, `scripts/supabase.sh` or the workflows.

</code_context>

<specifics>
## Specific Ideas

- The owner's words: "algo simples", one button on the signup screen "para criar conta com gmail" and one on the login screen "para logar com gmail". He tests by hand on his own machine and wants it to work through the interface, with nothing to edit per tenant (see the team's note on how Igor works).
- Say "Google" in the product, because a Google account does not have to be a Gmail address.

</specifics>

<deferred>
## Deferred Ideas

- **The native app (Phase 13).** Google refuses OAuth inside an embedded WebView, and the shell opens any host other than the tenant's primary in the system browser (NATIVE-01). Phase 13 must decide to hide the button inside the shell or run the round trip in the system browser. `apps/native` does not exist yet, so this phase cannot test it.
- **A per-tenant on/off switch** for the Google button, and a Google app of the tenant's own (its own client id and secret, sealed like the project credentials, D-539), shown on the consent screen with the tenant's name.
- **"Vincular conta Google" in Perfil**, unlinking it, and adding a password to a Google-only account from Perfil.
- **The Google photo as the avatar** (it would be copied through the media pipeline, never hot-linked) and the Google name as the display name beyond the prefill of D-1056.
- **Carrying the two consent ticks through the Google round trip** so `/cadastro` skips "Participar".
- **Other providers** (Apple, Facebook, Microsoft) and Google One Tap.
- **A "Google" field in the platform panel** for the client id and secret, instead of once per environment (D-1062).

### Reviewed Todos (not folded)
None — no pending todo matched this phase.

</deferred>

---

*Phase: 14-login-e-cadastro-com-conta-google-gmail*
*Context gathered: 2026-12-21*
