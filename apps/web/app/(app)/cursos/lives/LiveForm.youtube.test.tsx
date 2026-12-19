// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.12-13 task 3 (VID-23; A-UI-7, D-991, UI-D-1034; T-12.12-79): the live form's read-only "Vídeo do YouTube" line,
 * against the REAL catalogs. It follows the replay block, shows in edit mode whenever the initial values carry a card,
 * and no create or update body ever reads it.
 */

const { toast, push, refresh, create, update } = vi.hoisted(() => ({
  toast: { show: vi.fn(), dismiss: vi.fn() },
  push: vi.fn(),
  refresh: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
}));

MotionGlobalConfig.skipAnimations = true;

vi.mock('next-intl', async (orig) => {
  const actual = await orig<typeof import('next-intl')>();
  const { join } = await import('node:path');
  const { loadMessages } = await import('@/i18n/messages');
  const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));
  return {
    ...actual,
    useTranslations: (namespace?: string) =>
      actual.createTranslator({ locale: 'pt-BR', messages, namespace: namespace as never }),
  };
});

vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));

vi.mock('@rede-social/ui', async (orig) => ({
  ...(await orig<typeof import('@rede-social/ui')>()),
  useToast: () => toast,
}));

vi.mock('../live-actions', () => ({
  createLiveAction: create,
  updateLiveAction: update,
  cancelLiveAction: vi.fn(),
  reactivateLiveAction: vi.fn(),
}));

vi.mock('@/components/media/useSignedUpload', () => ({
  useSignedUpload: () => ({
    state: 'idle',
    progress: 0,
    error: null,
    pick: vi.fn(),
    reject: vi.fn(),
    cancel: vi.fn(),
    reset: vi.fn(),
  }),
}));

const { LiveForm } = await import('./LiveForm');

const LIVE = '11111111-1111-4111-8111-111111111111';
const LIBRARY = '99999999-9999-4999-8999-999999999999';
const ZONE = 'America/Sao_Paulo';
const CARD = { id: LIBRARY, videoId: 'dQw4w9WgXcQ', title: 'Gravação da live' };

const INITIAL = {
  title: 'Tira-dúvidas de outubro',
  description: '',
  coverAssetId: null,
  startsAt: '2026-10-16T22:00:00.000000Z',
  start: { date: '2026-10-16', time: '19:00' },
  durationMin: 60,
  externalUrl: 'https://youtu.be/abc',
  replayLesson: null,
  status: 'recorded' as const,
};

function renderEdit(
  initial: Record<string, unknown> = {},
  status: 'recorded' | 'scheduled' = 'recorded',
) {
  return render(
    <LiveForm
      mode="edit"
      liveId={LIVE}
      initial={{ ...INITIAL, status, ...initial }}
      status={status}
      tenantName="Rede Demo"
      timeZone={ZONE}
      lessons={[]}
    />,
  );
}

const field = (id: string) => document.getElementById(id) as HTMLInputElement;
const submitButton = () => document.querySelector('button[type="submit"]') as HTMLButtonElement;
const block = () => document.querySelector('[data-live-youtube]') as HTMLElement | null;

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(cleanup);

describe('LiveForm, the linked YouTube video line (VID-23)', () => {
  it('1. a card draws ONE read-only line with the manage link, right after the replay block', () => {
    renderEdit({ youtube: CARD });
    const el = block() as HTMLElement;
    expect(el).not.toBeNull();
    expect(el.textContent).toContain('Vídeo do YouTube: Gravação da live');
    expect(screen.getByRole('link', { name: 'Gerenciar em Vídeos' }).getAttribute('href')).toBe(
      `/videos/gerenciar/${LIBRARY}`,
    );
    const replay = document.querySelector('[data-live-replay]') as HTMLElement;
    expect(replay).not.toBeNull();
    expect(replay.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(el.querySelector('input, button, textarea, select')).toBeNull();
  });

  it('2. shown whenever the initial values carry a card, even before the live has ended; nothing without one', () => {
    renderEdit({ youtube: CARD }, 'scheduled');
    expect(block()).not.toBeNull();
    cleanup();
    renderEdit({});
    expect(block()).toBeNull();
    cleanup();
    render(<LiveForm mode="create" tenantName="Rede Demo" timeZone={ZONE} />);
    expect(block()).toBeNull();
  });

  it('3. the update body has the same keys with and without a card, and the dirty check ignores it', async () => {
    update.mockResolvedValue({ ok: true, liveId: LIVE, status: 'recorded' });
    renderEdit({ youtube: CARD });
    expect(submitButton().disabled).toBe(true);
    fireEvent.change(field('live-title'), { target: { value: 'Outro título' } });
    await act(async () => {
      fireEvent.submit(submitButton().closest('form') as HTMLFormElement);
    });
    const withCard = update.mock.calls[0]?.[1] as Record<string, unknown>;
    cleanup();
    update.mockClear();
    renderEdit({});
    fireEvent.change(field('live-title'), { target: { value: 'Outro título' } });
    await act(async () => {
      fireEvent.submit(submitButton().closest('form') as HTMLFormElement);
    });
    const without = update.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(Object.keys(withCard)).toEqual(Object.keys(without));
    expect(Object.keys(withCard)).toEqual(['title']);
    expect(JSON.stringify(withCard)).not.toContain(LIBRARY);
  });

  it('4. the create body is untouched by the feature', async () => {
    create.mockResolvedValue({ ok: true, liveId: LIVE, status: 'scheduled' });
    render(<LiveForm mode="create" tenantName="Rede Demo" timeZone={ZONE} />);
    fireEvent.change(field('live-title'), { target: { value: 'Tira-dúvidas' } });
    fireEvent.change(field('live-start-date'), { target: { value: '2026-10-16' } });
    fireEvent.change(field('live-start-time'), { target: { value: '19:00' } });
    fireEvent.change(field('live-url'), { target: { value: 'https://youtu.be/abc' } });
    await act(async () => {
      fireEvent.submit(submitButton().closest('form') as HTMLFormElement);
    });
    expect(Object.keys(create.mock.calls[0]?.[0] as object).sort()).toEqual(
      ['coverAssetId', 'description', 'durationMin', 'externalUrl', 'startsAt', 'title'].sort(),
    );
  });
});
