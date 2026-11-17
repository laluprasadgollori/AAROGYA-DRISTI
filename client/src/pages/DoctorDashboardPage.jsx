import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePatientLoad } from '../hooks/usePatientLoad.js';
import { doctorApi } from '../services/doctorApi.js';

const cardClass = 'rounded-2xl border border-border bg-surface p-5';
const linkClass =
  'min-h-touch rounded-xl border border-border bg-surface p-4 transition hover:border-brand hover:bg-brand-soft';

export function DoctorDashboardPage() {
  const { t } = useTranslation();
  const load = usePatientLoad(() => doctorApi.getDashboard(), []);

  if (load.isLoading) {
    return (
      <p className={cardClass} role="status">
        {t('doctorDashboard.loading')}
      </p>
    );
  }
  if (load.error) {
    return (
      <section className={cardClass}>
        <p role="alert">{t('doctorDashboard.loadError')}</p>
        <button
          className="mt-3 min-h-touch rounded-xl border border-border px-4"
          onClick={load.reload}
          type="button"
        >
          {t('doctorDashboard.retry')}
        </button>
      </section>
    );
  }

  const doctor = load.data.doctor;
  const overview = load.data.overview;
  const modules = [
    ['patients', 'doctorDashboard.myPatients', '/workspace/doctor/patients'],
    ['requests', 'doctorDashboard.appointmentRequests', '/workspace/doctor/appointments'],
    ['confirmed', 'doctorDashboard.confirmedAppointments', '/workspace/doctor/appointments'],
    ['records', 'doctorDashboard.patientRecords', '/workspace/doctor/patients'],
    ['consultations', 'doctorDashboard.consultationHistory', '/workspace/doctor/appointments'],
    ['prescriptions', 'doctorDashboard.prescriptions', '/workspace/doctor/patients'],
    ['availability', 'doctorDashboard.availability', '/workspace/doctor/appointments'],
    ['notifications', 'doctorDashboard.notifications', '/workspace/doctor'],
    ['settings', 'doctorDashboard.profileSettings', '/account'],
  ];

  return (
    <div className="grid gap-5">
      <section className={`${cardClass} bg-gradient-to-br from-[#064E3B] to-[#003B3B] text-white`}>
        <p className="font-semibold text-white/85">{t('doctorDashboard.welcome')}</p>
        <h1 className="mt-1 text-3xl font-extrabold">{doctor.name}</h1>
        <p className="mt-2 text-white/90">{t('doctorDashboard.dashboardIntro')}</p>
      </section>

      <section
        aria-label={t('doctorDashboard.profile')}
        className={`${cardClass} grid gap-4 sm:grid-cols-2 lg:grid-cols-3`}
      >
        <ProfileFact label={t('doctorDashboard.doctorId')} value={doctor.doctorId} />
        <ProfileFact label={t('doctorDashboard.qualification')} value={doctor.qualification} />
        <ProfileFact
          label={t('doctorDashboard.specialization')}
          value={doctor.specialization?.join(', ')}
        />
        <ProfileFact label={t('doctorDashboard.hospital')} value={doctor.hospitalName} />
        <ProfileFact label={t('doctorDashboard.department')} value={doctor.department} />
        <ProfileFact
          label={t('doctorDashboard.experience')}
          value={
            doctor.experienceYears == null
              ? null
              : t('doctorDashboard.years', { count: doctor.experienceYears })
          }
        />
      </section>

      <section
        aria-label={t('doctorDashboard.overview')}
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
      >
        <SummaryCard label={t('doctorDashboard.myPatients')} value={overview.assignedPatients} />
        <SummaryCard
          label={t('doctorDashboard.appointmentRequests')}
          value={overview.appointmentRequests}
        />
        <SummaryCard
          label={t('doctorDashboard.confirmedAppointments')}
          value={overview.confirmedAppointments}
        />
        <SummaryCard
          label={t('doctorDashboard.consultationHistory')}
          value={overview.consultationHistory}
        />
        <SummaryCard label={t('doctorDashboard.prescriptions')} value={overview.prescriptions} />
        <SummaryCard
          label={t('doctorDashboard.unreadNotifications')}
          value={overview.unreadNotifications}
        />
      </section>

      <section className={cardClass}>
        <h2 className="text-xl font-bold">{t('doctorDashboard.modules')}</h2>
        <nav
          aria-label={t('doctorDashboard.modules')}
          className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          {modules.map(([key, label, href]) => (
            <Link className={linkClass} key={key} to={href}>
              <span className="font-bold">{t(label)}</span>
              <span className="mt-1 block text-sm text-muted">
                {key === 'patients'
                  ? t('doctorDashboard.permissionHint')
                  : t('doctorDashboard.openModule')}
              </span>
            </Link>
          ))}
        </nav>
      </section>

      <section className={cardClass}>
        <h2 className="text-xl font-bold">{t('doctorDashboard.availability')}</h2>
        {!doctor.availability?.length ? (
          <p className="mt-3 text-muted">{t('doctorDashboard.noAvailability')}</p>
        ) : (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {doctor.availability.map((slot, index) => (
              <li
                className="rounded-xl bg-canvas p-3"
                key={`${slot.department}-${slot.startTime}-${index}`}
              >
                <strong>{slot.department}</strong>
                <p>
                  {t('doctorDashboard.weekdays', {
                    days: (slot.weekdays || [])
                      .map((day) => t(`doctorDashboard.days.${day}`))
                      .join(', '),
                  })}
                </p>
                <p>
                  {slot.startTime}–{slot.endTime} ·{' '}
                  {t('doctorDashboard.slotMinutes', { count: slot.slotLengthMinutes })}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ProfileFact({ label, value }) {
  return (
    <div className="rounded-xl bg-canvas p-3">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 font-semibold">{value || '—'}</p>
    </div>
  );
}
ProfileFact.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
};

function SummaryCard({ label, value }) {
  return (
    <article className={cardClass}>
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-3xl font-extrabold text-brand">{value}</p>
    </article>
  );
}
SummaryCard.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.number.isRequired,
};
