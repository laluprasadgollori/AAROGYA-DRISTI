import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AuthCard } from '../components/AuthCard.jsx';
import { FormField } from '../components/FormField.jsx';
import { apiClient } from '../services/apiClient.js';
import { friendlyAuthError } from '../utils/authErrors.js';

export function ResetPasswordPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError(t('auth.errorConfirmPassword'));
      return;
    }
    setBusy(true);
    try {
      await apiClient.post('/auth/reset-password', {
        token: searchParams.get('token'),
        password,
      });
      navigate('/login?reset=success', { replace: true });
    } catch (requestError) {
      setError(friendlyAuthError(requestError, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title={t('auth.resetTitle')} description={t('auth.passwordRules')}>
      <form className="space-y-5" onSubmit={handleSubmit}>
        {error && (
          <p className="text-rose-800" role="alert">
            {error}
          </p>
        )}
        {!searchParams.get('token') && (
          <p className="text-rose-800" role="alert">
            {t('errors.invalidReset')}
          </p>
        )}
        <FormField
          autoComplete="new-password"
          id="password"
          label={t('auth.newPassword')}
          onChange={(event) => setPassword(event.target.value)}
          required
          type="password"
          value={password}
        />
        <FormField
          autoComplete="new-password"
          id="confirmPassword"
          label={t('auth.confirmPassword')}
          onChange={(event) => setConfirmPassword(event.target.value)}
          required
          type="password"
          value={confirmPassword}
        />
        <button
          className="min-h-touch w-full rounded-xl bg-brand px-5 font-semibold text-white disabled:opacity-60"
          disabled={busy || !searchParams.get('token')}
          type="submit"
        >
          {t('auth.resetPassword')}
        </button>
      </form>
      <Link className="mt-5 inline-block text-sm underline" to="/login">
        {t('auth.backToLogin')}
      </Link>
    </AuthCard>
  );
}
