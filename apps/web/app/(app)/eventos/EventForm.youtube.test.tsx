// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.12-13 task 3 (VID-24; A-UI-7, D-991, UI-D-1034; T-12.12-79): the event form's read-only "Vídeo do YouTube" line,
 * against the REAL catalogs. It follows the featured switch, in edit mode only, and no create or update body reads it.
 */

const { toast, push, replace, refresh, create, update } = vi.hoisted(() => ({
  toast: { show: vi.fn(), dismiss: vi.fn() },
  push: vi.fn(),
  replace: vi.fn(),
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

vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace, refresh }) }));

vi.mock('@rede-social/ui', async (orig) => ({
  ...(await orig<typeof import('@rede-social/ui')>()),
  useToast: () => toast,
}));

vi.mock('./ticket-actions', () => ({
  saveEventTicketAction: vi.fn(),
  removeEventTicketAction: vi.fn(),
}));

vi.mock('./actions', () => ({
  createEventAction: create,
  updateEventAction: update,
  cancelEventAction: vi.fn(),
  reactivateEventAction: vi.fn(),
  deleteEventAction: vi.fn(),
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

const { EventForm } = await import('./EventForm');

const EVENT_ID = '44444444-4444-4444-8444-4444444444e1';
const LIBRARY = '99999999-9999-4999-8999-999999999999';
const CARD = { id: LIBRARY, videoId: 'dQw4w9WgXcQ', title: 'Abertura do encontro' };

const STORED = {
  title: 'Encontro anual',
  description: '',
  coverAssetId: null,
  coverVariantWidths: [],
  format: 'online' as const,
  venueName: '',
  address: '',
  meetingUrl: 'https://meet.example.test/sala',
  start: { date: '2026-10-12', time: '19:00' },
  end: { date: '2026-10-12', time: '21:00' },
  featured: false,
};

const renderEdit = (extra: Record<string, unknown> = {}) =>
  render(
    <EventForm
      mode="edit"
      eventId={EVENT_ID}
      initial={{ ...STORED, ...extra }}
      tenantName="Rede Demo"
      zoneLabel="Horário Padrão de Brasília"
    />,
  );

const line = () => document.querySelector('[data-event-youtube]') as HTMLElement | null;
const field = (id: string) => document.getElementById(id) as HTMLInputElement;

async function submit(mock: typeof update) {
  await act(async () => {
    fireEvent.submit(document.querySelector('form') as HTMLFormElement);
  });
  return mock.mock.calls[0] as unknown[];
}

beforeEach(() => {
  vi.clearAllMocks();
  create.mockResolvedValue({ ok: true, eventId: EVENT_ID });
  update.mockResolvedValue({ ok: true, eventId: EVENT_ID });
});
afterEach(cleanup);

describe('EventForm, the linked YouTube video line (VID-24)', () => {
  it('1. edit mode with a card draws ONE read-only line with the manage link, after the featured switch', () => {
    renderEdit({ youtube: CARD });
    const el = line() as HTMLElement;
    expect(el).not.toBeNull();
    expect(el.textContent).toContain('Vídeo do YouTube: Abertura do encontro');
    expect(screen.getByRole('link', { name: 'Gerenciar em Vídeos' }).getAttribute('href')).toBe(
      `/videos/gerenciar/${LIBRARY}`,
    );
    const featured = document.querySelector('[data-event-featured]') as HTMLElement;
    expect(featured.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(el.closest('[data-event-step="1"]')).not.toBeNull();
    expect(el.querySelector('input, button, textarea, select')).toBeNull();
  });

  it('2. none without a card and none in create mode', () => {
    renderEdit({});
    expect(line()).toBeNull();
    cleanup();
    render(
      <EventForm mode="create" tenantName="Rede Demo" zoneLabel="Horário Padrão de Brasília" />,
    );
    expect(line()).toBeNull();
    cleanup();
    render(
      <EventForm
        mode="create"
        initial={{ ...STORED, youtube: CARD }}
        tenantName="Rede Demo"
        zoneLabel="Horário Padrão de Brasília"
      />,
    );
    expect(line()).toBeNull();
  });

  it('3. the update body has the same keys with and without a card, and an untouched form is not dirty', async () => {
    renderEdit({ youtube: CARD });
    // Untouched: the X leaves at once (a dirty form would open the discard confirm first).
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByText('Descartar alterações?')).toBeNull();
    expect(push.mock.calls.length + replace.mock.calls.length).toBeGreaterThan(0);
    push.mockClear();
    replace.mockClear();
    fireEvent.change(field('event-title'), { target: { value: 'Outro nome' } });
    const withCard = (await submit(update))[1] as Record<string, unknown>;
    cleanup();
    update.mockClear();
    renderEdit({});
    fireEvent.change(field('event-title'), { target: { value: 'Outro nome' } });
    const without = (await submit(update))[1] as Record<string, unknown>;
    expect(Object.keys(withCard)).toEqual(Object.keys(without));
    expect(JSON.stringify(withCard)).not.toContain(LIBRARY);
    expect(JSON.stringify(withCard)).not.toContain('dQw4w9WgXcQ');
  });

  it('4. the create body carries no youtube key', async () => {
    render(
      <EventForm mode="create" tenantName="Rede Demo" zoneLabel="Horário Padrão de Brasília" />,
    );
    fireEvent.change(field('event-title'), { target: { value: 'Encontro anual' } });
    fireEvent.click(screen.getByRole('button', { name: /online/i }));
    fireEvent.change(field('event-url'), { target: { value: 'https://meet.example.test/sala' } });
    fireEvent.change(field('event-start-date'), { target: { value: '2026-10-12' } });
    fireEvent.change(field('event-start-time'), { target: { value: '19:00' } });
    const body = (await submit(create))[0] as Record<string, unknown>;
    expect(body).not.toHaveProperty('youtube');
  });
});
