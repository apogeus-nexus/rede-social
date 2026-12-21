import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  type GoogleOidcStub,
  STUB_CLIENT_ID,
  STUB_PORT,
  STUB_REDIRECT_URI,
  STUB_SCENARIOS,
  type StubNext,
  startGoogleOidcStub,
} from './google-oidc-stub';

/**
 * Phase 14 (D-1066, GOOG-15): the stand-in OpenID Connect provider as a PROCESS, for the end-to-end run
 * (`pnpm --filter @rede-social/api run google:stub`). TEST-ONLY, like the stand-in it wraps; it is never
 * imported by `src/` and it REFUSES TO START when `NODE_ENV` is `production` (exit code 1, one line).
 *
 * Output: exactly one line `google-stub: listening on <url>` once ready. It listens on `GOOGLE_STUB_PORT`
 * or the default `STUB_PORT`, and closes cleanly on SIGINT and SIGTERM.
 *
 * Control surface for the browser run (served by this runner only; the in-process stand-in used by the
 * integration tests has none and is driven by calling `next` directly):
 *   POST /__next   JSON `{ "scenario": "<name>", "email"?: string, "name"?: string, "sub"?: string }`
 *                  queues the scenario used by the following /authorize request. 204, or 400 for a bad body.
 *   POST /__reset  empties the queue and forgets every issued code. 204.
 *
 * `--check` runs a self-check and exits: start on a free port, fetch /jwks and require a key, queue the
 * `existing` scenario through /__next, request /authorize with a valid parameter set without following
 * redirects and require a 302 to the stand-in redirect address with a `code`, close, print
 * `google-stub: ok`. Any failure prints one line and exits 1.
 */

const say = (line: string) => process.stdout.write(`${line}\n`);

if (process.env.NODE_ENV === 'production') {
  say('google-stub: refused, NODE_ENV is production');
  process.exit(1);
}

const readJson = (req: IncomingMessage): Promise<unknown> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });

const isNext = (v: unknown): v is StubNext => {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  if (typeof o.scenario !== 'string' || !(o.scenario in STUB_SCENARIOS)) return false;
  return (['email', 'name', 'sub'] as const).every(
    (k) => o[k] === undefined || typeof o[k] === 'string',
  );
};

async function start(port: number): Promise<GoogleOidcStub> {
  let stub: GoogleOidcStub | undefined;
  const control = async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    if (req.method !== 'POST' || !(req.url === '/__next' || req.url === '/__reset')) return false;
    if (req.url === '/__reset') {
      stub?.reset();
      res.writeHead(204).end();
      return true;
    }
    let body: unknown;
    try {
      body = await readJson(req);
    } catch {
      body = null;
    }
    if (!isNext(body)) {
      res.writeHead(400, { 'content-type': 'text/plain' }).end('invalid scenario body');
      return true;
    }
    stub?.next(body);
    res.writeHead(204).end();
    return true;
  };
  stub = await startGoogleOidcStub({ port, onRequest: control });
  return stub;
}

async function check(): Promise<void> {
  const stub = await start(0);
  try {
    const keys = (await (await fetch(`${stub.url}/jwks`)).json()) as { keys?: unknown[] };
    if (!Array.isArray(keys.keys) || keys.keys.length < 1) throw new Error('no key at /jwks');

    const queued = await fetch(`${stub.url}/__next`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ scenario: 'existing' }),
    });
    if (queued.status !== 204) throw new Error(`/__next answered ${queued.status}`);

    const url = new URL(`${stub.url}/authorize`);
    for (const [k, v] of Object.entries({
      client_id: STUB_CLIENT_ID,
      redirect_uri: STUB_REDIRECT_URI,
      response_type: 'code',
      scope: 'openid email profile',
      state: 'check-state',
      nonce: 'check-nonce',
      code_challenge: 'check-challenge',
      code_challenge_method: 'S256',
    })) {
      url.searchParams.set(k, v);
    }
    const res = await fetch(url, { redirect: 'manual' });
    const location = res.headers.get('location') ?? '';
    if (res.status !== 302 || !location.startsWith(STUB_REDIRECT_URI)) {
      throw new Error(`/authorize answered ${res.status}`);
    }
    if (!new URL(location).searchParams.get('code')) throw new Error('/authorize gave no code');
  } finally {
    await stub.close();
  }
  say('google-stub: ok');
}

async function main(): Promise<void> {
  if (process.argv.includes('--check')) {
    await check();
    return;
  }
  const port = Number(process.env.GOOGLE_STUB_PORT ?? STUB_PORT);
  const stub = await start(port);
  say(`google-stub: listening on ${stub.url}`);
  const stop = () => {
    stub.close().then(() => process.exit(0));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((error: unknown) => {
  say(`google-stub: failed (${error instanceof Error ? error.message : 'unknown error'})`);
  process.exit(1);
});
