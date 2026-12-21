import { apiErrorEnvelopeSchema, publicTenantSchema, slugSchema } from '@rede-social/contracts';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { RearmProfileNudge } from '@/components/profile/RearmProfileNudge';
import { env } from '@/lib/env';
import { type Held, heldIcon, heldNamespace, heldOf, heldOfCode } from '@/lib/held-out';
import { getHostBrand } from '@/lib/host-brand';
import { readJoinDraft } from '@/lib/join-draft';
import { getHostTenant, signupPath } from '@/lib/tenant-host';
import { AccessNotice } from '../../AccessNotice';
import { AuthInput } from '../../AuthInput';
import { ConsentFields } from '../../ConsentFields';
import { GoogleButton } from '../../GoogleButton';
import { googleStartHref } from '../../google-start-href';
import { PasswordField } from '../../PasswordField';
import { SubmitButton } from '../../SubmitButton';
import { UnavailableCard } from '../../UnavailableCard';
import { joinFromSignup, signup } from './actions';

/**
 * Public sign-up (AUTH-01, AUTH-04, D-01 as amended by D-22), on `@rede-social/ui` since 02-08 with the
 * Phase 1 fields, ids, hidden inputs and action untouched.
 *
 * The page ALWAYS receives a slug param: on a tenant domain `proxy.ts` rewrites `/cadastro` to
 * `/cadastro/{hostSlug}` (and 308s `/cadastro/*` back to `/cadastro`), so the host decides the tenant
 * and this page only cross-checks it. On generic hosts (localhost, Vercel Preview) the D-01 form
 * `/cadastro/{slug}` still works and `proxy.ts` remembers it in the `tenant_slug` cookie (D-06/D-21).
 *
 * 08.1 (D-301, D-302, D-303; UI-SPEC UI-D-321): `?estado=ja-tem-conta` plus a readable `join_draft`
 * cookie turns the page into "Você já tem uma conta. Digite sua senha para participar de {tenant}",
 * where `{tenant}` is THIS page's community and the e-mail is the one the person typed (read-only,
 * from the HttpOnly draft, never from the URL). Nothing on that state names another community. With
 * the cookie absent or unreadable the plain form comes back with the "preencha novamente" notice.
 *
 * Phase 14 (D-1053, D-1055, D-1060, D-1061; UI-D-1066, UI-D-1067, UI-D-1073): on a tenant host whose by-host
 * fact `googleEnabled` is exactly true the plain form opens with ONE Google button ("Criar conta com Google",
 * its caption, one "ou" divider) above the form, and the "já tem conta" state gains a group under its
 * submit (divider, "Entrar com Google"). The fact is read from the parsed by-host answer on the server,
 * never from the URL; absent or false, on a generic host or a held-out host, none of it renders and the
 * page is the page of today. `?erro=google` shows one failure line above the button.
 */
/**
 * The canonical address of the shared link (D-22): `/cadastro` on the tenant's own domain — where
 * `/cadastro/{slug}` 308-redirects to — and `/cadastro/{slug}` on a generic host. The server action
 * computes the same base for its error redirects.
 */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const [{ slug }, hostTenant] = await Promise.all([params, getHostTenant()]);
  return { alternates: { canonical: signupPath(hostTenant, slug) } };
}

/** T-02-49: only these `?campos=` tokens map to a field message; anything else renders nothing. */
const FIELD_ERROR_KEYS = ['name', 'email', 'password'] as const;
type FieldErrorKey = (typeof FIELD_ERROR_KEYS)[number];

function isFieldErrorKey(value: string): value is FieldErrorKey {
  return (FIELD_ERROR_KEYS as readonly string[]).includes(value);
}

/** The "já tem conta" state's whitelisted `?campos=` tokens (UI-D-321, same T-02-49 rule). */
const EXISTING_FIELD_KEYS = [
  'password',
  'acceptRules',
  'acceptTerms',
  'rulesVersion',
  'termsVersion',
] as const;
type ExistingFieldKey = (typeof EXISTING_FIELD_KEYS)[number];

function isExistingFieldKey(value: string): value is ExistingFieldKey {
  return (EXISTING_FIELD_KEYS as readonly string[]).includes(value);
}

export default async function CadastroPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ erro?: string; campos?: string; estado?: string }>;
}) {
  const [
    { slug },
    { erro, campos, estado },
    hostTenant,
    brand,
    t,
    tu,
    tUpdating,
    tPreparing,
    tj,
    tg,
    tc,
  ] = await Promise.all([
    params,
    searchParams,
    getHostTenant(),
    getHostBrand(),
    getTranslations('signup'),
    getTranslations('unavailable'),
    getTranslations('updating'),
    getTranslations('preparing'),
    getTranslations('join'),
    getTranslations('google'),
    getTranslations('common'),
  ]);
  // UI-D-542: suspended and unreachable share the generic sentence (A-UI-8); updating and preparing have
  // their own, with their own glyph. The same card replaces the form for every held-out state.
  const heldCopy = {
    unavailable: { title: tu('title'), body: tu('body') },
    updating: { title: tUpdating('title'), body: tUpdating('body') },
    preparing: { title: tPreparing('title'), body: tPreparing('body') },
  };
  const heldCard = (held: Held) => (
    <UnavailableCard
      title={heldCopy[heldNamespace(held)].title}
      body={heldCopy[heldNamespace(held)].body}
      icon={heldIcon(held)}
    />
  );

  // Member sign-up is never offered on the platform domain (D-21) — defence in depth behind proxy.ts.
  if (hostTenant.mode === 'platform') redirect('/entrar');
  // D-22: on a tenant domain the host is the only authority for the slug.
  if (hostTenant.mode === 'tenant' && slug !== hostTenant.slug) notFound();
  if (!slugSchema.safeParse(slug).success) notFound();
  // D-32, UI-D-542: a held-out host (suspended, unreachable, updating, preparing) answers with the
  // branded card, not "não encontrada" (the API 404s or 503s anyway).
  const heldHost = heldOf(brand.tenant?.status);
  if (heldHost) return heldCard(heldHost);
  // Phase 14 (D-1055): the Google button shows on a tenant host only, and only when the by-host fact says
  // exactly true (absent, false or unreadable: nothing renders). The held-out host returned above.
  const googleOn = brand.mode === 'tenant' && brand.tenant?.googleEnabled === true;
  const orDivider = (
    <div className="flex w-full items-center gap-4">
      <span className="h-px flex-1 bg-border" />
      <span aria-hidden="true" className="text-sm text-text-tertiary">
        {tc('or')}
      </span>
      <span className="h-px flex-1 bg-border" />
    </div>
  );

  const res = await fetch(`${env.API_URL}/v1/public/tenants/${encodeURIComponent(slug)}`, {
    cache: 'no-store',
  });
  if (res.status === 503) {
    // 09.2-11: on a GENERIC host there is no host status to read; the slug record itself refuses a tenant
    // that is preparing, updating or unreachable (no details), and the member sees the same card.
    const envelope = apiErrorEnvelopeSchema.safeParse(await res.json().catch(() => null));
    const heldSlug = envelope.success ? heldOfCode(envelope.data.error.code) : null;
    if (heldSlug) return heldCard(heldSlug);
  }
  if (!res.ok) notFound();
  const parsed = publicTenantSchema.safeParse(await res.json());
  if (!parsed.success) notFound();
  const tenant = parsed.data;

  const consentLabels = {
    acceptRules: t('acceptRules', { tenant: tenant.displayName }),
    acceptTerms: t('acceptTerms'),
    viewRules: t('viewRules'),
    rulesSheetTitle: t('rulesSheetTitle', { tenant: tenant.displayName }),
    closeRules: t('closeRules'),
    termsLink: t('termsLink'),
    privacyLink: t('privacyLink'),
  };

  // 09.1-15 (UI-D-522, D-493, D-302): the allowlist / payment-gate refusal is a one-sentence notice, not a
  // red input error. It sits above the form (which stays, so the person can retry with another e-mail) and
  // its "Assinar" link is the public tenant record's, never the URL's.
  const notice =
    erro === 'nao-liberado' ? (
      <AccessNotice
        message={t('notAllowed')}
        subscribeLabel={t('accessSubscribe')}
        newTabLabel={t('accessNewTab')}
        checkoutUrl={tenant.accessCheckoutUrl ?? null}
      />
    ) : null;

  const existingState = estado === 'ja-tem-conta';
  const draft = existingState ? await readJoinDraft() : null;

  if (draft) {
    const invalid = new Set(
      erro === 'validacao' ? (campos ?? '').split(',').filter(isExistingFieldKey) : [],
    );
    let alert: string | null = null;
    if (erro === 'senha') {
      alert = t('existing.wrongPassword');
    } else if (erro === 'recusado') {
      alert = t('existing.refused');
    } else if (erro === 'validacao') {
      if (invalid.has('acceptRules') || invalid.has('acceptTerms')) alert = tj('errors.consents');
      else if (invalid.has('password')) alert = t('passwordMin');
      else alert = tj('errors.validation');
    } else if (erro === 'consentimento') {
      alert = tj('errors.staleConsent');
    } else if (erro === 'falha') {
      alert = tj('errors.generic');
    }

    const existingLinks = (
      <p className="text-center text-sm text-text-secondary">
        {/* D-303: recovery starts on THIS host, so its mail is this community's. */}
        <Link href="/esqueci-senha" className="font-bold text-brand">
          {t('existing.forgot')}
        </Link>
        {' · '}
        <Link href={signupPath(hostTenant, slug)} className="font-bold text-brand">
          {t('existing.otherEmail')}
        </Link>
      </p>
    );

    return (
      <>
        <h1 className="break-words text-center text-2xl font-bold tracking-[-0.02em] text-text">
          {t('existing.title', { tenant: tenant.displayName })}
        </h1>
        <p className="break-all text-center text-sm text-text">{draft.email}</p>

        {/* Quick 261018-owq: the right password on an e-mail the allowlist or the gate refuses. */}
        {notice}
        {alert ? (
          <p role="alert" className="text-center text-sm text-danger">
            {alert}
          </p>
        ) : null}

        <form action={joinFromSignup} className="flex flex-col gap-4">
          {hostTenant.mode === 'generic' ? <input type="hidden" name="slug" value={slug} /> : null}
          <input type="hidden" name="rulesVersion" value={tenant.rulesVersion} />
          <input type="hidden" name="termsVersion" value={tenant.termsVersion} />

          <PasswordField
            id="password"
            name="password"
            autoComplete="current-password"
            labels={{
              label: t('existing.password'),
              show: t('showPassword'),
              hide: t('hidePassword'),
              min: t('passwordMin'),
              weak: t('strength.weak'),
              ok: t('strength.ok'),
              strong: t('strength.strong'),
            }}
            error={invalid.has('password') ? t('passwordMin') : undefined}
          />

          {/* D-306: the same two controls as the sign-up, both unchecked, both required. */}
          <ConsentFields rulesText={tenant.rulesText} labels={consentLabels} />

          {/* D-311: a new membership starts a new visit, as for any new member. */}
          <RearmProfileNudge />
          <SubmitButton label={t('existing.submit')} pendingLabel={t('existing.pending')} />
        </form>

        {googleOn ? (
          // Phase 14 (D-1060, UI-D-1073): ONE state for everyone who reaches it. Below the submit: the
          // divider, the Google button (no caption: nothing is being created) and the two shipped links.
          // This whole group belongs to the 08.1 state that plan 09.2-27 retires, and goes with it.
          <div className="flex flex-col gap-4">
            {orDivider}
            <GoogleButton
              label={tg('login')}
              pendingLabel={tg('starting')}
              href={googleStartHref('cadastro')}
            />
            {existingLinks}
          </div>
        ) : (
          existingLinks
        )}
      </>
    );
  }

  const invalidFields = new Set(
    erro === 'validacao' ? (campos ?? '').split(',').filter(isFieldErrorKey) : [],
  );
  const fieldError = (field: FieldErrorKey): string | undefined => {
    if (!invalidFields.has(field)) return undefined;
    return field === 'password' ? t('passwordMin') : t(`fieldErrors.${field}`);
  };

  return (
    <>
      <h1 className="text-center text-2xl font-bold tracking-[-0.02em] text-text">{t('title')}</h1>
      <p className="break-words text-center text-sm text-text-secondary">{tenant.displayName}</p>

      {existingState ? (
        <p role="status" className="text-center text-sm text-text-secondary">
          {t('existing.expired')}
        </p>
      ) : null}
      {erro === 'validacao' ? (
        <p role="alert" className="text-center text-sm text-danger">
          {invalidFields.has('password') ? t('passwordMin') : t('invalid')}
        </p>
      ) : null}
      {/* Quick 261018-owq: the API refused the e-mail (EMAIL_NOT_ALLOWED). */}
      {notice}
      {erro === 'google' ? (
        // Phase 14 (D-1061, UI-D-1069): a failed round trip with Google returns here. ONE plain line that
        // names no cause, above the Google button; shown even when Google is off (a stale link must say
        // something), never in the held-out card (returned above). Any other `erro` token renders nothing.
        <p role="alert" className="text-center text-sm text-danger">
          {tg('failed')}
        </p>
      ) : null}
      {googleOn ? (
        // Phase 14 (UI-D-1066, UI-D-1067): above the form, not below, so no one expects the ticked
        // consents to travel with it (D-1056: they are asked once on "Participar"). The Google link is
        // first in focus order, then its caption, then one divider, then the shipped form.
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <GoogleButton
              label={tg('signup')}
              pendingLabel={tg('starting')}
              href={googleStartHref('cadastro')}
            />
            <p className="break-words text-center text-xs text-text-secondary">{tg('caption')}</p>
          </div>
          {orDivider}
        </div>
      ) : null}

      <form action={signup} className="flex flex-col gap-4">
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="rulesVersion" value={tenant.rulesVersion} />
        <input type="hidden" name="termsVersion" value={tenant.termsVersion} />

        <AuthInput
          id="name"
          name="name"
          type="text"
          autoComplete="name"
          required
          minLength={2}
          icon="user"
          placeholder={t('name')}
          aria-label={t('name')}
          error={fieldError('name')}
        />
        <AuthInput
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          icon="mail"
          placeholder={t('email')}
          aria-label={t('email')}
          error={fieldError('email')}
        />
        <PasswordField
          id="password"
          name="password"
          labels={{
            label: t('password'),
            show: t('showPassword'),
            hide: t('hidePassword'),
            min: t('passwordMin'),
            weak: t('strength.weak'),
            ok: t('strength.ok'),
            strong: t('strength.strong'),
          }}
        />

        {/* D-03 / AUTH-04: two separate controls, both unchecked, both required. */}
        <ConsentFields rulesText={tenant.rulesText} labels={consentLabels} />

        {/* A new member starts a new visit: SUBMITTING makes the "Complete seu perfil" popup due on
            Início (this page merely shown re-arms nothing). */}
        <RearmProfileNudge />
        <SubmitButton label={t('submit')} pendingLabel={t('pending')} />
      </form>

      <p className="text-center text-sm text-text-secondary">
        {t('haveAccount')}{' '}
        <Link href="/entrar" className="font-bold text-brand">
          {t('login')}
        </Link>
      </p>
    </>
  );
}
