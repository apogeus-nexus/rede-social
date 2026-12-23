import type { PhoneLayout, ShellNav } from '@rede-social/core/ui';
import type { getTranslations } from 'next-intl/server';
import type { requireBootstrap } from '@/lib/bootstrap';

type Translator = Awaited<ReturnType<typeof getTranslations>>;
type Bootstrap = Awaited<ReturnType<typeof requireBootstrap>>;

export interface PhoneShortcut {
  key: string;
  href: string;
  icon: string;
  label: string;
  narrowOnly: boolean;
}

// RED stub: the behavior lands in the next commit.
export function phoneShellNav(
  _bootstrap: Pick<Bootstrap, 'modules' | 'permissions'>,
  _words: { tApp: Translator; tRoot: Translator },
): ShellNav {
  return { tabs: [], topbar: [] };
}

export function phoneShortcuts(_nav: ShellNav, _layout: PhoneLayout | null): PhoneShortcut[] {
  return [];
}
