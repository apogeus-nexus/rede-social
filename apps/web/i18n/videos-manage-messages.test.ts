import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { assembleMessages, loadMessages, type MessageTree } from './messages';

/**
 * 12.12-12 (PWA-03, VID-33, VID-19; EDGE-VID-33 encoding): the strings of the management screens
 * (`admin.videosManage`), the Configurações row (`app.settings.rows.videos`, `app.videosRow.json`) and the profile
 * menu row (`profile.menu.rows.videos`, `profile.menuVideos.json`), held by ONE test over a REAL translator and the
 * real pt-BR catalog: every key has its approved sentence, none is empty, the ICU arguments and plural forms are the
 * contract's, the strings are literal UTF-8 in the raw files and the files assemble with the rest of their namespaces
 * without a leaf collision. The words of the edit screen's alert, toasts, the removal dialog and the error line are the
 * planner's and are not in the UI-SPEC table: they are pinned here so an edit is deliberate (owner's review).
 */
const dir = join(process.cwd(), 'messages', 'pt-BR');
const messages = loadMessages(dir);
type Translate = (key: string, values?: Record<string, unknown>) => string;

const MANAGE: Record<string, string> = {
  title: 'Vídeos do YouTube',
  region: 'Vídeos importados',
  'import.cta': 'Importar do YouTube',
  'import.offline': 'Conecte-se para importar vídeos.',
  notice:
    '{n, plural, one {# vídeo está indisponível no YouTube} other {# vídeos estão indisponíveis no YouTube}}. Os membros veem um aviso no lugar do player.',
  'empty.title': 'Nenhum vídeo importado',
  'empty.body':
    'Cole o link de um vídeo do canal do YouTube da sua comunidade para mostrá-lo aos membros.',
  'errors.list': 'Não foi possível carregar os vídeos. Tente novamente.',
  'errors.loadMore': 'Não foi possível carregar mais vídeos.',
  'errors.edit': 'Não foi possível abrir este vídeo. Tente novamente.',
  'row.metaLong': 'Vídeo longo',
  'row.metaShort': 'Short',
  'row.shortTitle': 'Short',
  'row.nameUnavailable': '{title}, indisponível no YouTube',
  'pills.section': 'Vídeos',
  'pills.lesson': 'Aula',
  'pills.live': 'Live',
  'pills.event': 'Evento',
  'pills.featured': 'Em destaque',
  'pills.unavailable': 'Indisponível no YouTube',
  'pills.withCount': '{label} ×{n}',
  'edit.openYoutube': 'Abrir no YouTube',
  'edit.opensNewTab': '(abre em uma nova aba)',
  'edit.alert':
    'Este vídeo está indisponível no YouTube. Os membros veem um aviso no lugar do player.',
  'edit.recheck': 'Verificar de novo',
  'edit.rechecking': 'Verificando…',
  'edit.cards.details': 'Detalhes',
  'edit.cards.destinations': 'Onde aparece',
  'edit.cards.featured': 'Destaque',
  'edit.featured.label': 'Destacar no topo do Início',
  'edit.featured.helper':
    'Só um vídeo fica em destaque. Ao destacar este, o que estava em destaque sai do topo do Início.',
  'edit.save': 'Salvar alterações',
  'remove.button': 'Remover vídeo',
  'remove.title': 'Remover este vídeo?',
  'remove.body':
    'Ele sai da seção Vídeos e dos lugares onde aparece: {n, plural, =0 {nenhum outro lugar} one {# aula, live ou evento volta a ficar sem vídeo} other {# aulas, lives e eventos voltam a ficar sem vídeo}}. O vídeo continua no YouTube.',
  'remove.confirm': 'Remover vídeo',
  'remove.cancel': 'Cancelar',
  'toast.saved': 'Vídeo salvo.',
  'toast.saveFailed': 'Não foi possível salvar o vídeo. Tente novamente.',
  'toast.recheckOk': 'Tudo certo: o vídeo voltou a funcionar.',
  'toast.recheckStill': 'O vídeo continua indisponível no YouTube.',
  'toast.recheckFailed': 'Não foi possível verificar agora. Tente novamente.',
  'toast.removed': 'Vídeo removido.',
  'toast.removeFailed': 'Não foi possível remover o vídeo. Tente novamente.',
  headerButton: 'Gerenciar vídeos',
};
const ROW: Record<string, string> = { 'settings.rows.videos': 'Vídeos do YouTube' };
const MENU: Record<string, string> = {
  'menu.rows.videos.label': 'Vídeos',
  'menu.rows.videos.hint': 'Importar e organizar vídeos do YouTube',
};

/** The ICU arguments each key takes; every other key takes none. */
const ARGS: Record<string, string[]> = {
  'admin.videosManage.notice': ['n'],
  'admin.videosManage.row.nameUnavailable': ['title'],
  'admin.videosManage.pills.withCount': ['label', 'n'],
  'admin.videosManage.remove.body': ['n'],
};
const PLURAL = new Set(['admin.videosManage.notice', 'admin.videosManage.remove.body']);

const ROOTS = [
  ['admin.videosManage', MANAGE],
  ['app', ROW],
  ['profile', MENU],
] as const;

function node(path: string): unknown {
  let current: unknown = messages;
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

const argsOf = (value: string) =>
  [...new Set([...value.matchAll(/\{\s*(\w+)\s*[,}]/g)].map((match) => match[1] as string))].sort();

describe('the management strings: presence and shape', () => {
  it.each(Object.entries(MANAGE))('admin.videosManage.%s is the approved sentence', (key, text) => {
    expect(node(`admin.videosManage.${key}`)).toBe(text);
  });
  it.each(Object.entries(ROW))('app.%s is the approved sentence', (key, text) => {
    expect(node(`app.${key}`)).toBe(text);
  });
  it.each(Object.entries(MENU))('profile.%s is the approved sentence', (key, text) => {
    expect(node(`profile.${key}`)).toBe(text);
  });

  it('admin.videosManage owns no key that this test does not list, and no value is empty', () => {
    const all = leaves(node('admin.videosManage'));
    expect(all.map(([key]) => key).sort()).toEqual(Object.keys(MANAGE).sort());
    for (const [key, value] of all) expect(value.trim().length, key).toBeGreaterThan(0);
  });

  it('every key takes exactly the ICU arguments of the contract; only the two counts are plural', () => {
    for (const [root, owned] of ROOTS) {
      for (const key of Object.keys(owned)) {
        const path = `${root}.${key}`;
        const value = String(node(path));
        expect(argsOf(value), path).toEqual((ARGS[path] ?? []).sort());
        expect(value.includes('plural'), path).toBe(PLURAL.has(path));
      }
    }
  });

  it('renders the plural forms of the notice and of the removal body', () => {
    const t = createTranslator({
      locale: 'pt-BR',
      messages,
      namespace: 'admin.videosManage',
    }) as unknown as Translate;
    expect(t('notice', { n: 1 })).toBe(
      '1 vídeo está indisponível no YouTube. Os membros veem um aviso no lugar do player.',
    );
    expect(t('notice', { n: 3 })).toContain('3 vídeos estão indisponíveis no YouTube');
    expect(t('remove.body', { n: 0 })).toBe(
      'Ele sai da seção Vídeos e dos lugares onde aparece: nenhum outro lugar. O vídeo continua no YouTube.',
    );
    expect(t('remove.body', { n: 1 })).toContain('1 aula, live ou evento volta a ficar sem vídeo');
    expect(t('remove.body', { n: 4 })).toContain(
      '4 aulas, lives e eventos voltam a ficar sem vídeo',
    );
    expect(t('pills.withCount', { label: 'Aula', n: 2 })).toBe('Aula ×2');
    expect(t('row.nameUnavailable', { title: 'Aula <b>x</b> 🎉' })).toBe(
      'Aula <b>x</b> 🎉, indisponível no YouTube',
    );
  });

  it('formats every message with no ICU error', () => {
    const errors: unknown[] = [];
    const t = createTranslator({
      locale: 'pt-BR',
      messages,
      namespace: 'admin.videosManage',
      onError: (error) => errors.push(error),
    }) as unknown as Translate;
    for (const key of Object.keys(MANAGE)) t(key, { n: 2, title: 'x', label: 'Aula' });
    expect(errors).toEqual([]);
  });
});

describe('the management strings: encoding', () => {
  for (const file of ['admin.videosManage.json', 'app.videosRow.json', 'profile.menuVideos.json']) {
    it(`${file} is literal UTF-8: no escaped code point and the accents are written out`, () => {
      const rawText = readFileSync(join(dir, file), 'utf8');
      expect(rawText).not.toMatch(/\\u[0-9a-f]{4}/i);
      expect(rawText).toContain('Vídeos');
    });

    it(`${file} is read verbatim and unnormalised`, () => {
      const rawText = readFileSync(join(dir, file), 'utf8');
      const parsed = JSON.parse(rawText) as MessageTree;
      for (const [key, value] of leaves(parsed)) {
        expect(String(node(key)), key).toBe(value);
        expect(value, key).toBe(value.normalize('NFC'));
      }
    });
  }
});

describe('the namespace assembly', () => {
  const files = readdirSync(dir);

  it('assembles with the rest of admin, app and profile without a leaf collision', () => {
    for (const file of [
      'admin.videosManage.json',
      'app.videosRow.json',
      'profile.menuVideos.json',
    ]) {
      expect(files).toContain(file);
    }
    expect(() => assembleMessages(dir, files)).not.toThrow();
  });

  it('is pure: the files assembled in reverse order give the same object', () => {
    expect(assembleMessages(dir, [...files].reverse())).toEqual(assembleMessages(dir, files));
  });

  it('bites: the same file twice is refused naming the duplicated leaf', () => {
    expect(() =>
      assembleMessages(dir, ['admin.videosManage.json', 'admin.videosManage.json']),
    ).toThrow(/Duplicate message key "admin\.videosManage\./);
  });
});
