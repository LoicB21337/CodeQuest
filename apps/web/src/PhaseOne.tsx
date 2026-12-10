import { useEffect, useState, type FormEvent } from 'react';
import {
  api,
  ApiError,
  type AdminChallenge,
  type AdminContentStatus,
  type AdminTheme,
  type Challenge,
  type ChallengeInput,
  type ChallengePatchInput,
  type ChallengeLimits,
  type LeaderboardEntry,
  type Theme,
  type ThemeInput,
} from './api';
import { Panel } from './components';

type View = 'catalog' | 'leaderboard' | 'admin';
type ChallengeInputFields = Omit<ChallengeInput, 'themeId' | 'languages' | 'limits' | 'visibleTests' | 'hiddenTests'>;

const emptyTheme: ThemeInput = { name: '', slug: '', description: '', status: 'draft' };
const emptyChallenge: ChallengeInputFields = {
  slug: '',
  title: '',
  statement: '',
  difficulty: 1,
  basePoints: 100,
  perfMax: 0,
  optimalCpuMs: 100,
  maxCpuMs: 1000,
  status: 'draft',
};
const emptyLimits: ChallengeLimits = {
  cpuTimeMs: 1000,
  memoryMb: 128,
  wallTimeMs: 2000,
  outputBytes: 65536,
};

function messageFor(error: unknown): string {
  if (error instanceof ApiError && error.status === 503) {
    return 'Le service d’évaluation est indisponible. Votre solution n’a pas été évaluée.';
  }
  return 'Impossible de charger ces informations. Réessayez plus tard.';
}

export function PhaseOne({
  isAuthenticated,
  permissions,
  permissionsLoaded,
}: {
  isAuthenticated: boolean;
  permissions: string[];
  permissionsLoaded: boolean;
}) {
  const [view, setView] = useState<View>('catalog');
  const [themes, setThemes] = useState<Theme[]>([]);
  const [challengeSummaries, setChallengeSummaries] = useState<
    { id: string; slug: string; title: string; difficulty: number; basePoints: number; theme: Challenge['theme'] }[]
  >([]);
  const [challengeCursor, setChallengeCursor] = useState<string | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [themeFilter, setThemeFilter] = useState('');
  const [selectedChallenge, setSelectedChallenge] = useState<Challenge | null>(null);
  const [challengeLoading, setChallengeLoading] = useState(false);
  const [challengeError, setChallengeError] = useState('');
  const [source, setSource] = useState('');
  const [language, setLanguage] = useState('');
  const [submissionLoading, setSubmissionLoading] = useState(false);
  const [submissionError, setSubmissionError] = useState('');
  const [submissionResult, setSubmissionResult] = useState<Awaited<ReturnType<typeof api.submitChallenge>> | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [leaderboardCursor, setLeaderboardCursor] = useState<string | null>(null);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState('');
  const [adminThemes, setAdminThemes] = useState<AdminTheme[]>([]);
  const [adminChallenges, setAdminChallenges] = useState<AdminChallenge[]>([]);
  const [adminError, setAdminError] = useState('');
  const [adminMessage, setAdminMessage] = useState('');
  const [themeForm, setThemeForm] = useState<ThemeInput>(emptyTheme);
  const [editingThemeId, setEditingThemeId] = useState('');
  const [challengeForm, setChallengeForm] = useState<ChallengeInputFields>(emptyChallenge);
  const [challengeLanguages, setChallengeLanguages] = useState('javascript');
  const [challengeLimits, setChallengeLimits] = useState<ChallengeLimits>(emptyLimits);
  const [visibleTestsJson, setVisibleTestsJson] = useState('[]');
  const [hiddenTestsJson, setHiddenTestsJson] = useState('');
  const [editingChallengeId, setEditingChallengeId] = useState('');
  const [challengeThemeId, setChallengeThemeId] = useState('');
  const canWrite = isAuthenticated && permissionsLoaded && permissions.includes('challenge:write');

  function cancelChallengeEdit() {
    setEditingChallengeId('');
    setChallengeThemeId('');
    setChallengeForm(emptyChallenge);
    setChallengeLanguages('javascript');
    setChallengeLimits(emptyLimits);
    setVisibleTestsJson('[]');
    setHiddenTestsJson('');
  }

  useEffect(() => {
    let active = true;
    setCatalogLoading(true);
    Promise.all([api.getThemes(), api.getChallenges()])
      .then(([themeResponse, challengeResponse]) => {
        if (!active) return;
        setThemes(themeResponse.items);
        setChallengeSummaries(challengeResponse.items);
        setChallengeCursor(challengeResponse.nextCursor);
        setCatalogError('');
      })
      .catch(() => {
        if (active) setCatalogError('Le catalogue est momentanément indisponible.');
      })
      .finally(() => {
        if (active) setCatalogLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLeaderboardLoading(true);
    api.getPlayerLeaderboard({ limit: 20 }).then(({ items, nextCursor }) => {
      if (!active) return;
      setLeaderboard(items);
      setLeaderboardCursor(nextCursor);
      setLeaderboardError('');
    }).catch(() => {
      if (active) setLeaderboardError('Le classement est momentanément indisponible.');
    }).finally(() => {
      if (active) setLeaderboardLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (view !== 'admin' || !canWrite) return;
    let active = true;
    setAdminError('');
    Promise.all([api.getAdminThemes(), api.getAdminChallenges()]).then(
      ([themeResponse, challengeResponse]) => {
        if (!active) return;
        setAdminThemes(themeResponse.items);
        setAdminChallenges(challengeResponse.items);
      },
      () => {
        if (active) setAdminError('Les outils d’administration sont momentanément indisponibles.');
      },
    );
    return () => {
      active = false;
    };
  }, [view, canWrite]);

  useEffect(() => {
    if (view === 'admin' && !canWrite) setView('catalog');
  }, [view, canWrite]);

  async function filterChallenges(slug: string) {
    setThemeFilter(slug);
    setCatalogLoading(true);
    setCatalogError('');
    try {
      const { items, nextCursor } = await api.getChallenges({ theme: slug || undefined });
      setChallengeSummaries(items);
      setChallengeCursor(nextCursor);
    } catch {
      setCatalogError('Les défis de cette thématique sont momentanément indisponibles.');
    } finally {
      setCatalogLoading(false);
    }
  }

  async function loadMoreChallenges() {
    if (!challengeCursor) return;
    setCatalogLoading(true);
    try {
      const { items, nextCursor } = await api.getChallenges({
        theme: themeFilter || undefined,
        cursor: challengeCursor,
      });
      setChallengeSummaries((current) => [...current, ...items]);
      setChallengeCursor(nextCursor);
    } catch {
      setCatalogError('D’autres défis n’ont pas pu être chargés.');
    } finally {
      setCatalogLoading(false);
    }
  }

  async function loadMoreLeaderboard() {
    if (!leaderboardCursor) return;
    setLeaderboardLoading(true);
    try {
      const { items, nextCursor } = await api.getPlayerLeaderboard({
        cursor: leaderboardCursor,
        limit: 20,
      });
      setLeaderboard((current) => [...current, ...items]);
      setLeaderboardCursor(nextCursor);
    } catch {
      setLeaderboardError('La suite du classement n’a pas pu être chargée.');
    } finally {
      setLeaderboardLoading(false);
    }
  }

  async function openChallenge(id: string) {
    setSelectedChallenge(null);
    setChallengeError('');
    setChallengeLoading(true);
    setSubmissionResult(null);
    setSubmissionError('');
    setSource('');
    try {
      const challenge = await api.getChallenge(id);
      setSelectedChallenge(challenge);
      setLanguage(challenge.languages[0] ?? '');
    } catch {
      setChallengeError('Ce défi ne peut pas être ouvert pour le moment.');
    } finally {
      setChallengeLoading(false);
    }
  }

  async function submitSolution(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedChallenge) return;
    setSource('');
    setSubmissionResult(null);
    setSubmissionError('');
    setSubmissionLoading(true);
    try {
      setSubmissionResult(await api.submitChallenge(selectedChallenge.id, {
        language,
        source,
      }));
    } catch (error) {
      setSubmissionError(messageFor(error));
    } finally {
      setSubmissionLoading(false);
    }
  }

  async function loadAdminLists() {
    try {
      const [themeResponse, challengeResponse] = await Promise.all([
        api.getAdminThemes(),
        api.getAdminChallenges(),
      ]);
      setAdminThemes(themeResponse.items);
      setAdminChallenges(challengeResponse.items);
      setAdminError('');
    } catch {
      setAdminError('Les modifications n’ont pas pu être actualisées.');
    }
  }

  async function saveTheme(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAdminError('');
    setAdminMessage('');
    try {
      if (editingThemeId) await api.updateTheme(editingThemeId, themeForm);
      else await api.createTheme(themeForm);
      setThemeForm(emptyTheme);
      setEditingThemeId('');
      setAdminMessage('La thématique a été enregistrée.');
      await loadAdminLists();
    } catch {
      setAdminError('La thématique n’a pas pu être enregistrée.');
    }
  }

  async function saveChallenge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAdminError('');
    setAdminMessage('');
    let visibleTests: unknown[];
    let hiddenTests: unknown[] | undefined;
    try {
      const parsedVisibleTests: unknown = JSON.parse(visibleTestsJson);
      if (!Array.isArray(parsedVisibleTests)) throw new Error('Visible tests must be an array');
      visibleTests = parsedVisibleTests;
      if (hiddenTestsJson.trim()) {
        const parsedHiddenTests: unknown = JSON.parse(hiddenTestsJson);
        if (!Array.isArray(parsedHiddenTests)) throw new Error('Hidden tests must be an array');
        hiddenTests = parsedHiddenTests;
      }
    } catch {
      setAdminError('Les jeux de tests doivent être des tableaux JSON valides.');
      return;
    }
    if (!editingChallengeId && (!hiddenTests || hiddenTests.length === 0)) {
      setAdminError('Ajoutez au moins un test caché avant de créer le défi.');
      return;
    }
    const input = {
      ...challengeForm,
      themeId: challengeThemeId,
      languages: challengeLanguages.split(',').map((item) => item.trim()).filter(Boolean),
      limits: { ...challengeLimits, cpuTimeMs: challengeForm.maxCpuMs },
      visibleTests,
    };
    if (input.languages.length === 0) {
      setAdminError('Ajoutez au moins un langage autorisé.');
      return;
    }
    try {
      if (editingChallengeId) {
        const patch: ChallengePatchInput = { ...input };
        if (hiddenTests !== undefined) patch.hiddenTests = hiddenTests;
        await api.updateChallenge(editingChallengeId, patch);
      } else {
        const createInput: ChallengeInput = { ...input, hiddenTests: hiddenTests! };
        await api.createChallenge(createInput);
      }
      setChallengeForm(emptyChallenge);
      setEditingChallengeId('');
      setChallengeThemeId('');
      setChallengeLanguages('javascript');
      setChallengeLimits(emptyLimits);
      setVisibleTestsJson('[]');
      setHiddenTestsJson('');
      setAdminMessage('Le défi a été enregistré.');
      await loadAdminLists();
    } catch {
      setAdminError('Le défi n’a pas pu être enregistré.');
    }
  }

  async function setThemeStatus(theme: AdminTheme, status: AdminContentStatus) {
    setAdminError('');
    setAdminMessage('');
    try {
      await api.updateTheme(theme.id, {
        name: theme.name,
        slug: theme.slug,
        description: theme.description,
        status,
      });
      setAdminMessage('L’état de la thématique a été mis à jour.');
      await loadAdminLists();
    } catch {
      setAdminError('L’état de la thématique n’a pas pu être mis à jour.');
    }
  }

  async function setChallengeStatus(id: string, status: AdminContentStatus) {
    setAdminError('');
    setAdminMessage('');
    try {
      await api.updateChallenge(id, { status });
      setAdminMessage('L’état du défi a été mis à jour.');
      await loadAdminLists();
    } catch {
      setAdminError('L’état du défi n’a pas pu être mis à jour.');
    }
  }

  function editTheme(theme: AdminTheme) {
    setEditingThemeId(theme.id);
    setThemeForm({
      name: theme.name,
      slug: theme.slug,
      description: theme.description,
      status: theme.status ?? 'draft',
    });
  }

  function editChallenge(challenge: AdminChallenge) {
    setEditingChallengeId(challenge.id);
    setChallengeThemeId(challenge.themeId ?? challenge.theme?.id ?? '');
    setChallengeForm({
      slug: challenge.slug,
      title: challenge.title,
      statement: challenge.statement ?? '',
      difficulty: challenge.difficulty,
      basePoints: challenge.basePoints,
      perfMax: challenge.perfMax ?? 0,
      optimalCpuMs: challenge.optimalCpuMs ?? 100,
      maxCpuMs: challenge.maxCpuMs ?? challenge.limits?.cpuTimeMs ?? 1000,
      status: challenge.status ?? 'draft',
    });
    setChallengeLanguages(challenge.languages?.join(', ') || 'javascript');
    setChallengeLimits(challenge.limits ?? emptyLimits);
    setVisibleTestsJson(JSON.stringify(challenge.visibleTests ?? [], null, 2));
    setHiddenTestsJson('');
  }

  return (
    <section className="mission-section phase-one" id="missions" aria-labelledby="phase-one-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">DÉFIS DE TRI</p>
          <h2 id="phase-one-title">Explorer et progresser</h2>
        </div>
        <span className="section-index">PHASE 01</span>
      </div>
      <nav className="journey-nav" aria-label="Parcours CodeQuest">
        <button type="button" aria-pressed={view === 'catalog'} onClick={() => setView('catalog')}>Thèmes et défis</button>
        <button type="button" aria-pressed={view === 'leaderboard'} onClick={() => setView('leaderboard')}>Classement</button>
        {canWrite && (
          <button type="button" aria-pressed={view === 'admin'} onClick={() => setView('admin')}>Administration</button>
        )}
      </nav>

      {view === 'catalog' && (
        <div className="phase-one__content">
          <div className="theme-list" role="group" aria-label="Filtrer par thématique">
            <button type="button" aria-pressed={themeFilter === ''} onClick={() => void filterChallenges('')}>Toutes les thématiques</button>
            {themes.map((theme) => (
              <button
                type="button"
                key={theme.id}
                aria-pressed={themeFilter === theme.slug}
                onClick={() => void filterChallenges(theme.slug)}
              >
                {theme.name} <span>({theme.challengeCount})</span>
              </button>
            ))}
          </div>
          {catalogLoading ? <p role="status">Chargement des thèmes et des défis…</p> : null}
          {catalogError ? <p className="form-error" role="alert">{catalogError}</p> : null}
          {!catalogLoading && !catalogError && challengeSummaries.length === 0 && (
            <p className="muted-copy">Aucun défi publié dans cette thématique pour le moment.</p>
          )}
          {challengeSummaries.length > 0 && (
            <div className="mission-grid">
              {challengeSummaries.map((challenge) => (
                <Panel className="mission-card" key={challenge.id}>
                  <div className="card-topline">
                    <span className="badge badge--accent">{challenge.theme.name}</span>
                    <span className="card-code">DIFFICULTÉ {challenge.difficulty}/5</span>
                  </div>
                  <h3>{challenge.title}</h3>
                  <p>{challenge.basePoints} points de base</p>
                  <button className="button button--secondary" type="button" onClick={() => void openChallenge(challenge.id)}>
                    Ouvrir le défi
                  </button>
                </Panel>
              ))}
            </div>
          )}
          {challengeCursor && (
            <button className="button button--secondary" type="button" onClick={() => void loadMoreChallenges()} disabled={catalogLoading}>
              Charger plus de défis
            </button>
          )}

          {challengeLoading && <p role="status">Chargement du défi…</p>}
          {challengeError && <p className="form-error" role="alert">{challengeError}</p>}
          {selectedChallenge && (
            <Panel className="challenge-detail" aria-labelledby="challenge-title">
              <button className="text-button" type="button" onClick={() => setSelectedChallenge(null)}>Fermer le défi</button>
              <p className="eyebrow">{selectedChallenge.theme.name} · DIFFICULTÉ {selectedChallenge.difficulty}/5</p>
              <h3 id="challenge-title">{selectedChallenge.title}</h3>
              <p className="challenge-statement">{selectedChallenge.statement}</p>
              <p className="muted-copy">
                {selectedChallenge.basePoints} points · Limites : {selectedChallenge.limits.cpuTimeMs} ms CPU, {selectedChallenge.limits.memoryMb} Mo mémoire
              </p>
              {isAuthenticated ? (
                <form className="account-form solution-form" onSubmit={(event) => void submitSolution(event)}>
                  <label htmlFor="solution-language">Langage</label>
                  <select id="solution-language" value={language} onChange={(event) => setLanguage(event.target.value)} required>
                    {selectedChallenge.languages.map((item) => <option key={item} value={item}>{item}</option>)}
                  </select>
                  <label htmlFor="solution-source">Votre solution</label>
                  <textarea
                    id="solution-source"
                    value={source}
                    onChange={(event) => setSource(event.target.value)}
                    required
                    rows={12}
                    autoComplete="off"
                    spellCheck={false}
                    aria-describedby="solution-privacy"
                  />
                  <p id="solution-privacy" className="muted-copy">La solution n’est pas enregistrée dans votre navigateur.</p>
                  <button className="button button--primary" type="submit" disabled={submissionLoading || source.trim().length === 0}>
                    {submissionLoading ? 'Évaluation en cours…' : 'Envoyer la solution'}
                  </button>
                </form>
              ) : (
                <p className="muted-copy">Connectez-vous pour envoyer une solution.</p>
              )}
              {submissionError && <p className="form-error" role="alert">{submissionError}</p>}
              {submissionResult && (
                <div className="submission-result" role="status" aria-live="polite">
                  <h4>Résultat de l’évaluation</h4>
                  <p>Statut : {submissionResult.status}</p>
                  <p>Tests réussis : {submissionResult.testsPassed}/{submissionResult.totalTests}</p>
                  <p>Score obtenu : {submissionResult.score}</p>
                  <p>Temps CPU : {submissionResult.cpuTimeMs} ms</p>
                </div>
              )}
            </Panel>
          )}
        </div>
      )}

      {view === 'leaderboard' && (
        <Panel className="leaderboard-panel" id="classement">
          <h3>Classement individuel</h3>
          {leaderboardLoading && <p role="status">Chargement du classement…</p>}
          {leaderboardError && <p className="form-error" role="alert">{leaderboardError}</p>}
          {!leaderboardLoading && !leaderboardError && leaderboard.length === 0 && <p className="muted-copy">Le classement ne contient pas encore de scores.</p>}
          {!leaderboardLoading && !leaderboardError && leaderboard.length > 0 && (
            <div className="table-scroll">
              <table>
                <caption>Meilleurs scores des joueurs</caption>
                <thead><tr><th scope="col">Rang</th><th scope="col">Joueur</th><th scope="col">Score</th></tr></thead>
                <tbody>
                  {leaderboard.map((entry) => (
                    <tr key={entry.userId}>
                      <td>{entry.rank}</td><td>{entry.username}</td><td>{entry.score}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {leaderboardCursor && (
            <button className="button button--secondary" type="button" onClick={() => void loadMoreLeaderboard()} disabled={leaderboardLoading}>
              Charger plus de joueurs
            </button>
          )}
        </Panel>
      )}

      {view === 'admin' && canWrite && (
        <div className="admin-grid">
          <Panel className="admin-panel">
            <h3>Thématiques</h3>
            <form className="account-form" onSubmit={(event) => void saveTheme(event)}>
              <label htmlFor="admin-theme-name">Nom</label>
              <input id="admin-theme-name" value={themeForm.name} onChange={(event) => setThemeForm({ ...themeForm, name: event.target.value })} required />
              <label htmlFor="admin-theme-slug">Identifiant URL</label>
              <input id="admin-theme-slug" value={themeForm.slug} onChange={(event) => setThemeForm({ ...themeForm, slug: event.target.value })} required />
              <label htmlFor="admin-theme-description">Description</label>
              <textarea id="admin-theme-description" value={themeForm.description} onChange={(event) => setThemeForm({ ...themeForm, description: event.target.value })} required rows={3} />
              <label htmlFor="admin-theme-status">État de la thématique</label>
              <select id="admin-theme-status" value={themeForm.status ?? 'draft'} onChange={(event) => setThemeForm({ ...themeForm, status: event.target.value as AdminContentStatus })}>
                <option value="draft">Brouillon</option>
                <option value="published">Publié</option>
                <option value="archived">Archivé</option>
              </select>
              <button className="button button--primary" type="submit">{editingThemeId ? 'Enregistrer la thématique' : 'Créer une thématique'}</button>
              {editingThemeId && <button className="button button--secondary" type="button" onClick={() => { setEditingThemeId(''); setThemeForm(emptyTheme); }}>Annuler la modification</button>}
            </form>
            <ul className="admin-list">
              {adminThemes.map((theme) => (
                <li key={theme.id}>
                  {theme.name}
                  <span>
                    <span className="badge">{theme.status ?? 'draft'}</span>
                    <select
                      aria-label={`État de la thématique ${theme.name}`}
                      value={theme.status ?? 'draft'}
                      onChange={(event) => void setThemeStatus(theme, event.target.value as AdminContentStatus)}
                    >
                      <option value="draft">Brouillon</option>
                      <option value="published">Publié</option>
                      <option value="archived">Archivé</option>
                    </select>
                    <button className="text-button" type="button" onClick={() => editTheme(theme)}>Modifier</button>
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel className="admin-panel">
            <h3>Défis</h3>
            <form className="account-form" onSubmit={(event) => void saveChallenge(event)}>
              <label htmlFor="admin-challenge-theme">Thématique</label>
              <select id="admin-challenge-theme" value={challengeThemeId} onChange={(event) => setChallengeThemeId(event.target.value)} required>
                <option value="">Choisir une thématique</option>
                {adminThemes.map((theme) => <option key={theme.id} value={theme.id}>{theme.name}</option>)}
              </select>
              <label htmlFor="admin-challenge-title">Titre</label>
              <input id="admin-challenge-title" value={challengeForm.title} onChange={(event) => setChallengeForm({ ...challengeForm, title: event.target.value })} required />
              <label htmlFor="admin-challenge-slug">Identifiant URL</label>
              <input id="admin-challenge-slug" value={challengeForm.slug} onChange={(event) => setChallengeForm({ ...challengeForm, slug: event.target.value })} required />
              <label htmlFor="admin-challenge-statement">Énoncé</label>
              <textarea id="admin-challenge-statement" value={challengeForm.statement} onChange={(event) => setChallengeForm({ ...challengeForm, statement: event.target.value })} required rows={5} />
              <label htmlFor="admin-challenge-status">État du défi</label>
              <select id="admin-challenge-status" value={challengeForm.status ?? 'draft'} onChange={(event) => setChallengeForm({ ...challengeForm, status: event.target.value as AdminContentStatus })}>
                <option value="draft">Brouillon</option>
                <option value="published">Publié</option>
                <option value="archived">Archivé</option>
              </select>
              <label htmlFor="admin-challenge-difficulty">Difficulté (1–5)</label>
              <input id="admin-challenge-difficulty" type="number" min={1} max={5} value={challengeForm.difficulty} onChange={(event) => setChallengeForm({ ...challengeForm, difficulty: Number(event.target.value) })} required />
              <label htmlFor="admin-challenge-points">Points de base</label>
              <input id="admin-challenge-points" type="number" min={0} value={challengeForm.basePoints} onChange={(event) => setChallengeForm({ ...challengeForm, basePoints: Number(event.target.value) })} required />
              <label htmlFor="admin-challenge-perf-max">Bonus de performance maximal</label>
              <input id="admin-challenge-perf-max" type="number" min={0} value={challengeForm.perfMax} onChange={(event) => setChallengeForm({ ...challengeForm, perfMax: Number(event.target.value) })} required />
              <label htmlFor="admin-challenge-optimal-cpu">Temps CPU optimal (ms)</label>
              <input id="admin-challenge-optimal-cpu" type="number" min={1} value={challengeForm.optimalCpuMs} onChange={(event) => setChallengeForm({ ...challengeForm, optimalCpuMs: Number(event.target.value) })} required />
              <label htmlFor="admin-challenge-max-cpu">Temps CPU maximal (ms)</label>
              <input id="admin-challenge-max-cpu" type="number" min={1} value={challengeForm.maxCpuMs} onChange={(event) => setChallengeForm({ ...challengeForm, maxCpuMs: Number(event.target.value) })} required />
              <label htmlFor="admin-challenge-languages">Langages autorisés (séparés par des virgules)</label>
              <input id="admin-challenge-languages" value={challengeLanguages} onChange={(event) => setChallengeLanguages(event.target.value)} required />
              <label htmlFor="admin-challenge-memory">Mémoire maximale (Mo)</label>
              <input id="admin-challenge-memory" type="number" min={1} value={challengeLimits.memoryMb} onChange={(event) => setChallengeLimits({ ...challengeLimits, memoryMb: Number(event.target.value) })} required />
              <label htmlFor="admin-challenge-wall-time">Temps mural maximal (ms)</label>
              <input id="admin-challenge-wall-time" type="number" min={1} value={challengeLimits.wallTimeMs} onChange={(event) => setChallengeLimits({ ...challengeLimits, wallTimeMs: Number(event.target.value) })} required />
              <label htmlFor="admin-challenge-output">Sortie maximale (octets)</label>
              <input id="admin-challenge-output" type="number" min={1} value={challengeLimits.outputBytes} onChange={(event) => setChallengeLimits({ ...challengeLimits, outputBytes: Number(event.target.value) })} required />
              <label htmlFor="admin-challenge-visible-tests">Tests visibles (tableau JSON)</label>
              <textarea id="admin-challenge-visible-tests" value={visibleTestsJson} onChange={(event) => setVisibleTestsJson(event.target.value)} rows={4} required />
              <label htmlFor="admin-challenge-hidden-tests">Tests cachés (tableau JSON)</label>
              <textarea id="admin-challenge-hidden-tests" value={hiddenTestsJson} onChange={(event) => setHiddenTestsJson(event.target.value)} rows={4} required={!editingChallengeId} aria-describedby="admin-hidden-tests-help" />
              <p id="admin-hidden-tests-help" className="muted-copy">
                {editingChallengeId
                  ? 'Laissez vide pour conserver les tests cachés. Saisissez un tableau JSON pour les remplacer.'
                  : 'La création requiert au moins un test caché.'}
              </p>
              <button className="button button--primary" type="submit">{editingChallengeId ? 'Enregistrer le défi' : 'Créer un défi'}</button>
              {editingChallengeId && <button className="button button--secondary" type="button" onClick={cancelChallengeEdit}>Annuler la modification</button>}
            </form>
            <ul className="admin-list">
              {adminChallenges.map((challenge) => (
                <li key={challenge.id}>
                  {challenge.title}
                  <span>
                    <span className="badge">{challenge.status ?? 'draft'}</span>
                    <select
                      aria-label={`État du défi ${challenge.title}`}
                      value={challenge.status ?? 'draft'}
                      onChange={(event) => void setChallengeStatus(challenge.id, event.target.value as AdminContentStatus)}
                    >
                      <option value="draft">Brouillon</option>
                      <option value="published">Publié</option>
                      <option value="archived">Archivé</option>
                    </select>
                    <button className="text-button" type="button" onClick={() => editChallenge(challenge)}>Modifier</button>
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
          {adminMessage && <p className="form-message" role="status">{adminMessage}</p>}
          {adminError && <p className="form-error" role="alert">{adminError}</p>}
        </div>
      )}
    </section>
  );
}
