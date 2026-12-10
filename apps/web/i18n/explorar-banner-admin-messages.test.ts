import { join } from 'node:path';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { loadMessages } from './messages';

/**
 * 12.9-06 (BANNER-35, UI-D-937): the `admin.explorarBanner` catalog and the `settings.rows.explorarBanner` row label.
 * A REAL translator over the real pt-BR catalog: the file merges into `admin` beside `admin.json` without a leaf
 * collision, every key of the UI-SPEC's copy table exists and carries its approved sentence, and none of the words the
 * contract forbids (a counter of taps, an ad vocabulary, a schedule, a draft or Publicar step) appears in any string.
 */

const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));
type Translate = (key: string, values?: Record<string, unknown>) => string;
const t = createTranslator({
  locale: 'pt-BR',
  messages,
  namespace: 'admin.explorarBanner',
}) as unknown as Translate;

const COPY: Record<string, string> = {
  title: 'Banner do Explorar',
  'switch.label': 'Mostrar no Explorar',
  'status.off': 'Desligado. Os membros não veem o banner.',
  'status.on': 'Ligado. Os membros veem o banner no topo do Explorar.',
  'status.incomplete': 'Preencha a imagem, o texto, o botão e o destino, e salve, para ligar.',
  'status.unsaved': 'Há alterações sem salvar. O Explorar mostra a versão salva.',
  'toast.on': 'Banner ligado no Explorar.',
  'toast.off': 'Banner desligado.',
  'toast.saved': 'Banner salvo.',
  'errors.switchOn': 'Não foi possível ligar o banner. Tente novamente.',
  'errors.switchOff': 'Não foi possível desligar o banner. Tente novamente.',
  'errors.save': 'Não foi possível salvar o banner. Tente novamente.',
  'errors.load': 'Não foi possível carregar o banner. Tente novamente.',
  'preview.title': 'Prévia',
  'preview.group': 'Prévia do banner',
  'preview.caption': 'É assim que os membros veem o banner, com o que você digitou agora.',
  'preview.emptyTitle': 'Ainda sem banner',
  'preview.emptyBody':
    'Adicione uma imagem, um texto e um botão. Depois é só ligar para os membros verem no topo do Explorar.',
  'preview.textPlaceholder': 'O texto do banner aparece aqui.',
  'preview.labelPlaceholder': 'Texto do botão',
  'content.title': 'Imagem e texto',
  'button.title': 'Botão',
  'image.field': 'Imagem',
  'image.add': 'Adicionar imagem',
  'image.change': 'Trocar imagem',
  'image.preview': 'Prévia da imagem do banner',
  'image.invalid': 'Não foi possível usar essa imagem. Escolha outra.',
  'text.label': 'Texto',
  'text.helper':
    'Quem usa leitor de tela ouve só este texto, então diga nele o que a imagem mostra.',
  'text.errors.required': 'Escreva o texto do banner.',
  'text.errors.tooLong': 'O texto pode ter até 140 caracteres.',
  'label.label': 'Texto do botão',
  'label.placeholder': 'Saiba mais',
  'label.errors.required': 'Escreva o texto do botão.',
  'label.errors.tooLong': 'O texto do botão pode ter até 24 caracteres.',
  'destination.group': 'Para onde o banner leva',
  'destination.page': 'Página do app',
  'destination.link': 'Link externo',
  'destination.pageLabel': 'Página',
  'destination.pagePlaceholder': 'Escolha uma página',
  'destination.pageHelper': 'Só aparecem as páginas que a sua comunidade tem ligadas.',
  'destination.linkLabel': 'Endereço do link',
  'destination.linkPlaceholder': 'https://',
  'destination.linkHelper': 'O link abre em uma nova aba. Use um endereço que comece com https://.',
  'destination.errors.pageRequired': 'Escolha uma página.',
  'destination.errors.pageUnavailable': 'Essa página não está ligada na sua comunidade.',
  'destination.errors.linkRequired': 'Informe o endereço do link.',
  'destination.errors.linkNotHttps': 'O endereço precisa começar com https://.',
  'destination.errors.linkInvalid': 'Esse endereço não é válido. Confira e tente de novo.',
  save: 'Salvar banner',
  saving: 'Salvando…',
};

/** Every leaf string of the subtree, with its dotted key. */
function leaves(node: unknown, prefix = ''): [string, string][] {
  if (typeof node === 'string') return [[prefix, node]];
  return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
    leaves(value, prefix ? `${prefix}.${key}` : key),
  );
}

const subtree = (messages as { admin: { explorarBanner: unknown } }).admin.explorarBanner;

describe('the Banner do Explorar admin catalog (12.9-06)', () => {
  it.each(Object.entries(COPY))('%s carries the approved sentence', (key, sentence) => {
    expect(t(key)).toBe(sentence);
  });

  it('holds exactly the keys of the copy table plus the notice, the page-off suffix and the label counter', () => {
    const keys = leaves(subtree)
      .map(([key]) => key)
      .sort();
    expect(keys).toEqual(
      [...Object.keys(COPY), 'destination.pageOff', 'label.counter', 'notice.pageOff'].sort(),
    );
  });

  it('the page-off suffix and the counter take their values', () => {
    expect(t('destination.pageOff', { page: 'Loja' })).toBe('Loja (desligada)');
    expect(t('label.counter', { count: 7, max: 24 })).toBe('7/24');
    expect(t('notice.pageOff', { page: 'Loja' })).toBe(
      'O banner não está aparecendo para os membros: a página “Loja” está desligada na sua comunidade. Ligue-a de novo ou escolha outra página.',
    );
  });

  it('never uses the forbidden vocabulary of UI-D-937 in any string', () => {
    const forbidden =
      /an[uú]ncio|propaganda|publicidade|patrocinad|promo[cç][aã]o|carrossel|slide|campanha|fechar|dispensar|agendar|rascunho|publicar|toques|visualiza/i;
    for (const [key, value] of leaves(subtree)) expect(value, key).not.toMatch(forbidden);
  });

  it('the settings row label sits in app.json and the admin namespace keeps its earlier keys', () => {
    const app = createTranslator({
      locale: 'pt-BR',
      messages,
      namespace: 'app',
    }) as unknown as Translate;
    expect(app('settings.rows.explorarBanner')).toBe('Banner do Explorar');
    const admin = createTranslator({
      locale: 'pt-BR',
      messages,
      namespace: 'admin',
    }) as unknown as Translate;
    expect(admin('back')).toBe('Voltar');
    expect(admin('errors.forbidden')).toBe('Você não tem mais permissão para esta ação.');
    expect(admin('rules.title').length).toBeGreaterThan(0);
  });
});
