import { useEffect, useState } from 'react';
import { ArrowRight, HeartPulse, ShieldCheck, Stethoscope, UserRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const portals = [
  { id: 'admin', icon: ShieldCheck, title: 'portal.adminTitle', description: 'portal.adminBody' },
  {
    id: 'doctor',
    icon: Stethoscope,
    title: 'portal.doctorTitle',
    description: 'portal.doctorBody',
  },
  {
    id: 'patient',
    icon: UserRound,
    title: 'portal.patientTitle',
    description: 'portal.patientBody',
  },
];

export function PortalSelectionPage() {
  const { t } = useTranslation();
  const [demoAccounts, setDemoAccounts] = useState([]);
  const [demoStatus, setDemoStatus] = useState(import.meta.env.DEV ? 'loading' : 'production');

  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    const controller = new AbortController();
    fetch('/api/v1/auth/demo-accounts', {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.status === 404) {
          setDemoStatus('disabled');
          return;
        }
        if (!response.ok) throw new Error(`Demo account lookup failed (${response.status}).`);
        const result = await response.json();
        setDemoAccounts(result.accounts);
        setDemoStatus('enabled');
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setDemoStatus('error');
      });
    return () => controller.abort();
  }, []);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-16">
      <header className="mx-auto max-w-3xl text-center">
        <p className="inline-flex items-center gap-2 rounded-full bg-brand-soft px-4 py-2 text-sm font-bold text-brand">
          <HeartPulse aria-hidden="true" size={17} />
          {t('portal.eyebrow')}
        </p>
        <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-ink sm:text-5xl">
          {t('portal.title')}
        </h1>
        <p className="mt-4 text-base leading-7 text-muted sm:text-lg">{t('portal.description')}</p>
      </header>

      <section
        aria-label={t('portal.title')}
        className="mx-auto mt-8 grid max-w-6xl gap-5 md:grid-cols-3"
      >
        {portals.map(({ id, icon: Icon, title, description }) => {
          const demoAccount = demoAccounts.find((account) => account.portal === id);
          return (
            <article
              className="group flex flex-col rounded-3xl border border-border bg-surface p-6 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-brand/40 hover:shadow-xl sm:p-8"
              key={id}
            >
              <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-brand transition group-hover:bg-brand group-hover:text-white">
                <Icon aria-hidden="true" size={26} />
              </span>
              <h2 className="mt-5 text-xl font-bold text-ink">{t(title)}</h2>
              <p className="mt-2 flex-1 leading-7 text-muted">{t(description)}</p>
              <Link
                className="mt-6 inline-flex min-h-touch items-center justify-center gap-2 rounded-xl bg-brand px-4 font-bold text-white transition hover:brightness-110"
                to={`/login/${id}`}
              >
                {t('portal.continue')}
                <ArrowRight aria-hidden="true" size={17} />
              </Link>
              {demoAccount && (
                <div className="mt-4 rounded-2xl border border-accent/40 bg-amber-50/80 p-4 text-sm">
                  <p className="font-bold text-ink">{t('portal.demoAccountLabel')}</p>
                  <dl className="mt-2 space-y-1 text-muted">
                    <div className="flex flex-wrap gap-1">
                      <dt className="font-semibold">{t('portal.email')}:</dt>
                      <dd>{demoAccount.email}</dd>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <dt className="font-semibold">{t('portal.password')}:</dt>
                      <dd>{demoAccount.password}</dd>
                    </div>
                  </dl>
                  <Link
                    className="mt-3 inline-flex min-h-touch items-center gap-1 font-bold text-brand underline underline-offset-2"
                    state={{
                      email: demoAccount.email,
                      password: demoAccount.password,
                      demoMode: true,
                    }}
                    to={`/login/${id}`}
                  >
                    {t('portal.useDemoAccount')}
                    <ArrowRight aria-hidden="true" size={15} />
                  </Link>
                </div>
              )}
            </article>
          );
        })}
      </section>

      {demoStatus === 'disabled' && import.meta.env.DEV && (
        <p className="mx-auto mt-6 max-w-3xl rounded-xl border border-border bg-surface p-4 text-center text-sm text-muted">
          {t('portal.demoDisabled')}
        </p>
      )}
      {demoStatus === 'error' && (
        <p
          className="mx-auto mt-6 max-w-3xl rounded-xl bg-rose-50 p-4 text-center text-sm text-rose-900"
          role="alert"
        >
          {t('portal.demoLookupError')}
        </p>
      )}
      {demoStatus === 'loading' && (
        <p className="mt-6 text-center text-sm text-muted" role="status">
          {t('portal.checkingDemo')}
        </p>
      )}
      <p className="mx-auto mt-6 max-w-3xl text-center text-xs leading-5 text-muted">
        {t('portal.demoSafety')}
      </p>
    </div>
  );
}
