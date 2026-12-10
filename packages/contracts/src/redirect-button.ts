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
import { z } from 'zod';
import type { ModuleKey } from './modules';
import { isCheckoutLink } from './payments';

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

/**
 * The closed refusal vocabulary of the button, in the order the first-failing-part rule reads it (label, kind,
 * destination). A route's `defaultHook` lifts a Zod issue carrying one of these words and the service throws the same
 * word, so one vocabulary serves both layers (the `SOCIAL_BANNER_ISSUES` shape). It is a LITERAL tuple; the banner's own
 * tuple stays literal too and never spreads this one.
 *  - `label_required`, `link_required`, `page_required`: a part is missing;
 *  - `label_too_long`: over 24 code points;
 *  - `link_invalid`, `page_invalid`: an address that is not the single https rule, a key outside the closed list;
 *  - `page_unavailable`: the chosen page's module is off for this tenant;
 *  - `incomplete`: a whole-or-absent button arrived with a part missing (the key itself, or the kind, is absent).
 */
export const REDIRECT_ISSUES = [
  'label_required',
  'label_too_long',
  'link_required',
  'link_invalid',
  'page_required',
  'page_invalid',
  'page_unavailable',
  'incomplete',
] as const;
export type RedirectIssue = (typeof REDIRECT_ISSUES)[number];
export const REDIRECT_ISSUE_SET: ReadonlySet<string> = new Set(REDIRECT_ISSUES);

/**
 * A button label: a string normalised to one paragraph, refused when nothing is left (`label_required`) or over the cap
 * in code points (`label_too_long`). The fold runs BEFORE the count. A missing key is `incomplete`.
 */
const redirectLabelField = z
  .string('incomplete')
  .transform(normalizeRedirectText)
  .superRefine((value, ctx) => {
    if (value === '') ctx.addIssue({ code: 'custom', message: 'label_required' });
    else if ([...value].length > REDIRECT_LABEL_MAX)
      ctx.addIssue({ code: 'custom', message: 'label_too_long' });
  });

/**
 * A POST button, whole or absent (D-968): `{ label, destinationKind, pageKey, linkUrl }`. `label` and `destinationKind`
 * are required; `pageKey` and `linkUrl` are optional and nullable on the wire. The parse output is
 * `{ label, kind, pageKey, linkUrl }` with ONLY the chosen kind's value kept (the other is null). There is no field for
 * a path or an href: a surprise key is a strict-parse failure, and the stored value is the page KEY, never an href. On
 * a multi-fault body the first issue follows the order label, kind, destination.
 */
export const redirectPostInputSchema = z
  .object({
    label: redirectLabelField,
    destinationKind: z.enum(['page', 'link'], 'incomplete'),
    pageKey: z.string().nullable().optional(),
    linkUrl: z.string().nullable().optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.destinationKind === 'page') {
      const key = value.pageKey ?? '';
      if (key === '') ctx.addIssue({ code: 'custom', message: 'page_required', path: ['pageKey'] });
      else if (!REDIRECT_PAGE_KEY_SET.has(key))
        ctx.addIssue({ code: 'custom', message: 'page_invalid', path: ['pageKey'] });
      return;
    }
    const url = (value.linkUrl ?? '').trim();
    if (url === '') ctx.addIssue({ code: 'custom', message: 'link_required', path: ['linkUrl'] });
    else if (!isCheckoutLink(url))
      ctx.addIssue({ code: 'custom', message: 'link_invalid', path: ['linkUrl'] });
  })
  .transform((value) => ({
    label: value.label,
    kind: value.destinationKind,
    pageKey: value.destinationKind === 'page' ? (value.pageKey ?? null) : null,
    linkUrl: value.destinationKind === 'link' ? (value.linkUrl ?? '').trim() : null,
  }));
export type RedirectPostInput = z.infer<typeof redirectPostInputSchema>;

/**
 * A STORY button, whole or absent (D-974): `{ label, url }`, a free label and an https link. No kind and no page key (a
 * story has no app-page picker). The output is `{ label, url }` with the label normalised and the address trimmed.
 */
export const redirectStoryInputSchema = z
  .object({
    label: redirectLabelField,
    url: z
      .string('incomplete')
      .transform((value) => value.trim())
      .superRefine((value, ctx) => {
        if (value === '') ctx.addIssue({ code: 'custom', message: 'link_required' });
        else if (!isCheckoutLink(value)) ctx.addIssue({ code: 'custom', message: 'link_invalid' });
      }),
  })
  .strict();
export type RedirectStoryInput = z.infer<typeof redirectStoryInputSchema>;

/** The modules a tenant has on, as the module-flags cache answers them. */
export type RedirectEnabledModules = ReadonlySet<ModuleKey>;

/** The stored columns of a post's button, in the names of the row (`redirect_*`). Every part may be null or absent. */
export interface PostRedirectColumns {
  redirect_label?: string | null;
  redirect_kind?: string | null;
  redirect_page_key?: string | null;
  redirect_url?: string | null;
}

/** The stored columns of a story's button. */
export interface StoryRedirectColumns {
  redirect_label?: string | null;
  redirect_url?: string | null;
}

const pageOf = (pageKey: unknown) =>
  typeof pageKey === 'string' ? REDIRECT_PAGES.find((page) => page.key === pageKey) : undefined;

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value !== '';

/**
 * The ONE place a page key becomes an href (D-973): the page's `href` only when the key is in the closed list AND its
 * owning module is on for the tenant, else null.
 */
export function resolveRedirectHref(
  pageKey: string | null | undefined,
  enabled: RedirectEnabledModules,
): string | null {
  const page = pageOf(pageKey);
  return page !== undefined && enabled.has(page.module) ? page.href : null;
}

/**
 * What a reader of a post receives (D-973, D-982): `{ label, href, external }` or null. A page whose module is off is
 * null; a link is `{ href: the address, external: true }`, is NEVER dropped by a module flag and is re-checked with the
 * https rule at read time; any partial or unknown shape is null. A page key or a kind is never part of the answer.
 */
export function reducePostRedirect(
  columns: PostRedirectColumns,
  enabled: RedirectEnabledModules,
): { label: string; href: string; external: boolean } | null {
  const label = columns.redirect_label;
  if (!nonEmpty(label)) return null;
  if (columns.redirect_kind === 'page') {
    const href = resolveRedirectHref(columns.redirect_page_key, enabled);
    return href === null ? null : { label, href, external: false };
  }
  if (columns.redirect_kind === 'link') {
    const url = columns.redirect_url;
    return nonEmpty(url) && isCheckoutLink(url) ? { label, href: url, external: true } : null;
  }
  return null;
}

/** What a reader of a story receives: `{ label, href }` or null (a story has no module flag, only an external link). */
export function reduceStoryRedirect(
  columns: StoryRedirectColumns,
): { label: string; href: string } | null {
  const label = columns.redirect_label;
  const url = columns.redirect_url;
  return nonEmpty(label) && nonEmpty(url) && isCheckoutLink(url) ? { label, href: url } : null;
}

/**
 * The ADMIN's pre-fill of the edit form (D-980): the saved button in the body's names, with `pageAvailable` false only
 * for a saved page whose module is off. Null for a post with no (or a partial) button. Never part of a member answer.
 */
export function redirectDraftOf(
  columns: PostRedirectColumns,
  enabled: RedirectEnabledModules,
): {
  label: string;
  destinationKind: 'page' | 'link';
  pageKey: string | null;
  linkUrl: string | null;
  pageAvailable: boolean;
} | null {
  const label = columns.redirect_label;
  if (!nonEmpty(label)) return null;
  if (columns.redirect_kind === 'page') {
    const page = pageOf(columns.redirect_page_key);
    if (page === undefined) return null;
    return {
      label,
      destinationKind: 'page',
      pageKey: page.key,
      linkUrl: null,
      pageAvailable: enabled.has(page.module),
    };
  }
  if (columns.redirect_kind === 'link') {
    const url = columns.redirect_url;
    if (!nonEmpty(url) || !isCheckoutLink(url)) return null;
    return { label, destinationKind: 'link', pageKey: null, linkUrl: url, pageAvailable: true };
  }
  return null;
}

/** The closed list for the admin picker, in list order, with whether each page's module is on for the tenant. */
export function redirectPageList(
  enabled: RedirectEnabledModules,
): { key: RedirectPageKey; available: boolean }[] {
  return REDIRECT_PAGES.map((page) => ({ key: page.key, available: enabled.has(page.module) }));
}
