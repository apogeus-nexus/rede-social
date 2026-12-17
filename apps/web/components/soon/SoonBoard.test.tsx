// @vitest-environment node

import { Wrench } from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SoonBoard, type SoonCard } from './SoonBoard';

/**
 * The coming-soon board shared by Ferramentas and Apps: the strong badge, one h1, the preview list
 * with its two-tall-one-wide rhythm, and nothing that can be opened.
 */

const cards = (count: number): SoonCard[] =>
  Array.from({ length: count }, (_, i) => ({
    key: `card-${i}`,
    icon: Wrench,
    title: `Título ${i}`,
    description: `Descrição ${i}`,
  }));

const render = (count: number, note?: string) =>
  renderToStaticMarkup(
    <SoonBoard
      badge="Em breve"
      title="Ferramentas"
      body="Corpo da página."
      heading="O que vai ter aqui"
      note={note}
      cards={cards(count)}
    />,
  );

/** The opening tags of the preview cards, in order. */
const items = (html: string) => html.match(/<li [^>]*data-soon-card=[^>]*>/g) ?? [];

describe('SoonBoard', () => {
  it('draws the badge, one h1, the heading, one card per entry and no link', () => {
    const html = render(3);

    expect(html).toMatch(/data-soon-badge[^>]*>.*Em breve<\/p>/);
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain('O que vai ter aqui');
    expect(items(html)).toHaveLength(3);
    expect(html).not.toMatch(/<a[ >]|href=/);
  });

  it.each([
    [2, []],
    [3, [2]],
    [4, [2, 3]],
    [5, [2]],
  ])('with %i cards the wide ones are %j', (count, wide) => {
    const found = items(render(count)).flatMap((tag, i) => (tag.includes('data-wide') ? [i] : []));

    expect(found).toEqual(wide);
  });

  it('draws the note only when given one', () => {
    expect(render(1, 'Uma observação.')).toContain('Uma observação.');
    expect(render(1)).not.toContain('Uma observação.');
  });
});
