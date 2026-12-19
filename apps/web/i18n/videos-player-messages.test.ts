import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { assembleMessages, loadMessages, type MessageTree } from './messages';

/**
 * 12.12-09 (PWA-03, VID-35; EDGE-VID-29 encoding): the strings the YouTube player, its facade and the
 * unavailable component draw, held by ONE test. A REAL translator over the real pt-BR catalog: every key of
 * the UI-SPEC copy rows this plan owns exists with its approved sentence, no value is empty, the only ICU
 * argument is `{title}`, the strings are literal UTF-8 in the raw file, and the namespace assembles with the
 * other `videos.*` files without a leaf collision.
 */
const dir = join(process.cwd(), 'messages', 'pt-BR');
const FILE = 'videos.player.json';
const messages = loadMessages(dir);
type Translate = (key: string, values?: Record<string, unknown>) => string;

/** The owned keys and the sentence the UI-SPEC Copywriting Contract fixes for each. */
const OWNED: Record<string, string> = {
  'unavailable.title': 'Vídeo indisponível no YouTube',
  'unavailable.body': 'Ele foi removido, ficou privado ou não pode ser exibido aqui.',
  'unavailable.retry': 'Tentar de novo',
  'pill.unavailable': 'Indisponível no YouTube',
  'offline.title': 'Sem conexão',
  'offline.retry': 'Tentar de novo',
  'facade.play': 'Reproduzir {title}',
  'facade.playShort': 'Reproduzir Short',
  'badge.short': 'Short',
};

function node(path: string): unknown {
  let current: unknown = (messages.videos as MessageTree | undefined)?.player;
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
  namespace: 'videos.player',
}) as unknown as Translate;

describe('the player strings: presence and shape', () => {
  it.each(Object.entries(OWNED))('videos.player.%s is the approved sentence', (key, sentence) => {
    expect(node(key)).toBe(sentence);
  });

  it('no value is empty or whitespace, and no key is left that no component reads', () => {
    const all = leaves((messages.videos as MessageTree).player);
    expect(all.map(([key]) => key).sort()).toEqual(Object.keys(OWNED).sort());
    for (const [key, value] of all) expect(value.trim().length, key).toBeGreaterThan(0);
  });

  it('facade.play takes only the title argument and renders it as plain text', () => {
    const args = (value: string) =>
      [...value.matchAll(/\{\s*(\w+)\s*[,}]/g)].map((match) => match[1] as string);
    for (const [key, value] of leaves((messages.videos as MessageTree).player)) {
      expect(args(value), key).toEqual(key === 'facade.play' ? ['title'] : []);
    }
    expect(translate('facade.play', { title: 'Aula 1' })).toBe('Reproduzir Aula 1');
    expect(translate('facade.play', { title: 'Ele disse "oi" <b>x</b> 🎉' })).toBe(
      'Reproduzir Ele disse "oi" <b>x</b> 🎉',
    );
  });

  it('every message formats with no ICU error', () => {
    const errors: unknown[] = [];
    const t = createTranslator({
      locale: 'pt-BR',
      messages,
      namespace: 'videos.player',
      onError: (error) => errors.push(error),
    }) as unknown as Translate;
    for (const key of Object.keys(OWNED)) t(key, { title: 'x' });
    expect(errors).toEqual([]);
  });
});

describe('the player strings: encoding', () => {
  const rawText = readFileSync(join(dir, FILE), 'utf8');

  it('is literal UTF-8: the raw file holds no escaped code point and the accents are written out', () => {
    expect(rawText).not.toMatch(/\\u[0-9a-f]{4}/i);
    for (const word of ['indisponível', 'Vídeo', 'conexão', 'Indisponível']) {
      expect(rawText).toContain(word);
    }
  });

  it('is read verbatim, unnormalised: the loaded sentence equals the raw bytes of the file', () => {
    const parsed = JSON.parse(rawText) as { videos: { player: MessageTree } };
    expect(node('unavailable.title')).toBe((parsed.videos.player.unavailable as MessageTree).title);
    expect(String(node('unavailable.title'))).toBe(
      String(node('unavailable.title')).normalize('NFC'),
    );
  });
});

describe('the namespace assembly', () => {
  const files = readdirSync(dir);

  it('assembles with the other videos.* files without a leaf collision', () => {
    expect(files).toContain(FILE);
    expect(() => assembleMessages(dir, files)).not.toThrow();
    expect(typeof (messages.videos as MessageTree).player).toBe('object');
  });

  it('is pure: the files assembled in reverse order give the same object', () => {
    expect(assembleMessages(dir, [...files].reverse())).toEqual(assembleMessages(dir, files));
  });

  it('bites: the same file twice is refused naming the duplicated leaf', () => {
    expect(() => assembleMessages(dir, [FILE, FILE])).toThrow(
      /Duplicate message key "videos\.player\./,
    );
  });
});
