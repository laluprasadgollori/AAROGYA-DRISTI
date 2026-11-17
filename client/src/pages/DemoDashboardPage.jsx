import { useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import {
  Activity,
  CalendarDays,
  ClipboardList,
  HeartPulse,
  Hospital,
  Search,
  Stethoscope,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  demoAppointments,
  demoDepartments,
  demoDoctors,
  demoHospitalsCount,
  demoPatients,
  demoPrescriptions,
  demoScreenings,
} from '../data/demoData.js';

const chartRanges = {
  week: [18, 24, 21, 33, 29, 42, 37],
  month: [24, 31, 28, 37, 34, 43, 39, 49, 44, 53, 47, 58],
  quarter: [32, 38, 35, 44, 41, 49, 46, 56, 51, 60, 57, 68],
};

const statusValues = ['all', 'scheduled', 'requested', 'completed'];

export function DemoDashboardPage({ role }) {
  const { t, i18n } = useTranslation();
  const [range, setRange] = useState('week');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const dateFormat = new Intl.DateTimeFormat(i18n.language, {
    month: 'short',
    day: 'numeric',
  });
  const filteredAppointments = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return demoAppointments.filter((appointment) => {
      const matchesSearch =
        !normalizedQuery ||
        `${appointment.patient} ${appointment.doctor} ${appointment.id}`
          .toLocaleLowerCase()
          .includes(normalizedQuery);
      return matchesSearch && (statusFilter === 'all' || appointment.status === statusFilter);
    });
  }, [query, statusFilter]);
  const filteredPatients = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return demoPatients.filter((patient) =>
      `${patient.name} ${patient.id}`.toLocaleLowerCase().includes(normalizedQuery),
    );
  }, [query]);

  function formatDate(dayOffset) {
    const appointmentDate = new Date();
    appointmentDate.setDate(appointmentDate.getDate() + dayOffset);
    return dateFormat.format(appointmentDate);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-accent/50 bg-brand-soft p-5">
        <div>
          <p className="font-extrabold tracking-wide text-brand">{t('demoDashboard.badge')}</p>
          <p className="mt-1 text-sm leading-6 text-muted">{t('demoDashboard.sampleData')}</p>
        </div>
        <p className="max-w-xl text-sm leading-6 text-muted">
          {t('demoDashboard.noClinicalPrediction')}
        </p>
      </div>

      {role === 'super_admin' && (
        <AdminDemoDashboard
          dateFormat={formatDate}
          filteredAppointments={filteredAppointments}
          onQueryChange={setQuery}
          onStatusChange={setStatusFilter}
          onRangeChange={setRange}
          query={query}
          range={range}
          statusFilter={statusFilter}
          t={t}
        />
      )}
      {role === 'doctor' && (
        <DoctorDemoDashboard
          dateFormat={formatDate}
          filteredPatients={filteredPatients}
          onQueryChange={setQuery}
          query={query}
          t={t}
        />
      )}
      {role === 'patient' && <PatientDemoDashboard dateFormat={formatDate} t={t} />}
    </div>
  );
}

function AdminDemoDashboard({
  dateFormat,
  filteredAppointments,
  onQueryChange,
  onStatusChange,
  onRangeChange,
  query,
  range,
  statusFilter,
  t,
}) {
  const stats = [
    { key: 'totalPatients', value: '1,250', Icon: Users },
    { key: 'totalDoctors', value: '48', Icon: Stethoscope },
    { key: 'totalHospitals', value: String(demoHospitalsCount), Icon: Hospital },
    { key: 'departments', value: String(demoDepartments.length), Icon: HeartPulse },
    { key: 'appointments', value: '186', Icon: CalendarDays },
    { key: 'pendingAppointments', value: '24', Icon: ClipboardList },
    { key: 'screenings', value: '540', Icon: Activity },
  ];

  return (
    <>
      <h2 className="text-xl font-bold text-ink">{t('demoDashboard.adminWelcome')}</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ key, value, Icon }) => (
          <StatCard Icon={Icon} key={key} label={t(`demoDashboard.${key}`)} value={value} />
        ))}
      </div>
      <ActivityChart onRangeChange={onRangeChange} range={range} t={t} />
      <section className="rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-ink">{t('demoDashboard.recentAppointments')}</h3>
            <p className="mt-1 text-sm text-muted">{t('demoDashboard.sampleData')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <SearchInput onChange={onQueryChange} query={query} t={t} />
            <label className="sr-only" htmlFor="demo-appointment-status">
              {t('demoDashboard.filterStatus')}
            </label>
            <select
              className="min-h-touch rounded-xl border-border bg-surface text-ink"
              id="demo-appointment-status"
              onChange={(event) => onStatusChange(event.target.value)}
              value={statusFilter}
            >
              {statusValues.map((status) => (
                <option key={status} value={status}>
                  {t(`demoDashboard.status.${status}`)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <AppointmentList
          appointments={filteredAppointments.slice(0, 6)}
          dateFormat={dateFormat}
          t={t}
        />
      </section>
      <div className="flex flex-wrap gap-3">
        <DashboardLink to="/workspace/super_admin/console" label={t('admin.console')} />
        <DashboardLink
          to="/workspace/super_admin/care-assignments"
          label={t('careManagement.title')}
        />
      </div>
    </>
  );
}

function DoctorDemoDashboard({ dateFormat, filteredPatients, onQueryChange, query, t }) {
  const stats = [
    { key: 'totalPatients', value: '32', Icon: Users },
    { key: 'todayAppointments', value: '6', Icon: CalendarDays },
    { key: 'pendingConsultations', value: '4', Icon: ClipboardList },
    { key: 'medicalRecords', value: '18', Icon: HeartPulse },
  ];
  return (
    <>
      <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6">
        <p className="text-sm font-bold uppercase tracking-wide text-brand">
          {t('demoDashboard.doctorWelcome')}
        </p>
        <h2 className="mt-2 text-2xl font-extrabold text-ink">Dr. Ananya Sharma</h2>
        <p className="mt-1 text-muted">
          {t('demoDashboard.department')}: {t('demoDashboard.oralOncology')} ·{' '}
          {t('demoDashboard.experience', { count: 8 })}
        </p>
      </section>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ key, value, Icon }) => (
          <StatCard Icon={Icon} key={key} label={t(`demoDashboard.${key}`)} value={value} />
        ))}
      </div>
      <section className="rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-ink">{t('demoDashboard.patientHistory')}</h3>
            <p className="mt-1 text-sm text-muted">{t('demoDashboard.sampleData')}</p>
          </div>
          <SearchInput onChange={onQueryChange} query={query} t={t} />
        </div>
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {filteredPatients.slice(0, 6).map((patient) => (
            <li className="rounded-xl border border-border bg-canvas p-3" key={patient.id}>
              <p className="font-semibold text-ink">{patient.name}</p>
              <p className="mt-1 text-sm text-muted">
                {patient.id} · {t('demoDashboard.age', { count: patient.age })}
              </p>
            </li>
          ))}
          {!filteredPatients.length && (
            <li className="text-sm text-muted" role="status">
              {t('demoDashboard.noPatients')}
            </li>
          )}
        </ul>
      </section>
      <section className="rounded-2xl border border-border bg-surface p-5">
        <h3 className="font-bold text-ink">{t('demoDashboard.recentScreenings')}</h3>
        <ul className="mt-3 divide-y divide-border">
          {demoScreenings.slice(0, 4).map((screening) => (
            <li
              className="flex flex-wrap items-center justify-between gap-2 py-3"
              key={screening.id}
            >
              <span className="font-medium text-ink">{screening.patient}</span>
              <span className="text-sm text-muted">
                {t(`demoDashboard.screeningStatus.${screening.status}`)}
              </span>
              <span className="w-full text-xs text-muted">{screening.note}</span>
            </li>
          ))}
        </ul>
      </section>
      <div className="flex flex-wrap gap-3">
        <DashboardLink to="/workspace/doctor/patients" label={t('doctorDashboard.myPatients')} />
        <DashboardLink
          to="/workspace/doctor/appointments"
          label={t('doctorDashboard.appointments')}
        />
        <DashboardLink to="/workspace/doctor/screenings" label={t('screening.doctorQueue')} />
      </div>
      <AppointmentList appointments={demoAppointments.slice(0, 4)} dateFormat={dateFormat} t={t} />
    </>
  );
}

function PatientDemoDashboard({ dateFormat, t }) {
  const patient = demoPatients[0];
  const appointments = demoAppointments.filter(
    (appointment) => appointment.patient === patient.name,
  );
  return (
    <>
      <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6">
        <p className="text-sm font-bold uppercase tracking-wide text-brand">
          {t('demoDashboard.patientWelcome')}
        </p>
        <h2 className="mt-2 text-2xl font-extrabold text-ink">
          {t('demoDashboard.welcome', { name: patient.name })}
        </h2>
        <p className="mt-2 text-muted">
          {t('demoDashboard.age', { count: patient.age })} ·{' '}
          {t('demoDashboard.patientId', { id: patient.id })}
        </p>
      </section>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          Icon={CalendarDays}
          label={t('demoDashboard.appointments')}
          value={appointments.length}
        />
        <StatCard
          Icon={Activity}
          label={t('demoDashboard.screenings')}
          value={demoScreenings.filter((item) => item.patient === patient.name).length}
        />
        <StatCard
          Icon={ClipboardList}
          label={t('demoDashboard.prescriptions')}
          value={demoPrescriptions.filter((item) => item.patient === patient.name).length}
        />
      </div>
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[
          ['/workspace/patient/appointments', 'demoDashboard.bookAppointment', CalendarDays],
          ['/workspace/patient/timeline', 'demoDashboard.screeningHistory', Activity],
          ['/workspace/patient/medical-records', 'demoDashboard.records', HeartPulse],
          ['/workspace/patient/prescriptions', 'demoDashboard.prescriptions', ClipboardList],
          ['/workspace/patient/content', 'demoDashboard.healthEducation', HeartPulse],
          ['/workspace/patient/ai-doctor', 'demoDashboard.aiAssistant', Stethoscope],
          ['/workspace/patient/profile', 'demoDashboard.profile', Users],
        ].map(([to, label, Icon]) => (
          <Link
            className="flex min-h-24 items-center gap-3 rounded-2xl border border-border bg-surface p-4 font-bold text-brand transition hover:-translate-y-0.5 hover:shadow-lg"
            key={to}
            to={to}
          >
            <Icon aria-hidden="true" size={22} />
            {t(label)}
          </Link>
        ))}
      </section>
      <section className="rounded-2xl border border-border bg-surface p-5">
        <h3 className="font-bold text-ink">{t('demoDashboard.recentAppointments')}</h3>
        <AppointmentList appointments={appointments} dateFormat={dateFormat} t={t} />
      </section>
      <p className="rounded-2xl border border-accent/50 bg-brand-soft p-4 text-sm leading-6 text-muted">
        {t('landing.precautionsDescription')}
      </p>
    </>
  );
}

function StatCard({ Icon, label, value }) {
  return (
    <article className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
      <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
        <Icon aria-hidden="true" size={20} />
      </span>
      <p className="mt-3 text-sm font-semibold text-muted">{label}</p>
      <p className="mt-1 text-2xl font-extrabold text-ink">{value}</p>
    </article>
  );
}

function ActivityChart({ onRangeChange, range, t }) {
  const values = chartRanges[range];
  const width = 560;
  const baseline = 132;
  const barWidth = values.length === 7 ? 44 : 28;
  const gap = (width - values.length * barWidth) / (values.length + 1);
  return (
    <section className="rounded-2xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-bold text-ink">{t('demoDashboard.chartTitle')}</h3>
          <p className="mt-1 text-sm text-muted">{t('demoDashboard.chartDescription')}</p>
        </div>
        <div aria-label={t('demoDashboard.chartPeriods')} className="flex gap-1" role="group">
          {['week', 'month', 'quarter'].map((value) => (
            <button
              aria-pressed={range === value}
              className={`min-h-touch rounded-lg px-3 text-sm font-semibold ${
                range === value ? 'bg-brand text-white' : 'text-muted hover:bg-brand-soft'
              }`}
              key={value}
              onClick={() => onRangeChange(value)}
              type="button"
            >
              {t(`demoDashboard.period${value[0].toUpperCase()}${value.slice(1)}`)}
            </button>
          ))}
        </div>
      </div>
      <svg
        aria-label={`${t('demoDashboard.chartTitle')}: ${values.join(', ')}`}
        className="mt-5 h-44 w-full overflow-visible"
        preserveAspectRatio="none"
        role="img"
        viewBox={`0 0 ${width} 160`}
      >
        <line x1="0" x2={width} y1={baseline} y2={baseline} stroke="var(--color-border)" />
        {values.map((value, index) => {
          const height = (value / Math.max(...values)) * 100;
          const x = gap + index * (barWidth + gap);
          return (
            <g key={`${range}-${index}`}>
              <rect
                fill="var(--color-brand)"
                height={height}
                rx="7"
                width={barWidth}
                x={x}
                y={baseline - height}
              />
              <text
                fill="var(--color-muted)"
                fontSize="10"
                textAnchor="middle"
                x={x + barWidth / 2}
                y="151"
              >
                {index + 1}
              </text>
            </g>
          );
        })}
      </svg>
    </section>
  );
}

function SearchInput({ onChange, query, t }) {
  return (
    <label className="relative block">
      <span className="sr-only">{t('demoDashboard.search')}</span>
      <Search
        aria-hidden="true"
        className="absolute left-3 top-1/2 -translate-y-1/2 text-muted"
        size={16}
      />
      <input
        className="min-h-touch w-full rounded-xl border-border bg-surface pl-9 pr-3 text-sm text-ink sm:w-56"
        onChange={(event) => onChange(event.target.value)}
        placeholder={t('demoDashboard.search')}
        type="search"
        value={query}
      />
    </label>
  );
}

function AppointmentList({ appointments, dateFormat, t }) {
  return (
    <ul className="mt-3 divide-y divide-border">
      {appointments.map((appointment) => (
        <li className="flex flex-wrap items-center justify-between gap-2 py-3" key={appointment.id}>
          <div>
            <p className="font-semibold text-ink">{appointment.patient}</p>
            <p className="mt-1 text-sm text-muted">{appointment.doctor}</p>
          </div>
          <span className="text-sm text-muted">{dateFormat(appointment.dayOffset)}</span>
          <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand">
            {t(`demoDashboard.status.${appointment.status}`)}
          </span>
        </li>
      ))}
      {!appointments.length && (
        <li className="py-4 text-sm text-muted" role="status">
          {t('demoDashboard.noAppointments')}
        </li>
      )}
    </ul>
  );
}

function DashboardLink({ label, to }) {
  return (
    <Link
      className="inline-flex min-h-touch items-center rounded-xl bg-brand px-4 font-semibold text-white hover:brightness-110"
      to={to}
    >
      {label}
    </Link>
  );
}

DemoDashboardPage.propTypes = {
  role: PropTypes.oneOf(['patient', 'doctor', 'super_admin']).isRequired,
};
