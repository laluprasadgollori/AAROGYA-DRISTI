import { useTranslation } from 'react-i18next';
import { Moon, Sun } from 'lucide-react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth.js';
import { ConnectivityBadge } from '../components/ConnectivityBadge.jsx';
import { LanguageSwitcher } from '../components/LanguageSwitcher.jsx';
import { SimulationBanner } from '../components/SimulationBanner.jsx';
import { ToastViewport } from '../components/ToastViewport.jsx';
import { PwaPrompts } from '../components/PwaPrompts.jsx';
import { SyncManager } from '../components/SyncManager.jsx';
import { showToast } from '../utils/toast.js';
import { NotificationCenter } from '../components/NotificationCenter.jsx';

export function AppLayout() {
  const { t } = useTranslation();
  const { signOut, user } = useAuth();
  const { pathname } = useLocation();
  const isHomePage = pathname === '/';
  const [isDark, setIsDark] = useState(
    () => window.localStorage.getItem('aarogya-theme') === 'dark',
  );

  useEffect(() => {
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  }, [isDark]);

  function toggleTheme() {
    const nextTheme = isDark ? 'light' : 'dark';
    setIsDark(nextTheme === 'dark');
    window.localStorage.setItem('aarogya-theme', nextTheme);
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <SimulationBanner />
      <PwaPrompts />
      <SyncManager />
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            className="min-h-touch inline-flex items-center text-lg font-bold text-brand"
            to="/"
          >
            <span className="mr-2 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-white">
              <span aria-hidden="true" className="text-xl">
                +
              </span>
            </span>
            {t('app.name')}
          </Link>
          {isHomePage && (
            <nav
              aria-label={t('home.primaryNavigation')}
              className="order-3 w-full lg:order-2 lg:w-auto"
            >
              <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
                {[
                  ['home.navHome', '#home'],
                  ['home.navAiDoctor', '#services'],
                  ['home.navServices', '#services'],
                  [
                    'home.navHospitals',
                    user?.role === 'patient'
                      ? '/workspace/patient/hospitals'
                      : user
                        ? '/dashboard'
                        : '/portals',
                  ],
                  ['home.navAbout', '#about'],
                  ['home.navResources', '#resources'],
                  ['home.navDepartments', '/departments'],
                  ['home.navContact', '#contact'],
                ].map(([label, target]) =>
                  target.startsWith('#') ? (
                    <a
                      className="inline-flex min-h-touch items-center text-sm font-semibold text-muted transition-colors hover:text-brand"
                      href={target}
                      key={label}
                    >
                      {t(label)}
                    </a>
                  ) : (
                    <Link
                      className="inline-flex min-h-touch items-center text-sm font-semibold text-muted transition-colors hover:text-brand"
                      key={label}
                      to={target}
                    >
                      {t(label)}
                    </Link>
                  ),
                )}
              </div>
            </nav>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <ConnectivityBadge />
            <LanguageSwitcher />
            {user && <NotificationCenter />}
            <Link
              className="min-h-touch inline-flex items-center rounded-xl border border-border px-3 font-semibold text-brand"
              to="/emergency"
            >
              {t('patient.emergency')}
            </Link>
            <Link
              className="min-h-touch inline-flex items-center rounded-xl border border-border px-3 font-semibold text-brand"
              to="/offline-storage"
            >
              {t('offline.manage')}
            </Link>
            {user ? (
              <>
                {user.demoSession && (
                  <span className="rounded-full bg-brand-soft px-3 py-2 text-xs font-extrabold tracking-wide text-brand">
                    {t('demoDashboard.badge')}
                  </span>
                )}
                <Link
                  className="min-h-touch inline-flex items-center rounded-xl px-3 font-semibold"
                  to="/account"
                >
                  {user.name}
                </Link>
                <button
                  className="min-h-touch rounded-xl border border-border px-3 font-semibold"
                  onClick={() => signOut().catch(() => showToast(t('errors.network')))}
                  type="button"
                >
                  {t('auth.signOut')}
                </button>
              </>
            ) : (
              <>
                <Link
                  className="min-h-touch inline-flex items-center rounded-xl px-3 font-semibold"
                  to="/portals"
                >
                  {t('auth.login')}
                </Link>
                {isHomePage && (
                  <Link
                    className="min-h-touch inline-flex items-center rounded-xl bg-brand px-4 font-semibold text-white transition-colors hover:opacity-90"
                    to="/register"
                  >
                    {t('home.register')}
                  </Link>
                )}
              </>
            )}
            <button
              aria-label={t('app.theme')}
              className="inline-flex min-h-touch min-w-touch items-center justify-center rounded-xl border border-border bg-surface text-ink"
              onClick={toggleTheme}
              type="button"
            >
              {isDark ? (
                <Sun aria-hidden="true" size={18} />
              ) : (
                <Moon aria-hidden="true" size={18} />
              )}
            </button>
          </div>
        </div>
      </header>
      <main>
        <Outlet />
      </main>
      <ToastViewport />
    </div>
  );
}
