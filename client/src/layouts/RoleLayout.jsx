import PropTypes from 'prop-types';
import { useAuth } from '../hooks/useAuth.js';
import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { NavLink as Link, useLocation } from 'react-router-dom';

export function RoleLayout({ role, children }) {
  const { t } = useTranslation();
  const { signOut } = useAuth();
  const { pathname } = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-6 md:grid-cols-[15rem_1fr]">
      <aside
        aria-label={t(`roles.${role}`)}
        className="h-fit rounded-2xl border border-border bg-surface p-4 md:sticky md:top-24"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="px-3 py-2 text-sm font-bold uppercase tracking-wide text-brand">
            {t(`roles.${role}`)}
          </p>
          <button
            aria-controls="workspace-navigation"
            aria-expanded={mobileMenuOpen}
            aria-label={t(mobileMenuOpen ? 'roles.closeNavigation' : 'roles.openNavigation')}
            className="inline-flex min-h-touch min-w-touch items-center justify-center rounded-xl border border-border text-brand md:hidden"
            onClick={() => setMobileMenuOpen((open) => !open)}
            type="button"
          >
            {mobileMenuOpen ? (
              <X aria-hidden="true" size={20} />
            ) : (
              <Menu aria-hidden="true" size={20} />
            )}
          </button>
        </div>
        <nav
          aria-label={t('roles.workspaceNavigation')}
          className={`${mobileMenuOpen ? 'grid' : 'hidden'} max-h-[65vh] gap-1 overflow-y-auto md:grid md:max-h-none md:overflow-visible`}
          id="workspace-navigation"
        >
          <Link
            className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
            end
            to={`/workspace/${role}`}
          >
            {t('roles.dashboard')}
          </Link>
          {role === 'patient' &&
            [
              ['profile', 'patient.profile'],
              ['consent', 'consentCentre.title'],
              ['timeline', 'patient.timeline'],
              ['hospitals', 'patient.hospitalFinder'],
              ['appointments', 'patient.myAppointments'],
              ['medical-records', 'patient.medicalRecords'],
              ['prescriptions', 'patient.prescriptions'],
              ['reports', 'patient.reports'],
              ['reminders', 'patient.reminders'],
              ['content', 'patient.education'],
              ['ai-doctor', 'patient.aiAssistant'],
            ].map(([path, label]) => (
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                key={path}
                to={`/workspace/patient/${path}`}
              >
                {t(label)}
              </Link>
            ))}
          {role === 'doctor' && (
            <>
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                to="/workspace/doctor/patients"
              >
                {t('doctorDashboard.myPatients')}
              </Link>
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                to="/workspace/doctor/appointments"
              >
                {t('doctorDashboard.appointments')}
              </Link>
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                to="/workspace/doctor/model-transparency"
              >
                {t('modelTransparency.title')}
              </Link>
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                to="/workspace/doctor/queue"
              >
                {t('doctorCase.queueTitle')}
              </Link>
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                to="/workspace/doctor/appointments"
              >
                {t('video.doctorAppointments')}
              </Link>
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                to="/workspace/doctor/screenings"
              >
                {t('screening.doctorQueue')}
              </Link>
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                to="/workspace/doctor/diagnostics"
              >
                {t('oralScreening.diagnosticsTitle')}
              </Link>
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                to="/workspace/doctor/timeline"
              >
                {t('oralScreening.timelineTitle')}
              </Link>
            </>
          )}
          {role === 'health_worker' && (
            <>
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                to="/workspace/health_worker/registration"
              >
                {t('oralScreening.registrationTitle')}
              </Link>
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                to="/workspace/health_worker/screenings"
              >
                {t('screening.workerTitle')}
              </Link>
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                to="/workspace/health_worker/timeline"
              >
                {t('oralScreening.timelineTitle')}
              </Link>
            </>
          )}
          {role === 'navigator' && (
            <>
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                to="/workspace/navigator/diagnostics"
              >
                {t('oralScreening.diagnosticsTitle')}
              </Link>
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                to="/workspace/navigator/timeline"
              >
                {t('oralScreening.timelineTitle')}
              </Link>
            </>
          )}
          {role === 'super_admin' && (
            <>
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                to="/workspace/super_admin/model-transparency"
              >
                {t('modelTransparency.title')}
              </Link>
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                to="/workspace/super_admin/guided-demo"
              >
                {t('guidedDemo.title')}
              </Link>
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                to="/workspace/super_admin/console"
              >
                {t('admin.console')}
              </Link>
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                to="/workspace/super_admin/ai-settings"
              >
                {t('aiDoctor.adminTitle')}
              </Link>
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                to="/workspace/super_admin/care-assignments"
              >
                {t('careManagement.title')}
              </Link>
            </>
          )}
          {role === 'hospital_admin' && (
            <>
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                to="/workspace/hospital_admin/console"
              >
                {t('admin.console')}
              </Link>
              <Link
                className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
                to="/workspace/hospital_admin/care-assignments"
              >
                {t('careManagement.title')}
              </Link>
            </>
          )}
          <Link className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft" to="/account">
            {t('roles.navAccount')}
          </Link>
          <Link
            className="min-h-touch rounded-xl px-3 py-3 hover:bg-brand-soft"
            to="/account/sessions"
          >
            {t('roles.navSessions')}
          </Link>
          <button
            className="min-h-touch rounded-xl px-3 py-3 text-left hover:bg-brand-soft"
            onClick={() => signOut().catch(() => {})}
            type="button"
          >
            {t('auth.signOut')}
          </button>
        </nav>
      </aside>
      <section>
        <div className="mb-6">
          <h1 className="text-2xl font-bold">{t(`dashboard.${role}`)}</h1>
          <p className="mt-2 text-muted">{t('roles.description')}</p>
        </div>
        {children}
      </section>
    </div>
  );
}

RoleLayout.propTypes = {
  role: PropTypes.oneOf([
    'patient',
    'health_worker',
    'doctor',
    'navigator',
    'hospital_admin',
    'district_officer',
    'super_admin',
  ]).isRequired,
  children: PropTypes.node.isRequired,
};
