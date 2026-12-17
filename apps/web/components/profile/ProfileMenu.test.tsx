// @vitest-environment happy-dom
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadMessages } from '@/i18n/messages';
import { profileMenuGroups } from '@/lib/profile-menu';

/** 12.11-05 (AJU-14, UI-D-999, UI-D-1000): the button, the sheet and its rows. */

vi.mock('next/link', async () => {
  const { createElement } = await import('react');
  return {
    default: ({ href, children, ...rest }: { href: string; children: ReactNode }) =>
      createElement('a', { href, ...rest }, children),
  };
});
vi.mock('@/components/media/MediaImage', () => ({ MediaImage: () => null }));

const { ProfileMenu } = await import('./ProfileMenu');

const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));

afterEach(cleanup);

function renderMenu(role = 'member') {
  return render(
    <NextIntlClientProvider locale="pt-BR" messages={messages}>
      <ProfileMenu groups={profileMenuGroups({ role, permissions: [], modules: [] })} />
    </NextIntlClientProvider>,
  );
}

const trigger = () => screen.getByRole('button', { name: 'Abrir menu do perfil' });

describe('ProfileMenu', () => {
  it('is one button that announces a dialog, closed at first', () => {
    renderMenu();
    expect(trigger().getAttribute('aria-haspopup')).toBe('dialog');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens the sheet titled Menu with its headed groups and rows', () => {
    renderMenu();
    fireEvent.click(trigger());
    const dialog = screen.getByRole('dialog', { name: 'Menu' });
    expect(within(dialog).getByRole('heading', { name: 'Minha conta' })).toBeTruthy();
    expect(within(dialog).getByRole('heading', { name: 'Aplicativo' })).toBeTruthy();
    const insights = within(dialog).getByRole('link', { name: /Ver insights/ });
    expect(insights.getAttribute('href')).toBe('/perfil/insights');
    expect(insights.textContent).toContain('Seus indicadores e a sua atividade na rede');
  });

  it('choosing a row closes the sheet', async () => {
    renderMenu();
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole('link', { name: /Ver insights/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
