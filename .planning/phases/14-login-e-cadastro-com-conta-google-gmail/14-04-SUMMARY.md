---
phase: 14-login-e-cadastro-com-conta-google-gmail
plan: 04
subsystem: auth
tags: [google-login, identity, pre-hijack, access-gate, decision-table, D-1057, D-1058, D-1059, D-1065, D-1067, D-1069, D-495]

requires:
  - phase: 14-login-e-cadastro-com-conta-google-gmail
    provides: "plan 01: the Google config seam and the shared contract with normalizeGoogleName"
provides:
  - "packages/core/server/tenancy/google-identity.ts: redeemGoogleIdentity, GoogleIdentityInput, GoogleIdentityOutcome (ok with tokenHash, userId, created | not_allowed | refused)"
  - "the decision table of the phase: new person, same confirmed account, unconfirmed squatter replaced, everything else refused, gate asked first"
  - "apps/api/tests/integration/google-identity.test.ts: 29 cases against the local stack"
  - "admin-lane inventory rows for the two withAdminTx sites of the new file"
affects: [14-06, 14-07, 14-08, 14-09]

plan_head_before: 6f9002525969294d3b85a676654ad2f061deda1f
actuals:
  tokens: 9650
  tasks: 3
  commits: 6

tech-stack:
  added: []
  patterns:
    - "a throwing account lookup (sibling of existingIdentityForEmail, which swallows errors) decides between create, reuse and delete"
    - "one project resolved once and used for the lookup, the read, the delete, the create and the link"
    - "gate asked before any delete or create, so a refused person leaves the project untouched"

key-files:
  created:
    - packages/core/server/tenancy/google-identity.ts
    - apps/api/tests/integration/google-identity.test.ts
  modified:
    - apps/api/tests/admin-lane-inventory/tenancy.ts

key-decisions:
  - "An unconfirmed account is deleted only when it was never invited, never signed in, has no live membership in another tenant, and its membership here is absent or a plain active unblocked undeleted member; every other unconfirmed account is refused with one generic answer"
  - "A confirmed account is the same account and is never gated here (D-495): the unchanged requireAuth and joinState judge it"
  - "Log lines carry event, tenant id, user id and, for a GoTrue error, only its code and status; never the e-mail, the sub, the name, the token or the error text"
  - "The kernel cleans the name again with normalizeGoogleName (idempotent) so a caller that forgot cannot store an unbounded name"

patterns-established:
  - "Race handling on create: after any create error that is not an allow-list rejection, read the winner's row; confirmed means same account, unconfirmed means refused, nothing means a thrown 500"

requirements-completed: [GOOG-05, GOOG-06, GOOG-07, GOOG-08]

coverage:
  - id: D1
    description: "A new verified Google e-mail gets a confirmed, password-less account in the host's project carrying the sub and the name, with no membership, profile or consent, and the returned token exchanges into a session of that user"
    requirement: GOOG-05
    verification:
      - kind: integration
        ref: "apps/api/tests/integration/google-identity.test.ts#a new person (tracer) cases 1-4"
        status: pass
    human_judgment: false
  - id: D2
    description: "A confirmed account of the same e-mail (case and padding insensitive) is the same account and nothing about it changes"
    requirement: GOOG-06
    verification:
      - kind: integration
        ref: "apps/api/tests/integration/google-identity.test.ts#an account already exists cases 1-3"
        status: pass
    human_judgment: false
  - id: D3
    description: "An unconfirmed squatter is deleted with its cascade and replaced, its password is dead afterwards, and an invited, signed-in, staff, invited, blocked, soft-deleted or other-tenant unconfirmed account is refused and kept"
    requirement: GOOG-07
    verification:
      - kind: integration
        ref: "apps/api/tests/integration/google-identity.test.ts#an account already exists cases 4, 4b, 5 (8 variants), 6"
        status: pass
    human_judgment: false
  - id: D4
    description: "The access gate is asked before any delete or create: none, blocked and inactive access answer not_allowed with nothing created and no squatter deleted; an active access or gate off proceeds; an existing confirmed account is not gated here"
    requirement: GOOG-08
    verification:
      - kind: integration
        ref: "apps/api/tests/integration/google-identity.test.ts#the access gate comes first cases 1-6"
        status: pass
    human_judgment: false
  - id: D5
    description: "Two parallel redeems of one new e-mail end with exactly one auth user and two ok answers; no e-mail, sub, name or token appears in any collected log line"
    requirement: GOOG-05
    verification:
      - kind: integration
        ref: "apps/api/tests/integration/google-identity.test.ts#the race and the logs cases 7-8"
        status: pass
    human_judgment: false
  - id: D6
    description: "No migration: pnpm db:generate reports no schema change and nothing under supabase changed"
    requirement: GOOG-05
    verification:
      - kind: other
        ref: "pnpm db:generate (No schema changes, nothing to migrate) and git status --porcelain -- supabase packages/core/db/schema (empty)"
        status: pass
    human_judgment: false

duration: 11min
completed: 2026-12-21
status: complete
---

# Phase 14 Plan 04: Google identity decision table Summary

**`redeemGoogleIdentity` turns a verified Google e-mail into a one-time GoTrue token for the host's tenant project: it creates a confirmed password-less account for a new person, reuses a confirmed one, deletes and replaces an unconfirmed pre-hijack squatter, refuses every other unconfirmed account, and asks the access gate before any delete or create.**

## Performance

- **Duration:** 11 min
- **Started:** 2026-12-21T17:58:00Z
- **Completed:** 2026-12-21T18:09:00Z
- **Tasks:** 3 (one tracer, two auto, all TDD)
- **Files modified:** 3 (2 created, 1 modified)

## Accomplishments
- A new person (no account, gate off or gate on with an active access) gets an account created through the project's own admin API with `email_confirm: true`, no password, the cleaned name in `user_metadata`, and `app_metadata.google_sub`. The mirror row carries the name. A `verifyOtp` of the returned token gives a session of that user. The person has no membership, member profile or consent record (D-1058).
- An existing confirmed account (matched case-insensitively, padding trimmed) is the same account: a token is minted for it and nothing is written. Its password still works and its memberships are untouched.
- The pre-hijack from the research is closed (T-14-04): an unconfirmed account made by a public sign-up is deleted (the foreign keys cascade to `memberships`, `consent_records`, `member_profiles` and `public.users`; the test counts all five tables by the old id) and replaced by a fresh confirmed one. The squatter's password gets `invalid_credentials` afterwards. A failed delete answers `refused` and the account stays.
- Every unconfirmed account that is not that narrow case (invited, has signed in, staff or invited or blocked or soft-deleted membership here, live membership in another tenant) is refused and kept, with the same one-word answer (T-14-06).
- The gate runs first (T-14-18): gate on with no, blocked or inactive access is `not_allowed`, nothing created, and a squatter is not deleted for a person the gate refuses. A manual or gateway active access proceeds. A confirmed existing account on a gated tenant still gets `ok` and is judged later.
- A create that loses a race reads the winner and mints for it: one auth user, two `ok` answers.
- No PII in logs (T-14-09): an integration case runs a full set of paths with a collecting logger and searches for the e-mails, the sub, the name and every token.
- No migration, no route, no contract change (D-1065).

## Task Commits

Each task was committed atomically, RED then GREEN:

1. **Task 1: a new person becomes a session (tracer)** - RED `b07b4a90` (test), GREEN `8df0a049` (feat)
2. **Task 2: an account already exists** - RED `3808e9af` (test), GREEN `326f7b62` (feat)
3. **Task 3: the gate first, the race, the logs** - RED `fb6df204` (test), GREEN `8f73a71f` (feat)

**Plan metadata:** the docs commits that carry this SUMMARY, STATE.md, ROADMAP.md and REQUIREMENTS.md.

## Files Created/Modified
- `packages/core/server/tenancy/google-identity.ts` - the decision table: throwing `lookupAccount`, `gateAllows`, `classifyAccount`, `mintToken`, `redeemGoogleIdentity`
- `apps/api/tests/integration/google-identity.test.ts` - 29 integration cases on throwaway `gi-` identities, cleaned in `beforeAll` and `afterAll`
- `apps/api/tests/admin-lane-inventory/tenancy.ts` - two rows (`lookupAccount`, `gateAllows`), class T, migrated, plan 5, note `Phase 14: google-identity`

## Decisions Made
- The reason classes of a refused account (`invited`, `signed_in`, `other_tenant`, `staff_or_other_membership`) go to the log as a field, because they carry no personal data and help support; the outcome returned to the caller never carries them.
- A mirror row whose Auth user is gone (`user_not_found`) is `refused` and logged, as the plan says; any other `getUserById` error is a thrown 500.
- The "live membership in another tenant" guard counts a membership with `deleted_at` null in any status, so even a blocked or invited membership elsewhere keeps the account alive.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] The race truth "both tokens exchange into sessions" cannot hold with GoTrue**
- **Found during:** Task 3 (race case)
- **Issue:** the plan asked that two parallel redeems both answer `ok` with a token that exchanges into a session. GoTrue keeps ONE one-time sign-in token per account (the slot a recovery mail also uses), so minting the second token replaces the first. A probe on the local stack showed the first token answers `otp_expired` and the second works.
- **Fix:** the module does what it can: one account, both calls `ok`, the loser mints for the winner's account. The test now asserts the real property: one auth user, two `ok`, exactly one `created`, and of the two tokens exactly one exchanges into a session of that user while the other answers `otp_expired`.
- **Files modified:** `apps/api/tests/integration/google-identity.test.ts`
- **Verification:** the file passed three runs in a row.
- **Committed in:** `8f73a71f`
- **Effect for the owner:** two simultaneous Google sign-ins of one NEW e-mail (two tabs) can leave one of them on the generic "Não foi possível entrar com o Google" notice; trying again works, because the account exists. A tab opened after the first sign-in is done is not affected.

**2. [Rule 2 - Missing critical] Log lines carry GoTrue's code and status, not its error text**
- **Found during:** Task 1 (logging)
- **Issue:** the plan said "the error text only". A provider's error text is not controlled by us and could one day quote the e-mail.
- **Fix:** every failure line carries the event, tenant id, user id, and the error `code` and `status` only. The collecting-logger case proves no e-mail, sub, name or token appears.
- **Files modified:** `packages/core/server/tenancy/google-identity.ts`
- **Committed in:** `8df0a049`, `326f7b62`, `8f73a71f`

**3. [Rule 2 - Missing critical] The name is cleaned again inside the kernel**
- **Found during:** Task 1
- **Issue:** the plan stored `name` as given. A caller that skips plan 01's normaliser would store an unbounded value in `user_metadata`.
- **Fix:** `normalizeGoogleName` is applied again (it is idempotent, so a clean name is unchanged).
- **Committed in:** `8df0a049`

---

**Total deviations:** 3 auto-fixed (1 bug in a plan truth, 2 missing-critical hardening)
**Impact on plan:** None on scope. The first one is a real limit of GoTrue that later plans (06 to 08) must know: a second mint for the same account kills the first token.

## Issues Encountered
- A test grant with provider `google-identity` violated `access_grants_provider_chk` (the provider must match `^[a-z][a-z0-9_]{1,30}$`); renamed `google_identity`.
- `sed -i` on macOS failed once on the in-place flag; the edit was redone with a script.

## TDD Gate Compliance

RED then GREEN commits exist for all three tasks (`test(14-04)` before `feat(14-04)` each time).

- **Task 1:** the RED commit ships a deliberately inert, self-documented stub of `redeemGoogleIdentity` beside the four failing cases (the module is new, so an import failure would not be a RED). Real Vitest output: 4 of 4 failed on assertions (`expected 'refused' to be 'ok'`, and `resolved ... instead of rejecting`). The stub is fully replaced in GREEN.
- **Task 2:** 14 of 14 new cases failed in RED with the module's 500 `Erro interno` (the Task 1 code cannot create an account for an e-mail that already exists); the 4 Task 1 cases still passed. This is a thrown error for the planned behaviour, not an assertion mismatch. All 18 passed on the first GREEN run.
- **Task 3:** 5 of 11 new cases failed in RED (gate cases on assertions `expected { outcome: 'ok' } to deeply equal { outcome: 'not_allowed' }`, the race with a 500). Case 8 (no PII in logs) and the "gate off", "active access" and "existing confirmed" cases passed in RED because the code of Tasks 1 and 2 already behaved that way; that is recorded here instead of inventing evidence.
- `gsd-tools check tdd-red-evidence` was not run (it expects `node --test` TAP output, which Vitest never emits); the evidence is the Vitest JSON of each RED run, kept in the session scratchpad.

## Known Stubs

None. The RED stub of Task 1 no longer exists; `google-identity.ts` is a full implementation.

## Gates Run
- `VIDEO_PROVIDER=fake pnpm --filter @rede-social/api exec vitest run tests/integration/google-identity.test.ts`: 29 passed (run 3 times alone in a row after the last change, all green; machine load stayed below 8)
- same run together with `tests/integration/gotrue-signup-disabled.test.ts` and `tests/integration/signup.test.ts`: 45 passed (GoTrue sign-up stays closed, the public sign-up answers are unchanged; `git diff --stat -- packages/core/server/tenancy/signup.ts` empty)
- `tests/unit/admin-lane-inventory.test.ts` and `tests/unit/module-readmes.test.ts`: 41 passed
- `TURBO_CACHE=local:r pnpm turbo typecheck test --filter=@rede-social/core --filter=@rede-social/api --continue --concurrency=4`: 4 of 4 tasks successful
- `pnpm db:generate`: "No schema changes, nothing to migrate"; `git status --porcelain -- supabase packages/core/db/schema`: empty; `git diff --stat 6f900252..HEAD -- supabase`: empty
- `pnpm boundaries`: no issues in 3054 files; `bash scripts/check-ui-literals.sh`: OK; `pnpm guard:lanes`: OK
- Acceptance greps: `password:` outside comments 0; `email_confirm: true` and `google_sub` present; insert of memberships, consent records or member profiles outside comments 0; `deleteUser(` call sites outside comments 1; `hasTenantAccess` is called inside `gateAllows`, which runs (line 245) before the `deleteUser(` (253) and `createUser(` (270) calls
- DB residue after the runs: 0 `gi-` auth users, 0 `gi-` access grants, no orphan conversations, no payments row left on rede-lab

## Threat Flags

None. No new route, no new trust boundary beyond the two the plan names; the kernel adds the Auth admin calls the plan's threat register already covers.

## User Setup Required

None for this plan. The real Google app and the secret are plan 09 and the owner's one-time steps.

## Open items that only the owner can give
- **Hosted proof of the four admin calls (research A3):** `createUser(email_confirm)`, `generateLink(magiclink)`, `verifyOtp(magiclink)` and `deleteUser` were proved on the local GoTrue v2.197.0 only. They should be run once on a hosted tenant project (or project 0) before the real Google UAT.
- **The access hooks rollout (research Pitfall 6):** if the owner turns the access hooks on in a hosted project, a brand-new membership-less person is refused at the token exchange and can never reach "Participar". Not a Phase 14 fix; recorded again here.

## Next Phase Readiness
- Plan 06 can call `redeemGoogleIdentity` from the redeem route: it gets `ok` (token), `not_allowed` or `refused`, and a thrown 500 for a real failure. It must keep the redeem and the `verifyOtp` in one request chain and must treat a `verifyOtp` `otp_expired` as the generic Google failure (see deviation 1).
- The route must pass the request logger so lines carry `requestId`; the kernel adds none of the person's data.

## Self-Check: PASSED

- Created files exist: `packages/core/server/tenancy/google-identity.ts`, `apps/api/tests/integration/google-identity.test.ts` (both FOUND).
- Commits `b07b4a90`, `8df0a049`, `3808e9af`, `326f7b62`, `fb6df204`, `8f73a71f` exist on `master`.
- `commits: 6` measured from the ledger base `6f900252` (`git rev-list --count`).

---
*Phase: 14-login-e-cadastro-com-conta-google-gmail*
*Completed: 2026-12-21*
