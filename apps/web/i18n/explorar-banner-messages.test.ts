import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { assembleMessages, loadMessages, type MessageTree } from './messages';

/**
 * 12.9-08 (BANNER-35, UI-D-937; EDGE-BANNER-35): the whole strings surface the Explorar banner adds, held by ONE
 * test. A REAL translator over the real pt-BR catalog: every key of the UI-SPEC's copy table exists, no value is
 * empty, the ICU arguments are the ones the contract names, none of the forbidden words appears in any of the three
 * places the phase writes (the `admin.explorarBanner` subtree, the settings row and the Explorar suffix), the
 * strings are literal UTF-8, and the namespace assembly is collision-free and does not depend on file order.
 * (The exact approved sentences are pinned by `explorar-banner-admin-messages.test.ts`.)
 */

const dir = join(process.cwd(), 'messages', 'pt-BR');
const messages = loadMessages(dir);
type Translate = (key: string, values?: Record<string, unknown>) => string;

/** The UI-SPEC's copy table (Copywriting Contract), one dotted key per string, plus its two other homes. */
const ADMIN_KEYS = [
  'title',
  'switch.label',
  'status.off',
  'status.on',
  'status.incomplete',
  'status.unsaved',
  'notice.pageOff',
  'toast.on',
  'toast.off',
  'toast.saved',
  'errors.switchOn',
  'errors.switchOff',
  'errors.save',
  'errors.load',
  'preview.title',
  'preview.group',
  'preview.caption',
  'preview.emptyTitle',
  'preview.emptyBody',
  'preview.textPlaceholder',
  'preview.labelPlaceholder',
  'content.title',
  'button.title',
  'image.field',
  'image.add',
  'image.change',
  'image.preview',
  'image.invalid',
  'text.label',
  'text.helper',
  'text.errors.required',
  'text.errors.tooLong',
  'label.label',
  'label.placeholder',
  'label.errors.required',
  'label.errors.tooLong',
  'destination.group',
  'destination.page',
  'destination.link',
  'destination.pageLabel',
  'destination.pagePlaceholder',
  'destination.pageHelper',
  'destination.pageOff',
  'destination.errors.pageRequired',
  'destination.errors.pageUnavailable',
  'destination.linkLabel',
  'destination.linkPlaceholder',
  'destination.linkHelper',
  'destination.errors.linkRequired',
  'destination.errors.linkNotHttps',
  'destination.errors.linkInvalid',
  'save',
  'saving',
] as const;
const ROW_KEY = 'settings.rows.explorarBanner';
const SUFFIX_KEY = 'explore.banner.newTab';

const FORBIDDEN = [
  'anúncio',
  'propaganda',
  'publicidade',
  'patrocinado',
  'promoção',
  'carrossel',
  'slide',
  'campanha',
  'fechar',
  'dispensar',
  'agendar',
  'rascunho',
  'publicar',
] as const;

function raw(namespace: string, key: string): unknown {
  let node: unknown = (messages as Record<string, unknown>)[namespace];
  for (const part of key.split('.')) node = (node as Record<string, unknown> | undefined)?.[part];
  return node;
}

/** Every leaf string of a subtree, with its dotted key. */
function leaves(node: unknown, prefix = ''): [string, string][] {
  if (typeof node === 'string') return [[prefix, node]];
  return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
    leaves(value, prefix ? `${prefix}.${key}` : key),
  );
}

/** Everything the phase wrote: the subtree, the settings row and the Explorar suffix. */
const OWN: [string, string][] = [
  ...leaves(raw('admin', 'explorarBanner'), 'admin.explorarBanner'),
  [`app.${ROW_KEY}`, raw('app', ROW_KEY) as string],
  [`social.${SUFFIX_KEY}`, raw('social', SUFFIX_KEY) as string],
];

/** The ICU arguments a message names (`{page}`, `{count}`), in order. */
function argumentsOf(message: string): string[] {
  return [...message.matchAll(/\{\s*(\w+)\s*[,}]/g)].map((match) => match[1] as string);
}

describe('the Explorar banner strings: presence and shape (BANNER-35)', () => {
  it.each(ADMIN_KEYS)('admin.explorarBanner.%s exists as a string', (key) => {
    expect(typeof raw('admin', `explorarBanner.${key}`)).toBe('string');
  });

  it('the settings row and the Explorar suffix exist', () => {
    expect(raw('app', ROW_KEY)).toBe('Banner do Explorar');
    expect(raw('social', SUFFIX_KEY)).toBe('(abre em uma nova aba)');
  });

  it('no value is empty or whitespace', () => {
    expect(OWN.length).toBeGreaterThan(ADMIN_KEYS.length);
    for (const [key, value] of OWN) expect(value.trim().length, key).toBeGreaterThan(0);
  });

  it('is literal UTF-8: no HTML entity, no tag, no escape left in a string, and the notice keeps its typographic quotes', () => {
    for (const [key, value] of OWN) {
      expect(value, key).not.toMatch(/&[a-z]+;|&#\d+;|<[a-z/]|\\u[0-9a-f]{4}/i);
    }
    const notice = raw('admin', 'explorarBanner.notice.pageOff') as string;
    expect(notice).toContain('“{page}”');
  });

  it('the only ICU arguments are {page} (notice, page-off suffix) and {count}/{max} (the label counter)', () => {
    const allowed: Record<string, string[]> = {
      'admin.explorarBanner.notice.pageOff': ['page'],
      'admin.explorarBanner.destination.pageOff': ['page'],
      'admin.explorarBanner.label.counter': ['count', 'max'],
    };
    for (const [key, value] of OWN) {
      expect(argumentsOf(value), key).toEqual(allowed[key] ?? []);
    }
  });

  it('every message formats with its arguments, with no ICU error', () => {
    const errors: unknown[] = [];
    const t = createTranslator({
      locale: 'pt-BR',
      messages,
      namespace: 'admin.explorarBanner',
      onError: (error) => errors.push(error),
    }) as unknown as Translate;
    for (const key of ADMIN_KEYS) t(key, { page: 'Loja', count: 3, max: 24 });
    t('label.counter', { count: 3, max: 24 });
    expect(errors).toEqual([]);
    expect(t('destination.pageOff', { page: 'Loja' })).toBe('Loja (desligada)');
    expect(t('notice.pageOff', { page: 'Eventos' })).toContain('“Eventos”');
  });
});

describe('the Explorar banner strings: the forbidden words (UI-D-937)', () => {
  it.each(FORBIDDEN)('%s appears in no string the phase wrote (whole word, any case)', (word) => {
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${word}(?![\\p{L}\\p{N}])`, 'iu');
    for (const [key, value] of OWN) expect(value, `${key} carries "${word}"`).not.toMatch(pattern);
  });

  it('the forbidden list bites: a string with one of the words is caught', () => {
    const pattern = /(?<![\p{L}\p{N}])Publicar(?![\p{L}\p{N}])/iu;
    expect('Salvar e Publicar agora').toMatch(pattern);
    expect('Banner publicado').not.toMatch(pattern);
  });
});

describe('the namespace assembly (EDGE-BANNER-35)', () => {
  const files = readdirSync(dir);

  it('has no collision: admin.explorarBanner.json and admin.json declare disjoint leaves', () => {
    expect(files).toContain('admin.explorarBanner.json');
    expect(files).toContain('admin.json');
    expect(() => assembleMessages(dir, files)).not.toThrow();
    const admin = (messages as Record<string, MessageTree>).admin as MessageTree;
    expect(typeof admin.explorarBanner).toBe('object');
    expect(typeof admin.back).toBe('string');
  });

  it('is pure: the files assembled in reverse order give the same object', () => {
    const forward = assembleMessages(dir, files);
    const backward = assembleMessages(dir, [...files].reverse());
    expect(JSON.stringify(backward)).toBe(JSON.stringify(forward));
    expect(backward).toEqual(forward);
  });

  it('bites: the same banner file twice is refused naming the duplicated leaf', () => {
    expect(() =>
      assembleMessages(dir, ['admin.explorarBanner.json', 'admin.explorarBanner.json']),
    ).toThrow(/Duplicate message key "admin\.explorarBanner\./);
  });
});
