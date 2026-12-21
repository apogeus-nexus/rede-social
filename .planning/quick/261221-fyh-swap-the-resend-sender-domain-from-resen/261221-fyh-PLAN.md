---
phase: quick-261221-fyh
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - .github/workflows/deploy-api.yml
  - supabase/config.toml
  - packages/core/tests/project-auth-config.test.ts
  - docs/deploy/auth-mail.md
autonomous: true
requirements: [QUICK-261221-fyh]
estimate:
  tokens: 25000
  raw_tokens: 25000
  tasks: 3
  confidence: low

must_haves:
  truths:
    - "Production auth e-mail leaves from no-reply@notificacao.apogeunexus.com.br: the three MAIL_DOMAIN assignments of deploy-api.yml (api service, worker service, migrate Job) all read notificacao.apogeunexus.com.br"
    - "supabase/config.toml [remotes.production.auth.email.smtp] admin_email is exactly no-reply@ plus that same MAIL_DOMAIN, so the production-auth-config drift test stays green"
    - "The core drift guard keeps matching: the buildAuthConfigBody fixture input and its expected smtp_admin_email use the new domain, so smtp_admin_email equals the config.toml admin_email"
    - "No file outside .planning/ states the shared Resend sandbox domain as the production sender any more, and the stale config.toml comment no longer says the sender only delivers to the account owner"
    - "docs/deploy/auth-mail.md names the new sender domain wherever it states the production sender; deploy-hml.yml and docs/DEPLOY.md are untouched (they describe the old environment on purpose)"
    - "Both sender-pinning unit tests pass after the change (baseline before the change: production-auth-config 10 passed, project-auth-config 9 passed)"
    - "Local only: one path-scoped commit, no Claude co-author trailer, no push, no deploy, no supabase config/db push"
  artifacts:
    - path: ".github/workflows/deploy-api.yml"
      provides: "MAIL_DOMAIN=notificacao.apogeunexus.com.br in the migrate Job, the api service and the worker service env_vars"
      contains: "MAIL_DOMAIN=notificacao.apogeunexus.com.br"
    - path: "supabase/config.toml"
      provides: "admin_email = \"no-reply@notificacao.apogeunexus.com.br\" in the production SMTP block and a current comment"
      contains: "no-reply@notificacao.apogeunexus.com.br"
    - path: "packages/core/tests/project-auth-config.test.ts"
      provides: "mailDomain fixture and smtp_admin_email expectation on the new domain"
      contains: "notificacao.apogeunexus.com.br"
    - path: "docs/deploy/auth-mail.md"
      provides: "production sender domain stated as notificacao.apogeunexus.com.br"
      contains: "notificacao.apogeunexus.com.br"
  key_links:
    - from: ".github/workflows/deploy-api.yml MAIL_DOMAIN"
      to: "supabase/config.toml [remotes.production.auth.email.smtp] admin_email"
      via: "apps/api/tests/unit/production-auth-config.test.ts reads both files and requires admin_email == no-reply@ + MAIL_DOMAIN"
      pattern: "no-reply@notificacao.apogeunexus.com.br"
    - from: "packages/core/tests/project-auth-config.test.ts input.mailDomain"
      to: "supabase/config.toml admin_email"
      via: "the drift guard asserts buildAuthConfigBody(input).smtp_admin_email equals the TOML admin_email"
      pattern: "no-reply@notificacao.apogeunexus.com.br"
---

<objective>
Swap the Resend sender domain used for production auth e-mail from the shared Resend sandbox domain to the verified subdomain `notificacao.apogeunexus.com.br` (verified in Resend, DNS verified, on 2026-12-21). The sender becomes `no-reply@notificacao.apogeunexus.com.br`.

Purpose: the shared sandbox domain delivers only to the Resend account owner, so members never receive their sign-up confirmation, recovery or invite mail. The sender is pinned in four places that must change together: the three `MAIL_DOMAIN` assignments in `deploy-api.yml`, `admin_email` in the production SMTP block of `supabase/config.toml`, the core drift-guard fixture, and the deploy doc that states the production sender.

Output: four edited files, one local path-scoped commit. Nothing is pushed or deployed: Igor ships it later. The Resend SMTP password (`RESEND_SMTP_PASS`) and the Supabase dashboard SMTP form are NOT part of this change.
</objective>

<execution_context>
@/Users/igorvboas/Library/Developer/TRIA/rede_social/.claude/gsd-core/workflows/execute-plan.md
@/Users/igorvboas/Library/Developer/TRIA/rede_social/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@.claude/CLAUDE.md
@docs/deploy/auth-mail.md
@supabase/config.toml
@packages/core/tests/project-auth-config.test.ts
@apps/api/tests/unit/production-auth-config.test.ts

Scope was fixed by a live grep at planning time (excluding node_modules, .next, .turbo, .git and .planning):
- The shared sandbox domain literal appears only in: `.github/workflows/deploy-api.yml` (3 `MAIL_DOMAIN=` lines inside `env_vars`: the migrate Job, the api service, the worker service), `supabase/config.toml` (one comment block above `[remotes.production]` and `admin_email` in `[remotes.production.auth.email.smtp]`), and `packages/core/tests/project-auth-config.test.ts` (`mailDomain` in the fixture input, `smtp_admin_email` in the expected body).
- `apps/api/tests/unit/production-auth-config.test.ts` pins nothing literally: it reads `deploy-api.yml` and `config.toml` as text, requires exactly 3 `MAIL_DOMAIN=` lines with one distinct value, and requires `admin_email` to equal `no-reply@` + that value (and to match `^no-reply@[a-z0-9.-]+\.[a-z]{2,}$`). It needs NO edit: it passes once the workflow and the TOML agree.
- `packages/core/server/projects/auth-config.ts` builds `smtp_admin_email` as `no-reply@` + `input.mailDomain`; the core drift guard asserts that equals the TOML `admin_email`, so the core fixture and the TOML must move together.
- The previous production sender domain (`n1marketingdigital.com.br`) is still stated as "production" in `docs/deploy/auth-mail.md` (the TOML excerpt, the secret paragraph, the "Sender identity" paragraph and runbook step 1). Those are the only current-production sender statements outside the deliberately-old-environment files. `.github/workflows/deploy-hml.yml` and `docs/DEPLOY.md` also carry that old domain, on purpose: DO NOT edit either of them.
- Other `MAIL_DOMAIN` hits (`scripts/local-env.sh` local value, `apps/api/vitest.config.ts`, `packages/core/server/**`, `apps/api/tests/integration/send-email-hook.test.ts`) hold no production sender literal and need no change.

Run commands (each package has its own vitest config; both verified to work at planning time):
- `pnpm --filter @rede-social/api exec vitest run tests/unit/production-auth-config.test.ts`
- `pnpm --filter @rede-social/core exec vitest run tests/project-auth-config.test.ts`
</context>

<tasks>

<task type="auto">
  <name>Task 1: Point the sender at notificacao.apogeunexus.com.br in the deploy workflow, config.toml and the core drift fixture</name>
  <files>.github/workflows/deploy-api.yml, supabase/config.toml, packages/core/tests/project-auth-config.test.ts</files>
  <action>
Change the sender domain in these three files in one pass, because two drift guards compare them with each other and would fail if only some were changed.

1. `.github/workflows/deploy-api.yml`: in each of the three `env_vars` blocks (the migrate Job, the api service, the worker service) change the value of the existing `MAIL_DOMAIN=` line to `notificacao.apogeunexus.com.br`. Locate them with a grep for `MAIL_DOMAIN=` (expect exactly 3 lines, near lines 228, 300 and 352). Edit each line separately with enough surrounding context to be unique; do not touch `MAIL_TRANSPORT`, the secrets blocks or any other line.

2. `supabase/config.toml`:
   - In `[remotes.production.auth.email.smtp]` set `admin_email = "no-reply@notificacao.apogeunexus.com.br"`. Keep `sender_name`, `host`, `port`, `user`, `pass = "env(RESEND_SMTP_PASS)"` exactly as they are.
   - Rewrite the stale comment sentence in the block above `[remotes.production]` (the lines that currently say the Send Email Hook sends through Resend on the shared sandbox domain since 2026-12-15, that the shared Resend domain delivers only to the account owner, and that MAIL_DOMAIN and admin_email must be changed together to a verified domain before members are invited). Replace it with a statement of the current fact: the hook sends through Resend from the verified subdomain `notificacao.apogeunexus.com.br` (verified in Resend on 2026-12-21), so `MAIL_DOMAIN` in deploy-api.yml and `admin_email` below stay equal to it and must be changed together if the domain ever changes. Keep the remainder of that comment intact (the per-domain redirect allow-list WR-09 sentence before it and the `secrets` / `send-email-hook-secrets-prod` sentence after it) and keep every line a `#` comment so the block still parses. Do NOT repeat the old sandbox domain literal in the new comment text.
   - Leave the long SMTP comment block above `[remotes.production.auth.email.smtp]` alone: it already says `admin_email` is `no-reply@` + MAIL_DOMAIN and that both change together, which stays true.

3. `packages/core/tests/project-auth-config.test.ts`: in the fixture `input` set `mailDomain: 'notificacao.apogeunexus.com.br'`, and in the first test's expected body set `smtp_admin_email: 'no-reply@notificacao.apogeunexus.com.br'`. Do not change the `['a.example', 'b.example']` loop or any other literal in the file.

No change to `apps/api/tests/unit/production-auth-config.test.ts`: it derives its expectation from the workflow and the TOML (see context). Do not edit `.github/workflows/deploy-hml.yml` or `docs/DEPLOY.md`.

Do not run `supabase config push`, `supabase db push` or any other supabase command: the local CLI is linked to the old production project, and this task is file edits plus unit tests only.
  </action>
  <verify>
    <automated>pnpm --filter @rede-social/api exec vitest run tests/unit/production-auth-config.test.ts && pnpm --filter @rede-social/core exec vitest run tests/project-auth-config.test.ts && grep -q '^ *MAIL_DOMAIN=notificacao.apogeunexus.com.br$' .github/workflows/deploy-api.yml && ! grep 'MAIL_DOMAIN=' .github/workflows/deploy-api.yml | grep -qv 'MAIL_DOMAIN=notificacao.apogeunexus.com.br$' && grep -v '^#' supabase/config.toml | grep -q 'admin_email = "no-reply@notificacao.apogeunexus.com.br"' && ! grep -n 'resend\.dev' .github/workflows/deploy-api.yml supabase/config.toml packages/core/tests/project-auth-config.test.ts</automated>
  </verify>
  <done>deploy-api.yml has exactly 3 MAIL_DOMAIN lines, all notificacao.apogeunexus.com.br; config.toml production SMTP admin_email is no-reply@notificacao.apogeunexus.com.br and its comment states the verified-subdomain fact; the core fixture and expectation use the new domain; no occurrence of the old sandbox domain remains in those three files; both unit test files pass (production-auth-config 10 tests, project-auth-config 9 tests).</done>
</task>

<task type="auto">
  <name>Task 2: State the new production sender in docs/deploy/auth-mail.md</name>
  <files>docs/deploy/auth-mail.md</files>
  <action>
In `docs/deploy/auth-mail.md`, update only the four statements that name the previous production sender domain (the one the context section names as still stated as production; locate them by grepping the file for that domain):
- the TOML excerpt under "What ships" (`admin_email = "no-reply@..."`): make it `admin_email = "no-reply@notificacao.apogeunexus.com.br"`, identical to the real `supabase/config.toml` line;
- "The secret" paragraph: the Resend key is restricted to the sender domain, now `notificacao.apogeunexus.com.br`;
- the "Sender identity" paragraph: `MAIL_DOMAIN` is now `notificacao.apogeunexus.com.br` in production. Add one sentence after it recording why the value changed: the shared Resend sandbox domain delivers only to the Resend account owner, so production moved on 2026-12-21 to the subdomain `notificacao.apogeunexus.com.br`, verified in Resend with DNS verified (SPF and DKIM records added at the DNS host). Keep the existing sentence that the unit test compares `admin_email` with `MAIL_DOMAIN` in deploy-api.yml and that both change together;
- runbook step 1 ("Create the Resend key"): the `Domain:` the key is restricted to becomes `notificacao.apogeunexus.com.br`.

Do not touch the generic Resend guidance elsewhere in the file (the `mail.<platform-domain>` table row and the "Resend" bullet list use a placeholder domain by design), the old project refs and gcloud project names inside the runbook (that runbook describes the old environment and is out of scope), or any other section. Do not edit `docs/DEPLOY.md`.

This change is documentation only: it adds no new setup step and does not claim the Supabase dashboard SMTP form or the GitHub secret have been changed.
  </action>
  <verify>
    <automated>grep -n 'notificacao.apogeunexus.com.br' docs/deploy/auth-mail.md && ! grep -n 'n1marketingdigital' docs/deploy/auth-mail.md && ! grep -n 'resend\.dev' docs/deploy/auth-mail.md && changed=$(git diff --name-only -- docs/DEPLOY.md .github/workflows/deploy-hml.yml) && test -z "$changed"</automated>
  </verify>
  <done>auth-mail.md names notificacao.apogeunexus.com.br in the TOML excerpt, the secret paragraph, the sender-identity paragraph (with the reason for the change) and runbook step 1; the previous production sender domain no longer appears in that file; docs/DEPLOY.md and deploy-hml.yml show no diff.</done>
</task>

<task type="auto">
  <name>Task 3: Final repo-wide check, rerun both pinning tests, local path-scoped commit</name>
  <files>.github/workflows/deploy-api.yml, supabase/config.toml, packages/core/tests/project-auth-config.test.ts, docs/deploy/auth-mail.md</files>
  <action>
Confirm the swap is complete and contained, then commit locally.

1. Repo-wide sweep (exclude node_modules, .next, .turbo, .git and .planning): grep for the shared sandbox domain and expect NO hit anywhere. A hit means a pin was missed, so fix it before committing. Also run `git status --short` for the four files and `git diff --stat` and confirm only these four files changed (the working tree holds many unrelated untracked files under `.claude/` and `.planning/`; they are not part of this change).
2. Re-run both unit test files with the two commands from the context section and record the pass counts (expected 10 passed and 9 passed, the same as the pre-change baseline).
3. Commit with explicit paths only. Stage the four files by name (`git add <the four paths>`), then `git commit` restricted to the same four paths. NEVER `git add -A`, `git add .` or `git commit -a`. Commit subject: `fix(mail): send auth e-mail from notificacao.apogeunexus.com.br`. Body (plain text): the shared sandbox domain delivered only to the Resend account owner; MAIL_DOMAIN in deploy-api.yml (3 places), admin_email in the production SMTP block of supabase/config.toml, the core drift-guard fixture and docs/deploy/auth-mail.md now name the verified subdomain; not pushed, not deployed. The commit message must carry NO co-author trailer and must not mention Claude or any AI tool (public repository, project rule).
4. Do NOT push, do NOT deploy, do NOT run any supabase command, do NOT run db seed/reset or integration suites.
5. Report in the SUMMARY: the final diff stat, both test result lines, and what is still Igor's to do for the sender to actually change in production: add the `notificacao.apogeunexus.com.br` Sender email address (`no-reply@notificacao.apogeunexus.com.br`) in the Supabase dashboard custom SMTP form, hold a Resend API key with sending access on that domain in the `RESEND_SMTP_PASS` GitHub environment secret and in Secret Manager `resend-api-key-prod` for the API, and push + approve the production deploy so `MAIL_DOMAIN` reaches the api, worker and migrate Job. State these as owed-by-Igor items, not as done.
  </action>
  <verify>
    <automated>pnpm --filter @rede-social/api exec vitest run tests/unit/production-auth-config.test.ts && pnpm --filter @rede-social/core exec vitest run tests/project-auth-config.test.ts && test -z "$(grep -rn 'resend\.dev' --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=.turbo --exclude-dir=.git --exclude-dir=.planning . 2>/dev/null)" && files=$(git show --name-only --format= HEAD) && n=$(printf '%s\n' "$files" | wc -l | tr -d ' ') && test "$n" -eq 4 && msg=$(git log -1 --format=%B) && ! printf '%s' "$msg" | grep -qi 'co-authored-by\|claude' && printf '%s' "$msg" | grep -q 'notificacao.apogeunexus.com.br'</automated>
  </verify>
  <done>No occurrence of the shared sandbox domain remains outside .planning/; both unit test files pass; HEAD is a single commit touching exactly the four files with the conventional subject and no co-author trailer; nothing pushed, nothing deployed, no supabase command run; the SUMMARY lists the owed-by-Igor items (dashboard SMTP form, RESEND_SMTP_PASS / resend-api-key-prod on the new domain, push and deploy).</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| repo config -> hosted Supabase Auth / Cloud Run | `admin_email` and `MAIL_DOMAIN` decide the From identity of auth mail once a human pushes and deploys; this change only edits files |
| CI secrets -> repo | the Resend SMTP key must never reach git; this change adds no credential |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-quick-fyh-01 | Spoofing | sender identity (`MAIL_DOMAIN` vs `admin_email` vs the Resend-verified domain) | medium | mitigate | the three MAIL_DOMAIN lines and admin_email are changed together and `production-auth-config.test.ts` asserts `admin_email == no-reply@ + MAIL_DOMAIN`; the domain is the one verified in Resend (SPF + DKIM), so mail passes DMARC alignment instead of being rejected |
| T-quick-fyh-02 | Information Disclosure | Resend SMTP password in git | high | mitigate | no credential is added; `pass` stays `env(RESEND_SMTP_PASS)` and the existing test that forbids a `re_` key shape in config.toml and the workflow keeps running in Task 1 and Task 3 |
| T-quick-fyh-03 | Tampering | accidental push or deploy of an incomplete sender swap (new `MAIL_DOMAIN` before the Resend key covers the new domain) | medium | accept | local commit only; no push, no deploy, no supabase config push; Igor's checklist for the dashboard form and the key is listed in the SUMMARY |
| T-quick-fyh-04 | Tampering | path-scoped commit sweeping unrelated untracked files | low | mitigate | explicit `git add` of four named paths, never `-A`/`.`/`-a`, and the verify step requires HEAD to touch exactly four files |
</threat_model>

<verification>
- `pnpm --filter @rede-social/api exec vitest run tests/unit/production-auth-config.test.ts` passes (10 tests).
- `pnpm --filter @rede-social/core exec vitest run tests/project-auth-config.test.ts` passes (9 tests).
- A repo-wide grep (excluding node_modules, .next, .turbo, .git, .planning) for the shared sandbox domain returns nothing.
- `deploy-api.yml` has exactly 3 `MAIL_DOMAIN=notificacao.apogeunexus.com.br` lines; `config.toml` `admin_email` is `no-reply@notificacao.apogeunexus.com.br`.
- `git diff` of `docs/DEPLOY.md` and `.github/workflows/deploy-hml.yml` is empty.
- HEAD touches exactly the four files, has no co-author trailer, and `git status` shows nothing pushed.
</verification>

<success_criteria>
Production auth e-mail is configured (in files) to be sent from `no-reply@notificacao.apogeunexus.com.br`: workflow, config.toml, core drift fixture and deploy doc agree, both sender-pinning unit tests pass, the old-environment files are untouched, and one local commit holds the change. Igor's remaining manual steps (Supabase dashboard SMTP form, Resend key on the new domain, push and deploy) are listed in the SUMMARY.
</success_criteria>

<output>
Create `.planning/quick/261221-fyh-swap-the-resend-sender-domain-from-resen/261221-fyh-SUMMARY.md` when done
</output>
