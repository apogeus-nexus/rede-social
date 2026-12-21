'use client';

import type { GoogleOrigem } from '@rede-social/contracts/google';
import { buttonClasses } from '@rede-social/ui';
import { Loader2 } from 'lucide-react';
import { type MouseEvent, useEffect, useState } from 'react';
import { GoogleMark } from './GoogleMark';

/**
 * Phase 14 (D-1053, D-1054; UI-D-1053 to UI-D-1058): the ONE Google button, drawn on `/entrar`, on
 * `/cadastro` and in the "já tem conta" state of `/cadastro`, with a different label each time.
 *
 * It is a plain `a` that navigates to the start route, not a `button` and not the framework link component: nothing is
 * prefetched (the start route writes a cookie) and nothing is routed on the client. It carries no e-mail,
 * name, token or consent value, only the page of origin, and it opens in the same tab.
 *
 * Look: the outline button's geometry (52px, full width, rounded), recoloured with the fixed Google tokens
 * and never with the tenant's. The accessible name is the visible label.
 *
 * Starting state (UI-D-1058): the first click lets the navigation go, shows `pendingLabel` and a spinner in
 * the mark's own 24px box, sets `aria-busy` and `aria-disabled`, and ignores a second click so the round trip
 * is never started twice. A person who comes BACK from Google's screen gets this page from the browser's
 * back-forward cache exactly as left, so `pageshow` with `persisted` clears the state.
 */

/** The address that starts the sign-in; the page of origin is its only parameter. */
export function googleStartHref(origem: GoogleOrigem): string {
  return `/auth/google?origem=${origem}`;
}

const GOOGLE_LOOK =
  'bg-google-button border-google-button-stroke text-google-button-ink text-sm font-bold hover:bg-google-button-hover active:bg-google-button-pressed px-4 gap-2';

export function GoogleButton({
  label,
  pendingLabel,
  href,
  className,
}: {
  label: string;
  pendingLabel: string;
  href: string;
  className?: string;
}) {
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setStarting(false);
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (starting) {
      event.preventDefault();
      return;
    }
    setStarting(true);
  };

  return (
    <a
      href={href}
      rel="nofollow"
      onClick={onClick}
      aria-busy={starting || undefined}
      aria-disabled={starting || undefined}
      className={buttonClasses({
        variant: 'outline',
        size: 'lg',
        fullWidth: true,
        className: className ? `${GOOGLE_LOOK} ${className}` : GOOGLE_LOOK,
      })}
    >
      <span className="flex size-6 shrink-0 items-center justify-center">
        {starting ? (
          <Loader2 aria-hidden size={18} className="animate-spin text-google-button-ink" />
        ) : (
          <GoogleMark />
        )}
      </span>
      <span className="truncate whitespace-nowrap">{starting ? pendingLabel : label}</span>
    </a>
  );
}
