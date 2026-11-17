import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

export function NotFoundPage() {
  const { t } = useTranslation();

  return (
    <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="text-3xl font-bold">{t('notFound.title')}</h1>
      <p className="mt-3 text-muted">{t('notFound.description')}</p>
      <Link
        className="mt-6 inline-flex min-h-touch items-center rounded-xl bg-brand px-5 font-semibold text-white hover:opacity-90"
        to="/"
      >
        {t('notFound.home')}
      </Link>
    </section>
  );
}
