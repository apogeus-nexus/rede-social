// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '@/lib/api';
import { deleteVideoAction, recheckVideoAction, saveVideoAction } from './actions';

/**
 * 12.12-12 Task 2 (VID-33; D-990, D-992, D-1000; T-12.12-69, T-12.12-71, T-12.12-72, T-12.12-73): the edit screen's
 * server actions. The id is a uuid and both bodies pass the contract's strict schemas BEFORE any request; the PUT of
 * the destinations goes first and the PATCH of the title only after a PUT that succeeded; a refusal is a closed
 * result; the patch body names only `title` and `description`; the same call twice sends the same requests; nothing a
 * title says reaches a log line. The transport and the router are stubbed; the requests and the schemas are real.
 */

vi.mock('@/lib/env', () => ({
  env: {
    API_URL: 'http://api.test',
    PLATFORM_HOST: 'rede-social.test',
    NEXT_PUBLIC_SUPABASE_URL: 'http://supabase.test',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-key',
  },
}));
vi.mock('@/lib/api', () => ({ apiFetch: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

const mocked = vi.mocked(apiFetch);
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const refusal = (status: number, code: string, details?: Record<string, unknown>) =>
  json(status, { error: { code, details } });

const ID = '00000000-0000-4000-8000-000000000001';
const LESSON = '00000000-0000-4000-8000-0000000000e1';
const VIEW = {
  section: true,
  featured: true,
  items: [{ kind: 'lesson', id: LESSON, title: 'Aula 1', context: 'Curso', gated: false }],
};
const DETAIL = {
  id: ID,
  videoId: 'dQw4w9WgXcQ',
  kind: 'long',
  title: 'Novo título',
  inSection: true,
  featured: true,
  links: { lesson: 1, live: 0, event: 0 },
  description: '',
  linkRows: [{ kind: 'lesson', targetId: LESSON }],
};
const INPUT = {
  title: '  Novo título  ',
  description: '',
  destinations: { section: true, lessons: [LESSON], lives: [], events: [] },
  featured: true,
};

/** Answers the PUT then the PATCH like a healthy API. */
function healthy() {
  mocked.mockReset();
  mocked.mockImplementation(async (_path: string, init?: RequestInit) => {
    if (init?.method === 'PUT') return json(200, VIEW);
    if (init?.method === 'PATCH') return json(200, DETAIL);
    return json(500, { error: { code: 'BOOM' } });
  });
}
const calls = () =>
  mocked.mock.calls.map(([path, init]) => ({
    path: path as string,
    method: (init as RequestInit | undefined)?.method,
    body: (init as RequestInit | undefined)?.body
      ? JSON.parse(String((init as RequestInit).body))
      : undefined,
  }));

beforeEach(() => {
  healthy();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('saveVideoAction', () => {
  it('PUTs the destinations first and PATCHes second, answering the server destinations', async () => {
    const out = await saveVideoAction(ID, INPUT);
    expect(out).toEqual({ ok: true, destinations: VIEW });
    expect(calls().map((call) => [call.method, call.path])).toEqual([
      ['PUT', `/v1/videos/manage/${ID}/destinations`],
      ['PATCH', `/v1/videos/manage/${ID}`],
    ]);
  });

  it('sends the destinations body with featured and a patch body with ONLY title and description (never a kind)', async () => {
    await saveVideoAction(ID, INPUT);
    const [put, patch] = calls();
    expect(put?.body).toEqual({
      section: true,
      lessons: [LESSON],
      lives: [],
      events: [],
      featured: true,
    });
    expect(Object.keys(patch?.body ?? {}).sort()).toEqual(['description', 'title']);
    expect(patch?.body).toEqual({ title: 'Novo título', description: '' });
  });

  it('stops after a refused PUT without PATCHing, with a closed result', async () => {
    mocked.mockReset();
    mocked.mockResolvedValue(refusal(400, 'VALIDATION_FAILED', { videos: 'unknown_target' }));
    expect(await saveVideoAction(ID, INPUT)).toEqual({ ok: false, code: 'unknown_target' });
    expect(calls()).toHaveLength(1);
    expect(calls()[0]?.method).toBe('PUT');
  });

  it('answers a closed result when the PATCH is refused after a PUT that succeeded', async () => {
    mocked.mockReset();
    mocked.mockImplementation(async (_path: string, init?: RequestInit) =>
      init?.method === 'PUT' ? json(200, VIEW) : refusal(429, 'RATE_LIMITED'),
    );
    expect(await saveVideoAction(ID, INPUT)).toEqual({ ok: false, code: 'rate_limited' });
    expect(calls().map((call) => call.method)).toEqual(['PUT', 'PATCH']);
  });

  it('refuses before any request: a non-uuid id, an empty title, a title over the cap, no place, featured outside the Section', async () => {
    const cases: [string, unknown][] = [
      ['not-a-uuid', INPUT],
      [ID, { ...INPUT, title: '   ' }],
      [ID, { ...INPUT, title: 'x'.repeat(101) }],
      [ID, { ...INPUT, description: 'x'.repeat(1001) }],
      [
        ID,
        {
          ...INPUT,
          destinations: { section: false, lessons: [], lives: [], events: [] },
          featured: false,
        },
      ],
      [ID, { ...INPUT, destinations: { ...INPUT.destinations, section: false }, featured: true }],
      [ID, { ...INPUT, kind: 'short' }],
      [ID, { ...INPUT, destinations: { ...INPUT.destinations, lessons: ['x'] } }],
      [ID, null],
    ];
    for (const [id, input] of cases) {
      expect(await saveVideoAction(id, input)).toEqual({ ok: false, code: 'generic' });
    }
    expect(mocked).not.toHaveBeenCalled();
  });

  it('is idempotent: the same call twice makes the same two requests twice', async () => {
    await saveVideoAction(ID, INPUT);
    const first = calls();
    mocked.mockClear();
    await saveVideoAction(ID, INPUT);
    expect(calls()).toEqual(first);
  });

  it('navigates, outside the try block, for a refusal the shell knows', async () => {
    mocked.mockReset();
    mocked.mockResolvedValue(refusal(401, 'UNAUTHORIZED'));
    await expect(saveVideoAction(ID, INPUT)).rejects.toThrow('redirect:/entrar');
  });

  it('never logs a title, a description or an id', async () => {
    mocked.mockReset();
    mocked.mockResolvedValue(json(500, { error: { code: 'BOOM' } }));
    await saveVideoAction(ID, { ...INPUT, title: 'SEGREDO-no-log', description: 'OUTRO-SEGREDO' });
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).not.toContain('SEGREDO');
    expect(logged).not.toContain(ID);
  });
});

describe('recheckVideoAction', () => {
  it('POSTs the recheck once with no body and answers the server verdict', async () => {
    mocked.mockReset();
    mocked.mockResolvedValue(json(200, { status: 'still_unavailable' }));
    expect(await recheckVideoAction(ID)).toEqual({ ok: true, status: 'still_unavailable' });
    expect(calls()).toEqual([
      { path: `/v1/videos/manage/${ID}/recheck`, method: 'POST', body: undefined },
    ]);
  });

  it('refuses a non-uuid id with no request and maps a 404 and a failure to closed results', async () => {
    expect(await recheckVideoAction('nope')).toEqual({ ok: false, code: 'generic' });
    expect(mocked).not.toHaveBeenCalled();
    mocked.mockResolvedValueOnce(refusal(404, 'NOT_FOUND'));
    expect(await recheckVideoAction(ID)).toEqual({ ok: false, code: 'not_found' });
    mocked.mockResolvedValueOnce(json(500, { error: { code: 'BOOM' } }));
    expect(await recheckVideoAction(ID)).toEqual({ ok: false, code: 'generic' });
  });

  it('navigates for a refusal the shell knows', async () => {
    mocked.mockResolvedValueOnce(refusal(401, 'UNAUTHORIZED'));
    await expect(recheckVideoAction(ID)).rejects.toThrow('redirect:/entrar');
  });
});

describe('deleteVideoAction (12.12-12 task 3)', () => {
  it('DELETEs once and answers ok', async () => {
    mocked.mockReset();
    mocked.mockResolvedValue(json(200, { deleted: true }));
    expect(await deleteVideoAction(ID)).toEqual({ ok: true });
    expect(calls()).toEqual([
      { path: `/v1/videos/manage/${ID}`, method: 'DELETE', body: undefined },
    ]);
  });

  it('treats a 404 as done: a second removal of the same video is not a failure', async () => {
    mocked.mockReset();
    mocked.mockResolvedValue(refusal(404, 'NOT_FOUND'));
    expect(await deleteVideoAction(ID)).toEqual({ ok: true });
  });

  it('refuses a non-uuid id with no request and maps 403, 409 and a failure to closed results', async () => {
    mocked.mockReset();
    expect(await deleteVideoAction('nope')).toEqual({ ok: false, code: 'generic' });
    expect(mocked).not.toHaveBeenCalled();
    mocked.mockResolvedValueOnce(refusal(403, 'FORBIDDEN'));
    expect(await deleteVideoAction(ID)).toEqual({ ok: false, code: 'forbidden' });
    mocked.mockResolvedValueOnce(refusal(409, 'CONFLICT', { videos: 'short_uses_post' }));
    expect(await deleteVideoAction(ID)).toEqual({ ok: false, code: 'short_uses_post' });
    mocked.mockResolvedValueOnce(json(500, { error: { code: 'BOOM' } }));
    expect(await deleteVideoAction(ID)).toEqual({ ok: false, code: 'generic' });
  });

  it('navigates for a refusal the shell knows', async () => {
    mocked.mockResolvedValueOnce(refusal(401, 'UNAUTHORIZED'));
    await expect(deleteVideoAction(ID)).rejects.toThrow('redirect:/entrar');
  });
});

describe('module surface', () => {
  it('exports exactly the actions of the edit screen', async () => {
    const actions = await import('./actions');
    expect(Object.keys(actions).sort()).toEqual([
      'deleteVideoAction',
      'recheckVideoAction',
      'saveVideoAction',
    ]);
  });
});
