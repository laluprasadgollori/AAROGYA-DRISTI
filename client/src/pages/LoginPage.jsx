import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AuthCard } from '../components/AuthCard.jsx';
import { FormField } from '../components/FormField.jsx';
import { apiClient } from '../services/apiClient.js';
import { useAuth } from '../hooks/useAuth.js';
import { friendlyAuthError } from '../utils/authErrors.js';

export function LoginPage() {
  const { t } = useTranslation();
  const { signIn, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { portal } = useParams();
  const [searchParams] = useSearchParams();
  const [values, setValues] = useState(() => ({
    email: location.state?.email || '',
    password: location.state?.password || '',
  }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const result = await signIn(values);
      if (result.mfaRequired) {
        navigate(result.mfaSetupRequired ? '/mfa/setup' : '/mfa/verify', {
          state: { expectedPortal: portal },
        });
      } else if (portal && !isPortalRole(portal, result.user.role)) {
        await signOut();
        setError(t('auth.portalRoleMismatch'));
      } else if (searchParams.get('qr')) {
        if (result.user.role !== 'patient') {
          await signOut();
          setError(t('auth.qrPatientOnly'));
          return;
        }
        try {
          await apiClient.post('/qr/lookup', { token: searchParams.get('qr') });
          navigate('/dashboard', { replace: true });
        } catch {
          await signOut();
          setError(t('auth.qrLoginError'));
        }
      } else {
        navigate(result.user.mustChangePassword ? '/account/password' : '/dashboard', {
          replace: true,
        });
      }
    } catch (requestError) {
      setError(friendlyAuthError(requestError, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title={t('auth.loginTitle')} description={t('auth.loginDescription')}>
      {import.meta.env.DEV && location.state?.demoMode && (
        <p className="mb-5 rounded-xl bg-brand-soft px-4 py-3 text-sm font-bold text-brand">
          {t('demoDashboard.badge')} · {t('portal.demoAccountLabel')}
        </p>
      )}
      <form className="space-y-5" onSubmit={handleSubmit}>
        {searchParams.get('reset') === 'success' && (
          <p className="rounded-xl bg-emerald-50 p-3 text-emerald-900" role="status">
            {t('auth.successPasswordReset')}
          </p>
        )}
        {searchParams.get('registered') === 'success' && (
          <p className="rounded-xl bg-emerald-50 p-3 text-emerald-900" role="status">
            {t('auth.successRegistered')}
          </p>
        )}
        {searchParams.get('registered') === 'pending' && (
          <p className="rounded-xl bg-amber-50 p-3 text-amber-950" role="status">
            {t('offline.registrationPending')}
          </p>
        )}
        {searchParams.get('password') === 'changed' && (
          <p className="rounded-xl bg-emerald-50 p-3 text-emerald-900" role="status">
            {t('auth.successPasswordChange')}
          </p>
        )}
        {error && (
          <p className="rounded-xl bg-rose-50 p-3 text-rose-900" role="alert">
            {error}
          </p>
        )}
        <FormField
          autoComplete="email"
          id="email"
          label={t('auth.email')}
          onChange={(event) => setValues({ ...values, email: event.target.value })}
          required
          type="email"
          value={values.email}
        />
        <FormField
          autoComplete="current-password"
          id="password"
          label={t('auth.password')}
          onChange={(event) => setValues({ ...values, password: event.target.value })}
          required
          type="password"
          value={values.password}
        />
        <button
          className="min-h-touch w-full rounded-xl bg-brand px-5 font-semibold text-white disabled:opacity-60"
          disabled={busy}
          type="submit"
        >
          {t('auth.login')}
        </button>
      </form>
      <div className="mt-5 flex flex-wrap justify-between gap-3 text-sm">
        <Link className="underline" to="/forgot-password">
          {t('auth.forgot')}
        </Link>
        <div className="flex flex-wrap gap-3">
          <Link className="underline" to="/portals">
            {t('portal.title')}
          </Link>
          <Link className="underline" to="/register">
            {t('auth.noAccount')} {t('auth.register')}
          </Link>
        </div>
      </div>
    </AuthCard>
  );
}

function isPortalRole(portal, role) {
  if (portal === 'admin') return ['super_admin', 'hospital_admin'].includes(role);
  return portal === role;
}
