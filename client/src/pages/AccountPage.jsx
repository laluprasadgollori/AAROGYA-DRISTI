import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AuthCard } from '../components/AuthCard.jsx';
import { FormField } from '../components/FormField.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { apiClient } from '../services/apiClient.js';
import { friendlyAuthError } from '../utils/authErrors.js';

export function AccountPage() {
  const { t } = useTranslation();
  const { user, clearAuth } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState({ name: user.name || '', phone: user.phone || '' });
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function saveProfile(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const updates = { name: profile.name.trim() };
      if (profile.phone.trim()) updates.phone = profile.phone.trim();
      await apiClient.patch('/users/me', updates);
      setMessage(t('auth.successProfile'));
    } catch (requestError) {
      setError(friendlyAuthError(requestError, t));
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    if (newPassword !== confirmPassword) {
      setError(t('auth.errorConfirmPassword'));
      return;
    }
    setBusy(true);
    try {
      await apiClient.post('/users/me/change-password', { currentPassword, newPassword });
      clearAuth();
      navigate('/login?password=changed', { replace: true });
    } catch (requestError) {
      setError(friendlyAuthError(requestError, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-2">
      <AuthCard
        title={t('auth.profileTitle')}
        description={user.mustChangePassword ? t('auth.temporaryPasswordNotice') : user.email}
      >
        {error && (
          <p className="mb-4 text-rose-800" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="mb-4 text-emerald-900" role="status">
            {message}
          </p>
        )}
        <form className="space-y-5" onSubmit={saveProfile}>
          <FormField
            autoComplete="name"
            id="name"
            label={t('auth.name')}
            onChange={(e) => setProfile({ ...profile, name: e.target.value })}
            required
            value={profile.name}
          />
          <FormField
            autoComplete="tel"
            id="phone"
            label={t('auth.phone')}
            onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
            type="tel"
            value={profile.phone}
          />
          <button
            className="min-h-touch w-full rounded-xl bg-brand px-5 font-semibold text-white disabled:opacity-60"
            disabled={busy || user.mustChangePassword}
            type="submit"
          >
            {t('auth.save')}
          </button>
        </form>
        <Link className="mt-5 inline-block text-sm underline" to="/account/sessions">
          {t('roles.navSessions')}
        </Link>
      </AuthCard>
      <AuthCard title={t('auth.changePassword')} description={t('auth.passwordRules')}>
        <form className="space-y-5" onSubmit={changePassword}>
          <FormField
            autoComplete="current-password"
            id="currentPassword"
            label={t('auth.currentPassword')}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
            type="password"
            value={currentPassword}
          />
          <FormField
            autoComplete="new-password"
            id="newPassword"
            label={t('auth.newPassword')}
            onChange={(e) => setNewPassword(e.target.value)}
            required
            type="password"
            value={newPassword}
          />
          <FormField
            autoComplete="new-password"
            id="confirmPassword"
            label={t('auth.confirmPassword')}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            type="password"
            value={confirmPassword}
          />
          <button
            className="min-h-touch w-full rounded-xl bg-brand px-5 font-semibold text-white disabled:opacity-60"
            disabled={busy}
            type="submit"
          >
            {t('auth.changePassword')}
          </button>
        </form>
      </AuthCard>
    </div>
  );
}

export function SessionsPage() {
  const { t } = useTranslation();
  const { signOut } = useAuth();
  const [sessions, setSessions] = useState([]);
  const [error, setError] = useState('');

  const loadSessions = useCallback(async () => {
    const { data } = await apiClient.get('/users/me/sessions');
    setSessions(data.sessions);
  }, []);

  useEffect(() => {
    loadSessions().catch((requestError) => setError(friendlyAuthError(requestError, t)));
  }, [loadSessions, t]);

  async function revoke(id, current) {
    setError('');
    try {
      if (current) {
        await signOut();
        return;
      }
      await apiClient.delete(`/users/me/sessions/${id}`);
      await loadSessions();
    } catch (requestError) {
      setError(friendlyAuthError(requestError, t));
    }
  }

  return (
    <AuthCard title={t('auth.sessionsTitle')} description={t('auth.sessionLastActive')}>
      {error && (
        <p className="mb-4 text-rose-800" role="alert">
          {error}
        </p>
      )}
      {!sessions.length && !error ? (
        <p>{t('auth.noSessions')}</p>
      ) : (
        <ul className="space-y-4">
          {sessions.map((session) => (
            <li className="rounded-xl border border-border p-4" key={session.id}>
              <p className="font-semibold">
                {session.current
                  ? t('auth.sessionCurrent')
                  : session.userAgent || t('auth.sessionUnknown')}
              </p>
              <p className="mt-1 text-sm text-muted">
                {t('auth.sessionCreated')}: {new Date(session.createdAt).toLocaleString()}
              </p>
              <p className="text-sm text-muted">
                {t('auth.sessionLastActive')}: {new Date(session.lastActivityAt).toLocaleString()}
              </p>
              <p className="text-sm text-muted">
                {t('auth.sessionExpires')}: {new Date(session.expiresAt).toLocaleString()}
              </p>
              <button
                className="mt-3 min-h-touch rounded-xl border border-border px-4 font-semibold"
                onClick={() => revoke(session.id, session.current)}
                type="button"
              >
                {t(session.current ? 'auth.signOutSession' : 'auth.signOut')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </AuthCard>
  );
}
