---
status: testing
phase: 14-login-e-cadastro-com-conta-google-gmail
source: [14-VERIFICATION.md]
started: 2026-12-22T11:41:47Z
updated: 2026-12-22T11:41:47Z
---

## Current Test

number: 1
name: P1 - the real Google round trip for a NEW person on a real tenant host (phone), with the seconds measured
expected: |
  Tap "Entrar com Google", choose a Google account that is not a member, accept Google's consent, land on Participar with the name filled and editable, accept both consents, reach Inicio. No "redirect_uri_mismatch", no "access_denied", total and on-Google seconds recorded.
awaiting: user response

## Tests

The ledger with the steps and the evidence rule for every row is `14-MANUAL-PROOFS.md` (rows P1..P14). Nothing is pushed or deployed yet: P1..P4, P6, P7, P9, P12 and P14 need the production release first (order in `docs/DEPLOY.md`: push, wait for the Vercel production build, then give the production approval).

### 1. P1 - the real Google round trip for a NEW person on a real tenant host (phone), with the seconds measured
expected: Tap "Entrar com Google", choose a Google account that is not a member, accept Google's consent, land on Participar with the name filled and editable, accept both consents, reach Inicio. No "redirect_uri_mismatch", no "access_denied", total and on-Google seconds recorded.
result: [pending]

### 2. P2 - the same person again, then P3 - an existing password account with the same e-mail
expected: P2: one tap, straight to Inicio, no Participar. P3: the Google sign-in ends on the SAME account (same name, same posts, not two) and the password login still works afterwards.
result: [pending]

### 3. P4 - the installed iPhone and Android app after the round trip
expected: Tapping the button inside the home-screen app finishes on Google and lands signed in inside the app, not in a browser sheet with no session (the host-only SameSite=Lax google_bind cookie must survive the cross-site return).
result: [pending]

### 4. P5 - the Google app is published ("Em producao"), not in test mode
expected: The console consent screen reads "Em producao"; a test-mode app caps sign-in at 100 listed people and expires grants after 7 days.
result: [pending]

### 5. P6 and P7 - hosted GoTrue behaves like local for the four admin calls, on a tenant of the shared project and on a tenant with its own project
expected: API log shows google.callback_ok and google.redeem outcome ok (event names and codes only); a throwaway unconfirmed sign-up with the same address is replaced by the Google path; both project kinds end signed in.
result: [pending]

### 6. P8 - the browser specs on the owner's machine (playwright install chromium on his word, then google.spec.ts, login.spec.ts, signup.spec.ts)
expected: google.spec.ts 28 passed; login.spec.ts 12 passed; signup.spec.ts 21 of 24 with case 1 (phone) and case 6 failing for reasons that predate the phase.
result: [pending]

### 7. P9 - Google is OFF before the secret exists
expected: With the three settings absent: no button on two tenant hosts or the platform host, no googleEnabled key in the by-host answer, the API boots.
result: [pending]

### 8. P10 and P11 - Google's brand rules and the planner's words, at 320 px light and dark
expected: The four-colour G (drawn from memory) and the labels "Entrar com Google" / "Criar conta com Google" match Google's current guidelines; the five catalog strings are kept or changed by Igor; no sketch was drawn for the button (UI-04 gate, never auto-approved).
result: [pending]

### 9. P12 and P14 - the production release and the FIRST REAL TAP (GOOG-19)
expected: Order: push, wait for the Vercel production build, give the production approval; the "Release preflight" line with --with-google passes (secret google-client-secret-prod has an enabled version); the by-host answer of a tenant host carries googleEnabled: true and the button shows there, not on the platform host; the first tap succeeds. Igor's three unconfirmed points (client published, return address https://<platform host>/auth/google/callback registered in the client, the API runtime account can read the secret) are proven by the preflight and the tap.
result: [pending]

### 10. P13 - a clean pgTAP and the touched integration files on a freshly reset and seeded local database
expected: 090-feed, 141-event-attendances, 154-moderation-log and 232-feed-community-audience pass on a clean database.
result: [pending]

## Summary

total: 10
passed: 0
issues: 0
pending: 10
skipped: 0
blocked: 0

## Gaps
