import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api } from './api';

const response = (
  status: number,
  payload?: unknown,
): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  }) as Response;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.cookie = '__Host-cq_csrf=; Max-Age=0; Secure; Path=/';
});

describe('same-origin API client', () => {
  it('sends cookies and the readable CSRF cookie on unsafe requests', async () => {
    document.cookie = '__Host-cq_csrf=csrf-value; Secure; Path=/';
    const fetchMock = vi.fn().mockResolvedValue(response(202, { status: 'accepted' }));
    vi.stubGlobal('fetch', fetchMock);

    await api.requestPasswordReset({ email: 'joueur@example.test' });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/auth/forgot-password');
    expect(options.credentials).toBe('include');
    expect(new Headers(options.headers).get('X-CSRF-Token')).toBe('csrf-value');
  });

  it('refreshes once and retries an unauthorized protected request', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response(401, { code: 'UNAUTHENTICATED' }))
      .mockResolvedValueOnce(response(200, { user: {}, permissions: [], expiresAt: '' }))
      .mockResolvedValueOnce(response(200, {
        id: 'user-id',
        email: 'joueur@example.test',
        username: 'joueur',
        displayName: null,
        status: 'active',
        createdAt: '2026-01-01T00:00:00.000Z',
      }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.getMe()).resolves.toMatchObject({ username: 'joueur' });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/me',
      '/api/v1/auth/refresh',
      '/api/v1/me',
    ]);
  });

  it('does not refresh login failures and decodes the API error contract', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      response(401, {
        status: 401,
        code: 'UNAUTHENTICATED',
        message: 'Identifiants invalides.',
        requestId: 'request-id',
        details: [{ field: 'identifier', code: 'invalid' }],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      api.login({ identifier: 'joueur', password: 'mot-de-passe' }),
    ).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHENTICATED',
      message: 'Identifiants invalides.',
      requestId: 'request-id',
      details: [{ field: 'identifier', code: 'invalid' }],
    } satisfies Partial<ApiError>);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('uses an idempotency key and does not refresh registration failures', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      response(401, { code: 'REQUEST_FAILED', message: 'Request failed.' }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      api.register({
        email: 'joueur@example.test',
        username: 'joueur',
        password: 'mot-de-passe-valide',
      }),
    ).rejects.toBeInstanceOf(ApiError);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new Headers(options.headers).get('Idempotency-Key')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it('uses the documented Phase 1 paths, query parameters, and admin payloads', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) =>
      url.endsWith('/admin/challenges/challenge-id')
        ? response(204)
        : response(200, { items: [], nextCursor: null }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const themeInput = { name: 'Tableaux', slug: 'tableaux', description: 'Tri' };
    const challengeInput = {
      themeId: 'theme-id',
      slug: 'tri',
      title: 'Trier',
      statement: 'Énoncé',
      difficulty: 2,
      basePoints: 100,
      perfMax: 50,
      optimalCpuMs: 100,
      maxCpuMs: 1000,
      languages: ['javascript'],
      limits: { cpuTimeMs: 1000, memoryMb: 128, wallTimeMs: 2000, outputBytes: 65536 },
      visibleTests: [],
      hiddenTests: [],
    };

    await api.getMyPermissions();
    await api.getThemes();
    await api.getChallenges({ theme: 'tableaux', difficulty: 2, cursor: 'next', limit: 5 });
    await api.getChallenge('challenge-id');
    await api.getPlayerLeaderboard({ cursor: 'rank-2', limit: 10 });
    await api.getAdminThemes();
    await api.createTheme(themeInput);
    await api.updateTheme('theme-id', themeInput);
    await api.getAdminChallenges();
    await api.createChallenge(challengeInput);
    await api.updateChallenge('challenge-id', { title: 'Trier autrement' });
    await api.archiveChallenge('challenge-id');

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/me/permissions',
      '/api/v1/themes',
      '/api/v1/challenges?theme=tableaux&difficulty=2&cursor=next&limit=5',
      '/api/v1/challenges/challenge-id',
      '/api/v1/leaderboards/players?cursor=rank-2&limit=10',
      '/api/v1/admin/themes',
      '/api/v1/admin/themes',
      '/api/v1/admin/themes/theme-id',
      '/api/v1/admin/challenges',
      '/api/v1/admin/challenges',
      '/api/v1/admin/challenges/challenge-id',
      '/api/v1/admin/challenges/challenge-id',
    ]);
    expect(JSON.parse(String((fetchMock.mock.calls[6]?.[1] as RequestInit).body))).toEqual(themeInput);
    expect(JSON.parse(String((fetchMock.mock.calls[10]?.[1] as RequestInit).body))).toEqual({
      title: 'Trier autrement',
    });
    expect((fetchMock.mock.calls[11]?.[1] as RequestInit).method).toBe('DELETE');
  });
});
