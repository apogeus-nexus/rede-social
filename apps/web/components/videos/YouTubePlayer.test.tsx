// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableIframePageLoading":true}}
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { YouTubePlayer } from './YouTubePlayer';

/**
 * 12.12-09 task 1 (VID-28, UI-D-1019, UI-D-1052): the embed-mode player. The cover is on screen first;
 * after the origin effect one frame on the privacy host mounts; its load removes the cover; an id that fails
 * the rule renders no frame and no image request.
 */
const ID = 'abcDEF123_-';

afterEach(cleanup);

describe('YouTubePlayer (embed mode)', () => {
  it('mounts one privacy-host frame with the title, lazy loading and the allow list, and drops the cover on load', () => {
    const { container } = render(<YouTubePlayer videoId={ID} title="Aula 1" />);
    const frames = container.querySelectorAll('iframe');
    expect(frames).toHaveLength(1);
    const frame = frames[0] as HTMLIFrameElement;
    expect(
      frame.getAttribute('src')?.startsWith(`https://www.youtube-nocookie.com/embed/${ID}?`),
    ).toBe(true);
    expect(frame.getAttribute('src')).toContain(
      `origin=${encodeURIComponent(window.location.origin)}`,
    );
    expect(frame.getAttribute('title')).toBe('Aula 1');
    expect(frame.getAttribute('loading')).toBe('lazy');
    expect(frame.getAttribute('allow')).toBe('encrypted-media; picture-in-picture; fullscreen');
    expect(frame.hasAttribute('allowfullscreen')).toBe(true);
    expect(frame.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin');
    expect(container.querySelector('img')).not.toBeNull();
    act(() => {
      fireEvent.load(frame);
    });
    expect(container.querySelector('img')).toBeNull();
  });

  it('adds autoplay to the address and the allow list only when the host asked', () => {
    const { container } = render(<YouTubePlayer videoId={ID} title="x" autoplay />);
    const frame = container.querySelector('iframe') as HTMLIFrameElement;
    expect(frame.getAttribute('src')).toContain('autoplay=1');
    expect(frame.getAttribute('allow')).toContain('autoplay');
  });

  it('draws the cover on bg-black at the 16:9 box before the frame exists (server render shows no frame)', async () => {
    const { renderToString } = await import('react-dom/server');
    const html = renderToString(<YouTubePlayer videoId={ID} title="x" />);
    expect(html).not.toContain('<iframe');
    expect(html).toContain('aspect-video');
    expect(html).toContain('bg-black');
  });

  it('an id that fails the rule renders no frame and no image, only the dark fill', () => {
    const { container } = render(<YouTubePlayer videoId="abc" title="x" />);
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
  });
});
