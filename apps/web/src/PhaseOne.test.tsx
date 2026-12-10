import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PhaseOne } from './PhaseOne';

const theme = {
  id: 'theme-id',
  name: 'Tableaux',
  slug: 'tableaux',
  description: 'Tri et tableaux',
  challengeCount: 1,
};
const summary = {
  id: 'challenge-id',
  slug: 'tri-simple',
  title: 'Trier des nombres',
  difficulty: 1,
  basePoints: 100,
  theme: { id: theme.id, name: theme.name, slug: theme.slug },
};
const challenge = {
  ...summary,
  statement: 'Retournez le tableau dans l’ordre croissant.',
  languages: ['javascript'],
  limits: { cpuTimeMs: 1000, memoryMb: 128, wallTimeMs: 2000, outputBytes: 65536 },
};
const evaluated = {
  id: 'submission-id',
  status: 'passed',
  testsPassed: 3,
  totalTests: 3,
  score: 125,
  cpuTimeMs: 6,
  createdAt: '2026-01-01T00:00:00.000Z',
};

function jsonResponse(status: number, body?: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

function publicResponse(url: string) {
  if (url.endsWith('/themes')) return jsonResponse(200, { items: [theme] });
  if (url.endsWith('/challenges') || url.includes('/challenges?')) {
    return jsonResponse(200, { items: [summary], nextCursor: null });
  }
  if (url.endsWith('/challenges/challenge-id')) return jsonResponse(200, challenge);
  if (url.includes('/leaderboards/players')) return jsonResponse(200, { items: [], nextCursor: null });
  if (url.endsWith('/admin/themes')) return jsonResponse(200, { items: [theme] });
  if (url.endsWith('/admin/challenges')) return jsonResponse(200, { items: [] });
  return jsonResponse(404, { code: 'NOT_FOUND' });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Phase 1 learner journey', () => {
  it('opens a public challenge and displays the actual evaluation response', async () => {
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async input => {
      const url = String(input);
      if (url.endsWith('/challenges/challenge-id/submissions')) return jsonResponse(201, evaluated);
      if (url.includes('/leaderboards/players')) {
        return jsonResponse(200, {
          items: [{ rank: 1, userId: 'player-id', username: 'joueuse', score: 125 }],
          nextCursor: null,
        });
      }
      return publicResponse(url);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<PhaseOne isAuthenticated permissions={[]} permissionsLoaded />);

    fireEvent.click(await screen.findByRole('button', { name: 'Tableaux (1)' }));
    await screen.findByRole('button', { name: 'Ouvrir le défi' });
    expect(fetchMock.mock.calls.some(([input]) =>
      String(input) === '/api/v1/challenges?theme=tableaux',
    )).toBe(true);
    fireEvent.click(await screen.findByRole('button', { name: 'Ouvrir le défi' }));
    expect(await screen.findByText('Retournez le tableau dans l’ordre croissant.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Votre solution'), {
      target: { value: 'const sort = values => values.sort((a, b) => a - b);' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer la solution' }));

    expect(await screen.findByText('Score obtenu : 125')).toBeTruthy();
    expect((screen.getByLabelText('Votre solution') as HTMLTextAreaElement).value).toBe('');
    const submission = fetchMock.mock.calls.find(([input]) =>
      String(input).endsWith('/challenges/challenge-id/submissions'),
    );
    expect(submission).toBeTruthy();
    const options = submission?.[1] as RequestInit;
    expect(JSON.parse(String(options.body))).toEqual({
      language: 'javascript',
      source: 'const sort = values => values.sort((a, b) => a - b);',
    });
    expect(new Headers(options.headers).get('Idempotency-Key')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Classement' }));
    expect(await screen.findByText('joueuse')).toBeTruthy();
    expect(screen.getByText('Classement individuel')).toBeTruthy();
  });

  it('shows loading and a useful catalogue error instead of empty content', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/themes')) return jsonResponse(500, { message: 'private server detail' });
      if (url.endsWith('/challenges')) return jsonResponse(200, { items: [], nextCursor: null });
      return publicResponse(url);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<PhaseOne isAuthenticated={false} permissions={[]} permissionsLoaded />);

    expect(screen.getByText('Chargement des thèmes et des défis…')).toBeTruthy();
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Le catalogue est momentanément indisponible.',
    );
    expect(document.body.textContent).not.toContain('private server detail');
  });

  it('only exposes admin views with challenge:write and can create a theme', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/v1/admin/themes' && init?.method === 'POST') {
        return jsonResponse(201, theme);
      }
      if (url === '/api/v1/admin/themes') {
        return jsonResponse(200, { items: [theme] });
      }
      if (url === '/api/v1/admin/challenges') return jsonResponse(200, { items: [] });
      return publicResponse(url);
    });
    vi.stubGlobal('fetch', fetchMock);
    const unprivileged = render(<PhaseOne isAuthenticated permissions={[]} permissionsLoaded />);
    await screen.findByRole('button', { name: 'Tableaux (1)' });
    expect(screen.queryByRole('button', { name: 'Administration' })).toBeNull();
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/admin/'))).toBe(false);
    unprivileged.unmount();

    render(<PhaseOne isAuthenticated permissions={['challenge:write']} permissionsLoaded />);
    fireEvent.click(await screen.findByRole('button', { name: 'Administration' }));
    await screen.findByRole('heading', { name: 'Thématiques' });
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Chaînes' } });
    const themePanel = screen.getByRole('heading', { name: 'Thématiques' }).closest('section');
    fireEvent.change(within(themePanel!).getByLabelText('Identifiant URL'), {
      target: { value: 'chaines' },
    });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Manipuler des chaînes.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Créer une thématique' }));
    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([input], index) =>
        String(input) === '/api/v1/admin/themes' &&
        (fetchMock.mock.calls[index]?.[1] as RequestInit | undefined)?.method === 'POST',
      )).toBe(true);
    });
  });

  it('updates challenge metadata without sending hidden tests when they are not replaced', async () => {
    const adminChallenge = {
      ...summary,
      statement: 'Énoncé administrateur',
      themeId: theme.id,
      languages: ['javascript'],
      limits: challenge.limits,
      perfMax: 10,
      optimalCpuMs: 100,
      maxCpuMs: 1000,
      visibleTests: [{ input: [1], expected: [1] }],
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/v1/admin/themes') return jsonResponse(200, { items: [theme] });
      if (url === '/api/v1/admin/challenges') return jsonResponse(200, { items: [adminChallenge] });
      if (url.endsWith('/admin/challenges/challenge-id') && init?.method === 'PATCH') {
        return jsonResponse(200, adminChallenge);
      }
      return publicResponse(url);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<PhaseOne isAuthenticated permissions={['challenge:write']} permissionsLoaded />);

    fireEvent.click(await screen.findByRole('button', { name: 'Administration' }));
    await screen.findByRole('heading', { name: 'Défis' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Modifier' })[1]!);
    expect((screen.getByLabelText('Tests cachés (tableau JSON)') as HTMLTextAreaElement).value).toBe('');
    fireEvent.change(screen.getByLabelText('Titre'), { target: { value: 'Tri amélioré' } });
    fireEvent.change(screen.getByLabelText('Tests visibles (tableau JSON)'), {
      target: { value: '[{"input":[2],"expected":[2]}]' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le défi' }));
    await screen.findByText('Le défi a été enregistré.');

    const patch = fetchMock.mock.calls.find(([input], index) =>
      String(input).endsWith('/admin/challenges/challenge-id') &&
      (fetchMock.mock.calls[index]?.[1] as RequestInit | undefined)?.method === 'PATCH',
    );
    expect(patch).toBeTruthy();
    const patchBody = JSON.parse(String((patch?.[1] as RequestInit).body));
    expect(patchBody.title).toBe('Tri amélioré');
    expect(patchBody.visibleTests).toEqual([{ input: [2], expected: [2] }]);
    expect(Object.prototype.hasOwnProperty.call(patchBody, 'hiddenTests')).toBe(false);
  });

  it('publishes themes and challenges from their admin list controls', async () => {
    let themeStatus = 'draft';
    let challengeStatus = 'draft';
    const adminChallenge = {
      ...summary,
      statement: 'Énoncé administrateur',
      themeId: theme.id,
      languages: ['javascript'],
      limits: challenge.limits,
      status: challengeStatus,
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/v1/admin/themes' && init?.method === 'GET') {
        return jsonResponse(200, { items: [{ ...theme, status: themeStatus }] });
      }
      if (url.endsWith('/admin/themes/theme-id') && init?.method === 'PATCH') {
        themeStatus = JSON.parse(String(init.body)).status;
        return jsonResponse(200, { ...theme, status: themeStatus });
      }
      if (url === '/api/v1/admin/challenges' && init?.method === 'GET') {
        return jsonResponse(200, { items: [{ ...adminChallenge, status: challengeStatus }] });
      }
      if (url.endsWith('/admin/challenges/challenge-id') && init?.method === 'PATCH') {
        challengeStatus = JSON.parse(String(init.body)).status;
        return jsonResponse(200, { ...adminChallenge, status: challengeStatus });
      }
      return publicResponse(url);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<PhaseOne isAuthenticated permissions={['challenge:write']} permissionsLoaded />);

    fireEvent.click(await screen.findByRole('button', { name: 'Administration' }));
    fireEvent.change(await screen.findByRole('combobox', { name: 'État de la thématique Tableaux' }), {
      target: { value: 'published' },
    });
    expect(await screen.findByText('L’état de la thématique a été mis à jour.')).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox', { name: 'État du défi Trier des nombres' }), {
      target: { value: 'published' },
    });
    expect(await screen.findByText('L’état du défi a été mis à jour.')).toBeTruthy();

    const patches = fetchMock.mock.calls.filter(([input], index) =>
      (String(input).endsWith('/admin/themes/theme-id') ||
        String(input).endsWith('/admin/challenges/challenge-id')) &&
      (fetchMock.mock.calls[index]?.[1] as RequestInit | undefined)?.method === 'PATCH',
    );
    expect(patches).toHaveLength(2);
    for (const [, options] of patches) {
      expect(JSON.parse(String((options as RequestInit).body)).status).toBe('published');
    }
  });

  it('requires at least one hidden test when creating a challenge', async () => {
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async input => {
      const url = String(input);
      if (url === '/api/v1/admin/themes') return jsonResponse(200, { items: [theme] });
      if (url === '/api/v1/admin/challenges') return jsonResponse(200, { items: [] });
      return publicResponse(url);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<PhaseOne isAuthenticated permissions={['challenge:write']} permissionsLoaded />);

    fireEvent.click(await screen.findByRole('button', { name: 'Administration' }));
    await screen.findByRole('heading', { name: 'Défis' });
    fireEvent.change(screen.getByLabelText('Thématique'), { target: { value: theme.id } });
    fireEvent.change(screen.getByLabelText('Titre'), { target: { value: 'Défi nouveau' } });
    const challengePanel = screen.getByRole('heading', { name: 'Défis' }).closest('section');
    fireEvent.change(within(challengePanel!).getByLabelText('Identifiant URL'), {
      target: { value: 'defi-nouveau' },
    });
    fireEvent.change(screen.getByLabelText('Énoncé'), { target: { value: 'Trier un tableau.' } });
    fireEvent.change(screen.getByLabelText('Tests cachés (tableau JSON)'), { target: { value: '[]' } });
    fireEvent.click(screen.getByRole('button', { name: 'Créer un défi' }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Ajoutez au moins un test caché avant de créer le défi.',
    );
    expect(fetchMock.mock.calls.some(([input], index) =>
      String(input) === '/api/v1/admin/challenges' &&
      (fetchMock.mock.calls[index]?.[1] as RequestInit | undefined)?.method === 'POST',
    )).toBe(false);
  });

  it('reports runner unavailability without inventing a score', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/challenges/challenge-id/submissions')) {
        return jsonResponse(503, { code: 'RUNNER_UNAVAILABLE', message: 'runner internal host' });
      }
      return publicResponse(url);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<PhaseOne isAuthenticated permissions={[]} permissionsLoaded />);

    fireEvent.click(await screen.findByRole('button', { name: 'Ouvrir le défi' }));
    await screen.findByText('Retournez le tableau dans l’ordre croissant.');
    fireEvent.change(screen.getByLabelText('Votre solution'), { target: { value: 'return [];' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer la solution' }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Le service d’évaluation est indisponible. Votre solution n’a pas été évaluée.',
    );
    expect(screen.queryByText(/Score obtenu/)).toBeNull();
    expect(document.body.textContent).not.toContain('runner internal host');
  });
});
