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

const mocks = vi.hoisted(() => ({
  logout: vi.fn(async () => {}),
  disablePush: vi.fn(async () => {}),
}));
vi.mock('@/app/(app)/actions', () => ({ logout: mocks.logout }));
vi.mock('@/lib/push', () => ({
  disablePush: mocks.disablePush,
  pushRegistrationWithin: async () => null,
}));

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

describe('ProfileMenu: Sair da conta (AJU-18, UI-D-1002, T-12.11-13)', () => {
  const logoutForm = () => document.querySelector<HTMLFormElement>('form[data-logout-form]');

  async function askToLeave() {
    renderMenu();
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull());
    return screen.getByRole('dialog', { name: 'Sair da conta?' });
  }

  afterEach(() => {
    vi.restoreAllMocks();
    mocks.logout.mockClear();
    mocks.disablePush.mockClear();
  });

  it('closes the sheet and asks first, without submitting anything', async () => {
    const submit = vi.spyOn(HTMLFormElement.prototype, 'requestSubmit');
    const dialog = await askToLeave();
    expect(dialog.textContent).toContain('Você vai precisar entrar de novo neste aparelho.');
    expect(submit).not.toHaveBeenCalled();
    expect(mocks.logout).not.toHaveBeenCalled();
  });

  it('keeps the logout form outside the sheet, so closing the sheet does not unmount it', () => {
    renderMenu();
    expect(logoutForm()).toBeTruthy();
    fireEvent.click(trigger());
    expect(screen.getByRole('dialog').contains(logoutForm())).toBe(false);
  });

  it('confirm calls requestSubmit on the logout form, which forgets this device first', async () => {
    const original = HTMLFormElement.prototype.requestSubmit;
    const submitted: HTMLFormElement[] = [];
    vi.spyOn(HTMLFormElement.prototype, 'requestSubmit').mockImplementation(function (
      this: HTMLFormElement,
    ) {
      submitted.push(this);
      original.call(this);
    });
    const dialog = await askToLeave();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sair da conta' }));

    expect(submitted[0]).toBe(logoutForm());
    await waitFor(() => expect(mocks.logout).toHaveBeenCalledTimes(1));
    expect(mocks.disablePush).toHaveBeenCalledTimes(1);
    expect(mocks.disablePush.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.logout.mock.invocationCallOrder[0] as number,
    );
  });

  it('cancel submits nothing', async () => {
    const submit = vi.spyOn(HTMLFormElement.prototype, 'requestSubmit');
    const dialog = await askToLeave();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(submit).not.toHaveBeenCalled();
    expect(mocks.logout).not.toHaveBeenCalled();
  });
});
