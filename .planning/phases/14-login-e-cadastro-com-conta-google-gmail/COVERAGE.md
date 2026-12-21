# API Coverage — Phase 14 external integrations (Google sign-in)

> Full coverage by default. Opt-outs are explicit, reasoned decisions. One section per external
> surface; each surface starts from its own full-coverage baseline. Capability surfaces are taken
> from `14-RESEARCH.md` (the OpenID Connect code flow and its pitfalls) and from the plans that
> integrate them (`14-01-PLAN.md` the fixed endpoint set and its stand-in swap, `14-03-PLAN.md` the
> client and the ID-token verification, `14-06-PLAN.md` the routes that drive them). The product
> decision that frames every row is D-1067: our API runs the Google sign-in itself and Supabase Auth
> only mints the session, so the integration is limited to proving who the person is (an e-mail
> Google verified, plus a stable subject and a display name) and nothing else. The Deferred list of
> `14-CONTEXT.md` (One Tap, account linking, refresh tokens, a button on the platform host) is the
> source of every opt-out below.

## Google authorization endpoint — browser redirect (`14-03-PLAN.md`, `packages/core/server/auth/google-oidc.ts`)

The address is built by the API from a fixed constant (not from a runtime discovery document) and
handed to the web, which follows it with a 303 from a plain link; the stand-in swaps the whole
endpoint set at once through one setting that the API refuses in production.

| capability | decision | reason |
|---|---|---|
| authorization code request (`response_type=code`, `client_id`, `redirect_uri`) | INTEGRATE | the only way to receive a code on the one return address of the platform host (D-1064); the redirect address is the single registered one |
| PKCE (`code_challenge` with `S256`) | INTEGRATE | binds the code to the verifier sealed in the state, so an intercepted code cannot be exchanged (GOOG-04, T-14-02) |
| `state` parameter | INTEGRATE | carries the sealed state (host, origem, verifier, nonce, bind hash, 10-minute expiry) and is opened before anything else is trusted (GOOG-02, T-14-07) |
| `nonce` parameter | INTEGRATE | checked against the ID token's `nonce` claim to refuse a token minted for another request (GOOG-04) |
| `scope` with `openid email profile` | INTEGRATE | the three basic scopes are exactly what the decision table needs: a verified e-mail, a stable subject and a display name; nothing wider is requested |
| `prompt=select_account` | INTEGRATE | lets a person with several Google accounts choose, which matters on a shared phone; costs nothing and avoids a silent wrong-account sign-in |
| `access_type=offline` and refresh tokens | OPT-OUT | not needed: the app never calls a Google API after sign-in, so no long-lived credential is requested or stored (Deferred list; nothing to leak) |
| `include_granted_scopes` and incremental authorization | OPT-OUT | not needed: only the three basic scopes exist; no feature asks for more (Deferred list) |
| `login_hint` and `hd` (hosted-domain) parameters | OPT-OUT | not needed: any Google account may sign in on a tenant; a domain restriction would duplicate the tenant's own access gate (D-495) |
| `response_mode` other than the default query | OPT-OUT | not needed: the default query return is what the inert platform-host handler reads; a form-post return would need a different handler and a policy change |
| Google One Tap and the Sign in with Google JavaScript library | OPT-OUT | not needed in this phase and incompatible with the plain-link design (no script from Google on our pages, `form-action 'self'` unchanged); named in the Deferred list |

## Google token endpoint — server (`14-03-PLAN.md`, `packages/core/server/auth/google-oidc.ts`)

| capability | decision | reason |
|---|---|---|
| authorization-code exchange (`grant_type=authorization_code`) | INTEGRATE | one POST with the code, the PKCE verifier, the client id, the client secret and the return address; 10-second timeout; the error body is never read or forwarded (GOOG-04, GOOG-09) |
| client authentication by client secret in the request body | INTEGRATE | the supported method for a Web application client; the secret exists only in the API's settings, read from Secret Manager in production (D-1062, GOOG-16) |
| refresh-token grant | OPT-OUT | not needed: no refresh token is ever requested (see above) |
| `access_token` use (calling Google APIs) | OPT-OUT | not needed: the access token in the response is ignored and never stored; only the ID token is used |
| token revocation endpoint | OPT-OUT | not needed: there is no token to revoke; signing out ends our own session only |

## Google ID token and key set — server (`14-03-PLAN.md`, `packages/core/server/auth/google-oidc.ts`)

| capability | decision | reason |
|---|---|---|
| signature verification against Google's published key set (JWKS) | INTEGRATE | RS256 only; the key set is read from a fixed address through a memoised remote set (no per-request fetch of the keys), with the algorithm pinned so `none` and HS256 are refused (GOOG-04) |
| claim checks (`iss`, `aud`, `exp` with 60 s tolerance, `nonce`) | INTEGRATE | the issuer must be one of Google's two accepted values, the audience the client id, and the nonce the one in the state (GOOG-04, T-14-02, T-14-05) |
| `email_verified` claim | INTEGRATE | required to be exactly true before any account is read, created or replaced; an unverified address never reaches the decision table (GOOG-04, T-14-05) |
| `sub`, `email` and `name` claims | INTEGRATE | the subject is stored as a custom marker on the created user, the e-mail is the identity key (trimmed, lower-cased) and the name only prefills Participar after normalisation (GOOG-05, GOOG-10) |
| OpenID discovery document (`.well-known/openid-configuration`) | OPT-OUT | not needed: the three endpoint addresses are fixed constants of a stable public contract; reading a document at runtime would add a fetch and a failure mode for no benefit |
| `picture`, `locale`, `given_name`, `family_name` and `hd` claims | OPT-OUT | not needed: the profile photo and language are not imported (Deferred list); the display name from `name` is enough |
| userinfo endpoint | OPT-OUT | not needed: the ID token already carries every claim used; a second call would add latency and a place to leak |
| People API and the profile photo import | OPT-OUT | not needed in this phase; named in the Deferred list as a possible later convenience |
| Google account linking and unlinking for an existing password account | OPT-OUT | not needed: a confirmed password account with the same verified e-mail is simply the same account (GOOG-06); a separate link step is in the Deferred list |
