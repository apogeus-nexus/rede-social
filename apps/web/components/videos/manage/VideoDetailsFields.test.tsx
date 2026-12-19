// @vitest-environment happy-dom
import { FEED_MAX_CAPTION } from '@rede-social/module-feed/contracts';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.12-11 Task 2 (VID-33; D-998, UI-D-1042; EDGE-VID-33 long text): the shared details fields. The catalog is the
 * REAL `admin.videosForm.json`. Counting is in code points like the API (an emoji is one), the counters turn to the
 * danger tone at the cap, the cap is native `maxLength`, and a Short has a caption and no title or description.
 */

const { catalogs } = await vi.hoisted(async () => {
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const read = (name: string) =>
    JSON.parse(readFileSync(join(process.cwd(), 'messages', 'pt-BR', `${name}.json`), 'utf8'));
  return { catalogs: { admin: read('admin.videosForm').admin } as Record<string, unknown> };
});

const lookup = (ns: string, key: string, values: Record<string, unknown> = {}) => {
  const path = [...ns.split('.'), ...key.split('.')];
  const raw = path.reduce<unknown>(
    (node, part) => (node as Record<string, unknown>)?.[part],
    catalogs,
  );
  return String(raw ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ''));
};
vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string, values?: Record<string, unknown>) =>
    lookup(ns, key, values),
}));

const { VideoDetailsFields, titleState, descriptionState } = await import('./VideoDetailsFields');

function Harness({
  kind = 'long',
  initial = {},
  touched = false,
}: {
  kind?: 'long' | 'short';
  initial?: { title?: string; description?: string; caption?: string };
  touched?: boolean;
}) {
  const [title, setTitle] = useState(initial.title ?? '');
  const [description, setDescription] = useState(initial.description ?? '');
  const [caption, setCaption] = useState(initial.caption ?? '');
  return (
    <VideoDetailsFields
      kind={kind}
      idPrefix="t"
      title={title}
      onTitleChange={setTitle}
      titleTouched={touched}
      description={description}
      onDescriptionChange={setDescription}
      caption={caption}
      onCaptionChange={setCaption}
    />
  );
}
afterEach(() => cleanup());

describe('titleState and descriptionState (code points, like the API)', () => {
  it('counts an emoji as one and refuses 101 but not 100', () => {
    expect(titleState('😀'.repeat(100))).toMatchObject({ count: 100, tooLong: false, valid: true });
    expect(titleState('😀'.repeat(101))).toMatchObject({ count: 101, tooLong: true, valid: false });
  });

  it('trims, and a blank title is required', () => {
    expect(titleState('   ')).toMatchObject({ count: 0, required: true, valid: false });
    expect(titleState('  oi  ')).toMatchObject({ count: 2, valid: true });
  });

  it('caps a description at 1000 code points', () => {
    expect(descriptionState('😀'.repeat(1000)).tooLong).toBe(false);
    expect(descriptionState('😀'.repeat(1001)).tooLong).toBe(true);
  });
});

describe('VideoDetailsFields: a long video', () => {
  it('draws the title and the description with native maxLength and counters', () => {
    render(<Harness initial={{ title: 'Aula', description: 'a\nb' }} />);
    const title = screen.getByLabelText('Título') as HTMLInputElement;
    expect(title.maxLength).toBe(100);
    expect((screen.getByLabelText('Descrição (opcional)') as HTMLTextAreaElement).maxLength).toBe(
      1000,
    );
    expect(screen.getByText('4/100')).toBeTruthy();
    expect(screen.getByText('3/1000')).toBeTruthy();
    expect(screen.queryByLabelText('Legenda (opcional)')).toBeNull();
  });

  it('keeps the newlines of the description in what it hands back', () => {
    render(<Harness />);
    const field = screen.getByLabelText('Descrição (opcional)') as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: 'linha 1\nlinha 2\n\nlinha 4' } });
    expect(field.value).toBe('linha 1\nlinha 2\n\nlinha 4');
  });

  it('shows the over-the-cap line for a 101 code point title (an emoji counts as one)', () => {
    render(<Harness initial={{ title: '😀'.repeat(101) }} />);
    expect(screen.getByText('O título pode ter até 100 caracteres.')).toBeTruthy();
  });

  it('shows the description line for 1001 code points', () => {
    render(<Harness initial={{ description: 'x'.repeat(1001) }} />);
    expect(screen.getByText('A descrição pode ter até 1000 caracteres.')).toBeTruthy();
  });

  it('turns the counters to the danger tone at the cap, not before', () => {
    render(<Harness initial={{ title: 'x'.repeat(99), description: 'y'.repeat(1000) }} />);
    expect(screen.getByText('99/100').className).not.toContain('text-danger');
    expect(screen.getByText('1000/1000').className).toContain('text-danger');
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'x'.repeat(100) } });
    expect(screen.getByText('100/100').className).toContain('text-danger');
  });

  it('asks for the title only once it was touched', () => {
    const { rerender } = render(<Harness />);
    expect(screen.queryByText('Escreva o título do vídeo.')).toBeNull();
    rerender(<Harness touched />);
    expect(screen.getByText('Escreva o título do vídeo.')).toBeTruthy();
  });
});

describe('VideoDetailsFields: a Short', () => {
  it('draws the caption with the feed cap and no title or description', () => {
    render(<Harness kind="short" initial={{ caption: 'oi' }} />);
    const caption = screen.getByLabelText('Legenda (opcional)') as HTMLTextAreaElement;
    expect(caption.maxLength).toBe(FEED_MAX_CAPTION);
    expect(screen.queryByLabelText('Título')).toBeNull();
    expect(screen.queryByLabelText('Descrição (opcional)')).toBeNull();
  });
});
