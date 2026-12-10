/**
 * Phase 12.10 (D-968, D-974): the ONE destination rule of the redirect button. The Explorar banner (12.9), the feed
 * post button and the story button all share it: the label cap, the closed page list with each page's owning module and
 * member path, the one-paragraph normaliser and (further down) the https rule and the refusal vocabulary live HERE and
 * nowhere else, so the three surfaces cannot drift. `cursos` pointing at `/area-membros` is the documented trap.
 *
 * Client-safe: no `node:*`, no server code and no module import (MOD-02: `feed`, `stories` and `social` import this file
 * and never each other). It is reached by its subpath, `@rede-social/contracts/redirect-button`, and NOT through the
 * package index (the index re-exports `legal.ts`, which reads `node:fs`).
 */
import type { ModuleKey } from './modules';

/** The longest button label, in code points after normalisation (the table CHECKs repeat it). */
export const REDIRECT_LABEL_MAX = 24;

/**
 * The closed list of app pages a button may point at, in the order the admin picker renders them. A key is lowercase
 * ASCII (`^[a-z]{1,24}$`); `module` is the module whose flag decides whether the page exists for the tenant; `href` is
 * the member-facing path.
 *
 * Each `href` equals that module's manifest `nav` href, with ONE documented exception: `cursos` points at
 * `/area-membros`, because the manifest's `/cursos` is the ADMIN hub and the member side lives under
 * `/area-membros`. `apps/api/tests/unit/explorar-banner-pages.test.ts` reads the real module registry and fails the
 * day this list and a manifest drift (MOD-02: the equality is proved in the app tier).
 */
export const REDIRECT_PAGE_KEYS = ['loja', 'eventos', 'cursos', 'comunidades', 'reels'] as const;
export type RedirectPageKey = (typeof REDIRECT_PAGE_KEYS)[number];

export interface RedirectPage {
  key: RedirectPageKey;
  module: ModuleKey;
  href: string;
}

export const REDIRECT_PAGES = [
  { key: 'loja', module: 'store', href: '/loja' },
  { key: 'eventos', module: 'events', href: '/eventos' },
  { key: 'cursos', module: 'courses', href: '/area-membros' },
  { key: 'comunidades', module: 'communities', href: '/comunidades' },
  { key: 'reels', module: 'reels', href: '/reels' },
] as const satisfies readonly RedirectPage[];

/** The closed key list as a Set, for the body guards. */
export const REDIRECT_PAGE_KEY_SET: ReadonlySet<string> = new Set(REDIRECT_PAGE_KEYS);

// biome-ignore lint/suspicious/noControlCharactersInRegex: folding control characters into a space is the point
const REDIRECT_SPACE_RUN = /[\s\u0000-\u001f\u007f]+/gu;
const REDIRECT_UNPAIRED_SURROGATE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/**
 * One paragraph of plain text: every run of whitespace (CR, LF, tabs, no-break and other Unicode spaces) becomes ONE
 * space, a control character or an unpaired surrogate (neither can be stored) becomes a space too, then the value is
 * trimmed and composed to NFC. It runs BEFORE any length count, so a newline folds into a space first and a decomposed
 * accent counts once. A value with nothing left is the empty string.
 */
export function normalizeRedirectText(value: string): string {
  return value
    .replace(REDIRECT_UNPAIRED_SURROGATE, ' ')
    .replace(REDIRECT_SPACE_RUN, ' ')
    .trim()
    .normalize('NFC');
}

// ---------------------------------------------------------------------------------------------------------------
// RED-PHASE SCAFFOLD (12.10-01 task 2): deliberately inert stubs so the failing tests fail on assertions rather than on
// a missing import. Every export below is fully replaced in the GREEN commit.
// ---------------------------------------------------------------------------------------------------------------
import { z } from 'zod';

export const REDIRECT_ISSUES = [] as const;
export const REDIRECT_ISSUE_SET: ReadonlySet<string> = new Set<string>();
export const redirectPostInputSchema = z.object({}).passthrough();
export const redirectStoryInputSchema = z.object({}).passthrough();
export const resolveRedirectHref = (_pageKey: unknown, _enabled: ReadonlySet<ModuleKey>) => null;
export const reducePostRedirect = (_columns: unknown, _enabled: ReadonlySet<ModuleKey>) => null;
export const reduceStoryRedirect = (_columns: unknown) => null;
export const redirectDraftOf = (_columns: unknown, _enabled: ReadonlySet<ModuleKey>) => null;
export const redirectPageList = (_enabled: ReadonlySet<ModuleKey>) => [] as never[];
