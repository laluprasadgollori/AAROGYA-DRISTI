import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AuthCard } from '../components/AuthCard.jsx';
import { FormField } from '../components/FormField.jsx';
import { apiClient } from '../services/apiClient.js';
import { friendlyAuthError } from '../utils/authErrors.js';

export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage('');
    setError('');
    setBusy(true);
    try {
      await apiClient.post('/auth/forgot-password', { email });
      setMessage(t('auth.successResetRequest'));
    } catch (requestError) {
      setError(friendlyAuthError(requestError, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title={t('auth.forgotTitle')} description={t('auth.forgotDescription')}>
      <form className="space-y-5" onSubmit={handleSubmit}>
        {error && (
          <p className="text-rose-800" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="rounded-xl bg-emerald-50 p-3 text-emerald-900" role="status">
            {message}
          </p>
        )}
        <FormField
          autoComplete="email"
          id="email"
          label={t('auth.email')}
          onChange={(event) => setEmail(event.target.value)}
          required
          type="email"
          value={email}
        />
        <button
          className="min-h-touch w-full rounded-xl bg-brand px-5 font-semibold text-white disabled:opacity-60"
          disabled={busy}
          type="submit"
        >
          {t('auth.sendReset')}
        </button>
      </form>
      <Link className="mt-5 inline-block text-sm underline" to="/login">
        {t('auth.backToLogin')}
      </Link>
    </AuthCard>
  );
}
