const API_BASE = '/api/v1';
const CSRF_COOKIE = '__Host-cq_csrf';
const authPathsWithoutRefresh = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
]);

export interface User {
  id: string;
  email: string;
  username: string;
  displayName: string | null;
  status: 'pending' | 'active' | 'suspended';
  createdAt: string;
  updatedAt?: string;
  deletionRequestedAt?: string | null;
  deletionScheduledAt?: string | null;
}

export interface Session {
  user: User;
  permissions: string[];
  expiresAt: string;
}

export interface SessionRecord {
  id: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  current: boolean;
}

export interface PersonalDataExport {
  schemaVersion: 1;
  exportedAt: string;
  user: User;
  roles: string[];
  sessions: SessionRecord[];
}

export interface Theme {
  id: string;
  name: string;
  slug: string;
  description: string;
  challengeCount: number;
}

export type AdminContentStatus = 'draft' | 'published' | 'archived';

export interface AdminTheme {
  id: string;
  name: string;
  slug: string;
  description: string;
  challengeCount?: number;
  status?: AdminContentStatus;
}

export interface ThemeInput {
  name: string;
  slug: string;
  description: string;
  status?: AdminContentStatus;
}

export interface ChallengeLimits {
  cpuTimeMs: number;
  memoryMb: number;
  wallTimeMs: number;
  outputBytes: number;
}

export interface ChallengeSummary {
  id: string;
  slug: string;
  title: string;
  difficulty: number;
  basePoints: number;
  theme: Pick<Theme, 'id' | 'name' | 'slug'>;
}

export interface Challenge extends ChallengeSummary {
  statement: string;
  languages: string[];
  limits: ChallengeLimits;
}

export interface ChallengePage {
  items: ChallengeSummary[];
  nextCursor: string | null;
}

export interface SubmissionResult {
  id: string;
  status: string;
  testsPassed: number;
  totalTests: number;
  score: number;
  cpuTimeMs: number;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  score: number;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface ChallengeInput {
  themeId: string;
  slug: string;
  title: string;
  statement: string;
  difficulty: number;
  basePoints: number;
  perfMax: number;
  optimalCpuMs: number;
  maxCpuMs: number;
  languages: string[];
  limits: ChallengeLimits;
  visibleTests: unknown[];
  hiddenTests: unknown[];
  status?: AdminContentStatus;
}

export type ChallengePatchInput = Partial<ChallengeInput>;

export interface AdminChallenge {
  id: string;
  slug: string;
  title: string;
  statement?: string;
  difficulty: number;
  basePoints: number;
  theme?: Pick<Theme, 'id' | 'name' | 'slug'>;
  themeId?: string;
  languages?: string[];
  limits?: ChallengeLimits;
  perfMax?: number;
  optimalCpuMs?: number;
  maxCpuMs?: number;
  visibleTests?: unknown[];
  status?: AdminContentStatus;
}

export interface ApiErrorDetails {
  field: string;
  code: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  readonly details?: ApiErrorDetails[];

  constructor(
    message: string,
    status: number,
    code: string,
    requestId?: string,
    details?: ApiErrorDetails[],
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.details = details;
  }
}

function csrfToken(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const cookie = document.cookie
    .split('; ')
    .find((entry) => entry.startsWith(`${CSRF_COOKIE}=`));
  if (!cookie) return undefined;
  try {
    return decodeURIComponent(cookie.slice(CSRF_COOKIE.length + 1));
  } catch {
    return cookie.slice(CSRF_COOKIE.length + 1);
  }
}

function isUnsafe(method: string): boolean {
  return !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase());
}

async function decodeError(response: Response): Promise<ApiError> {
  let payload: Partial<{
    code: string;
    message: string;
    requestId: string;
    details: ApiErrorDetails[];
  }> = {};
  try {
    payload = await response.json();
  } catch {
    // Keep a useful HTTP error even when a proxy returns a non-JSON body.
  }
  return new ApiError(
    typeof payload.message === 'string'
      ? payload.message
      : 'La requête n’a pas abouti.',
    response.status,
    typeof payload.code === 'string' ? payload.code : 'REQUEST_FAILED',
    payload.requestId,
    Array.isArray(payload.details) ? payload.details : undefined,
  );
}

async function send(
  path: string,
  init: RequestInit,
): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const token = isUnsafe(method) ? csrfToken() : undefined;
  if (token) headers.set('X-CSRF-Token', token);

  return fetch(`${API_BASE}${path}`, {
    ...init,
    method,
    headers,
    credentials: 'include',
  });
}

let refreshInProgress: Promise<boolean> | undefined;

async function refreshSession(): Promise<boolean> {
  if (!refreshInProgress) {
    refreshInProgress = send('/auth/refresh', { method: 'POST' })
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => {
        refreshInProgress = undefined;
      });
  }
  return refreshInProgress;
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  alreadyRefreshed = false,
): Promise<T> {
  const response = await send(path, init);
  if (
    response.status === 401 &&
    !alreadyRefreshed &&
    !authPathsWithoutRefresh.has(path)
  ) {
    if (await refreshSession()) return request<T>(path, init, true);
  }
  if (!response.ok) throw await decodeError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function jsonBody(value: unknown): string {
  return JSON.stringify(value);
}

export const api = {
  register(input: { email: string; username: string; password: string }) {
    return request<{ status: 'accepted' }>('/auth/register', {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: jsonBody(input),
    });
  },
  login(input: { identifier: string; password: string }) {
    return request<Session>('/auth/login', {
      method: 'POST',
      body: jsonBody(input),
    });
  },
  requestPasswordReset(input: { email: string }) {
    return request<{ status: 'accepted' }>('/auth/forgot-password', {
      method: 'POST',
      body: jsonBody(input),
    });
  },
  getMe() {
    return request<User>('/me');
  },
  getMyPermissions() {
    return request<{ permissions: string[] }>('/me/permissions');
  },
  getThemes() {
    return request<{ items: Theme[] }>('/themes');
  },
  getChallenges(input: {
    theme?: string;
    difficulty?: number;
    cursor?: string;
    limit?: number;
  } = {}) {
    const query = new URLSearchParams();
    if (input.theme) query.set('theme', input.theme);
    if (input.difficulty !== undefined) query.set('difficulty', String(input.difficulty));
    if (input.cursor) query.set('cursor', input.cursor);
    if (input.limit !== undefined) query.set('limit', String(input.limit));
    const queryString = query.toString();
    const suffix = queryString ? `?${queryString}` : '';
    return request<ChallengePage>(`/challenges${suffix}`);
  },
  getChallenge(id: string) {
    return request<Challenge>(`/challenges/${encodeURIComponent(id)}`);
  },
  submitChallenge(id: string, input: { language: string; source: string }) {
    return request<SubmissionResult>(
      `/challenges/${encodeURIComponent(id)}/submissions`,
      {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: jsonBody(input),
      },
    );
  },
  getPlayerLeaderboard(input: { cursor?: string; limit?: number } = {}) {
    const query = new URLSearchParams();
    if (input.cursor) query.set('cursor', input.cursor);
    if (input.limit !== undefined) query.set('limit', String(input.limit));
    const queryString = query.toString();
    const suffix = queryString ? `?${queryString}` : '';
    return request<Page<LeaderboardEntry>>(`/leaderboards/players${suffix}`);
  },
  getAdminThemes() {
    return request<{ items: AdminTheme[] }>('/admin/themes');
  },
  createTheme(input: ThemeInput) {
    return request<AdminTheme>('/admin/themes', {
      method: 'POST',
      body: jsonBody(input),
    });
  },
  updateTheme(id: string, input: ThemeInput) {
    return request<AdminTheme>(`/admin/themes/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: jsonBody(input),
    });
  },
  getAdminChallenges() {
    return request<{ items: AdminChallenge[] }>('/admin/challenges');
  },
  createChallenge(input: ChallengeInput) {
    return request<AdminChallenge>('/admin/challenges', {
      method: 'POST',
      body: jsonBody(input),
    });
  },
  updateChallenge(id: string, input: ChallengePatchInput) {
    return request<AdminChallenge>(`/admin/challenges/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: jsonBody(input),
    });
  },
  archiveChallenge(id: string) {
    return request<void>(`/admin/challenges/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },
  updateMe(input: { username: string }) {
    return request<User>('/me', {
      method: 'PATCH',
      body: jsonBody(input),
    });
  },
  logout(everywhere = false) {
    return request<void>('/auth/logout', {
      method: 'POST',
      body: jsonBody({ everywhere }),
    });
  },
  getSessions() {
    return request<{ items: SessionRecord[] }>('/me/sessions');
  },
  revokeSession(sessionId: string) {
    return request<void>(`/me/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    });
  },
  exportMyData() {
    return request<PersonalDataExport>('/me/export');
  },
  requestAccountDeletion(password: string) {
    return request<{ deletionScheduledAt: string }>('/me', {
      method: 'DELETE',
      body: jsonBody({ password }),
    });
  },
};
