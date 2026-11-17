import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../hooks/useAuth.js';

export function ForbiddenPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  return (
    <section className="mx-auto max-w-3xl px-4 py-16 text-center">
      <h1 className="text-3xl font-bold">{t('auth.forbiddenTitle')}</h1>
      <p className="mt-4 leading-7 text-muted">{t('auth.forbiddenDescription')}</p>
      <Link
        className="mt-8 inline-flex min-h-touch items-center rounded-xl bg-brand px-5 font-semibold text-white"
        to={user ? '/dashboard' : '/'}
      >
        {t(user ? 'auth.goToDashboard' : 'notFound.home')}
      </Link>
    </section>
  );
}
