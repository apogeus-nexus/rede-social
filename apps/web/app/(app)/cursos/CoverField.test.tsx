// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CoverField, type CoverFieldProps } from './CoverField';

/**
 * 12.9-07 (BANNER-40, T-12.9-36): the two additive deltas of the shared cover field, and the proof that every existing
 * host keeps its markup. The field owns no upload and no catalog, so it renders with plain props.
 */

const ASSET = '0b000000-0000-4000-8000-000000000001';

function props(over: Partial<CoverFieldProps> = {}): CoverFieldProps {
  return {
    hook: 'course',
    ratio: 'video',
    accept: 'image/png',
    assetId: ASSET,
    widths: [640],
    previewUrl: null,
    sizes: '360px',
    upload: { state: 'idle', progress: 0, error: null },
    error: null,
    labels: {
      field: 'Capa',
      add: 'Adicionar capa',
      change: 'Trocar capa',
      remove: 'Remover capa',
      preview: 'Prévia da capa',
      progress: (percent) => `${percent}%`,
      processing: 'Processando',
    },
    onPick: vi.fn(),
    onRemove: vi.fn(),
    ...over,
  };
}

afterEach(() => cleanup());

describe('CoverField: the remove control (defaults unchanged)', () => {
  it('still draws "Remover capa" for an image when the host passes onRemove, and calls it', () => {
    const onRemove = vi.fn();
    const { container, getByRole } = render(<CoverField {...props({ onRemove })} />);
    const remove = getByRole('button', { name: 'Remover capa' });
    expect(container.querySelector('[data-course-cover-remove]')).toBe(remove);
    fireEvent.click(remove);
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('draws no remove control without an image, and none while read-only (as before)', () => {
    const { container } = render(<CoverField {...props({ assetId: null })} />);
    expect(container.querySelector('[data-course-cover-remove]')).toBeNull();
    cleanup();
    const readOnly = render(<CoverField {...props({ readOnly: true })} />);
    expect(readOnly.container.querySelector('[data-course-cover-remove]')).toBeNull();
  });

  it('draws no remove control for an image when the host passes no onRemove (the banner host)', () => {
    const { container, queryByRole } = render(
      <CoverField {...props({ hook: 'explorarBanner', onRemove: undefined })} />,
    );
    expect(queryByRole('button', { name: 'Remover capa' })).toBeNull();
    expect(container.querySelector('[data-explorarbanner-cover-remove]')).toBeNull();
    // the frame still replaces the image
    expect(container.querySelector('[data-explorarbanner-cover-preview]')).not.toBeNull();
  });
});

describe('CoverField: the hook family', () => {
  it.each(['course', 'track', 'live', 'category', 'module'] as const)(
    'keeps the data-%s-cover-* attributes of every existing host',
    (hook) => {
      const { container } = render(<CoverField {...props({ hook, assetId: null })} />);
      expect(container.querySelector(`[data-${hook}-cover-preview]`)).not.toBeNull();
      expect(container.querySelector(`[data-${hook}-cover-fallback]`)).not.toBeNull();
    },
  );

  it('generates the explorarBanner family (the DOM lowercases the attribute name)', () => {
    const { container } = render(
      <CoverField
        {...props({
          hook: 'explorarBanner',
          assetId: null,
          previewUrl: 'blob:x',
          error: 'refused',
          onRemove: undefined,
        })}
      />,
    );
    expect(container.querySelector('[data-explorarbanner-cover-preview]')).not.toBeNull();
    expect(container.querySelector('[data-explorarbanner-cover-local]')).not.toBeNull();
    expect(container.querySelector('[data-explorarbanner-cover-error]')?.textContent).toBe(
      'refused',
    );
  });

  it('draws the 16:9 frame for ratio video', () => {
    const { container } = render(<CoverField {...props({ hook: 'explorarBanner' })} />);
    expect(
      (container.querySelector('[data-explorarbanner-cover-preview]') as HTMLElement).className,
    ).toContain('aspect-video');
  });
});
