import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { assembleMessages, loadMessages, type MessageTree } from './messages';

/**
 * 12.12-10 (PWA-03, VID-35; EDGE-VID-29 encoding): the strings of the member's Vídeos screens and the Short's edit
 * note, held by ONE test. A REAL translator over the real pt-BR catalog: every key of the UI-SPEC copy rows this plan
 * owns exists with its approved sentence, no value is empty, the ICU arguments are the three named here, the strings
 * are literal UTF-8 in the raw file, and the namespace assembles with the other `videos.*` files without a leaf
 * collision. The keys the UI-SPEC does not word (`errors.loadMore`, `page.loading`, `shortEdit.note`, the region name)
 * are the planner's, flagged in the plan, and are pinned here so a reword is a deliberate act.
 */
const dir = join(process.cwd(), 'messages', 'pt-BR');
const FILE = 'videos.member.json';
const messages = loadMessages(dir);
type Translate = (key: string, values?: Record<string, unknown>) => string;

/** The owned keys and the sentence each carries. */
const OWNED: Record<string, string> = {
  title: 'Vídeos',
  back: 'Voltar',
  region: 'Vídeos de {tenant}',
  'card.nameUnavailable': '{title}, indisponível no YouTube',
  'empty.title': 'Nenhum vídeo por aqui ainda',
  'empty.bodyMember': 'Os vídeos de {tenant} vão aparecer aqui.',
  'empty.bodyAdmin':
    'Cole o link de um vídeo do canal do YouTube da sua comunidade para mostrá-lo aos membros.',
  'empty.cta': 'Importar do YouTube',
  'errors.list': 'Não foi possível carregar os vídeos. Tente novamente.',
  'errors.offline': 'Sem conexão. Conecte-se para ver os vídeos.',
  'errors.loadMore': 'Não foi possível carregar mais vídeos.',
  'errors.retry': 'Tentar novamente',
  'page.error': 'Não foi possível carregar o vídeo. Tente novamente.',
  'page.loading': 'Carregando o vídeo',
  'page.more': 'Ver mais',
  'page.less': 'Ver menos',
  'shortEdit.note':
    'O vídeo do YouTube não pode ser trocado aqui. Para usar outro, publique de novo.',
};

/** The only ICU arguments, by key. */
const ARGS: Record<string, string[]> = {
  region: ['tenant'],
  'card.nameUnavailable': ['title'],
  'empty.bodyMember': ['tenant'],
};

function node(path: string): unknown {
  let current: unknown = (messages.videos as MessageTree | undefined)?.member;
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
  namespace: 'videos.member',
}) as unknown as Translate;

describe('the member strings: presence and shape', () => {
  it.each(Object.entries(OWNED))('videos.member.%s is the approved sentence', (key, sentence) => {
    expect(node(key)).toBe(sentence);
  });

  it('no value is empty or whitespace, and no key is left that no screen reads', () => {
    const all = leaves((messages.videos as MessageTree).member);
    expect(all.map(([key]) => key).sort()).toEqual(Object.keys(OWNED).sort());
    for (const [key, value] of all) expect(value.trim().length, key).toBeGreaterThan(0);
  });

  it('the ICU arguments are exactly the named ones, and a value renders as plain text', () => {
    const args = (value: string) =>
      [...value.matchAll(/\{\s*(\w+)\s*[,}]/g)].map((match) => match[1] as string);
    for (const [key, value] of leaves((messages.videos as MessageTree).member)) {
      expect(args(value), key).toEqual(ARGS[key] ?? []);
    }
    expect(translate('card.nameUnavailable', { title: 'Ele disse "oi" <b>x</b> 🎉' })).toBe(
      'Ele disse "oi" <b>x</b> 🎉, indisponível no YouTube',
    );
    expect(translate('empty.bodyMember', { tenant: 'Rede Demo' })).toBe(
      'Os vídeos de Rede Demo vão aparecer aqui.',
    );
    expect(translate('region', { tenant: 'Rede Demo' })).toBe('Vídeos de Rede Demo');
  });

  it('every message formats with no ICU error', () => {
    const errors: unknown[] = [];
    const t = createTranslator({
      locale: 'pt-BR',
      messages,
      namespace: 'videos.member',
      onError: (error) => errors.push(error),
    }) as unknown as Translate;
    for (const key of Object.keys(OWNED)) t(key, { tenant: 'x', title: 'x' });
    expect(errors).toEqual([]);
  });
});

describe('the member strings: encoding', () => {
  const rawText = readFileSync(join(dir, FILE), 'utf8');

  it('is literal UTF-8: the raw file holds no escaped code point and the accents are written out', () => {
    expect(rawText).not.toMatch(/\\u[0-9a-f]{4}/i);
    for (const word of ['Vídeos', 'indisponível', 'conexão', 'não pode ser trocado']) {
      expect(rawText).toContain(word);
    }
  });

  it('is read verbatim, unnormalised: the loaded sentence equals the raw bytes of the file', () => {
    const parsed = JSON.parse(rawText) as { videos: { member: MessageTree } };
    expect(node('empty.title')).toBe((parsed.videos.member.empty as MessageTree).title);
    expect(String(node('empty.title'))).toBe(String(node('empty.title')).normalize('NFC'));
  });
});

describe('the namespace assembly', () => {
  const files = readdirSync(dir);

  it('assembles with the other videos.* files without a leaf collision', () => {
    expect(files).toContain(FILE);
    expect(() => assembleMessages(dir, files)).not.toThrow();
    expect(typeof (messages.videos as MessageTree).member).toBe('object');
    expect(typeof (messages.videos as MessageTree).player).toBe('object');
  });

  it('is pure: the files assembled in reverse order give the same object', () => {
    expect(assembleMessages(dir, [...files].reverse())).toEqual(assembleMessages(dir, files));
  });

  it('bites: the same file twice is refused naming the duplicated leaf', () => {
    expect(() => assembleMessages(dir, [FILE, FILE])).toThrow(
      /Duplicate message key "videos\.member\./,
    );
  });
});
