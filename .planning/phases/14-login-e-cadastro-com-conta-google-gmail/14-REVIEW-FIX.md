---
phase: 14-login-e-cadastro-com-conta-google-gmail
fixed_at: 2026-12-22T12:10:00Z
review_path: .planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-REVIEW.md
iteration: 1
findings_in_scope: 5
fixed: 4
skipped: 1
status: partial
---

# Phase 14: Code Review Fix Report

**Fixed at:** 2026-12-22
**Source review:** .planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 5 (WR-01..WR-05; no Critical findings; IN-xx out of scope)
- Fixed: 4 (WR-01 partly, see below)
- Skipped: 1 (WR-04, not a defect in this Zod version)

**Where the work ran:** in the main checkout on `master`, not in a throwaway worktree. `.planning/config.json` has no `workflow.use_worktrees` key (default true), but a hand-made worktree has no `node_modules` and cannot reach the local Supabase stack that the integration proofs need, and the caller asked for path-scoped commits on `master`. Every gate below ran in the main checkout, so the numbers are reproducible from the tree you are looking at. No migration, no schema change, no new dependency, nothing under `.github/workflows`, `supabase/` or any `.env*` was touched. Nothing pushed or deployed.

## Fixed Issues

### WR-01: A confirmed account linked to another Google sub is refused (first half of the fix)

**Files modified:** `packages/core/server/tenancy/google-identity.ts`, `apps/api/tests/integration/google-identity.test.ts`
**Commit:** fb80a691
**Applied fix:** `classifyAccount` now receives the identity's `sub`. When the confirmed Auth user carries `app_metadata.google_sub` as a string and it differs from this ID token's `sub`, the verdict is `refused` (the single generic `refused` outcome, nothing written, no token). It is logged as `google.refused` with `reason: 'sub_mismatch'` plus tenant id and user id only, never the e-mail or either sub. The same check also covers the concurrent-create path (the `winner` re-classification).
**Where the sub lives:** `app_metadata.google_sub` (Auth user metadata, no migration). The Google path always writes it: the only `createUser` in the module passes `app_metadata: { google_sub: sub }`, and test case 1 of the "new person" block proves the stored value. A password account carries no sub, so D-1059 / GOOG-06 (same e-mail, same account) is unchanged for it, which test 3c proves.
**Tests added:** `3b` (an account linked to SUB is refused for another sub, nothing changes, and the same sub still gets `ok` / `created: false`) and `3c` (a password account with no stored sub is still the same account for any sub).
**Status:** fixed: requires human verification (logic change in an access decision).

**Not implemented (second half of the reviewer's fix):** "require a linked sub for staff roles" (`admin_tenant`, `support_tenant`). Skipped: needs owner decision (changes GOOG-06 for staff accounts). It would turn "the same e-mail as a confirmed account is one account" (D-1059, GOOG-06) into a different rule for staff, and it needs a trusted way to write the link first (the reviewer suggests only after a password or recovery login), which does not exist today. Options for the owner: (a) keep the rule as is; (b) refuse Google sign-in for a confirmed staff account that has no stored sub; (c) (b) plus a link step after a password login.

### WR-02: The Google callback exchange is bounded per state and per process

**Files modified:** `packages/core/server/auth/google-limits.ts` (new), `apps/api/src/routes/google.ts`, `packages/core/tests/google-limits.test.ts` (new), `apps/api/tests/integration/google.test.ts`
**Commit:** 68aae4c6
**Applied fix:** The repository already has an in-process limiter (`createAttemptLimiter`, used by account deletion, safety and YouTube), so it is reused, not reinvented. `/callback` consumes one attempt right before `exchangeCode` (after the `state`, `error` and `code` checks, so nothing that never reaches Google is counted): 10 exchanges per state nonce in 10 minutes, and 300 exchanges per minute per process. Over a ceiling the route answers the ordinary one-line failure (`redirectTo` to `/<origem>?erro=google`, reason code `rate_limited` in the log), never a 429, so the web contract does not change. Memory is bounded by the limiter's own key cap.
**Why two keys:** the state is free to mint at `/start`, so a per-state ceiling alone bounds nothing; the per-process ceiling is what bounds the calls to Google. The per-state number is 10, not 3, because the existing integration case 4 legitimately replays one real state 6 times. `/start` and `/redeem` stay unthrottled as before (the header comment was updated).
**Limits, stated plainly:** the guard is per instance (the effective ceiling is the number times the Cloud Run instance count), and a determined flood against one instance can make that instance's Google sign-ins answer the failure line until the window slides (the cost of bounding the calls). An IP key was not added: the web callback does not forward the client address, and the API is publicly reachable, so such a key would be forgeable. A truly global or per-IP limit needs shared state or a trusted hop and is the owner's call.
**Tests added:** `packages/core/tests/google-limits.test.ts` (5 cases: per-state ceiling, window slides, process ceiling with fresh states, refused call not recorded, reset) and `google.test.ts` case 6 (ten refused exchanges on one state, then a REAL stand-in code on the same state is the failure line with no account created; a fresh start still works). Confirmed it fails without the route change. All 24 existing cases of `google.test.ts` still pass (25 total).
**Status:** fixed

### WR-03: The squatter is re-read right before the hard delete

**Files modified:** `packages/core/server/tenancy/google-identity.ts`, `apps/api/tests/integration/google-identity.test.ts`
**Commit:** 47ff7881
**Applied fix:** After the access gate and immediately before `deleteUser`, the account is looked up and classified again (`lookupAccount` + `classifyAccount`). The delete goes on only when the verdict is still `squatter` for the same user id; anything else (now confirmed, signed in, invited, or a membership that no longer qualifies) returns the generic `refused`, logged as `google.refused` / `changed_before_delete` (ids only). The reviewer proposed dropping to the confirmed branch; the caller asked for `refused` and a retry then meets a plain confirmed account, so `refused` was used. One round trip of window remains because GoTrue's delete takes no condition.
**Test added:** `6a` x4 (`it.each`): a seam on the central admin client's `getUserById` applies a change right after the first read (owner confirmed, signed in, invited, membership became `admin_tenant`); each case answers `refused` and the account and its membership survive. Confirmed all four fail without the fix.
**Status:** fixed: requires human verification (logic change guarding a destructive step).

### WR-05: `concluir` ends on the failure line when `createClient` or `verifyOtp` throws

**Files modified:** `apps/web/app/auth/google/concluir/route.ts`, `apps/web/app/auth/google/concluir/route.test.ts`
**Commit:** 3aa9e2f1
**Applied fix:** Both calls are inside a `try`; a throw returns `leave('/<origem>?erro=google')`, which spends the bind cookie. Nothing about the error is logged or put in the URL. The header comment lists the case.
**Tests added:** one case that makes `createClient` throw and then `verifyOtp` reject, each with a secret-looking message: both answer 303 to `/cadastro?erro=google`, the bind cookie is spent and gone from the jar, the token hash and the error text appear nowhere in the answer, and the file's `afterEach` proves nothing was logged. Confirmed it fails without the fix.
**Status:** fixed

## Skipped Issues

### WR-04: Ticket schema counts UTF-16 units while the name is capped in code points

**File:** `packages/core/server/auth/google-ticket.ts:74`, `packages/contracts/src/google.ts:92-97`
**Reason:** not reproducible: Zod 4.6.2 (the version pinned here) counts string length in code points, so `z.string().max(120)` already accepts 120 emoji (240 UTF-16 units) and rejects 121. Probed directly: 120 emoji passes, 121 fails. Writing the reviewer's `.refine` would have been dead code, so no source change was made and I did not weaken anything. I kept two regression tests (commit 7f4defc7, `packages/core/tests/google-ticket.test.ts`): a 120-emoji name and the normaliser's own cut of a 300-rocket name both round-trip through the sealed ticket, and 121 emoji is refused. They pass without any code change and fail if a future validator counts UTF-16 units. This is the only case where a test passes without a fix.
**Original issue:** a long emoji name would pass the callback's cut but fail `openGoogleTicket` with reason `shape`, so every redeem fails silently.

## Verification (all in the main checkout)

| Command | Result |
|---|---|
| `pnpm --filter @rede-social/web typecheck` | passed (route types generated, `tsc --noEmit` clean) |
| `pnpm --filter @rede-social/core typecheck` | passed |
| `pnpm --filter @rede-social/api typecheck` | passed |
| `pnpm --filter @rede-social/contracts typecheck` | passed |
| `pnpm lint` | passed (21 of 21 turbo tasks successful) |
| `pnpm boundaries` | no issues (3079 files, 21 packages) |
| `bash scripts/check-ui-literals.sh` | OK |
| `pnpm guard:lanes` | OK |
| `@rede-social/core` full suite | 2115 passed |
| `@rede-social/api` unit suite (`tests/unit`) | 185 passed |
| `@rede-social/web` full suite | 583 files, 13310 tests passed |
| `tests/integration/google-identity.test.ts` (one file, local stack up, no reset) | 35 passed |
| `tests/integration/google.test.ts` (one file) | 25 passed (24 existing + the WR-02 case) |

The `@rede-social/contracts` suite was not run: no contracts source changed. The whole-repo turbo test was left to the orchestrator.

## Commits (no co-author trailer, author igor.vboas)

- fb80a691 fix(14): WR-01 refuse a confirmed account linked to another Google sub
- 47ff7881 fix(14): WR-03 re-read the squatter right before the hard delete
- 7f4defc7 test(14): WR-04 pin the ticket name length to code points (no code change needed)
- 3aa9e2f1 fix(14): WR-05 end concluir on the failure line when createClient or verifyOtp throws
- 68aae4c6 fix(14): WR-02 bound the Google callback exchange per state and per process

---

_Fixed: 2026-12-22_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
