import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

const user = {
  id: 'user-id',
  email: 'joueur@example.test',
  username: 'joueur',
  displayName: null,
  status: 'active' as const,
  createdAt: '2026-01-01T00:00:00.000Z',
};

function jsonResponse(status: number, body?: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

function mockAnonymous() {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/me/permissions')) {
      return jsonResponse(200, { permissions: [] });
    }
    if (url.endsWith('/me')) {
      return jsonResponse(401, { code: 'UNAUTHENTICATED', message: 'Connexion requise.' });
    }
    if (url.endsWith('/auth/refresh')) {
      return jsonResponse(401, { code: 'UNAUTHENTICATED', message: 'Connexion requise.' });
    }
    if (url.endsWith('/auth/register')) {
      return jsonResponse(202, { status: 'accepted' });
    }
    if (url.endsWith('/auth/forgot-password')) {
      return jsonResponse(202, { status: 'accepted' });
    }
    if (url.endsWith('/auth/login')) {
      return jsonResponse(200, { user, permissions: [], expiresAt: user.createdAt });
    }
    if (url.endsWith('/me/sessions')) {
      return jsonResponse(200, { items: [] });
    }
    if (url.endsWith('/themes')) {
      return jsonResponse(200, { items: [] });
    }
    if (/\/challenges(?:\?.*)?$/.test(url)) {
      return jsonResponse(200, { items: [], nextCursor: null });
    }
    if (url.includes('/leaderboards/players')) {
      return jsonResponse(200, { items: [], nextCursor: null });
    }
    return jsonResponse(204);
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('account interface', () => {
  it('offers accessible registration fields and a neutral success message', async () => {
    vi.stubGlobal('fetch', mockAnonymous());
    render(<App />);

    await screen.findByRole('heading', { name: 'Ravi·e de vous revoir.' });
    fireEvent.click(screen.getByRole('button', { name: 'Inscription' }));

    expect(screen.getByLabelText('Pseudonyme')).toBeTruthy();
    expect(screen.getByLabelText('Adresse e-mail')).toBeTruthy();
    expect(screen.getByLabelText('Mot de passe (12 caractères minimum)')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Ouvrir la page d’action sécurisée' }).getAttribute('href'),
    ).toBe('/api/v1/auth/email-action');

    fireEvent.change(screen.getByLabelText('Pseudonyme'), { target: { value: 'nouveau' } });
    fireEvent.change(screen.getByLabelText('Adresse e-mail'), {
      target: { value: 'nouveau@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Mot de passe (12 caractères minimum)'), {
      target: { value: 'un-mot-de-passe-solide' },
    });
    fireEvent.submit(screen.getByRole('button', { name: 'Créer mon compte' }).closest('form')!);

    expect((await screen.findByText(/Si votre inscription peut être traitée/)).getAttribute('aria-live')).toBe('polite');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(localStorage.getItem('un-mot-de-passe-solide')).toBeNull();
  });

  it('switches to an authenticated profile after login', async () => {
    const fetchMock = mockAnonymous();
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);

    await screen.findByRole('heading', { name: 'Ravi·e de vous revoir.' });
    fireEvent.change(screen.getByLabelText('E-mail ou pseudonyme'), {
      target: { value: 'joueur' },
    });
    fireEvent.change(screen.getByLabelText('Mot de passe'), {
      target: { value: 'un-mot-de-passe-solide' },
    });
    fireEvent.submit(screen.getByRole('button', { name: 'Se connecter' }).closest('form')!);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Bonjour joueur' })).toBeTruthy();
    });
    expect(screen.getByText('joueur@example.test')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Exporter mes données' })).toBeTruthy();
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/auth/refresh'))).toBe(true);
  });

  it('rebuilds admin capability from the permissions endpoint after reload', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/me/permissions')) {
        return jsonResponse(200, { permissions: ['challenge:write'] });
      }
      if (url.endsWith('/me')) return jsonResponse(200, user);
      if (url.endsWith('/me/sessions')) return jsonResponse(200, { items: [] });
      if (url.endsWith('/themes') || url.endsWith('/admin/themes')) {
        return jsonResponse(200, { items: [] });
      }
      if (url.endsWith('/challenges') || url.endsWith('/admin/challenges')) {
        return jsonResponse(200, { items: [], nextCursor: null });
      }
      if (url.includes('/leaderboards/players')) {
        return jsonResponse(200, { items: [], nextCursor: null });
      }
      return jsonResponse(204);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);

    expect(await screen.findByRole('button', { name: 'Administration' })).toBeTruthy();
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/me/permissions'))).toBe(true);
  });

  it('shows a neutral password-reset confirmation', async () => {
    vi.stubGlobal('fetch', mockAnonymous());
    render(<App />);

    await screen.findByRole('heading', { name: 'Ravi·e de vous revoir.' });
    fireEvent.click(screen.getByRole('button', { name: 'Mot de passe oublié' }));
    fireEvent.change(screen.getByLabelText('Adresse e-mail'), {
      target: { value: 'inconnu@example.test' },
    });
    fireEvent.submit(screen.getByRole('button', { name: 'Envoyer le lien' }).closest('form')!);

    expect(await screen.findByText(/Si cette adresse peut être utilisée/)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does not expose API details when a registration request fails', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/me/permissions')) {
        return jsonResponse(200, { permissions: [] });
      }
      if (url.endsWith('/me') || url.endsWith('/auth/refresh')) {
        return jsonResponse(401, { code: 'UNAUTHENTICATED', message: 'Connexion requise.' });
      }
      if (url.endsWith('/themes')) return jsonResponse(200, { items: [] });
      if (/\/challenges(?:\?.*)?$/.test(url)) {
        return jsonResponse(200, { items: [], nextCursor: null });
      }
      if (url.includes('/leaderboards/players')) {
        return jsonResponse(200, { items: [], nextCursor: null });
      }
      return jsonResponse(409, {
        code: 'EMAIL_ALREADY_REGISTERED',
        message: 'This email address is already registered.',
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);

    await screen.findByRole('heading', { name: 'Ravi·e de vous revoir.' });
    fireEvent.click(screen.getByRole('button', { name: 'Inscription' }));
    fireEvent.change(screen.getByLabelText('Pseudonyme'), { target: { value: 'nouveau' } });
    fireEvent.change(screen.getByLabelText('Adresse e-mail'), {
      target: { value: 'nouveau@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Mot de passe (12 caractères minimum)'), {
      target: { value: 'un-mot-de-passe-solide' },
    });
    fireEvent.submit(screen.getByRole('button', { name: 'Créer mon compte' }).closest('form')!);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'La demande n’a pas pu être traitée. Réessayez plus tard.',
    );
    expect(document.body.textContent).not.toContain('already registered');
  });
});
