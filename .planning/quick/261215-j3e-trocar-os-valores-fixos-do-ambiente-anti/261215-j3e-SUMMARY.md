---
phase: quick-261215-j3e
plan: 01
subsystem: deploy
tags: [quick, deploy, environment-swap, apogeu-nexus, production-literals]
status: complete
commits: 1
plan_head_before: adbaaac9
key-files:
  modified:
    - .github/workflows/deploy-api.yml
    - supabase/config.toml
decisions:
  - "admin_email derived as no-reply@ + MAIL_DOMAIN (resend.dev), the pair pinned by production-auth-config.test.ts"
  - "Old GCP project name replaced in comments by 'the production GCP project (vars.GCP_PROJECT_ID)'; no new name invented"
actuals:
  tasks: 3
  commits: 1
---

# Quick 261215-j3e: production literals pointed at the Apogeu Nexus environment

Production literals of `deploy-api.yml` and the `[remotes.production]` block of `supabase/config.toml` now name the new environment. One local commit: `93f36b27` (igor.vboas, two paths, no trailer). Nothing pushed.

## What changed

- Vercel host `rede-social-apogeu-93yz.vercel.app`: environment url + PLATFORM_HOST x3 (4 hits); site_url + redirect allow-list in config.toml (one explicit `/auth/confirm**` entry).
- Cloud Run origin `api-319437545339.southamerica-east1.run.app`: API_PUBLIC_URL x3; send_email hook uri.
- Supabase ref `vbbkepncwlfgqgptnhwg`: SUPABASE_PROJECT_REF x3; `[remotes.production].project_id` (cross-checked equal).
- Vercel project `prj_FEk8hxHsPamW6PrIaM5geXycnck0` x2, team `team_hXRP5Jy4ItpW2SzD7pEZ2K2Z` x2 (API and worker).
- MAIL_DOMAIN `resend.dev` x3; admin_email `no-reply@resend.dev`.
- Comments: two that named the previous GCP project rewritten (the 20 vCPU note says it was measured on the previous project and must be confirmed); the config.toml sender comment rewritten with the resend.dev warning.

## Gates

- Old identifiers (all seven, comments included): none remain in either file.
- Counts on non-comment lines: 4/1/3/3/3/3/2/2 as planned; diff 34 non-comment lines in the workflow, 10 in config.toml.
- YAML parses; TOML parses; config.toml and workflow agree (ref, domain).
- `vitest tests/unit/production-auth-config.test.ts`: 10 passed.
- `pnpm guard:workflows`: check-workflows ok, self-test ok, check-release-env self-test ok.
- `bash scripts/guard-auth-hooks.sh`: ok (remotes: production).
- Commit hygiene: files exactly the two paths, author igor.vboas, no attribution text, `git branch -r --contains HEAD` empty, deploy-hml.yml and docs/DEPLOY.md untouched.

## Deviations from Plan

None - plan executed as written.

## Hand-off for Igor (before any push)

1. GitHub environment secret `SUPABASE_PROJECT_ID` must equal `vbbkepncwlfgqgptnhwg`; if it holds another ref, `config push` sends the base local auth values to that project. Also repoint `SUPABASE_ACCESS_TOKEN`, `SEND_EMAIL_HOOK_SECRETS`, `RESEND_SMTP_PASS`, and the vars `GCP_PROJECT_ID`, `WIF_PROVIDER`, `DEPLOY_SA`, `RUNTIME_SA`, `SUPABASE_ORG_SLUG`.
2. Create `supabase-pat-prod` and the five Mux secrets in Secret Manager of the new project. A push to master of `novo` (HEAD is already contained in novo/master) triggers deploy-api.yml; migrations and auth config land before a missing secret fails the Cloud Run revision.
3. `resend.dev` is test-only and delivers only to the account owner; Resend documents `onboarding@resend.dev` as its test sender, so `no-reply@resend.dev` may be refused. Replace MAIL_DOMAIN (workflow) and admin_email (config.toml) together with a verified domain before inviting members.
4. Still stale by instruction: `deploy-hml.yml` preflight refuses the OLD production ids (and has MAIL_DOMAIN x3) and `docs/DEPLOY.md` describes the previous environment.

## Self-Check: PASSED

Commit 93f36b27 exists; both files present and verified by the gates above.
