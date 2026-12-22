---
phase: 14-login-e-cadastro-com-conta-google-gmail
plan: 09
subsystem: infra
tags: [google-login, release, secret-manager, workflow, preflight, D-1062, D-1065]

requires:
  - phase: 14-login-e-cadastro-com-conta-google-gmail
    provides: "plan 01 all-or-none Google settings, plan 08 release notes, Igor's steps and the manual-proofs ledger"
provides:
  - "deploy-api.yml: the three Google settings together on the Deploy the API step only (client id and return address as literals, the secret as google-client-secret-prod:latest)"
  - "check-release-env.sh: the opt-in --with-google flag, with self-test fixtures; the production Release preflight passes it"
  - "docs/DEPLOY.md and the ledger brought in line; ledger row P14 (pending)"
affects: [phase 14 verification and closure, the production release]

plan_head_before: aa946ef479ce49125a92fac68c5f27ac1382f03e
actuals:
  tokens: 9000
  tasks: 3
  commits: 2

tech-stack:
  added: []
  patterns:
    - "a release preflight flag that is opt-in per workflow, so the homolog workflow and the default run keep their behaviour"

key-files:
  created: []
  modified:
    - .github/workflows/deploy-api.yml
    - scripts/check-release-env.sh
    - docs/DEPLOY.md
    - .planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-MANUAL-PROOFS.md

key-decisions:
  - "Branch that ran: the owner confirmed (not 'depois'). Task 1 was resolved by Igor's own reply carrying the client id and 'secret criada'."
  - "GOOGLE_REDIRECT_URI is built from the PLATFORM_HOST literal of the same file (rede-social-apogeu-93yz.vercel.app), the address the orchestrator gave him to register."
  - "The DEPLOY order was rewritten to match the file: the API deploy that first ships the code now also sets the three settings, so the production approval is the gate that keeps 'web live first'."

patterns-established:
  - "Points the owner did not confirm are written down as unconfirmed in the ledger row, never as verified"

requirements-completed: [GOOG-16]
requirements-pending: [GOOG-19]

coverage:
  - id: D1
    description: "The three Google settings sit together on the Deploy the API step only; the migrate job, the worker and the homolog workflow carry none; the stand-in switch is in no deploy file"
    requirement: GOOG-16
    verification:
      - kind: other
        ref: "bash scripts/check-workflows.sh, check-workflows.sh --self-test, and the plan's second awk/grep block (VERIFY2_OK)"
        status: pass
    human_judgment: false
  - id: D2
    description: "A missing Google secret fails the release before any migration (opt-in --with-google), with and without the flag covered by the self-test"
    requirement: GOOG-16
    verification:
      - kind: other
        ref: "bash scripts/check-release-env.sh --self-test"
        status: pass
    human_judgment: false
  - id: D3
    description: "The owner created the Google app, the client and the secret, and Google answers on the production API"
    requirement: GOOG-19
    verification: []
    human_judgment: true
    rationale: "Done in Igor's words only; the secret's existence, 'Em produção' and the registered return address were not seen by any agent and are proved by the preflight and the first real tap (ledger P14, P5, P1)"

duration: 12min
completed: 2026-12-22
status: complete
---

# Phase 14 Plan 09: Production wiring of login with Google Summary

**The production API workflow now carries the three Google settings together on the API service only, and the production Release preflight checks the Google secret (`--with-google`) before any migration; nothing was pushed or deployed.**

## Branch that ran

The owner confirmed. Task 1 (checkpoint) was resolved by Igor's reply: "secret criada" plus the client id
`319437545339-uakbohtojn7luv0p032es09hqrrnf609.apps.googleusercontent.com` (public). The "depois" branch did not run.

**Not confirmed in his words (recorded as unconfirmed, not as verified):** he later added that he *thinks* ("acho") the rest
is also created, but he did not confirm it. So these three points remain unconfirmed:

- (a) the consent screen reads "Em produção";
- (b) the return address he registered is the one given to him (`https://rede-social-apogeu-93yz.vercel.app/auth/google/callback`, plus the local one);
- (c) the API's runtime account can read the secret.

No agent can see them (no read of Secret Manager was tried). They are proved only by the Release preflight (the secret
exists with an enabled version; it cannot prove (a), (b) or the runtime account's read, which would show as a revision that
does not start) and by the real tap (`redirect_uri_mismatch` or `access_denied` would show (a)/(b)). Ledger row P14 says so.

## Accomplishments

- **Workflow** (`.github/workflows/deploy-api.yml`): in `Deploy the API` only, `GOOGLE_CLIENT_ID` and
  `GOOGLE_REDIRECT_URI` (`https://<the PLATFORM_HOST literal>/auth/google/callback`) in `env_vars` and
  `GOOGLE_CLIENT_SECRET=google-client-secret-prod:latest` in `secrets`, one edit, with a comment saying they go together,
  only after the secret exists, that the API refuses a partial set and that the preflight checks the secret. The migrate job
  and the worker step got nothing. No stand-in switch was added. The `Release preflight` step now runs
  `check-release-env.sh --env prod --with-google`.
- **Preflight** (`scripts/check-release-env.sh`): opt-in `--with-google` adds `check_secret GOOGLE_CLIENT_SECRET
  google-client-secret-<sfx>`; usage block and success message updated. Self-test: the old empty, partial and complete
  fixtures still pass without the flag; with the flag a fixture without the secret fails naming only it; a fixture with it passes.
- **Notes and ledger:** the DEPLOY section now states what the file holds, the preflight flag, that homolog is unchanged, the
  by-host and button checks after the API is live, and the corrected order (see Decisions). Ledger row P14 added, `pending`,
  evidence empty.

## What each guard printed

- `bash scripts/check-release-env.sh --self-test`: `check-release-env self-test: ok (empty, partial and complete fixtures, with and without --with-google)`, exit 0.
- `bash scripts/check-workflows.sh`: `check-workflows: ok (production and homolog: order, wait, concurrency, image, secrets, provider; e2e-flag scan; google-stub scan)`, exit 0.
- `bash scripts/check-workflows.sh --self-test`: ok (valid copy passes; swap and nine other mutations fail; six e2e-flag cases; eight google-stub cases; prose mentions pass), exit 0.
- Task 2 second automated block (API step holds the three, none before it or in the worker, preflight passes the flag): printed `VERIFY2_OK`.
- Task 3 blocks: the DEPLOY section exists and no ledger row is `passed` (`V3A_OK`); the three guards pass and `git status --porcelain -- supabase` is empty (`V3B_OK`).
- Acceptance: `git diff --stat -- .github/workflows/deploy-hml.yml supabase packages` printed nothing. The long-value scan of the diff found only the public client id.

## Deviations from Plan

**1. [Rule 3 - Blocking, not a defect] The stub-name grep prints three lines in `scripts/check-workflows.sh`.** The acceptance
command `grep -rn "GOOGLE_OIDC_STUB_URL" .github scripts docs .env.example` is meant to print nothing, but the workflow guard
itself (plan 03/08) names the switch in its own comments and constants in order to scan for it. Nothing in any workflow, doc,
`.env.example` or other script holds it; `grep` over `.github docs .env.example` prints nothing, and the guard's own scan passes.
I did not touch the guard.

**2. [Rule 2 - Correctness of the notes] The DEPLOY order text contradicted the edited file.** It said the first API deploy
should carry the code with the three settings off and Google be turned on in a separate deploy. With the settings now in the
workflow, one push does both. The text was rewritten honestly: push once, wait for the Vercel build to be live, and only then
give the `production` approval (the gate is what keeps "web first"). If Igor wants a separate "Google off" deploy he has to
take the three lines out first; the notes say so.

## Known Stubs

None.

## Threat Flags

None. The only literal added is the public client id and the callback URL; the secret appears only by its Secret Manager name.

## TDD Gate Compliance

Not applicable: the plan is `tdd="false"` and `workflow.tdd_mode` is false; no red-evidence was requested or fabricated.

## What remains Igor's (pt-BR, short)

- **Ordem do push:** o web primeiro. Faça um push só, espere o build de produção do Vercel ficar no ar e só então dê a aprovação `production` do workflow da API (ela já liga o Google). Nada foi enviado nem publicado por mim.
- **Aprovação de produção:** só você dá. O preflight vai falhar antes das migrações se o segredo `google-client-secret-prod` não existir ou não tiver versão ativa.
- **Confirmar o que você disse "acho":** o app como "Em produção", o endereço de retorno cadastrado e a conta de execução da API lendo o segredo. Só o primeiro toque real no Google prova.
- **Linhas do livro P1..P14:** todas `pending`. A nova é a P14 (a API de produção servindo o Google depois do push): ordem do DEPLOY, depois a resposta por host, depois um toque real.

## Post-wave gate fix

The wave 6 whole-suite gate (turbo typecheck and test) failed on one test after the edit above: `apps/web/scripts/google-e2e-env.test.ts`, case "names none of the four variables in a workflow file" (written in plan 14-08, before this plan existed). It failed any workflow that names `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` or `GOOGLE_OIDC_STUB_URL`, so it reported "deploy-api.yml names GOOGLE_CLIENT_ID". The test was over-broad, not the workflow wrong: its intent (GOOG-16) is that the stand-in never reaches a deploy file, and this plan deliberately adds the three real names to the API step.

Changed, in that one test file only: the case is now "names neither the stand-in switch nor any of the stand-in values in a workflow file". It fails if any workflow names `GOOGLE_OIDC_STUB_URL` or contains the stand-in's client id, secret, return address or URL (the constants the test already imports). The `files.length > 0` assert and the Playwright-config case are unchanged, and the header comment says what it now proves. The real client id in `deploy-api.yml` is not the stub's, which the values check covers. `scripts/check-workflows.sh` and the workflows were not touched.

I searched the repo for other tests or guards that scan workflows for `GOOGLE_` names: none (the other workflow readers, `e2e-affected.test.ts`, `e2e-loopback-flag.test.ts` and `production-auth-config.test.ts`, do not look for them, and `check-workflows.sh` scans only the switch).

Results: `vitest run scripts/google-e2e-env.test.ts` 5 of 5 passed; `check-workflows.sh` ok; `check-workflows.sh --self-test` ok; `@rede-social/web typecheck` clean; biome formatted the file; `pnpm lint` exit 0.

## Self-Check: PASSED

- Files changed exist: `.github/workflows/deploy-api.yml`, `scripts/check-release-env.sh`, `docs/DEPLOY.md`, `14-MANUAL-PROOFS.md` (all present).
- Commits exist: `7fbce00b` (feat, workflow and preflight), `b822aff4` (docs, notes and ledger); neither message carries a trailer.
- `git rev-list --count aa946ef4..HEAD` measured 2 before this SUMMARY's own commit.
