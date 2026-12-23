---
status: testing
phase: 15-menu-do-app-configuravel-pelo-admin-do-tenant
source: [15-VERIFICATION.md]
started: 2026-12-23T01:19:00.610Z
updated: 2026-12-23T01:19:00.610Z
---

## Current Test

number: 1
name: P1
expected: |
  The third non-counter icon leaves below 360 px whatever its origin (assumption A1).
awaiting: user response

## Tests

### 1. P1: On a tenant whose phone menu was saved before the lupa (two top items, no lupa), open the app on a phone 359 px wide. Confirm the unnamed slot (the lupa) is the one that leaves the bar and that it sits in the profile menu's first group, 'Atalhos do topo'.
expected: The third non-counter icon leaves below 360 px whatever its origin (assumption A1).
result: [pending]

### 2. P2: In 'Menu do app' put three extras and leave one key unnamed.
expected: The preview draws no chip for the key the bar cannot draw, and its row under 'Itens do menu' still says it is unnamed (assumption A2).
result: [pending]

### 3. P3: On a computer window, open the profile menu on /perfil with three extras saved.
expected: No 'Atalhos do topo' group is drawn (assumption A3).
result: [pending]

### 4. P4: At 320 px with three extras, confirm the logo reads with four icons; confirm three extras from 360 px up and the third leaving below it is acceptable (UI-SPEC decision 1).
expected: Owner accepts the 360 px rule.
result: [pending]

### 5. P5: At 359 px, reach the extra that left the bar in three taps (avatar, 'Abrir menu do perfil', the row in 'Atalhos do topo').
expected: Owner accepts the profile menu as the door (UI-SPEC decision 2).
result: [pending]

### 6. P6: At 376 and 396 px with three extras, confirm the home link reads and the icons sit as wanted (UI-SPEC decision 3, the eased ladder).
expected: Home link 68 / 68 px or more, icons spaced as the owner wants.
result: [pending]

### 7. P7: As an administrator on a computer, open Configuracoes, then 'Menu do app'.
expected: The single column (680 px at most, the 340 px phone, the item list) is what the owner wants on a computer (UI-SPEC decision 4).
result: [pending]

### 8. P8: At 320 px with three extras, open the editor.
expected: The preview stays inside its frame, handles drag, arrow keys move an item.
result: [pending]

### 9. P9: With five icons and a wide wordmark, at 360, 375, 390, 396 and 412 px.
expected: Nothing clipped; home link at least 52 px wide.
result: [pending]

### 10. P10: At 320 and 359 px with five icons.
expected: The third extra is not drawn and not focusable, home link 92 px or more, no sideways scroll.
result: [pending]

### 11. P11: Save three extras on a hosted tenant; on a real phone, as a member, reload.
expected: The three extras show in the order saved, beside Notificacoes and Mensagens.
result: [pending]

### 12. P12: Run the four '(Phase 15)' rows of apps/web/e2e/shell.spec.ts on the owner's machine (they write the local demo tenant and restore its menu), then follow the release steps of docs/DEPLOY.md in order (API and worker, then web) and do its smoke checks (note WR-01: check 2 reads N de 3, not necessarily 0 de 3).
expected: Four specs pass; release done; smoke checks pass.
result: [pending]

## Summary

total: 12
passed: 0
issues: 0
pending: 12
skipped: 0
blocked: 0

## Gaps
