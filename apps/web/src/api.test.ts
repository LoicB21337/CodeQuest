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
});
