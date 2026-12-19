import { YOUTUBE_RECHECK_COOLDOWN_SECONDS } from '@rede-social/contracts/youtube';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tx } from '../db/tenant-tx';
import { createAttemptLimiter } from '../server/accounts/rate-limit';
import {
  applyAvailabilityInTx,
  recheckAsAdmin,
  recheckAsMember,
} from '../server/youtube/availability';

/**
 * 12.12-03 task 3 (VID-11; D-1000; T-12.12-13, T-12.12-14): the availability flag changes ONLY from this server's own
 * oEmbed answer, through the two definer functions of plan 02. The transaction helper is mocked and the executed
 * statements are rendered to text and bound values; the network is an injected `vi.fn()`. The SQL itself is proved by
 * `supabase/tests/250-youtube-videos.sql`.
 */
const state = vi.hoisted(() => ({
  log: [] as string[],
  statements: [] as unknown[],
  /** Decides the rows a statement returns, by its rendered text. */
  respond: (_text: string): unknown[] => [],
  render: (_statement: unknown): { sql: string; params: unknown[] } => ({ sql: '', params: [] }),
}));

vi.mock('../db/tenant-tx', () => ({
  withTenantTx: async (_ctx: unknown, run: (tx: unknown) => unknown) => {
    state.log.push('tx-open');
    const tx = {
      execute: async (statement: unknown) => {
        state.statements.push(statement);
        const { sql: text } = state.render(statement);
        state.log.push(text.includes('youtube_recheck_claim') ? 'claim' : 'apply');
        return state.respond(text);
      },
    };
    try {
      return await run(tx);
    } finally {
      state.log.push('tx-close');
    }
  },
}));

const dialect = new PgDialect();
state.render = (statement) =>
  dialect.sqlToQuery(statement as Parameters<PgDialect['sqlToQuery']>[0]);
const rendered = () => state.statements.map((s) => state.render(s));

const ID = 'dQw4w9WgXcQ';
const TENANT = '11111111-1111-4111-8111-111111111111';
const member = {
  userId: '22222222-2222-4222-8222-222222222222',
  tenantId: TENANT,
  role: 'member' as const,
};
const admin = { ...member, role: 'admin_tenant' as const };

const claimed = () => [{ video_id: ID }];
const applied = () => [{ applied: true }];

const body = (status: number, json?: unknown): Response =>
  new Response(json === undefined ? null : JSON.stringify(json), { status });

/** A network that records `fetch` in the same event log as the transactions. */
const network = (status: number) =>
  vi.fn(async (_url: string, _init?: RequestInit) => {
    state.log.push('fetch');
    return body(status, status === 200 ? { title: 'Aula', author_name: 'Canal' } : undefined);
  });

const freshLimiter = (max = 30) => createAttemptLimiter({ max, windowMs: 600_000, now: () => 1 });

const deps = (fetchImpl: ReturnType<typeof network>, limiter = freshLimiter()) => ({
  fetchImpl: fetchImpl as unknown as typeof fetch,
  limiter,
});

beforeEach(() => {
  state.log.length = 0;
  state.statements.length = 0;
  state.respond = (text) => (text.includes('youtube_recheck_claim') ? claimed() : applied());
});

describe('the member recheck: claim, then read, then apply (D-1000, EDGE-VID-11 ordering)', () => {
  it('claims first with the id and the integer 300, and answers unchanged with no request when nothing is claimed', async () => {
    for (const rows of [[], [{ video_id: null }]]) {
      state.log.length = 0;
      state.statements.length = 0;
      state.respond = () => rows;
      const fetchImpl = network(200);
      const status = await recheckAsMember(member, ID, deps(fetchImpl));
      expect(status).toBe('unchanged');
      expect(fetchImpl).not.toHaveBeenCalled();
      const [claim, ...rest] = rendered();
      expect(claim?.sql).toContain('app.youtube_recheck_claim');
      expect(claim?.params).toEqual([ID, 300]);
      expect(rest).toHaveLength(0);
    }
  });

  it('the cooldown that reaches the SQL is the contract constant, the integer 300', async () => {
    expect(YOUTUBE_RECHECK_COOLDOWN_SECONDS).toBe(300);
    await recheckAsMember(member, ID, deps(network(200)));
    const claim = rendered().find((s) => s.sql.includes('youtube_recheck_claim'));
    expect(claim?.params[1]).toBe(YOUTUBE_RECHECK_COOLDOWN_SECONDS);
    expect(Number.isInteger(claim?.params[1])).toBe(true);
  });

  it.each([
    [200, false, 'ok'],
    [401, true, 'still_unavailable'],
    [404, true, 'still_unavailable'],
    [400, true, 'still_unavailable'],
  ] as const)(
    'a %i answer applies unavailable=%s and answers %s',
    async (status, unavailable, answer) => {
      const result = await recheckAsMember(member, ID, deps(network(status)));
      expect(result).toBe(answer);
      const apply = rendered().find((s) => s.sql.includes('youtube_availability_apply'));
      expect(apply?.params).toEqual([ID, unavailable]);
    },
  );

  it.each([403, 429, 500, 301])(
    'a %i answer is could_not_read and writes nothing',
    async (status) => {
      const result = await recheckAsMember(member, ID, deps(network(status)));
      expect(result).toBe('could_not_read');
      expect(rendered().filter((s) => s.sql.includes('youtube_availability_apply'))).toHaveLength(
        0,
      );
    },
  );

  it('the order is claim, read, apply, and the read is outside every transaction', async () => {
    await recheckAsMember(member, ID, deps(network(200)));
    expect(state.log).toEqual([
      'tx-open',
      'claim',
      'tx-close',
      'fetch',
      'tx-open',
      'apply',
      'tx-close',
    ]);
  });

  it('a refused limiter attempt answers unchanged with no claim, no request and no transaction', async () => {
    const limiter = freshLimiter(1);
    expect(limiter.consume([`youtube-read:${TENANT}`])).toBe(true);
    const fetchImpl = network(200);
    const result = await recheckAsMember(member, ID, deps(fetchImpl, limiter));
    expect(result).toBe('unchanged');
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(state.log).toEqual([]);
  });

  it('an id that fails the regex answers unchanged and calls nothing', async () => {
    const fetchImpl = network(200);
    const limiter = freshLimiter();
    const consume = vi.spyOn(limiter, 'consume');
    for (const bad of ['', 'short', `${ID}x`, 'dQw4w9WgXc/', "dQw4w9WgXc'"]) {
      expect(await recheckAsMember(member, bad, deps(fetchImpl, limiter))).toBe('unchanged');
      expect(await recheckAsAdmin(admin, bad, deps(fetchImpl, limiter))).toBe('unchanged');
    }
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(consume).not.toHaveBeenCalled();
    expect(state.log).toEqual([]);
  });

  it('a video that vanished between the read and the apply answers unchanged', async () => {
    state.respond = (text) =>
      text.includes('youtube_recheck_claim') ? claimed() : [{ applied: false }];
    expect(await recheckAsMember(member, ID, deps(network(200)))).toBe('unchanged');
  });

  it('two members racing for one video get one claim and one outbound request', async () => {
    let claims = 0;
    state.respond = (text) => {
      if (text.includes('youtube_recheck_claim')) {
        claims += 1;
        return claims === 1 ? claimed() : [{ video_id: null }];
      }
      return applied();
    };
    const fetchImpl = network(200);
    const shared = deps(fetchImpl);
    const results = await Promise.all([
      recheckAsMember(member, ID, shared),
      recheckAsMember(member, ID, shared),
    ]);
    expect([...results].sort()).toEqual(['ok', 'unchanged']);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('the administrator recheck: no claim, no cooldown (D-1000)', () => {
  it('reads and applies, and never calls the claim', async () => {
    const result = await recheckAsAdmin(admin, ID, deps(network(401)));
    expect(result).toBe('still_unavailable');
    expect(rendered().some((s) => s.sql.includes('youtube_recheck_claim'))).toBe(false);
    expect(state.log).toEqual(['fetch', 'tx-open', 'apply', 'tx-close']);
  });

  it('two rechecks in a row both read, both apply, and answer the same status', async () => {
    const fetchImpl = network(200);
    const shared = deps(fetchImpl);
    expect(await recheckAsAdmin(admin, ID, shared)).toBe('ok');
    expect(await recheckAsAdmin(admin, ID, shared)).toBe('ok');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('a could_not_read writes nothing', async () => {
    expect(await recheckAsAdmin(admin, ID, deps(network(503)))).toBe('could_not_read');
    expect(state.statements).toHaveLength(0);
  });

  it('a refused limiter attempt answers unchanged with no request', async () => {
    const limiter = freshLimiter(1);
    limiter.consume([`youtube-read:${TENANT}`]);
    const fetchImpl = network(200);
    expect(await recheckAsAdmin(admin, ID, deps(fetchImpl, limiter))).toBe('unchanged');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('applyAvailabilityInTx, for the import and edit routes (VID-11)', () => {
  const tx = {
    execute: async (statement: unknown) => {
      state.statements.push(statement);
      return state.respond(state.render(statement).sql);
    },
  } as unknown as Tx;

  it.each([
    [{ kind: 'ok' as const, title: 'T' }, false],
    [{ kind: 'embedding_off' as const }, true],
    [{ kind: 'not_found' as const }, true],
  ])(
    '%j runs the apply function with unavailable=%s and answers true',
    async (outcome, unavailable) => {
      expect(await applyAvailabilityInTx(tx, ID, outcome)).toBe(true);
      const [apply] = rendered();
      expect(apply?.sql).toContain('app.youtube_availability_apply');
      expect(apply?.params).toEqual([ID, unavailable]);
    },
  );

  it('could_not_read runs nothing and an invalid id runs nothing', async () => {
    expect(await applyAvailabilityInTx(tx, ID, { kind: 'could_not_read' })).toBe(false);
    expect(await applyAvailabilityInTx(tx, 'nope', { kind: 'not_found' })).toBe(false);
    expect(state.statements).toHaveLength(0);
  });
});
