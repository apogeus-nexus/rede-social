// @vitest-environment happy-dom
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadMessages } from '@/i18n/messages';
import { profileMenuGroups } from '@/lib/profile-menu';

/** 12.11-05 (AJU-14, UI-D-999, UI-D-1000): the button, the sheet and its rows. */

// Closing the sheet cancels a running animation, which happy-dom reports as an unhandled
// rejection: every test passes and the run still exits 1.
MotionGlobalConfig.skipAnimations = true;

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
    // The first call is the confirm's and runs for real, so the form's own submit handler takes it.
    // The second is that handler's re-submit after the cleanup; it stops here, because happy-dom
    // cannot run a React form action on a submitter-less requestSubmit (a real browser does).
    const original = HTMLFormElement.prototype.requestSubmit;
    const calls: { logoutForm: boolean; forgotten: number }[] = [];
    vi.spyOn(HTMLFormElement.prototype, 'requestSubmit').mockImplementation(function (
      this: HTMLFormElement,
    ) {
      // By attribute: happy-dom wraps a form in a Proxy, so `this` is not the queried object.
      calls.push({
        logoutForm: this.hasAttribute('data-logout-form'),
        forgotten: mocks.disablePush.mock.calls.length,
      });
      if (calls.length === 1) original.call(this);
    });
    const dialog = await askToLeave();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sair da conta' }));

    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls).toEqual([
      { logoutForm: true, forgotten: 0 },
      { logoutForm: true, forgotten: 1 },
    ]);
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

describe('ProfileMenu: Vídeos (12.12-12, VID-19)', () => {
  it('draws the Vídeos row in Gestão for an administrator with the permission and the module', () => {
    render(
      <NextIntlClientProvider locale="pt-BR" messages={messages}>
        <ProfileMenu
          groups={profileMenuGroups({
            role: 'admin_tenant',
            permissions: ['videos.manage'],
            modules: [{ key: 'videos' }],
          })}
        />
      </NextIntlClientProvider>,
    );
    fireEvent.click(trigger());
    const link = within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('link', {
      name: /Vídeos/,
    });
    expect(link.getAttribute('href')).toBe('/videos/gerenciar');
    expect(link.textContent).toContain('Importar e organizar vídeos do YouTube');
  });
});
