import { createHash, randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, type JWK, SignJWT } from 'jose';

/**
 * Phase 14 (D-1066, GOOG-15): a stand-in OpenID Connect provider that behaves like Google where the sign-in
 * flow can tell the difference. TEST-ONLY: it lives under `tests/`, listens on a real HTTP port, and is never
 * imported by any `src/` file. The swap that points the API at it is `GOOGLE_OIDC_STUB_URL`, which
 * `google-config.ts` refuses in production (boot, runtime and the repository guard), so it can never be
 * reached there.
 *
 * What it checks, so a client bug shows here and not at the real Google:
 *  - `/authorize`: `client_id`, `redirect_uri`, `response_type=code`, `code_challenge_method=S256`, a scope
 *    that holds `openid`, and a non-empty `state`, `nonce` and `code_challenge`. A bad request answers 400
 *    plain text and nothing else; a good one answers 302 to the redirect address with `code` and the same
 *    `state` (or `error=access_denied` and the same `state` for the `cancelled` scenario).
 *  - `/token`: client id and secret, redirect address, that the code exists and has not been used (it is
 *    marked used BEFORE any await, so a parallel second use of one code is refused), and that the S256 of
 *    the PKCE verifier equals the stored challenge. Anything else is 400 `invalid_grant`.
 *  - `/jwks`: the public half of a freshly generated RSA key, with a `kid` and `alg`. The ID token is signed
 *    RS256 with the private half.
 *
 * Scenarios (`next({ scenario })` queues the one used by the following `/authorize`; `existing` when empty):
 * `new`, `existing`, `unconfirmed` (the person Google vouches for is the one whose password account was
 * never confirmed; the provider side is the same as `existing`), `unverified-email` (`email_verified:
 * false`), `wrong-nonce` (a nonce that is not the one the request carried) and `cancelled` (the person
 * pressed cancel at the consent screen). Every field of the person can be overridden through `next`.
 */

export const STUB_CLIENT_ID = 'stub-client-id.apps.stub.test';
export const STUB_CLIENT_SECRET = 'stub-client-secret-not-a-real-secret';
export const STUB_REDIRECT_URI = 'http://localhost:3000/auth/google/callback';
export const STUB_PORT = 8799;

/**
 * The environment an integration file sets before the API loads to point it at the stand-in on its fixed
 * port. (A file that starts the stand-in on a free port builds its own set from `url`.)
 */
export const STUB_ENV = {
  GOOGLE_CLIENT_ID: STUB_CLIENT_ID,
  GOOGLE_CLIENT_SECRET: STUB_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI: STUB_REDIRECT_URI,
  GOOGLE_OIDC_STUB_URL: `http://127.0.0.1:${STUB_PORT}`,
} as const;

export type StubScenario =
  | 'new'
  | 'existing'
  | 'unconfirmed'
  | 'unverified-email'
  | 'wrong-nonce'
  | 'cancelled';

export type StubPerson = { email: string; name: string; sub: string };

export type StubScenarioRow = StubPerson & {
  emailVerified: boolean;
  wrongNonce: boolean;
  cancelled: boolean;
};

const person = (slug: string, name: string): StubPerson => ({
  email: `google-${slug}@stub.test`,
  name,
  sub: `stub-sub-${slug}`,
});

/** The default people and behaviour of each scenario. */
export const STUB_SCENARIOS: Readonly<Record<StubScenario, StubScenarioRow>> = {
  new: {
    ...person('new', 'Pessoa Nova'),
    emailVerified: true,
    wrongNonce: false,
    cancelled: false,
  },
  existing: {
    ...person('existing', 'Pessoa Existente'),
    emailVerified: true,
    wrongNonce: false,
    cancelled: false,
  },
  unconfirmed: {
    ...person('unconfirmed', 'Pessoa Sem Confirmacao'),
    emailVerified: true,
    wrongNonce: false,
    cancelled: false,
  },
  'unverified-email': {
    ...person('unverified', 'Pessoa Sem Email Verificado'),
    emailVerified: false,
    wrongNonce: false,
    cancelled: false,
  },
  'wrong-nonce': {
    ...person('wrongnonce', 'Pessoa Nonce Errado'),
    emailVerified: true,
    wrongNonce: true,
    cancelled: false,
  },
  cancelled: {
    ...person('cancelled', 'Pessoa Cancelou'),
    emailVerified: true,
    wrongNonce: false,
    cancelled: true,
  },
};

export type StubNext = { scenario: StubScenario } & Partial<StubPerson>;

export type StubOptions = {
  /** 0 (the default) picks a free port. */
  port?: number;
  /** The redirect address the stand-in accepts; the local callback by default. */
  redirectUri?: string;
  /**
   * A hook that sees every request first. Return true when it answered. The process runner uses it for its
   * control routes; the in-process stand-in has none.
   */
  onRequest?: (req: IncomingMessage, res: ServerResponse) => Promise<boolean> | boolean;
};

export type GoogleOidcStub = {
  url: string;
  port: number;
  /** Queues the scenario used by the next `/authorize` request. */
  next: (n: StubNext) => void;
  /** Empties the queue and forgets every issued code. */
  reset: () => void;
  close: () => Promise<void>;
};

type IssuedCode = {
  challenge: string;
  nonce: string;
  redirectUri: string;
  row: StubScenarioRow;
  used: boolean;
};

const KID = 'stub-key-1';

const text = (res: ServerResponse, status: number, body: string): void => {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(body);
};

const json = (res: ServerResponse, status: number, body: unknown): void => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};

const readBody = (req: IncomingMessage): Promise<string> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });

export async function startGoogleOidcStub(options: StubOptions = {}): Promise<GoogleOidcStub> {
  const redirectUri = options.redirectUri ?? STUB_REDIRECT_URI;
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk: JWK = { ...(await exportJWK(publicKey)), kid: KID, alg: 'RS256', use: 'sig' };

  const queue: StubNext[] = [];
  const codes = new Map<string, IssuedCode>();
  let origin = '';

  const authorize = (url: URL, res: ServerResponse): void => {
    const q = url.searchParams;
    const state = q.get('state') ?? '';
    const nonce = q.get('nonce') ?? '';
    const challenge = q.get('code_challenge') ?? '';
    const ok =
      q.get('client_id') === STUB_CLIENT_ID &&
      q.get('redirect_uri') === redirectUri &&
      q.get('response_type') === 'code' &&
      q.get('code_challenge_method') === 'S256' &&
      (q.get('scope') ?? '').split(' ').includes('openid') &&
      state !== '' &&
      nonce !== '' &&
      challenge !== '';
    if (!ok) {
      text(res, 400, 'invalid authorization request');
      return;
    }

    const queued = queue.shift() ?? { scenario: 'existing' as const };
    const base = STUB_SCENARIOS[queued.scenario];
    const row: StubScenarioRow = {
      ...base,
      email: queued.email ?? base.email,
      name: queued.name ?? base.name,
      sub: queued.sub ?? base.sub,
    };
    const back = new URL(redirectUri);
    if (row.cancelled) {
      back.searchParams.set('error', 'access_denied');
    } else {
      const code = randomBytes(16).toString('hex');
      codes.set(code, { challenge, nonce, redirectUri, row, used: false });
      back.searchParams.set('code', code);
    }
    back.searchParams.set('state', state);
    res.writeHead(302, { location: back.toString(), 'cache-control': 'no-store' });
    res.end();
  };

  const token = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const form = new URLSearchParams(await readBody(req));
    const issued = codes.get(form.get('code') ?? '');
    const refuse = () => json(res, 400, { error: 'invalid_grant' });
    if (
      form.get('grant_type') !== 'authorization_code' ||
      form.get('client_id') !== STUB_CLIENT_ID ||
      form.get('client_secret') !== STUB_CLIENT_SECRET ||
      form.get('redirect_uri') !== redirectUri ||
      !issued ||
      issued.used
    ) {
      return refuse();
    }
    // Single use: marked BEFORE any await so a parallel second exchange of this code is refused.
    issued.used = true;
    const verifier = form.get('code_verifier') ?? '';
    const computed = createHash('sha256').update(verifier).digest('base64url');
    if (verifier === '' || computed !== issued.challenge) return refuse();

    const now = Math.floor(Date.now() / 1000);
    const { row } = issued;
    const idToken = await new SignJWT({
      email: row.email,
      email_verified: row.emailVerified,
      name: row.name,
      nonce: row.wrongNonce ? `${issued.nonce}-other` : issued.nonce,
    })
      .setProtectedHeader({ alg: 'RS256', kid: KID, typ: 'JWT' })
      .setIssuer(origin)
      .setAudience(STUB_CLIENT_ID)
      .setSubject(row.sub)
      .setIssuedAt(now)
      .setExpirationTime(now + 3600)
      .sign(privateKey);
    json(res, 200, {
      access_token: `stub-access-${randomBytes(8).toString('hex')}`,
      token_type: 'Bearer',
      expires_in: 3600,
      id_token: idToken,
    });
  };

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (options.onRequest && (await options.onRequest(req, res))) return;
    const url = new URL(req.url ?? '/', origin || 'http://127.0.0.1');
    if (req.method === 'GET' && url.pathname === '/authorize') return authorize(url, res);
    if (req.method === 'POST' && url.pathname === '/token') return token(req, res);
    if (req.method === 'GET' && url.pathname === '/jwks') return json(res, 200, { keys: [jwk] });
    text(res, 404, 'not found');
  };

  const server: Server = createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, '127.0.0.1', () => resolve());
  });
  const port = (server.address() as AddressInfo).port;
  origin = `http://127.0.0.1:${port}`;

  return {
    url: origin,
    port,
    next: (n) => {
      queue.push(n);
    },
    reset: () => {
      queue.length = 0;
      codes.clear();
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
