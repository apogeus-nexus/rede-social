---
phase: quick-261221-fyh
plan: 01
status: complete
commits: 1
plan_head_before: 161aa245
completed: 2026-12-21
key-files:
  modified:
    - .github/workflows/deploy-api.yml
    - supabase/config.toml
    - packages/core/tests/project-auth-config.test.ts
    - docs/deploy/auth-mail.md
---

# Quick 261221-fyh: Resend sender moved to notificacao.apogeunexus.com.br

Production auth e-mail is now configured (in files only) to leave from `no-reply@notificacao.apogeunexus.com.br`, the subdomain verified in Resend on 2026-12-21, instead of the shared Resend sandbox domain that delivers only to the account owner.

## What changed

- `.github/workflows/deploy-api.yml`: the three `MAIL_DOMAIN=` lines (migrate Job, api service, worker service) read `notificacao.apogeunexus.com.br`.
- `supabase/config.toml`: `[remotes.production.auth.email.smtp] admin_email` is `no-reply@notificacao.apogeunexus.com.br`; the stale comment above `[remotes.production]` now states the verified-subdomain fact.
- `packages/core/tests/project-auth-config.test.ts`: fixture `mailDomain` and expected `smtp_admin_email` use the new domain.
- `docs/deploy/auth-mail.md`: TOML excerpt, secret paragraph, sender-identity paragraph (with the reason for the change) and runbook step 1 name the new domain.
- `docs/DEPLOY.md` and `.github/workflows/deploy-hml.yml` untouched. `apps/api/tests/unit/production-auth-config.test.ts` needed no edit.

Commit: `e57b17dd` (local only, 4 files, no co-author trailer, not pushed, not deployed, no supabase command run).

## Verification

- `production-auth-config.test.ts`: 10 passed (10).
- `project-auth-config.test.ts`: 9 passed (9).
- Repo-wide grep (excluding node_modules, .next, .turbo, .git, .planning) for the old sandbox domain: no hits.

## Deviations from Plan

None - plan executed as written.

## Still Igor's to do (not done by the executor)

1. Put `no-reply@notificacao.apogeunexus.com.br` in the Sender email address field of the Supabase dashboard custom SMTP form.
2. Make sure the `RESEND_SMTP_PASS` GitHub environment secret and the `resend-api-key-prod` Secret Manager key have sending access on the new domain.
3. Push and approve the production deploy so `MAIL_DOMAIN` reaches the api, worker and the migrate Job.

## Self-Check: PASSED

Four files edited and committed (e57b17dd); both unit tests green; old-environment files unchanged.
