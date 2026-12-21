# Phase 14: Login e cadastro com conta Google (Gmail) - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-21
**Phase:** 14-login-e-cadastro-com-conta-google-gmail
**Areas discussed:** none selected; the owner asked for the simple path (see below)

---

## Phase number

| Option | Description | Selected |
|--------|-------------|----------|
| Phase 14, no fim (Recommended) | The default `/gsd-phase` result: Phase 14 after the native app, nothing renumbered | ✓ (by default) |
| Phase 12.13, junto das últimas | Follows the pattern of 12.9 to 12.12 and sits before the native app; needs a hand rename because insert after a decimal gives 12.12.1 | |

**User's choice:** free text "faer agora" (read as "do it now"), not one of the two options.
**Notes:** Claude took it as "proceed" and used the default, Phase 14. The number does not set the execution order, STATE is moved by hand.

---

## Which gray areas to discuss

| Option | Description | Selected |
|--------|-------------|----------|
| Quem liga o Google | One Google key for the platform or one per tenant, where it is pasted, and a per-tenant switch | |
| Primeiro acesso com Google | What a new person sees after Google: two consent boxes, name and photo from Google, no e-mail check | |
| Mesmo e-mail, conta com senha | Link by itself, ask the password once, or refuse; pre-hijacking risk with an unconfirmed password account | |
| Botão, telas e erros | Where the button sits, the pt-BR copy, what happens with no account, no access, or a cancel on Google | |

**User's choice:** free text, "algo simples. so quero adicionar um bota na tela de cadastro para criar conta com gmail e outro botao na tela de login para logar ocm gmail."
**Notes:** No area was picked. Claude set every area to the simplest default and recorded them in CONTEXT.md as Claude's defaults, not as the owner's answers (D-1053 is his own request, D-1054..D-1066 are defaults). The four areas map to D-1062..D-1064 (who turns Google on), D-1056..D-1058 (first access), D-1059..D-1060 (same e-mail), D-1053..D-1055 and D-1061 (button and errors).

---

## Claude's Discretion

- Button position and exact pt-BR copy (UI contract).
- How the sign-in is started and returned, and which D-1064 candidate is used.
- Notice codes, migration names, the e2e stub for Google.

## Deferred Ideas

- Native app (Phase 13): Google refuses OAuth in an embedded WebView.
- Per-tenant on/off switch and a tenant's own Google app.
- "Vincular conta Google" in Perfil, unlinking, adding a password to a Google-only account.
- The Google photo as avatar.
- Carrying the consent ticks through the Google round trip so `/cadastro` skips "Participar".
- Other providers and Google One Tap.
- A Google field in the platform panel instead of keys once per environment.
