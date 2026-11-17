import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AuthCard } from '../components/AuthCard.jsx';
import { FormField } from '../components/FormField.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { apiClient } from '../services/apiClient.js';
import { friendlyAuthError } from '../utils/authErrors.js';

export function MfaVerifyPage() {
  const { t } = useTranslation();
  const { completeMfa, mfaChallenge, signOut, user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [backupCodes, setBackupCodes] = useState(null);

  if (!mfaChallenge) return <Navigate replace to={user ? '/dashboard' : '/login'} />;

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const result = await completeMfa(code);
      if (
        location.state?.expectedPortal &&
        !isPortalRole(location.state.expectedPortal, result.user.role)
      ) {
        await signOut();
        setError(t('auth.portalRoleMismatch'));
        return;
      }
      if (result.backupCodes?.length) setBackupCodes(result.backupCodes);
      else
        navigate(result.user.mustChangePassword ? '/account/password' : '/dashboard', {
          replace: true,
        });
    } catch (requestError) {
      setError(friendlyAuthError(requestError, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title={t(backupCodes ? 'auth.mfaSetupTitle' : 'auth.mfaTitle')}
      description={t(backupCodes ? 'auth.backupCodes' : 'auth.mfaDescription')}
    >
      {backupCodes ? (
        <div className="space-y-5">
          <ul
            className="grid grid-cols-2 gap-2 rounded-xl bg-canvas p-4 font-mono text-lg"
            aria-label={t('auth.backupCodes')}
          >
            {backupCodes.map((backupCode) => (
              <li key={backupCode}>{backupCode}</li>
            ))}
          </ul>
          <button
            className="min-h-touch w-full rounded-xl bg-brand px-5 font-semibold text-white"
            onClick={() => navigate('/dashboard', { replace: true })}
            type="button"
          >
            {t('auth.continue')}
          </button>
        </div>
      ) : (
        <form className="space-y-5" onSubmit={handleSubmit}>
          {error && (
            <p className="text-rose-800" role="alert">
              {error}
            </p>
          )}
          <FormField
            autoComplete="one-time-code"
            id="code"
            inputMode="numeric"
            label={t('auth.verify')}
            onChange={(event) => setCode(event.target.value)}
            required
            value={code}
          />
          <button
            className="min-h-touch w-full rounded-xl bg-brand px-5 font-semibold text-white disabled:opacity-60"
            disabled={busy}
            type="submit"
          >
            {t('auth.verify')}
          </button>
        </form>
      )}
    </AuthCard>
  );
}

export function MfaSetupPage() {
  const { t } = useTranslation();
  const { completeMfa, mfaChallenge, signOut, user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [backupCodes, setBackupCodes] = useState(null);

  useEffect(() => {
    if (!mfaChallenge?.setupRequired) return;
    apiClient
      .post('/auth/mfa/setup', { setupToken: mfaChallenge.token })
      .then(({ data }) => setSetup(data))
      .catch((requestError) => setError(friendlyAuthError(requestError, t)));
  }, [mfaChallenge, t]);

  if (!mfaChallenge) return <Navigate replace to={user ? '/dashboard' : '/login'} />;

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const result = await completeMfa(code);
      if (
        location.state?.expectedPortal &&
        !isPortalRole(location.state.expectedPortal, result.user.role)
      ) {
        await signOut();
        setError(t('auth.portalRoleMismatch'));
        return;
      }
      setBackupCodes(result.backupCodes || []);
    } catch (requestError) {
      setError(friendlyAuthError(requestError, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title={t('auth.mfaSetupTitle')}
      description={t(backupCodes ? 'auth.backupCodes' : 'auth.mfaSetupDescription')}
    >
      {backupCodes ? (
        <div className="space-y-5">
          <ul className="grid grid-cols-2 gap-2 rounded-xl bg-canvas p-4 font-mono text-lg">
            {backupCodes.map((backupCode) => (
              <li key={backupCode}>{backupCode}</li>
            ))}
          </ul>
          <button
            className="min-h-touch w-full rounded-xl bg-brand px-5 font-semibold text-white"
            onClick={() => navigate('/dashboard', { replace: true })}
            type="button"
          >
            {t('auth.continue')}
          </button>
        </div>
      ) : (
        <form className="space-y-5" onSubmit={handleSubmit}>
          {error && (
            <p className="text-rose-800" role="alert">
              {error}
            </p>
          )}
          {setup && (
            <div className="space-y-4 rounded-xl bg-canvas p-4 text-center">
              <img
                alt={t('auth.mfaSetupTitle')}
                className="mx-auto h-56 w-56"
                src={setup.qrCodeDataUrl}
              />
              <p className="break-all text-sm">
                <span className="font-semibold">{t('auth.manualKey')}: </span>
                {setup.manualEntryKey}
              </p>
            </div>
          )}
          <FormField
            autoComplete="one-time-code"
            id="code"
            inputMode="numeric"
            label={t('auth.verify')}
            onChange={(event) => setCode(event.target.value)}
            required
            value={code}
          />
          <button
            className="min-h-touch w-full rounded-xl bg-brand px-5 font-semibold text-white disabled:opacity-60"
            disabled={busy || !setup}
            type="submit"
          >
            {t('auth.verify')}
          </button>
        </form>
      )}
    </AuthCard>
  );
}

function isPortalRole(portal, role) {
  if (portal === 'admin') return ['super_admin', 'hospital_admin'].includes(role);
  return portal === role;
}
