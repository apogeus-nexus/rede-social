import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { assembleMessages, loadMessages, type MessageTree } from './messages';

/**
 * 12.12-13 (PWA-03, VID-35; EDGE-VID-29 encoding): the words of the three YouTube destinations' blocks and of the
 * linked-video row of their admin forms, held by ONE test. A REAL translator over the real pt-BR catalog: every key
 * of the UI-SPEC copy rows this plan owns exists with its approved sentence, none is empty, the only ICU argument is
 * `{title}`, the strings are literal UTF-8 in the raw file, and the namespace assembles with the other `videos.*`
 * files without a leaf collision.
 */
const dir = join(process.cwd(), 'messages', 'pt-BR');
const FILE = 'videos.blocks.json';
const messages = loadMessages(dir);
type Translate = (key: string, values?: Record<string, unknown>) => string;

/** The owned keys and the sentence the UI-SPEC Copywriting Contract fixes for each. */
const OWNED: Record<string, string> = {
  'linked.label': 'Vídeo do YouTube',
  'linked.line': 'Vídeo do YouTube: {title}',
  'linked.manage': 'Gerenciar em Vídeos',
  'linked.helper': 'Para trocar, tire este vínculo na tela do vídeo.',
  'linked.unavailable': 'Indisponível no YouTube',
  'event.title': 'Vídeo do evento',
};

function node(path: string): unknown {
  let current: unknown = (messages.videos as MessageTree | undefined)?.blocks;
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
  namespace: 'videos.blocks',
}) as unknown as Translate;

describe('the destination block strings: presence and shape', () => {
  it.each(Object.entries(OWNED))('videos.blocks.%s is the approved sentence', (key, sentence) => {
    expect(node(key)).toBe(sentence);
  });

  it('no value is empty or whitespace, and no key is left that no component reads', () => {
    const all = leaves((messages.videos as MessageTree).blocks);
    expect(all.map(([key]) => key).sort()).toEqual(Object.keys(OWNED).sort());
    for (const [key, value] of all) expect(value.trim().length, key).toBeGreaterThan(0);
  });

  it('linked.line takes only the title argument and renders it as plain text', () => {
    const args = (value: string) =>
      [...value.matchAll(/\{\s*(\w+)\s*[,}]/g)].map((match) => match[1] as string);
    for (const [key, value] of leaves((messages.videos as MessageTree).blocks)) {
      expect(args(value), key).toEqual(key === 'linked.line' ? ['title'] : []);
    }
    expect(translate('linked.line', { title: 'Aula 1' })).toBe('Vídeo do YouTube: Aula 1');
    expect(translate('linked.line', { title: 'Ele disse "oi" <b>x</b> 🎉' })).toBe(
      'Vídeo do YouTube: Ele disse "oi" <b>x</b> 🎉',
    );
  });

  it('every message formats with no ICU error', () => {
    const errors: unknown[] = [];
    const t = createTranslator({
      locale: 'pt-BR',
      messages,
      namespace: 'videos.blocks',
      onError: (error) => errors.push(error),
    }) as unknown as Translate;
    for (const key of Object.keys(OWNED)) t(key, { title: 'x' });
    expect(errors).toEqual([]);
  });
});

describe('the destination block strings: encoding', () => {
  const rawText = readFileSync(join(dir, FILE), 'utf8');

  it('is literal UTF-8: the raw file holds no escaped code point and the accents are written out', () => {
    expect(rawText).not.toMatch(/\\u[0-9a-f]{4}/i);
    for (const word of ['Vídeo', 'Indisponível', 'vínculo']) {
      expect(rawText).toContain(word);
    }
  });

  it('is read verbatim, unnormalised: the loaded sentence equals the raw bytes of the file', () => {
    const parsed = JSON.parse(rawText) as { videos: { blocks: MessageTree } };
    expect(node('event.title')).toBe((parsed.videos.blocks.event as MessageTree).title);
    expect(String(node('linked.helper'))).toBe(String(node('linked.helper')).normalize('NFC'));
  });
});

describe('the namespace assembly', () => {
  const files = readdirSync(dir);

  it('assembles with the other videos.* files without a leaf collision', () => {
    expect(files).toContain(FILE);
    expect(() => assembleMessages(dir, files)).not.toThrow();
    expect(typeof (messages.videos as MessageTree).blocks).toBe('object');
  });

  it('is pure: the files assembled in reverse order give the same object', () => {
    expect(assembleMessages(dir, [...files].reverse())).toEqual(assembleMessages(dir, files));
  });

  it('bites: the same file twice is refused naming the duplicated leaf', () => {
    expect(() => assembleMessages(dir, [FILE, FILE])).toThrow(
      /Duplicate message key "videos\.blocks\./,
    );
  });
});
