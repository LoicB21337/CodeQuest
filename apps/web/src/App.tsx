import { useEffect, useState, type FormEvent } from 'react';
import { getAppMessage } from './app-message';
import { api, type SessionRecord, type User } from './api';
import { ButtonLink, Panel, ThemeToggle } from './components';
import { getInitialTheme, getNextTheme, type Theme } from './theme';
import './styles.css';

const themeStorageKey = 'codequest-theme';
type AuthMode = 'login' | 'register' | 'forgot';
type SessionState = 'loading' | 'anonymous' | 'authenticated';

function readThemePreference(): Theme {
  if (typeof window === 'undefined') return 'dark';

  const savedTheme = window.localStorage.getItem(themeStorageKey);
  const systemTheme =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: light)').matches
      ? 'light'
      : 'dark';

  return getInitialTheme(savedTheme, systemTheme);
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

export function App() {
  const [theme, setTheme] = useState<Theme>(readThemePreference);
  const [sessionState, setSessionState] = useState<SessionState>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [usernameMessage, setUsernameMessage] = useState('');
  const [accountMessage, setAccountMessage] = useState('');

  useEffect(() => {
    window.localStorage.setItem(themeStorageKey, theme);
  }, [theme]);

  useEffect(() => {
    let active = true;
    api.getMe().then(
      (profile) => {
        if (!active) return;
        setUser(profile);
        setSessionState('authenticated');
      },
      () => {
        if (active) setSessionState('anonymous');
      },
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (sessionState !== 'authenticated') return;
    let active = true;
    api.getSessions().then(
      ({ items }) => {
        if (active) setSessions(items);
      },
      () => {
        if (active) setSessions([]);
      },
    );
    return () => {
      active = false;
    };
  }, [sessionState]);

  function selectAuthMode(mode: AuthMode) {
    setAuthMode(mode);
    setNotice('');
    setError('');
  }

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setBusy(true);
    setNotice('');
    setError('');

    try {
      if (authMode === 'login') {
        const result = await api.login({
          identifier: String(formData.get('identifier') ?? ''),
          password: String(formData.get('password') ?? ''),
        });
        setUser(result.user);
        setSessionState('authenticated');
        setAccountMessage('Connexion réussie.');
      } else if (authMode === 'register') {
        await api.register({
          email: String(formData.get('email') ?? ''),
          username: String(formData.get('username') ?? ''),
          password: String(formData.get('password') ?? ''),
        });
        setNotice(
          'Si votre inscription peut être traitée, vous recevrez un courriel avec les prochaines étapes.',
        );
        form.reset();
      } else {
        await api.requestPasswordReset({
          email: String(formData.get('email') ?? ''),
        });
        setNotice(
          'Si cette adresse peut être utilisée, vous recevrez un courriel contenant un lien de réinitialisation.',
        );
        form.reset();
      }
    } catch {
      setError(
        authMode === 'login'
          ? 'Connexion impossible. Vérifiez vos identifiants ou réessayez plus tard.'
          : 'La demande n’a pas pu être traitée. Réessayez plus tard.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitUsername(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setBusy(true);
    setUsernameMessage('');
    try {
      const profile = await api.updateMe({
        username: String(formData.get('username') ?? ''),
      });
      setUser(profile);
      setUsernameMessage('Votre pseudonyme a été mis à jour.');
    } catch {
      setUsernameMessage('Mise à jour impossible. Vérifiez le pseudonyme et réessayez.');
    } finally {
      setBusy(false);
    }
  }

  async function signOut(everywhere = false) {
    setBusy(true);
    setAccountMessage('');
    try {
      await api.logout(everywhere);
      setUser(null);
      setSessions([]);
      setSessionState('anonymous');
      setAccountMessage('Vous êtes déconnecté·e.');
    } catch {
      setAccountMessage('Déconnexion impossible pour le moment. Réessayez.');
    } finally {
      setBusy(false);
    }
  }

  async function revokeSession(id: string) {
    try {
      await api.revokeSession(id);
      const revoked = sessions.find((session) => session.id === id);
      setSessions((current) => current.filter((session) => session.id !== id));
      if (revoked?.current) {
        setUser(null);
        setSessionState('anonymous');
        setAccountMessage('Cette session a été révoquée.');
      }
    } catch {
      setAccountMessage('Cette session n’a pas pu être révoquée. Réessayez.');
    }
  }

  async function exportData() {
    try {
      const data = await api.exportMyData();
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = 'codequest-export.json';
      link.click();
      URL.revokeObjectURL(url);
      setAccountMessage('Votre export est prêt.');
    } catch {
      setAccountMessage('L’export est momentanément indisponible.');
    }
  }

  async function scheduleDeletion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const password = new FormData(form).get('delete-password');
    if (typeof password !== 'string') return;
    setBusy(true);
    try {
      const result = await api.requestAccountDeletion(password);
      setUser(null);
      setSessions([]);
      setSessionState('anonymous');
      setAccountMessage(
        `La suppression de votre compte est programmée pour le ${formatDate(result.deletionScheduledAt)}.`,
      );
      form.reset();
    } catch {
      setAccountMessage('La demande de suppression a échoué. Vérifiez votre mot de passe.');
    } finally {
      setBusy(false);
    }
  }

  const isAuthenticated = sessionState === 'authenticated' && user !== null;

  return (
    <div className="app-shell" data-theme={theme}>
      <a className="skip-link" href="#contenu">
        Aller au contenu
      </a>
      <header className="topbar">
        <a className="brand" href="#accueil" aria-label="CodeQuest, accueil">
          <span className="brand__mark" aria-hidden="true">CQ</span>
          <span>CODE<span className="brand__accent">QUEST</span></span>
        </a>
        <nav className="topbar__nav" aria-label="Navigation principale">
          <a href="#missions">Missions</a>
          <a href="#atelier">Atelier</a>
          {isAuthenticated ? (
            <a href="#profil">Mon profil</a>
          ) : (
            <a href="#auth">Mon compte</a>
          )}
        </nav>
        <ThemeToggle
          theme={theme}
          onToggle={() => setTheme((currentTheme) => getNextTheme(currentTheme))}
        />
      </header>

      <main id="contenu" className="main-content">
        <section className="hero" id="accueil" aria-labelledby="welcome-title">
          <div className="hero__copy">
            <p className="eyebrow"><span aria-hidden="true">✳</span> TERMINAL DE DÉPART · SAISON 01</p>
            <h1 id="welcome-title">{getAppMessage()}<br /><span>du futur.</span></h1>
            <p className="hero__description">
              Déchiffre, expérimente et progresse à ton rythme. Chaque ligne de code
              est une nouvelle porte à ouvrir.
            </p>
            <ButtonLink href={isAuthenticated ? '#missions' : '#auth'}>
              {isAuthenticated ? 'Continuer les missions' : 'Créer mon compte'}
              <span aria-hidden="true">↗</span>
            </ButtonLink>
            {isAuthenticated && (
              <p className="hero__session" role="status">
                Connecté·e en tant que {user.username}.
              </p>
            )}
          </div>
          <div
            className="hero__console"
            role="img"
            aria-label="Illustration décorative d'une console rétro-futuriste"
          >
            <div className="console-screen">
              <span className="console-screen__label">SIGNAL REÇU</span>
              <span className="console-screen__orb" aria-hidden="true" />
              <span className="console-screen__message">READY WHEN<br />YOU ARE<span className="cursor" aria-hidden="true">_</span></span>
              <span className="console-screen__coordinates">42° 01' · SECTEUR 0</span>
            </div>
            <div className="console-controls" aria-hidden="true">
              <span className="d-pad"><i /><i /><i /><i /><i /></span>
              <span className="action-buttons"><i /><i /></span>
            </div>
          </div>
        </section>

        <section className="mission-section auth-section" id="auth" aria-labelledby="auth-title">
          <div className="section-heading">
            <div>
              <p className="eyebrow">ESPACE JOUEUR·EUSE</p>
              <h2 id="auth-title">
                {sessionState === 'loading'
                  ? 'Vérification de la session…'
                  : isAuthenticated
                    ? `Bonjour ${user.username}`
                    : authMode === 'login'
                      ? 'Ravi·e de vous revoir.'
                      : authMode === 'register'
                        ? 'Rejoindre l’aventure'
                        : 'Retrouver mon accès'}
              </h2>
            </div>
            <span className="section-index" aria-live="polite">
              {sessionState === 'loading'
                ? 'SESSION…'
                : isAuthenticated
                  ? 'CONNECTÉ·E'
                  : 'COMPTE'}
            </span>
          </div>
          <div className="account-grid">
            {sessionState === 'loading' ? (
              <Panel className="account-panel" role="status" aria-live="polite">
                Chargement de votre session…
              </Panel>
            ) : isAuthenticated ? (
              <Panel className="account-panel account-panel--wide" id="profil">
                <div className="account-panel__heading">
                  <div>
                    <p className="eyebrow">PROFIL</p>
                    <h3>Votre espace</h3>
                  </div>
                  <span className="badge badge--accent">{user.status === 'active' ? 'ACTIF' : user.status}</span>
                </div>
                <p className="profile-email">{user.email}</p>
                <form className="account-form profile-form" onSubmit={submitUsername}>
                  <label htmlFor="profile-username">Pseudonyme</label>
                  <div className="inline-form">
                    <input
                      id="profile-username"
                      name="username"
                      type="text"
                      minLength={3}
                      maxLength={20}
                      pattern="[\p{L}\p{N}_.-]+"
                      defaultValue={user.username}
                      required
                      autoComplete="nickname"
                    />
                    <button className="button button--primary" type="submit" disabled={busy}>
                      Enregistrer
                    </button>
                  </div>
                  <p className="form-message" role="status" aria-live="polite">{usernameMessage}</p>
                </form>

                <div className="profile-actions">
                  <button className="button button--secondary" type="button" onClick={exportData}>
                    Exporter mes données
                  </button>
                  <button className="button button--secondary" type="button" disabled={busy} onClick={() => void signOut()}>
                    Se déconnecter
                  </button>
                </div>

                <div className="session-list">
                  <div className="account-panel__heading">
                    <h3>Sessions actives</h3>
                    <span className="section-index">{sessions.length}</span>
                  </div>
                  {sessions.length === 0 ? (
                    <p className="muted-copy">Aucune autre session à afficher.</p>
                  ) : (
                    <ul>
                      {sessions.map((session) => (
                        <li key={session.id}>
                          <div>
                            <strong>{session.current ? 'Session actuelle' : session.userAgent || 'Appareil inconnu'}</strong>
                            <span>Dernière activité : {formatDate(session.lastSeenAt)}</span>
                          </div>
                          <button
                            className="text-button"
                            type="button"
                            onClick={() => void revokeSession(session.id)}
                          >
                            Révoquer
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <details className="deletion-panel">
                  <summary>Demander la suppression de mon compte</summary>
                  <p>La suppression est différée de 30 jours. Cette demande met immédiatement fin aux sessions.</p>
                  <form className="account-form" onSubmit={scheduleDeletion}>
                    <label htmlFor="delete-password">Confirmez votre mot de passe</label>
                    <input
                      id="delete-password"
                      name="delete-password"
                      type="password"
                      autoComplete="current-password"
                      required
                    />
                    <button className="button button--danger" type="submit" disabled={busy}>
                      Programmer la suppression
                    </button>
                  </form>
                </details>
                <p className="form-message" role="status" aria-live="polite">{accountMessage}</p>
              </Panel>
            ) : (
              <>
                <Panel className="account-panel">
                  <div className="auth-tabs" role="group" aria-label="Actions de compte">
                    <button type="button" aria-pressed={authMode === 'login'} onClick={() => selectAuthMode('login')}>
                      Connexion
                    </button>
                    <button type="button" aria-pressed={authMode === 'register'} onClick={() => selectAuthMode('register')}>
                      Inscription
                    </button>
                    <button type="button" aria-pressed={authMode === 'forgot'} onClick={() => selectAuthMode('forgot')}>
                      Mot de passe oublié
                    </button>
                  </div>
                  <form className="account-form" onSubmit={submitAuth}>
                    {authMode === 'register' && (
                      <>
                        <label htmlFor="register-username">Pseudonyme</label>
                        <input
                          id="register-username"
                          name="username"
                          type="text"
                          minLength={3}
                          maxLength={20}
                          pattern="[\p{L}\p{N}_.-]+"
                          autoComplete="nickname"
                          required
                        />
                      </>
                    )}
                    {authMode !== 'login' && (
                      <>
                        <label htmlFor={`${authMode}-email`}>Adresse e-mail</label>
                        <input
                          id={`${authMode}-email`}
                          name="email"
                          type="email"
                          maxLength={254}
                          autoComplete="email"
                          required
                        />
                      </>
                    )}
                    {authMode === 'login' && (
                      <>
                        <label htmlFor="login-identifier">E-mail ou pseudonyme</label>
                        <input
                          id="login-identifier"
                          name="identifier"
                          type="text"
                          maxLength={254}
                          autoComplete="username"
                          required
                        />
                      </>
                    )}
                    {authMode !== 'forgot' && (
                      <>
                        <label htmlFor={`${authMode}-password`}>
                          {authMode === 'register' ? 'Mot de passe (12 caractères minimum)' : 'Mot de passe'}
                        </label>
                        <input
                          id={`${authMode}-password`}
                          name="password"
                          type="password"
                          minLength={authMode === 'register' ? 12 : 1}
                          maxLength={1024}
                          autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                          required
                        />
                      </>
                    )}
                    <button className="button button--primary" type="submit" disabled={busy}>
                      {busy
                        ? 'Envoi…'
                        : authMode === 'login'
                          ? 'Se connecter'
                          : authMode === 'register'
                            ? 'Créer mon compte'
                            : 'Envoyer le lien'}
                    </button>
                    {notice && <p className="form-message" role="status" aria-live="polite">{notice}</p>}
                    {error && <p className="form-error" role="alert" aria-live="assertive">{error}</p>}
                  </form>
                  <p className="email-action-link">
                    Vous avez reçu un e-mail ?{' '}
                    <a href="/api/v1/auth/email-action">Ouvrir la page d’action sécurisée</a>
                  </p>
                </Panel>
                <Panel className="account-panel account-panel--note">
                  <p className="eyebrow">VOTRE COMPTE RESTE LE VÔTRE</p>
                  <h3>Une aventure à votre rythme.</h3>
                  <p>Les messages de confirmation restent neutres. Nous ne révélons pas si une adresse est déjà inscrite.</p>
                  <p className="form-message" role="status" aria-live="polite">{accountMessage}</p>
                </Panel>
              </>
            )}
          </div>
        </section>

        <section className="mission-section" id="missions" aria-labelledby="mission-title">
          <div className="section-heading">
            <div>
              <p className="eyebrow">TON PROCHAIN DÉFI</p>
              <h2 id="mission-title">Prêt·e à jouer ?</h2>
            </div>
            <span className="section-index">01 / 03</span>
          </div>
          <div className="mission-grid">
            <Panel className="mission-card mission-card--featured">
              <div className="card-topline">
                <span className="badge badge--accent">NOUVEAU</span>
                <span className="card-code">MISSION_001</span>
              </div>
              <div className="mission-icon" aria-hidden="true">&lt;/&gt;</div>
              <h3>Le langage des machines</h3>
              <p>Découvre les bases du code et écris ton premier message venu d’ailleurs.</p>
              <div className="card-footer">
                <span><span className="status-dot" aria-hidden="true" /> Débutant·e</span>
                <span>~ 10 min</span>
              </div>
            </Panel>
            <Panel className="mission-card" id="atelier">
              <div className="card-topline">
                <span className="badge">À VENIR</span>
                <span className="card-code">MISSION_002</span>
              </div>
              <div className="mission-icon mission-icon--secondary" aria-hidden="true">✳</div>
              <h3>Cartographier la galaxie</h3>
              <p>Les coordonnées se brouillent. Aide l’équipage à retrouver son chemin.</p>
              <div className="card-footer">
                <span><span className="status-dot" aria-hidden="true" /> Logique</span>
                <span>~ 15 min</span>
              </div>
            </Panel>
          </div>
        </section>
      </main>
      <footer className="page-footer">
        <span>CODEQUEST <span aria-hidden="true">✳</span> APPRENDRE EN JOUANT</span>
        <span>Pas de son nécessaire, juste de la curiosité.</span>
      </footer>
    </div>
  );
}
