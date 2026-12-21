# Phase 14: Login e cadastro com conta Google (Gmail) - Context

**Gathered:** 2026-12-21
**Status:** Ready for planning

> Decision numbering continues from Phase 12.12 and its UI contract (up to UI-D-1052); this phase owns **D-1053 onward**.
>
> **Amended 2026-12-21 after the research, with the owner's approval.** `14-RESEARCH.md` proved the native Supabase Google provider needs one manual Google-console entry per tenant and still refuses a new person while signup is off, so D-1063 is superseded, D-1055, D-1060, D-1062, D-1064 and D-1065 are amended in place, and D-1067, D-1068 and D-1069 are new. The owner accepted the research's recommendation (asked and answered 2026-12-21). `14-UI-SPEC.md` carries the matching amendment (UI-D-1072..UI-D-1075).
>
> **How these decisions were made.** The owner's request was "algo simples. só quero adicionar um botão na tela de cadastro para criar conta com gmail e outro botão na tela de login para logar com gmail" (2026-12-21). He declined the four gray areas offered (who turns Google on, first access, same e-mail with a password account, button and errors) and asked for the simple path. The decisions below are therefore **Claude's defaults chosen for the simplest result, not answers the owner gave one by one**. D-1053 is the owner's own words. Any of the others can be reopened before `/gsd-plan-phase 14`.

<domain>
## Phase Boundary

A person can create an account and sign in with a Google account, beside e-mail and password, on the tenant's own host. Two buttons and nothing more: **"Criar conta com Google"** on `/cadastro` and **"Entrar com Google"** on `/entrar`. The e-mail and password flow works exactly as before.

The three layers the owner named:
- **Front:** the two buttons, the return from Google, the pt-BR notices.
- **Back:** the Google sign-in conducted by our own API (D-1067, which replaced "the Google provider on every tenant's Supabase project"), the start and return of the sign-in through the web server, and the link to the host's tenant and its rules (consents, access gate).
- **Database:** only the migrations the Google identity proves necessary (D-1065).

Out: a per-tenant on/off switch, linking or unlinking Google from Perfil, the Google photo as avatar, other providers (Apple, Facebook), Google One Tap, the native app (Phase 13), and any change to how e-mail and password sign in. See Deferred.

</domain>

<decisions>
## Implementation Decisions

### What the person sees
- **D-1053:** **Two buttons and nothing more.** "Criar conta com Google" on `/cadastro` and "Entrar com Google" on `/entrar`, beside the existing form, which stays as it is. This is the owner's own request. Any Google account works, not only `@gmail.com`, so the copy says "Google", never "Gmail", and the button follows Google's own button guidelines (logo, wording, colours) inside the tenant's brand. — **Reversibility:** reversible — two buttons and their copy.
- **D-1054:** **Both buttons start the same sign-in.** The only differences are the label and the page a failure returns to. A person with no account who taps "Entrar com Google" is not refused, they continue as a new person (D-1056), which matches D-305 (a correct password without a membership leads to "Participar").
- **D-1055:** **The button shows only on tenant hosts**, never on the platform host and, after the research, never on generic hosts (Preview, localhost) either. The platform host serves `super_admin` only (D-21) and stays e-mail and password. A generic host has no verified tenant domain, so there is no safe place to hand the person back to (D-1067); development and e2e use the seeded tenant hosts such as `rede-demo.localhost:3000`. — **Reversibility:** reversible — one condition in the page.

### A new person
- **D-1056:** **A Google identity without a membership on the host's tenant lands on the existing "Participar" screen.** It shows the name filled from Google, both consent boxes (rules and platform terms) and one confirm, and the membership is created by `POST /v1/join`. No new consent screen is built. The `/cadastro` page does not need its boxes ticked before the Google button works; the person is asked once, on "Participar". — **Reversibility:** reversible — a later phase can carry the ticks through the Google round trip and skip "Participar".
- **D-1057:** **Google proves the e-mail.** A Google account is created confirmed: no "Verifique seu e-mail" step, and the admin's "e-mail não confirmado" badge never shows for it.
- **D-1058:** **A membership is created only by the API after the consents and the access gate pass.** A Google sign-in alone never creates a member, not by a trigger, not by GoTrue, not by the callback. Whatever mechanism the research picks, a person who skipped the consents or the gate ends with no membership. — **Reversibility:** one-way — this is the existing invariant (signup.ts and join.ts are the only writers); relaxing it would need a migration and a rewrite of the gate.

### A person who already has an account
- **D-1059:** **Same e-mail as a password account in the same tenant project becomes one account.** The person who made an account with e-mail and password and later taps Google with the same address gets the same member, not a second one (Supabase links by verified e-mail). The research must first prove that an unconfirmed password account cannot be used to take over the address (password signups are created unconfirmed today); if it can, the unconfirmed account's password is cleared before the link. — **Reversibility:** costly — a linked identity cannot be silently undone, support would have to delete the identity by hand.
- **D-1060:** **A Google-only account must not be trapped, and the sign-up answer never reveals how an account signs in.** The research proved that a Google-created account cannot be told apart from a password account (GoTrue stores a random 60-character hash, so `app.identity_has_password` answers true for it). So there is **one** "Você já tem uma conta" state, the existing one of D-301 (password field, both consents), with the "Entrar com Google" button added under it, beside the existing "Esqueceu a senha?" link. A person whose account is Google-only taps the button; nobody is trapped; no new server fact and no migration are needed. The answer still never names another community (D-302). Exact copy and placement belong to the UI contract (UI-D-1072..UI-D-1075, amended).
- **D-1061:** **A Google failure returns to the page the person came from.** Cancelling on Google's screen, a Google error or an expired round trip returns to `/entrar` or `/cadastro` with one pt-BR notice ("Não foi possível entrar com o Google. Tente de novo ou use seu e-mail e senha."), never the provider's own error text.

### Who turns Google on
- **D-1062:** **One Google app for the whole platform, created once by Igor.** It is an external step in Google Cloud that Claude cannot do, and the phase's release notes list it (the steps are in `14-RESEARCH.md`, "Igor's one-time steps"). The client id and secret live **once per environment** (Secret Manager in production, the local env file for development), **only in the API**, never per tenant, never in Vercel and not in the panel in this phase. Google's consent screen shows the platform's name, not the tenant's. — **Reversibility:** costly — tenants that later want their own Google app need the per-tenant keys of the Deferred list.
- **D-1063 [informational] (superseded by D-1067):** The original default pushed the Google keys to every tenant project through `PATCH config/auth`. The research proved it needs one manual Google-console entry per tenant and still refuses a new person while signup is off. **Nothing is configured per tenant project now:** no `external_google_*` push, no reconcile run, no customer-owned-project question, no change to `buildAuthConfigBody`, the redirect allow-list or `supabase/config.toml`. There is still no per-tenant switch.
- **D-1064:** **The goal is no manual step per new tenant in Google's console. Resolved by the research.** The mechanism is D-1067: one return address on the platform web host, registered once. A later environment move adds one address, never one per tenant. — **Reversibility:** one-way — the return address is registered in Google and the redirect shape is a published contract once tenants use it.

### Database
- **D-1065:** **Migrations are only what the research proves necessary, all expand-only. The research found none.** The mirror takes the name the API writes into `user_metadata.name`, so no `full_name` fallback is needed; `app.membership_email_unconfirmed` already reads false for a confirmed account (probe); the account lookup uses the existing mirror plus `admin.getUserById`; and D-1060 no longer needs a "has no password" fact. No new table and no provider column. If planning finds a read it cannot do without SQL, the migration is expand-only with a pgTAP case. — **Reversibility:** reversible — expand-only, nothing rewritten.

### Test posture
- **D-1066:** **Google cannot be driven by Playwright or CI.** The e2e suite stubs the provider's return (a test identity token or a stubbed callback) and proves the web, API and database sides; the one real Google round trip is a UAT row Igor runs on a real tenant host with a real Google account. Local development needs a real Google app pointed at the local stack to try it by hand.

### The mechanism (added after the research; D-1067 and D-1068 were approved by the owner on 2026-12-21, D-1069 is the exact form of the mitigation D-1059 already asked for)
- **D-1067:** **Our API conducts the Google sign-in; Supabase Auth only mints the session.** The tenant host starts it with a plain link; the API runs the Google code flow with PKCE and a nonce and verifies the ID token with `jose`; Google returns to **one** address on the platform web host (`https://<PLATFORM_HOST>/auth/google/callback`, plus `http://localhost:3000/auth/google/callback` for development); the API seals the state and a 90-second ticket with the existing AES-GCM `seal/open`; the browser goes back to the tenant host, where the ticket is redeemed against a cookie only that browser holds (this defeats login CSRF). The API then finds or creates the user through the **tenant project's own admin API** (`createUser` with `email_confirm: true` and no password, which works while signup stays off, so D-1058 holds and the access gate is checked before a newcomer is created), and the web finishes with `admin.generateLink(magiclink)` plus `verifyOtp`, exactly like `/auth/confirm`. Cookies stay HttpOnly. An ID token is accepted only with `email_verified === true`. No package is added. — **Reversibility:** one-way — the return address is registered in Google and the redirect shape becomes a published contract (same weight as D-1064).
- **D-1068:** **"Participar" must work for a Google person on a tenant-project host, so Phase 14 keeps the identity lane.** `requireIdentity` verifies every bearer against the central project only (`require-identity.ts:18-19`), so a session from a tenant project gets 401 on `GET /v1/join/state`. Phase 14 changes it to verify against the host's project, as `requireAuth` does. Plan 09.2-26 (not executed, `contract_gate: closed`) would delete `routes/join.ts`, `tenancy/join.ts`, `require-identity.ts` and `/v1/join`; it must **keep `GET /v1/join/state`, `POST /v1/join` and the identity lane**, and its guard `guard-identity-removed.sh` must stop listing them. A Phase 14 plan carries that edit of the 09.2-26 plan, and a note on 09.2-26 itself points here. — **Reversibility:** reversible — a doc edit and a kept lane.
- **D-1069:** **An unconfirmed password account is never taken over by the Google link.** The research proved that minting a session for an unconfirmed account confirms it and leaves the squatter's password valid. When the Google e-mail matches an **unconfirmed** account of the same project, the API deletes that account (its foreign keys cascade to `memberships`, `consent_records` and `users`) and creates a fresh confirmed one; it **refuses**, and does not delete, an unconfirmed account that was invited (a first-admin invite must survive). A confirmed password account with the same e-mail becomes one account (D-1059). — **Reversibility:** costly — deleting an account cannot be undone; the integration cases must prove the cascade (research A4).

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
- `.planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-RESEARCH.md` — the mechanism (D-1067), the probes, the threat table, requirement ids GOOG-01..17, "Igor's one-time steps", the validation architecture.
- `.planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-UI-SPEC.md` — the approved UI contract, amended for D-1055 and D-1060.
- `.planning/phases/09.2-banco-por-tenant-projeto-supabase-dedicado-por-tenant/09.2-26-PLAN.md` — the removal plan D-1068 amends.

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
