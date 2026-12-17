import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { youtubeBackgroundSrc } from '@/lib/login-background';
import { AuthBackground } from './AuthBackground';

/**
 * Quick 261217-ody — the server markup of the public pages' decorative background. Server-rendered on
 * purpose: these assertions read the first HTML. Every id and URL is synthetic.
 */

const ID = 'abcDEF123_-';
const render = (background: Parameters<typeof AuthBackground>[0]['background']) =>
  renderToStaticMarkup(<AuthBackground background={background} title="Vídeo de fundo" />);

/** The opening tag of the first `<name …>`. */
const tag = (html: string, name: string) => html.match(new RegExp(`<${name}\\b[^>]*>`))?.[0] ?? '';

describe('youtubeBackgroundSrc', () => {
  it('builds the muted looping player on youtube-nocookie from the id alone', () => {
    const src = new URL(youtubeBackgroundSrc(ID) as string);
    expect(src.origin).toBe('https://www.youtube-nocookie.com');
    expect(src.pathname).toBe(`/embed/${ID}`);
    expect(Object.fromEntries(src.searchParams)).toEqual({
      autoplay: '1',
      mute: '1',
      loop: '1',
      playlist: ID,
      controls: '0',
      playsinline: '1',
      rel: '0',
      disablekb: '1',
    });
  });

  it('is null for anything that is not an 11-character id', () => {
    for (const value of ['', 'short', `${ID}x`, 'https://youtu.be/', 'abc"onload=1']) {
      expect(youtubeBackgroundSrc(value)).toBeNull();
    }
  });
});

describe('AuthBackground', () => {
  it('is a faded, inert, hidden-from-assistive-tech layer behind the page', () => {
    const html = render({ type: 'youtube', videoId: ID });
    const wrapper = tag(html, 'div');
    for (const name of ['fixed', 'inset-0', '-z-10', 'overflow-hidden', 'pointer-events-none']) {
      expect(wrapper).toContain(name);
    }
    expect(wrapper).toContain('opacity-20');
    expect(wrapper).toContain('aria-hidden="true"');
  });

  it('YouTube: an inert iframe with a title and a referrer, hidden for reduced motion', () => {
    const iframe = tag(render({ type: 'youtube', videoId: ID }), 'iframe');
    expect(iframe).toContain(`src="${youtubeBackgroundSrc(ID)?.replaceAll('&', '&amp;')}"`);
    expect(iframe).toContain('title="Vídeo de fundo"');
    expect(iframe).toContain('tabindex="-1"');
    expect(iframe).toContain('allow="autoplay; encrypted-media"');
    expect(iframe).toContain('referrerPolicy="strict-origin-when-cross-origin"');
    expect(iframe).toContain('motion-reduce:hidden');
  });

  it('video: muted, looping, inline, without controls, hidden for reduced motion', () => {
    const video = tag(render({ type: 'video', url: 'https://storage.test/a.mp4' }), 'video');
    expect(video).toContain('src="https://storage.test/a.mp4"');
    for (const attribute of ['muted=""', 'autoPlay=""', 'loop=""', 'playsInline=""']) {
      expect(video).toContain(attribute);
    }
    expect(video).toContain('disablePictureInPicture=""');
    expect(video).toContain('tabindex="-1"');
    expect(video).not.toContain('controls');
    expect(video).toContain('motion-reduce:hidden');
  });

  it('photo: a decorative image that stays under reduced motion', () => {
    const html = render({ type: 'photo', url: 'https://storage.test/a.jpg' });
    const image = tag(html, 'img');
    expect(image).toContain('src="https://storage.test/a.jpg"');
    expect(image).toContain('alt=""');
    expect(image).toContain('fetchPriority="low"');
    expect(image).toContain('object-cover');
    expect(html).not.toContain('motion-reduce:hidden');
  });
});
