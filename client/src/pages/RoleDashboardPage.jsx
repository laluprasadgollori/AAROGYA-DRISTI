import { Link, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../hooks/useAuth.js';
import { PatientDashboard } from './PatientPages.jsx';
import { DoctorDashboardPage } from './DoctorDashboardPage.jsx';
import { DemoDashboardPage } from './DemoDashboardPage.jsx';

export function RoleDashboardPage() {
  const { t } = useTranslation();
  const { user } = useAuth();

  if (user?.demoSession && ['patient', 'doctor', 'super_admin'].includes(user.role)) {
    return <DemoDashboardPage role={user.role} />;
  }
  if (user?.role === 'patient') return <PatientDashboard />;
  if (user?.role === 'doctor') return <DoctorDashboardPage />;
  if (user?.role === 'hospital_admin')
    return <Navigate replace to="/workspace/hospital_admin/console" />;
  if (user?.role === 'super_admin') return <Navigate replace to="/workspace/super_admin/console" />;

  const descriptions = {
    health_worker: 'dashboard.healthWorkerDescription',
    navigator: 'dashboard.navigatorDescription',
    district_officer: 'dashboard.districtOfficerDescription',
  };
  const actions = {
    health_worker: [
      {
        to: '/workspace/health_worker/registration',
        label: t('dashboard.openRegistration'),
      },
      {
        to: '/workspace/health_worker/screenings',
        label: t('dashboard.openScreenings'),
      },
    ],
    navigator: [
      {
        to: '/workspace/navigator/tasks',
        label: t('navigation.openQueue'),
      },
    ],
    district_officer: [
      {
        to: '/workspace/district_officer/district',
        label: t('district.openDashboard'),
      },
    ],
  };

  return (
    <section className="rounded-2xl border border-border bg-surface p-6 sm:p-8">
      <h2 className="text-xl font-bold">{t(`dashboard.${user.role}`)}</h2>
      <p className="mt-3 leading-7 text-muted">{t(descriptions[user.role])}</p>
      {actions[user.role]?.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-3">
          {actions[user.role].map(({ to, label }) => (
            <Link
              key={to}
              className="min-h-touch rounded-xl bg-brand px-4 py-3 font-semibold text-white"
              to={to}
            >
              {label}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

export function DashboardRedirect() {
  const { user } = useAuth();
  return <Navigate replace to={`/workspace/${user.role}`} />;
}
