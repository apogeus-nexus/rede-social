import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { assembleMessages, loadMessages, type MessageTree } from './messages';

/**
 * 12.12-14 (PWA-03, VID-35; VID-30, VID-31): the strings the shortcut row and the featured card draw, held by ONE
 * test. A REAL translator over the real pt-BR catalog: every key of the UI-SPEC copy rows this plan owns exists
 * with its approved sentence, no value is empty, the only ICU argument is `{title}`, the strings are literal
 * UTF-8 in the raw file, and the namespace assembles with the other `videos.*` files without a leaf collision.
 */
const dir = join(process.cwd(), 'messages', 'pt-BR');
const FILE = 'videos.home.json';
const messages = loadMessages(dir);
type Translate = (key: string, values?: Record<string, unknown>) => string;

/** The owned keys and the sentence the UI-SPEC Copywriting Contract fixes for each. */
const OWNED: Record<string, string> = {
  'filters.label': 'Conteúdos',
  'filters.all': 'Tudo',
  'filters.courses': 'Cursos',
  'filters.videos': 'Vídeos',
  'filters.events': 'Eventos',
  'filters.lives': 'Lives',
  'featured.region': 'Vídeo em destaque',
  'featured.eyebrow': 'Em destaque',
  'featured.watch': 'Assistir: {title}',
};

function node(path: string): unknown {
  let current: unknown = (messages.videos as MessageTree | undefined)?.home;
  for (const part of path.split('.')) {
    current = (current as Record<string, unknown> | undefined)?.[part];
  }
  return current;
}

function leaves(tree: unknown, prefix = ''): [string, string][] {
  if (typeof tree === 'string') return [[prefix, tree]];
  return Object.entries(tree as Record<string, unknown>).flatMap(([key, value]) =>
    leaves(value, prefix ? `${prefix}.${key}` : key),
  );
}

const translate = createTranslator({
  locale: 'pt-BR',
  messages,
  namespace: 'videos.home',
}) as unknown as Translate;

describe('the home strings: presence and shape', () => {
  it.each(Object.entries(OWNED))('videos.home.%s is the approved sentence', (key, sentence) => {
    expect(node(key)).toBe(sentence);
  });

  it('every key exists as a non-empty string, and no key is left that no component reads', () => {
    const all = leaves((messages.videos as MessageTree).home);
    expect(all.map(([key]) => key).sort()).toEqual(Object.keys(OWNED).sort());
    for (const [key, value] of all) expect(value.trim().length, key).toBeGreaterThan(0);
  });

  it('featured.watch renders {title} and is the only message with an ICU argument', () => {
    expect(translate('featured.watch', { title: 'Aula aberta' })).toBe('Assistir: Aula aberta');
    expect(translate('featured.watch', { title: 'A' })).toBe('Assistir: A');
    for (const [key, value] of leaves((messages.videos as MessageTree).home)) {
      const args = [...value.matchAll(/\{\s*(\w+)\s*[,}]/g)].map((match) => match[1]);
      expect(args, key).toEqual(key === 'featured.watch' ? ['title'] : []);
    }
  });

  it('every message formats without an ICU error', () => {
    const errors: unknown[] = [];
    const t = createTranslator({
      locale: 'pt-BR',
      messages,
      namespace: 'videos.home',
      onError: (error) => errors.push(error),
    }) as unknown as Translate;
    for (const key of Object.keys(OWNED)) t(key, { title: 'Aula' });
    expect(errors).toEqual([]);
  });
});

describe('the home strings: encoding', () => {
  const rawText = readFileSync(join(dir, FILE), 'utf8');

  it('is literal UTF-8: the raw file holds no escaped code point and the accents are written out', () => {
    expect(rawText).not.toMatch(/\\u[0-9a-f]{4}/i);
    for (const word of ['Conteúdos', 'Vídeos', 'Vídeo em destaque']) {
      expect(rawText).toContain(word);
    }
  });

  it('is read verbatim, unnormalised: the loaded sentence equals the raw bytes of the file', () => {
    const parsed = JSON.parse(rawText) as { videos: { home: MessageTree } };
    expect(node('filters.label')).toBe((parsed.videos.home.filters as MessageTree).label);
    expect(String(node('filters.label'))).toBe(String(node('filters.label')).normalize('NFC'));
  });
});

describe('the namespace assembly', () => {
  const files = readdirSync(dir);

  it('assembles with the other videos.* files without a leaf collision', () => {
    expect(files).toContain(FILE);
    expect(() => assembleMessages(dir, files)).not.toThrow();
    const videos = messages.videos as MessageTree;
    expect(typeof videos.home).toBe('object');
    expect(typeof videos.player).toBe('object');
    expect(typeof videos.member).toBe('object');
  });

  it('is pure: the files assembled in reverse order give the same object', () => {
    expect(assembleMessages(dir, [...files].reverse())).toEqual(assembleMessages(dir, files));
  });

  it('bites: the same file twice is refused naming the duplicated leaf', () => {
    expect(() => assembleMessages(dir, [FILE, FILE])).toThrow(
      /Duplicate message key "videos\.home\./,
    );
  });

  it('touches no shipped file: the catalog lives in the new file only', () => {
    const shipped = ['app.json', 'feed.json', 'videos.player.json', 'videos.member.json'];
    for (const file of shipped) {
      const body = readFileSync(join(dir, file), 'utf8');
      expect(body).not.toContain('"Conteúdos"');
    }
  });

  it('the end-to-end spec of the plan reads its sentences from the catalog: no non-ASCII character in its source', () => {
    const spec = readFileSync(join(process.cwd(), 'e2e', 'videos-home.spec.ts'), 'utf8');
    // biome-ignore lint/suspicious/noControlCharactersInRegex: the range is the point: anything above ASCII
    expect(spec).not.toMatch(/[^\x00-\x7F]/);
    expect(spec).toContain('videos.home.json');
  });
});
