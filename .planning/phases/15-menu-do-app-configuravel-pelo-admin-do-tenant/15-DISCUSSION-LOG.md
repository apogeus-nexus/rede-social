# Phase 15: Menu do app configurável pelo admin do tenant - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-22
**Phase:** 15-menu-do-app-configuravel-pelo-admin-do-tenant
**Areas discussed:** Scope against the existing screen, What "3 at the top" counts, A very narrow phone, Where the screen is found

---

## Scope against the existing screen

The scout found that "Menu do app" already exists (Phase 12.3-16): 2 to 6 items in the bottom bar, at most 2 admin-chosen items at the top, phone only.

| Option | Description | Selected |
|--------|-------------|----------|
| Ajustar a que existe (Recomendado) | Keep the screen, change only the top limit from 2 to 3. Still phone only. | ✓ |
| Ajustar e valer também no computador | The choice also applies to the desktop's side menu and header, and the screen shows on the computer. | |
| Quero uma tela diferente | The current screen is not what he imagines; describe the change. | |

**User's choice:** Ajustar a que existe.
**Notes:** The owner had not known the screen existed.

---

## What "3 at the top" counts

| Option | Description | Selected |
|--------|-------------|----------|
| 3 itens escolhidos (Recomendado) | Up to 3 extra items the admin chooses; Notificações and Mensagens stay always at the top, beyond the 3. | ✓ |
| 3 no total | Counting Notificações and Mensagens, only 1 extra item is left for the admin. | |
| 3 no total, e o admin pode tirar Notificações e Mensagens | No fixed top item: the admin picks which 3 appear. | |

**User's choice:** 3 itens escolhidos.

---

## A very narrow phone

The question said the top was measured for five icons and that three extras plus Notificações, Mensagens and the photo would pass it. On re-reading the TopBar's geometry table after the answer, the cluster is counted without the avatar, so three extras plus the two counters is five icons, the largest row already measured (48 px for the logo or the pill at 320 px); six only if an unnamed slot is appended. The premise was overstated; the owner is told and CONTEXT D-1086 says the UI-SPEC re-measures it.

| Option | Description | Selected |
|--------|-------------|----------|
| 3 só a partir de 360 px (Recomendado) | Below 360 px the top shows 2 extras and the third stays outside the top, still reachable; from 360 px all three. | ✓ |
| Sempre mostrar os 3 | At 320 px the logo or search becomes tiny (about 0 to 48 px). Targets keep 44 px. | |
| Outra forma | Free text. | |

**User's choice:** 3 só a partir de 360 px.
**Notes:** Where the third item goes below 360 px is left to the UI-SPEC and research, under the guardrail that it never becomes unreachable.

---

## Where the screen is found

Today the Settings row "Menu do app" has `md:hidden`, so an admin on a computer cannot find it.

| Option | Description | Selected |
|--------|-------------|----------|
| Mostrar também no computador (Recomendado) | The row appears on the computer; the screen opens with the phone preview; the desktop menu stays the same. | ✓ |
| Manter só no celular | The admin must open Configurações on the phone. | |

**User's choice:** Mostrar também no computador.

---

## Claude's Discretion

- The words of the editor and any narrow-phone note (pt-BR, catalog).
- Where the third top item goes below 360 px.
- How the unnamed top slot is kept out of a sixth icon.
- Which tests pin "two" and how they are updated.

## Deferred Ideas

- Configurable desktop menu (rail and header).
- Removing Notificações or Mensagens from the top.
- The `/apps` page as a home for items that do not fit.
