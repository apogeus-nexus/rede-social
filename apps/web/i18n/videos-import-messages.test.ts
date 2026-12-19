import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { assembleMessages, loadMessages, type MessageTree } from './messages';

/**
 * 12.12-11 (PWA-03, VID-33, VID-34, VID-35; EDGE-VID-29 encoding): the strings of the import screen
 * (`admin.videosImport`) and of the shared details, destinations, picker and gated notice (`admin.videosForm`, read by
 * plan 12 too), held by ONE test. A REAL translator over the real pt-BR catalog: every key of the UI-SPEC copy rows
 * this plan owns exists with its approved sentence, no value is empty, the ICU arguments are the contract's, the
 * strings are literal UTF-8 in the raw file and both files assemble with the rest of the `admin` namespace without a
 * leaf collision.
 *
 * The words of the picker (search label, clear, loading, empty, error, retry, selected), the sheet titles, the
 * community sheet title and row, "Este vídeo será importado como vídeo longo." and the load-error line are the
 * planner's and are not in the UI-SPEC table: they are pinned here so an edit is deliberate (owner's review).
 */
const dir = join(process.cwd(), 'messages', 'pt-BR');
const messages = loadMessages(dir);
type Translate = (key: string, values?: Record<string, unknown>) => string;

const IMPORT: Record<string, string> = {
  title: 'Importar do YouTube',
  'cards.link': 'Link do vídeo',
  'cards.kind': 'Tipo',
  'cards.details': 'Detalhes',
  'link.label': 'Link do vídeo do YouTube',
  'link.placeholder': 'https://youtu.be/…',
  'link.helper':
    'Cole o endereço de um vídeo do canal da sua comunidade. Vale o link de um Short também.',
  'link.search': 'Buscar vídeo',
  'link.searching': 'Buscando…',
  'preview.channel': 'Canal: {name}',
  'preview.couldNotRead': 'Não foi possível ler o título agora. Digite o título abaixo.',
  'preview.duplicate': 'Este vídeo já foi importado.',
  'preview.open': 'Abrir',
  'refusal.invalid':
    'Esse link não é de um vídeo do YouTube. Cole o endereço de um vídeo (youtube.com/watch, youtu.be ou youtube.com/shorts).',
  'refusal.notFound': 'Não encontramos esse vídeo no YouTube. Confira o link e tente de novo.',
  'refusal.embeddingOff':
    'Este vídeo é privado ou não permite incorporação. No YouTube Studio, deixe-o público ou não listado e ative “Permitir incorporação”.',
  'kind.long': 'Vídeo longo',
  'kind.short': 'Short',
  'kind.suggested': 'Sugerido',
  'kind.helperLong': 'Aparece onde você escolher abaixo.',
  'kind.helperShort': 'Vira uma publicação no Início e no Reels.',
  'kind.longOnly': 'Este vídeo será importado como vídeo longo.',
  'actions.submit': 'Importar vídeo',
  'actions.submitting': 'Importando…',
  'actions.cancel': 'Cancelar',
  offline: 'Conecte-se para importar vídeos.',
  'toast.imported': 'Vídeo importado.',
  'errors.import': 'Não foi possível importar o vídeo. Tente novamente.',
  'errors.load': 'Não foi possível abrir esta tela. Tente novamente.',
};

const FORM: Record<string, string> = {
  'title.label': 'Título',
  'title.counter': '{n}/{max}',
  'title.required': 'Escreva o título do vídeo.',
  'title.tooLong': 'O título pode ter até 100 caracteres.',
  'description.label': 'Descrição (opcional)',
  'description.tooLong': 'A descrição pode ter até 1000 caracteres.',
  'caption.label': 'Legenda (opcional)',
  'community.label': 'Comunidade (opcional)',
  'community.none': 'Nenhuma',
  'community.sheetTitle': 'Comunidade',
  'community.row': 'Escolher {name}',
  'community.open': 'Escolher comunidade',
  'destinations.title': 'Onde aparece',
  'destinations.none': 'Escolha pelo menos um lugar para o vídeo aparecer.',
  'destinations.section.label': 'Seção Vídeos',
  'destinations.section.helper': 'Aparece na lista de Vídeos para todos os membros.',
  'destinations.lesson.label': 'Aula de um curso',
  'destinations.lesson.add': 'Adicionar aula',
  'destinations.live.label': 'Gravação de uma live',
  'destinations.live.add': 'Adicionar live',
  'destinations.event.label': 'Vídeo de um evento',
  'destinations.event.add': 'Adicionar evento',
  'destinations.remove': 'Tirar de {name}',
  'destinations.hasVideo': 'tem vídeo',
  'destinations.replace.title': 'Esta aula já tem um vídeo enviado',
  'destinations.replace.body':
    'O vídeo do YouTube passa a ser o da aula. O arquivo enviado fica guardado, mas sem uso.',
  'destinations.replace.confirm': 'Usar o vídeo do YouTube',
  'destinations.replace.cancel': 'Cancelar',
  'picker.titleLesson': 'Escolher aula',
  'picker.titleLive': 'Escolher live',
  'picker.titleEvent': 'Escolher evento',
  'picker.search': 'Buscar pelo nome',
  'picker.clear': 'Limpar a busca',
  'picker.loading': 'Carregando a lista',
  'picker.emptyTitle': 'Nada por aqui',
  'picker.emptyBody': 'Não encontramos nada com esse nome.',
  'picker.error': 'Não foi possível carregar a lista.',
  'picker.retry': 'Tentar novamente',
  'picker.selected': 'Selecionado',
  'gated.notice':
    'Este conteúdo é restrito, mas o vídeo do YouTube é tão público quanto estiver no YouTube: quem souber o endereço assiste fora do app. Para conteúdo pago, use um vídeo “não listado”.',
};

/** The ICU arguments each key takes; every other key takes none (and no plural form is used). */
const ARGS: Record<string, string[]> = {
  'admin.videosImport.preview.channel': ['name'],
  'admin.videosForm.title.counter': ['n', 'max'],
  'admin.videosForm.community.row': ['name'],
  'admin.videosForm.destinations.remove': ['name'],
};

const ROOTS = [
  ['admin.videosImport', IMPORT],
  ['admin.videosForm', FORM],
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
  [...value.matchAll(/\{\s*(\w+)\s*[,}]/g)].map((match) => match[1] as string).sort();

describe('the import and form strings: presence and shape', () => {
  for (const [root, owned] of ROOTS) {
    it.each(Object.entries(owned))(`${root}.%s is the approved sentence`, (key, sentence) => {
      expect(node(`${root}.${key}`)).toBe(sentence);
    });

    it(`${root}: no value is empty and no key is left that this test does not own`, () => {
      const all = leaves(node(root));
      expect(all.map(([key]) => key).sort()).toEqual(Object.keys(owned).sort());
      for (const [key, value] of all) expect(value.trim().length, key).toBeGreaterThan(0);
    });
  }

  it('every key takes exactly the ICU arguments of the contract, and no plural form', () => {
    for (const [root, owned] of ROOTS) {
      for (const key of Object.keys(owned)) {
        const value = String(node(`${root}.${key}`));
        expect(argsOf(value), `${root}.${key}`).toEqual((ARGS[`${root}.${key}`] ?? []).sort());
        expect(value).not.toContain('plural');
      }
    }
  });

  it('formats every message with no ICU error and renders the arguments as plain text', () => {
    for (const [root, owned] of ROOTS) {
      const errors: unknown[] = [];
      const t = createTranslator({
        locale: 'pt-BR',
        messages,
        namespace: root,
        onError: (error) => errors.push(error),
      }) as unknown as Translate;
      for (const key of Object.keys(owned)) t(key, { name: 'x', n: 1, max: 100 });
      expect(errors, root).toEqual([]);
    }
    const channel = createTranslator({
      locale: 'pt-BR',
      messages,
      namespace: 'admin.videosImport',
    }) as unknown as Translate;
    expect(channel('preview.channel', { name: 'Canal <b>x</b> 🎉' })).toBe(
      'Canal: Canal <b>x</b> 🎉',
    );
    const form = createTranslator({
      locale: 'pt-BR',
      messages,
      namespace: 'admin.videosForm',
    }) as unknown as Translate;
    expect(form('title.counter', { n: 4, max: 100 })).toBe('4/100');
    expect(form('destinations.remove', { name: 'Curso › Aula' })).toBe('Tirar de Curso › Aula');
  });
});

describe('the import and form strings: encoding', () => {
  for (const file of ['admin.videosImport.json', 'admin.videosForm.json']) {
    const rawText = readFileSync(join(dir, file), 'utf8');

    it(`${file} is literal UTF-8: no escaped code point and the accents are written out`, () => {
      expect(rawText).not.toMatch(/\\u[0-9a-f]{4}/i);
      for (const word of file.includes('Form') ? ['vídeo', 'Seção', '“'] : ['vídeo', 'Não', '“']) {
        expect(rawText).toContain(word);
      }
    });

    it(`${file} is read verbatim and unnormalised`, () => {
      const parsed = JSON.parse(rawText) as { admin: MessageTree };
      for (const [key, value] of leaves(parsed.admin, 'admin')) {
        expect(String(node(key)), key).toBe(value);
        expect(value, key).toBe(value.normalize('NFC'));
      }
    });
  }
});

describe('the namespace assembly', () => {
  const files = readdirSync(dir);

  it('assembles with the rest of admin.* without a leaf collision', () => {
    expect(files).toContain('admin.videosImport.json');
    expect(files).toContain('admin.videosForm.json');
    expect(() => assembleMessages(dir, files)).not.toThrow();
  });

  it('is pure: the files assembled in reverse order give the same object', () => {
    expect(assembleMessages(dir, [...files].reverse())).toEqual(assembleMessages(dir, files));
  });

  it('bites: the same file twice is refused naming the duplicated leaf', () => {
    expect(() => assembleMessages(dir, ['admin.videosForm.json', 'admin.videosForm.json'])).toThrow(
      /Duplicate message key "admin\.videosForm\./,
    );
  });
});
