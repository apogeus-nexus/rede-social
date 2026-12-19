import { describe, expect, it } from 'vitest';
import { youtubeBlockTitle, youtubeManageHref } from './video-blocks-view';

const UUID = '11111111-1111-4111-8111-111111111111';

describe('youtubeBlockTitle (UI-D-1050, A-13-1)', () => {
  it('1. returns the card title trimmed when it holds text', () => {
    expect(youtubeBlockTitle({ title: '  Aula ao vivo  ' }, 'Aula 3')).toBe('Aula ao vivo');
  });

  it('2. falls back when the title is absent, empty or only blank', () => {
    expect(youtubeBlockTitle({}, 'Aula 3')).toBe('Aula 3');
    expect(youtubeBlockTitle({ title: '' }, 'Aula 3')).toBe('Aula 3');
    expect(youtubeBlockTitle({ title: '   ' }, 'Aula 3')).toBe('Aula 3');
  });

  it('3. passes a quote, an angle bracket, an emoji and a combining accent through unchanged', () => {
    const title = 'Ele disse "oi" <b>x</b> 🎉 é';
    expect(youtubeBlockTitle({ title }, 'x')).toBe(title);
  });
});

describe('youtubeManageHref (T-12.12-76)', () => {
  it('4. builds the manage address for a uuid only', () => {
    expect(youtubeManageHref(UUID)).toBe(`/videos/gerenciar/${UUID}`);
  });

  it('5. answers null for anything that is not a uuid', () => {
    for (const bad of ['', 'abc', '../x', `${UUID}/../x`, 'javascript:alert(1)', `${UUID}?a=1`]) {
      expect(youtubeManageHref(bad), bad).toBeNull();
    }
  });
});
