import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type ModuleKey, TOGGLEABLE_MODULES } from '@rede-social/contracts';
import {
  EXPLORAR_BANNER_PAGE_KEYS,
  EXPLORAR_BANNER_PAGES,
} from '@rede-social/module-social/contracts';
import { describe, expect, it } from 'vitest';
import { MODULE_REGISTRY } from '../../src/modules/registry';

/**
 * 12.9-02 (BANNER-22, D-953): the closed list of pages an Explorar banner may point at cannot drift from the
 * navigation registry. The social package cannot import another module (MOD-02), so the equality between the list in
 * `EXPLORAR_BANNER_PAGES` and each owning module's manifest is proved HERE, in the app tier, over the real
 * `MODULE_REGISTRY` (the way the registry test reads it).
 *
 * The ONE documented exception: `cursos` points at `/area-membros`, because the courses manifest's `nav` href is
 * `/cursos`, the ADMIN hub, while the member side of the school lives under `/area-membros`
 * (`apps/web/lib/member-area.ts`). The exception is asserted from BOTH sides below, so a change of either the list
 * entry or the manifest is noticed.
 */

/** The member-facing nav href a module's manifest declares (a tab or a top-bar slot), or undefined for no nav. */
const navHrefOf = (module: ModuleKey): string | undefined => MODULE_REGISTRY[module]?.nav?.href;

/** The documented exception: the list says the member path, the manifest still says the admin hub. */
const EXCEPTION = { key: 'cursos', listHref: '/area-membros', manifestHref: '/cursos' } as const;

describe('12.9-02 D-953: the banner page list against the real navigation registry', () => {
  it('1. every entry has a registered module whose nav href equals the entry path, with the one documented exception', () => {
    for (const page of EXPLORAR_BANNER_PAGES) {
      const manifest = MODULE_REGISTRY[page.module];
      expect(manifest?.key, `${page.key}: the registry holds ${page.module}`).toBe(page.module);
      const href = navHrefOf(page.module);
      expect(href, `${page.key}: ${page.module} declares a nav href`).toBeTypeOf('string');
      if (page.key === EXCEPTION.key) continue;
      expect(page.href, `${page.key}: path equals the manifest nav href`).toBe(href);
    }
    // The exception, from both sides: the list entry is the member area, the manifest is still the admin hub.
    const courses = EXPLORAR_BANNER_PAGES.find((page) => page.key === EXCEPTION.key);
    expect(courses?.module).toBe('courses');
    expect(courses?.href).toBe(EXCEPTION.listHref);
    expect(navHrefOf('courses')).toBe(EXCEPTION.manifestHref);
    expect(courses?.href).not.toBe(navHrefOf('courses'));
    // It is the ONLY entry that differs from its manifest.
    const differing = EXPLORAR_BANNER_PAGES.filter((page) => page.href !== navHrefOf(page.module));
    expect(differing.map((page) => page.key)).toEqual([EXCEPTION.key]);
  });

  it('2. keys are unique, lowercase ASCII of the table shape and no key is a prefix of another; paths are plain ASCII', () => {
    const keys = EXPLORAR_BANNER_PAGES.map((page) => page.key);
    expect(keys.length).toBeGreaterThan(0);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(EXPLORAR_BANNER_PAGES.map((page) => page.module)).size).toBe(keys.length);
    for (const key of keys) {
      expect(key, key).toMatch(/^[a-z]{1,24}$/);
      for (const other of keys) {
        if (other !== key)
          expect(other.startsWith(key), `${key} is a prefix of ${other}`).toBe(false);
      }
    }
    for (const page of EXPLORAR_BANNER_PAGES) {
      expect(page.href, `${page.key}: ASCII`).toMatch(/^[\x20-\x7e]+$/);
      expect(page.href, `${page.key}: one leading slash`).toMatch(/^\/[^/]/);
      expect(page.href, `${page.key}: no trailing slash`).not.toMatch(/\/$/);
      expect(page.href, `${page.key}: no query or fragment`).not.toMatch(/[?#]/);
    }
    // The key tuple the schema reads is the list, in the same order.
    expect([...EXPLORAR_BANNER_PAGE_KEYS]).toEqual(keys);
  });

  it('3. the order is pinned and every owning module is a toggleable module of the kernel', () => {
    expect(EXPLORAR_BANNER_PAGES.map((page) => page.key)).toEqual([
      'loja',
      'eventos',
      'cursos',
      'comunidades',
      'reels',
    ]);
    for (const page of EXPLORAR_BANNER_PAGES) {
      expect(TOGGLEABLE_MODULES, `${page.key}: ${page.module}`).toContain(page.module);
    }
  });

  it('4. every entry has its `<module>.nav` label in the pt-BR catalog the web assembles', () => {
    // The web merges every JSON file of the directory into one catalog; a namespace may span several files.
    const directory = new URL('../../../web/messages/pt-BR/', import.meta.url);
    const namespaces = new Map<string, Record<string, unknown>>();
    for (const file of readdirSync(fileURLToPath(directory)).filter((f) => f.endsWith('.json'))) {
      const parsed = JSON.parse(readFileSync(new URL(file, directory), 'utf8')) as Record<
        string,
        unknown
      >;
      for (const [namespace, value] of Object.entries(parsed)) {
        if (typeof value === 'object' && value !== null) {
          namespaces.set(namespace, { ...namespaces.get(namespace), ...value });
        }
      }
    }
    for (const page of EXPLORAR_BANNER_PAGES) {
      const label = namespaces.get(page.module)?.nav;
      expect(label, `${page.key}: ${page.module}.nav`).toBeTypeOf('string');
      expect((label as string).trim().length, `${page.key}: label is not blank`).toBeGreaterThan(0);
    }
  });
});
