import { useCallback, useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { hospitalAdminApi, superAdminApi } from '../services/adminApi.js';

const cardClass = 'rounded-2xl border border-border bg-surface p-5';
const inputClass = 'min-h-touch rounded-xl border border-border bg-canvas px-3 py-2';
const buttonClass =
  'min-h-touch rounded-xl bg-brand px-4 py-2 font-semibold text-white disabled:opacity-60';

function useConsoleData(loader) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const reload = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      setData(await loader());
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [loader]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, loading, error, reload, setData };
}

function PanelTabs({ tabs, active, onChange, t }) {
  return (
    <nav aria-label={t('admin.sections')} className="flex flex-wrap gap-2">
      {tabs.map((tab) => (
        <button
          aria-current={active === tab ? 'page' : undefined}
          className={`${inputClass} font-semibold ${active === tab ? 'border-brand text-brand' : ''}`}
          key={tab}
          onClick={() => onChange(tab)}
          type="button"
        >
          {t(`admin.tabs.${tab}`)}
        </button>
      ))}
    </nav>
  );
}
PanelTabs.propTypes = {
  tabs: PropTypes.arrayOf(PropTypes.string).isRequired,
  active: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
  t: PropTypes.func.isRequired,
};

function Empty({ children }) {
  return <p className={`${cardClass} text-muted`}>{children}</p>;
}
Empty.propTypes = { children: PropTypes.node.isRequired };

function MetricCards({ statistics }) {
  const { t } = useTranslation();
  const metrics = [
    ['totalPatients', statistics.totalPatients],
    ['totalDoctors', statistics.totalDoctors],
    ['totalHospitals', statistics.totalHospitals],
    ['totalHospitalAdmins', statistics.totalHospitalAdmins],
    ['totalAppointments', statistics.totalAppointments],
    ['pendingApprovals', statistics.pendingApprovals],
  ];
  return (
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {metrics.map(([key, value]) => (
        <div className={cardClass} key={key}>
          <dt className="text-sm text-muted">{t(`admin.metrics.${key}`)}</dt>
          <dd className="mt-2 text-3xl font-bold">{value ?? 0}</dd>
        </div>
      ))}
    </dl>
  );
}
MetricCards.propTypes = {
  statistics: PropTypes.shape({
    totalPatients: PropTypes.number,
    totalDoctors: PropTypes.number,
    totalHospitals: PropTypes.number,
    totalHospitalAdmins: PropTypes.number,
    totalAppointments: PropTypes.number,
    pendingApprovals: PropTypes.number,
  }).isRequired,
};

export function HospitalAdminConsolePage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState('overview');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [missedReasons, setMissedReasons] = useState({});
  const loader = useCallback(async () => {
    const [
      dashboard,
      profile,
      doctors,
      templates,
      blocks,
      appointments,
      statistics,
      patients,
      reports,
    ] = await Promise.all([
      hospitalAdminApi.getDashboard(),
      hospitalAdminApi.getProfile(),
      hospitalAdminApi.getDoctors(),
      hospitalAdminApi.getTemplates(),
      hospitalAdminApi.getBlocks(),
      hospitalAdminApi.getAppointments(),
      hospitalAdminApi.getStatistics(),
      hospitalAdminApi.getPatients(),
      hospitalAdminApi.getReports(),
    ]);
    return {
      dashboard: dashboard.statistics,
      hospital: profile.hospital,
      doctors: doctors.doctors,
      templates: templates.templates,
      blocks: blocks.blocks,
      appointments: appointments.appointments,
      statistics: statistics.statistics,
      patients: patients.patients,
      reports,
    };
  }, []);
  const view = useConsoleData(loader);
  const state = view.data;

  if (view.loading && !state)
    return (
      <p className={cardClass} role="status">
        {t('admin.loading')}
      </p>
    );
  if (view.error && !state) {
    return (
      <section className={cardClass}>
        <p role="alert">{t('admin.loadError')}</p>
        <button className={`${buttonClass} mt-3`} onClick={view.reload} type="button">
          {t('admin.retry')}
        </button>
      </section>
    );
  }

  return (
    <div className="grid gap-5">
      <PanelTabs
        active={tab}
        onChange={setTab}
        tabs={[
          'overview',
          'profile',
          'doctors',
          'departments',
          'slots',
          'appointments',
          'patients',
          'statistics',
        ]}
        t={t}
      />
      {message && (
        <p className={cardClass} role="status">
          {message}
        </p>
      )}
      {view.error && (
        <p className={cardClass} role="alert">
          {t('admin.refreshError')}
        </p>
      )}
      {tab === 'overview' && (
        <section className="grid gap-4">
          <h2 className="text-xl font-bold">{state.hospital.name}</h2>
          <MetricCards statistics={state.dashboard} />
          <p className={cardClass}>{t('admin.hospitalScopeNotice')}</p>
        </section>
      )}
      {tab === 'profile' && (
        <section className={cardClass}>
          <h2 className="text-xl font-bold">{t('admin.hospitalProfile')}</h2>
          <form
            className="mt-4 grid gap-3 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              const formElement = event.currentTarget;
              const form = new FormData(formElement);
              const profile = {
                name: form.get('name'),
                phone: form.get('phone') || undefined,
                contactPerson: form.get('contactPerson') || undefined,
                contactEmail: form.get('contactEmail') || undefined,
                address: {
                  village: form.get('village') || undefined,
                  city: form.get('city') || undefined,
                  mandal: form.get('mandal') || undefined,
                  district: form.get('district') || undefined,
                  state: form.get('state') || undefined,
                },
                ...(form.get('longitude') !== '' && form.get('latitude') !== ''
                  ? {
                      location: {
                        type: 'Point',
                        coordinates: [Number(form.get('longitude')), Number(form.get('latitude'))],
                      },
                    }
                  : {}),
                departments: String(form.get('departments') || '')
                  .split(',')
                  .map((item) => item.trim())
                  .filter(Boolean),
                facilities: String(form.get('facilities') || '')
                  .split(',')
                  .map((item) => item.trim())
                  .filter(Boolean),
                openingHours: Object.fromEntries(
                  [
                    'monday',
                    'tuesday',
                    'wednesday',
                    'thursday',
                    'friday',
                    'saturday',
                    'sunday',
                  ].map((day) => [day, form.get(`hours_${day}`) || undefined]),
                ),
              };
              setBusy(true);
              hospitalAdminApi
                .updateProfile(profile)
                .then(() => {
                  setMessage(t('admin.saved'));
                  view.reload();
                })
                .catch(() => setMessage(t('admin.actionError')))
                .finally(() => setBusy(false));
            }}
          >
            <label className="grid gap-1 font-semibold">
              {t('admin.name')}
              <input
                className={inputClass}
                defaultValue={state.hospital.name}
                maxLength={180}
                name="name"
                required
              />
            </label>
            <label className="grid gap-1 font-semibold sm:col-span-2">
              {t('admin.facilities')}
              <input
                className={inputClass}
                defaultValue={state.hospital.facilities?.join(', ')}
                name="facilities"
              />
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.phone')}
              <input className={inputClass} defaultValue={state.hospital.phone} name="phone" />
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.contactPerson')}
              <input
                className={inputClass}
                defaultValue={state.hospital.contactPerson}
                name="contactPerson"
              />
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.contactEmail')}
              <input
                className={inputClass}
                defaultValue={state.hospital.contactEmail}
                name="contactEmail"
                type="email"
              />
            </label>
            {['village', 'city', 'mandal', 'district', 'state'].map((field) => (
              <label className="grid gap-1 font-semibold" key={field}>
                {t(`admin.${field}`)}
                <input
                  className={inputClass}
                  defaultValue={state.hospital.address?.[field]}
                  name={field}
                />
              </label>
            ))}
            <label className="grid gap-1 font-semibold">
              {t('admin.longitude')}
              <input
                className={inputClass}
                defaultValue={state.hospital.location?.coordinates?.[0]}
                max="180"
                min="-180"
                name="longitude"
                step="any"
                type="number"
              />
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.latitude')}
              <input
                className={inputClass}
                defaultValue={state.hospital.location?.coordinates?.[1]}
                max="90"
                min="-90"
                name="latitude"
                step="any"
                type="number"
              />
            </label>
            <label className="grid gap-1 font-semibold sm:col-span-2">
              {t('admin.departments')}
              <input
                className={inputClass}
                defaultValue={state.hospital.departments?.join(', ')}
                name="departments"
              />
            </label>
            <fieldset className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
              <legend className="font-bold">{t('admin.openingHours')}</legend>
              {['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map(
                (day) => (
                  <label className="grid gap-1 font-semibold" key={day}>
                    {t(`admin.days.${day}`)}
                    <input
                      className={inputClass}
                      defaultValue={state.hospital.openingHours?.[day]}
                      name={`hours_${day}`}
                      placeholder="09:00-17:00"
                    />
                  </label>
                ),
              )}
            </fieldset>
            <button className={buttonClass} disabled={busy} type="submit">
              {t('admin.save')}
            </button>
          </form>
        </section>
      )}
      {tab === 'departments' && (
        <section className={cardClass}>
          <h2 className="text-xl font-bold">{t('admin.departmentsTitle')}</h2>
          <p className="mt-2 text-sm text-muted">{t('admin.departmentHelp')}</p>
          <form
            className="mt-4 grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              const departments = String(new FormData(event.currentTarget).get('departments') || '')
                .split(',')
                .map((item) => item.trim())
                .filter(Boolean);
              setBusy(true);
              hospitalAdminApi
                .updateProfile({ departments })
                .then(() => {
                  setMessage(t('admin.saved'));
                  view.reload();
                })
                .catch(() => setMessage(t('admin.actionError')))
                .finally(() => setBusy(false));
            }}
          >
            <label className="grid gap-1 font-semibold">
              {t('admin.departments')}
              <input
                className={inputClass}
                defaultValue={state.hospital.departments?.join(', ')}
                name="departments"
              />
            </label>
            <button className={buttonClass} disabled={busy} type="submit">
              {t('admin.save')}
            </button>
          </form>
        </section>
      )}
      {tab === 'doctors' && (
        <section className="grid gap-4">
          <div className={cardClass}>
            <h2 className="text-xl font-bold">{t('admin.doctors')}</h2>
            <form
              className="mt-4 grid gap-3 sm:grid-cols-2"
              onSubmit={(event) => {
                event.preventDefault();
                const formElement = event.currentTarget;
                const form = new FormData(formElement);
                const doctor = Object.fromEntries(form.entries());
                if (!doctor.phone) delete doctor.phone;
                if (!doctor.department) delete doctor.department;
                doctor.specialities = String(doctor.specialities)
                  .split(',')
                  .map((item) => item.trim())
                  .filter(Boolean);
                setBusy(true);
                hospitalAdminApi
                  .createDoctor(doctor)
                  .then((result) => {
                    setMessage(
                      t('admin.temporaryPassword', { password: result.temporaryPassword }),
                    );
                    formElement.reset();
                    view.reload();
                  })
                  .catch(() => setMessage(t('admin.actionError')))
                  .finally(() => setBusy(false));
              }}
            >
              <label className="grid gap-1 font-semibold">
                {t('admin.name')}
                <input className={inputClass} name="name" required />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.email')}
                <input className={inputClass} name="email" required type="email" />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.phone')}
                <input className={inputClass} name="phone" />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.doctorType')}
                <select className={inputClass} name="doctorType">
                  <option value="medical_officer">{t('admin.medicalOfficer')}</option>
                  <option value="specialist">{t('admin.specialist')}</option>
                </select>
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.qualification')}
                <input className={inputClass} name="qualification" required />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.specialities')}
                <input className={inputClass} name="specialities" required />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.department')}
                <select className={inputClass} name="department">
                  <option value="">{t('admin.selectDepartment')}</option>
                  {state.hospital.departments?.map((department) => (
                    <option key={department} value={department}>
                      {department}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.registrationNumber')}
                <input className={inputClass} name="registrationNumber" />
              </label>
              <button className={buttonClass} disabled={busy} type="submit">
                {t('admin.createDoctor')}
              </button>
            </form>
          </div>
          <ul className="grid gap-3">
            {state.doctors.map((doctor) => (
              <li
                className={`${cardClass} flex flex-wrap items-center justify-between gap-3`}
                key={doctor.id}
              >
                <div>
                  <h3 className="font-bold">{doctor.name}</h3>
                  <p className="text-sm text-muted">
                    {doctor.email} · {doctor.profile?.qualification || doctor.doctorType}
                  </p>
                  <p className="text-sm text-muted">{t('admin.mfaRequired')}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    className={inputClass}
                    onClick={() => {
                      const qualification = window.prompt(
                        t('admin.editQualificationPrompt'),
                        doctor.profile?.qualification || '',
                      );
                      if (qualification?.trim())
                        hospitalAdminApi
                          .updateDoctor(doctor.id, { qualification: qualification.trim() })
                          .then(view.reload)
                          .catch(() => setMessage(t('admin.actionError')));
                    }}
                    type="button"
                  >
                    {t('admin.edit')}
                  </button>
                  <button
                    className={inputClass}
                    onClick={() =>
                      hospitalAdminApi
                        .updateDoctorStatus(doctor.id, !doctor.isActive)
                        .then(view.reload)
                        .catch(() => setMessage(t('admin.actionError')))
                    }
                    type="button"
                  >
                    {doctor.isActive ? t('admin.deactivate') : t('admin.activate')}
                  </button>
                </div>
              </li>
            ))}
            {!state.doctors.length && <Empty>{t('admin.noDoctors')}</Empty>}
          </ul>
        </section>
      )}
      {tab === 'slots' && (
        <section className="grid gap-4">
          <div className={cardClass}>
            <h2 className="text-xl font-bold">{t('admin.slotTemplates')}</h2>
            <form
              className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                const data = Object.fromEntries(form.entries());
                if (!data.doctorRef) delete data.doctorRef;
                data.weekdays = data.weekdays.split(',').map(Number);
                data.slotLengthMinutes = Number(data.slotLengthMinutes);
                data.capacity = Number(data.capacity);
                hospitalAdminApi
                  .createTemplate(data)
                  .then(() => {
                    setMessage(t('admin.saved'));
                    view.reload();
                  })
                  .catch(() => setMessage(t('admin.actionError')));
              }}
            >
              <label className="grid gap-1 font-semibold">
                {t('admin.department')}
                <input className={inputClass} name="department" required />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.doctor')}
                <select className={inputClass} name="doctorRef">
                  <option value="">{t('admin.allDoctors')}</option>
                  {state.doctors.map((doctor) => (
                    <option key={doctor.id} value={doctor.id}>
                      {doctor.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.weekdays')}
                <input className={inputClass} defaultValue="1,2,3,4,5" name="weekdays" />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.startTime')}
                <input
                  className={inputClass}
                  defaultValue="09:00"
                  name="startTime"
                  required
                  type="time"
                />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.endTime')}
                <input
                  className={inputClass}
                  defaultValue="17:00"
                  name="endTime"
                  required
                  type="time"
                />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.slotLength')}
                <input
                  className={inputClass}
                  defaultValue="20"
                  min="5"
                  name="slotLengthMinutes"
                  required
                  type="number"
                />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.capacity')}
                <input
                  className={inputClass}
                  defaultValue="1"
                  max="1"
                  min="1"
                  name="capacity"
                  required
                  type="number"
                />
              </label>
              <button className={buttonClass} type="submit">
                {t('admin.addTemplate')}
              </button>
            </form>
          </div>
          <ul className="grid gap-2">
            {state.templates.map((template) => (
              <li
                className={`${cardClass} flex flex-wrap items-center justify-between gap-3`}
                key={template._id}
              >
                <span>
                  {template.department} · {template.startTime}–{template.endTime} ·{' '}
                  {template.slotLengthMinutes} {t('admin.minutes')} ·{' '}
                  {template.doctorRef?.name || t('admin.allDoctors')}
                </span>
                <button
                  className={inputClass}
                  onClick={() =>
                    hospitalAdminApi
                      .deactivateTemplate(template._id)
                      .then(view.reload)
                      .catch(() => setMessage(t('admin.actionError')))
                  }
                  type="button"
                >
                  {t('admin.deactivate')}
                </button>
              </li>
            ))}
          </ul>
          <div className={cardClass}>
            <h2 className="text-xl font-bold">{t('admin.slotBlocks')}</h2>
            <form
              className="mt-4 grid gap-3 sm:grid-cols-2"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                const block = Object.fromEntries(form.entries());
                if (!block.doctorRef) delete block.doctorRef;
                hospitalAdminApi
                  .createBlock(block)
                  .then(() => {
                    setMessage(t('admin.saved'));
                    view.reload();
                  })
                  .catch(() => setMessage(t('admin.actionError')));
              }}
            >
              <label className="grid gap-1 font-semibold">
                {t('admin.doctor')}
                <select className={inputClass} name="doctorRef">
                  <option value="">{t('admin.allDoctors')}</option>
                  {state.doctors.map((doctor) => (
                    <option key={doctor.id} value={doctor.id}>
                      {doctor.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.reason')}
                <input className={inputClass} name="reason" required />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.startsAt')}
                <input className={inputClass} name="startsAt" required type="datetime-local" />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.endsAt')}
                <input className={inputClass} name="endsAt" required type="datetime-local" />
              </label>
              <button className={buttonClass} type="submit">
                {t('admin.addBlock')}
              </button>
            </form>
          </div>
          <ul className="grid gap-2">
            {state.blocks.map((block) => (
              <li
                className={`${cardClass} flex items-center justify-between gap-3`}
                key={block._id}
              >
                <span>
                  {new Date(block.startsAt).toLocaleString()} –{' '}
                  {new Date(block.endsAt).toLocaleString()} · {block.reason}
                </span>
                <button
                  className={inputClass}
                  onClick={() =>
                    hospitalAdminApi
                      .deleteBlock(block._id)
                      .then(view.reload)
                      .catch(() => setMessage(t('admin.actionError')))
                  }
                  type="button"
                >
                  {t('admin.remove')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {tab === 'patients' && (
        <section className="grid gap-3">
          <div className={cardClass}>
            <h2 className="text-xl font-bold">{t('admin.authorizedPatients')}</h2>
            <p className="mt-2 text-sm text-muted">{t('admin.patientDirectoryPrivacy')}</p>
          </div>
          {state.patients.map((patient) => (
            <article className={cardClass} key={patient.id}>
              <h3 className="font-bold">{patient.name}</h3>
              <p className="text-sm text-muted">
                {patient.patientCode} · {patient.village}
              </p>
            </article>
          ))}
          {!state.patients.length && <Empty>{t('admin.noPatients')}</Empty>}
        </section>
      )}
      {tab === 'appointments' && (
        <section className={cardClass}>
          <h2 className="text-xl font-bold">{t('admin.appointments')}</h2>
          <form
            className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const filters = Object.fromEntries(form.entries());
              Object.keys(filters).forEach((key) => {
                if (!filters[key]) delete filters[key];
              });
              hospitalAdminApi
                .getAppointments(filters)
                .then((result) =>
                  view.setData((current) => ({ ...current, appointments: result.appointments })),
                )
                .catch(() => setMessage(t('admin.actionError')));
            }}
          >
            <label className="grid gap-1 font-semibold">
              {t('admin.fromDate')}
              <input className={inputClass} name="from" type="date" />
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.toDate')}
              <input className={inputClass} name="to" type="date" />
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.department')}
              <input className={inputClass} name="department" />
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.doctor')}
              <select className={inputClass} name="doctorRef">
                <option value="">{t('admin.allDoctors')}</option>
                {state.doctors.map((doctor) => (
                  <option key={doctor.id} value={doctor.id}>
                    {doctor.name}
                  </option>
                ))}
              </select>
            </label>
            <button className={buttonClass} type="submit">
              {t('admin.applyFilters')}
            </button>
          </form>
          <ul className="mt-4 grid gap-3">
            {state.appointments.map((appointment) => (
              <li className="rounded-xl border border-border p-4" key={appointment._id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold">
                      {appointment.patientRef?.name || t('admin.patient')}
                    </h3>
                    <p>
                      {new Date(appointment.startsAt).toLocaleString()} · {appointment.department}
                    </p>
                    <p className="text-sm text-muted">
                      {appointment.doctorRef?.name} · {t(`admin.statuses.${appointment.status}`)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {appointment.status === 'requested' && (
                      <button
                        className={inputClass}
                        onClick={() =>
                          hospitalAdminApi
                            .updateAppointment(appointment._id, { action: 'confirm' })
                            .then(view.reload)
                            .catch(() => setMessage(t('admin.actionError')))
                        }
                        type="button"
                      >
                        {t('admin.confirm')}
                      </button>
                    )}
                    {['requested', 'scheduled'].includes(appointment.status) && (
                      <button
                        className={inputClass}
                        onClick={() =>
                          hospitalAdminApi
                            .updateAppointment(appointment._id, { action: 'attended' })
                            .then(view.reload)
                            .catch(() => setMessage(t('admin.actionError')))
                        }
                        type="button"
                      >
                        {t('admin.markAttended')}
                      </button>
                    )}
                    {['requested', 'scheduled'].includes(appointment.status) && (
                      <>
                        <label className="grid gap-1 text-sm font-semibold">
                          {t('admin.missedReasonPrompt')}
                          <select
                            className={inputClass}
                            onChange={(event) =>
                              setMissedReasons({
                                ...missedReasons,
                                [appointment._id]: event.target.value,
                              })
                            }
                            value={missedReasons[appointment._id] || ''}
                          >
                            <option value="">{t('admin.chooseMissedReason')}</option>
                            {[
                              'unable_to_attend',
                              'transport_unavailable',
                              'schedule_conflict',
                              'could_not_contact',
                              'other',
                            ].map((reason) => (
                              <option key={reason} value={reason}>
                                {t(`admin.missedReasons.${reason}`)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button
                          className={inputClass}
                          disabled={!missedReasons[appointment._id]}
                          onClick={() =>
                            hospitalAdminApi
                              .updateAppointment(appointment._id, {
                                action: 'missed',
                                missedReason: missedReasons[appointment._id],
                              })
                              .then(view.reload)
                              .catch(() => setMessage(t('admin.actionError')))
                          }
                          type="button"
                        >
                          {t('admin.markMissed')}
                        </button>
                      </>
                    )}
                    {['requested', 'scheduled'].includes(appointment.status) && (
                      <button
                        className={inputClass}
                        onClick={() => {
                          const date = window.prompt(
                            t('admin.reschedulePrompt'),
                            new Date(appointment.startsAt).toISOString().slice(0, 16),
                          );
                          if (date)
                            hospitalAdminApi
                              .updateAppointment(appointment._id, {
                                action: 'reschedule',
                                startsAt: new Date(date).toISOString(),
                              })
                              .then(view.reload)
                              .catch(() => setMessage(t('admin.actionError')));
                        }}
                        type="button"
                      >
                        {t('admin.reschedule')}
                      </button>
                    )}
                    <button
                      className={inputClass}
                      onClick={() =>
                        hospitalAdminApi
                          .getAppointmentSlip(appointment._id)
                          .then((blob) => {
                            const url = URL.createObjectURL(blob);
                            window.open(url, '_blank', 'noopener,noreferrer');
                            window.setTimeout(() => URL.revokeObjectURL(url), 60000);
                          })
                          .catch(() => setMessage(t('admin.actionError')))
                      }
                      type="button"
                    >
                      {t('admin.printSlip')}
                    </button>
                  </div>
                </div>
              </li>
            ))}
            {!state.appointments.length && <Empty>{t('admin.noAppointments')}</Empty>}
          </ul>
        </section>
      )}
      {tab === 'statistics' && (
        <section className="grid gap-4">
          <div className={cardClass}>
            <h2 className="text-xl font-bold">{t('admin.hospitalReports')}</h2>
            <p className="mt-3">
              {t('admin.totalBookings')}: {state.statistics.totalAppointments}
            </p>
            <p>
              {t('admin.pendingApprovals')}: {state.statistics.pendingApprovals}
            </p>
          </div>
          <Chart
            title={t('admin.bookingsPerMonth')}
            items={state.reports.appointmentsByMonth.map((item) => ({
              label: item._id,
              value: item.count,
            }))}
          />
          <Chart
            title={t('admin.bookingsByDepartment')}
            items={state.reports.appointmentsByDepartment.map((item) => ({
              label: item._id,
              value: item.count,
            }))}
          />
        </section>
      )}
      {busy && <p role="status">{t('admin.saving')}</p>}
    </div>
  );
}

function Chart({ title, items }) {
  const { t } = useTranslation();
  const max = Math.max(1, ...items.map(({ value }) => value));
  return (
    <section aria-label={title} className={cardClass} role="img">
      <h3 className="font-bold">{title}</h3>
      {!items.length && <p className="mt-2 text-muted">{t('admin.noStatistics')}</p>}
      <ul className="mt-3 grid gap-2">
        {items.map((item) => (
          <li
            className="grid grid-cols-[minmax(6rem,10rem)_1fr_auto] items-center gap-2 text-sm"
            key={item.label}
          >
            <span className="truncate">{item.label}</span>
            <span aria-hidden="true" className="h-3 rounded bg-brand-soft">
              <span
                className="block h-3 rounded bg-brand"
                style={{ width: `${Math.max(3, (item.value / max) * 100)}%` }}
              />
            </span>
            <span>{item.value}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
Chart.propTypes = {
  title: PropTypes.string.isRequired,
  items: PropTypes.arrayOf(
    PropTypes.shape({ label: PropTypes.string.isRequired, value: PropTypes.number.isRequired }),
  ).isRequired,
};

export function SuperAdminConsolePage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState('overview');
  const [search, setSearch] = useState('');
  const [roleChoices, setRoleChoices] = useState({});
  const [hospitalChoices, setHospitalChoices] = useState({});
  const [doctorHospitalId, setDoctorHospitalId] = useState('');
  const [doctorDepartment, setDoctorDepartment] = useState('');
  const [auditFilters, setAuditFilters] = useState({});
  const [feedback, setFeedback] = useState('');
  const [demoCredentials, setDemoCredentials] = useState([]);
  const [busy, setBusy] = useState(false);
  const loader = useCallback(async () => {
    const [
      dashboard,
      statistics,
      hospitals,
      users,
      doctors,
      patients,
      appointments,
      qr,
      video,
      reports,
      settings,
      health,
      audit,
      permissions,
    ] = await Promise.all([
      superAdminApi.getDashboard(),
      superAdminApi.getStatistics(),
      superAdminApi.getHospitals(),
      superAdminApi.getUsers(),
      superAdminApi.getDoctors(),
      superAdminApi.getPatients(),
      superAdminApi.getAppointments(),
      superAdminApi.getQrSummary(),
      superAdminApi.getVideoSummary(),
      superAdminApi.getReports(),
      superAdminApi.getSettings(),
      superAdminApi.getSystemHealth(),
      superAdminApi.getAudit({ limit: 50 }),
      superAdminApi.getPermissions(),
    ]);
    return {
      dashboard: dashboard.statistics,
      statistics: statistics.statistics,
      hospitals: hospitals.hospitals,
      users: users.users,
      doctors: doctors.doctors,
      patients: patients.patients,
      appointments: appointments.appointments,
      qr,
      video,
      reports,
      settings: settings.configuration,
      health,
      audit: audit.entries,
      permissions: permissions.permissions,
    };
  }, []);
  const view = useConsoleData(loader);

  async function refreshUsers(value = search) {
    try {
      const result = await superAdminApi.getUsers({ search: value });
      view.setData((current) => ({ ...current, users: result.users }));
    } catch {
      setFeedback(t('admin.actionError'));
    }
  }

  if (view.loading && !view.data)
    return (
      <p className={cardClass} role="status">
        {t('admin.loading')}
      </p>
    );
  if (view.error && !view.data)
    return (
      <section className={cardClass}>
        <p role="alert">{t('admin.loadError')}</p>
        <button className={`${buttonClass} mt-3`} onClick={view.reload} type="button">
          {t('admin.retry')}
        </button>
      </section>
    );
  const state = view.data;

  return (
    <div className="grid gap-5">
      <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 font-bold text-amber-950">
        {t('admin.demoMode')}
      </p>
      <PanelTabs
        active={tab}
        onChange={setTab}
        tabs={[
          'overview',
          'hospitals',
          'doctors',
          'patients',
          'appointments',
          'departments',
          'qr',
          'video',
          'reports',
          'users',
          'ai',
          'settings',
          'health',
          'audit',
          'demo',
          'permissions',
        ]}
        t={t}
      />
      {feedback && (
        <p className={cardClass} role="status">
          {feedback}
        </p>
      )}
      {tab === 'overview' && (
        <section className="grid gap-4">
          <h2 className="text-xl font-bold">{t('admin.platformAnalytics')}</h2>
          <MetricCards statistics={state.dashboard} />
          <Chart
            title={t('admin.appointmentsByMonth')}
            items={state.statistics.appointmentsByMonth.map((item) => ({
              label: item._id,
              value: item.count,
            }))}
          />
          <section className={cardClass}>
            <h3 className="font-bold">{t('admin.recentActivities')}</h3>
            <ul className="mt-3 grid gap-2">
              {state.dashboard.recentActivities.map((activity, index) => (
                <li className="border-t border-border pt-2" key={`${activity.occurredAt}-${index}`}>
                  {activity.role} · {activity.action} · {activity.resource} ·{' '}
                  {new Date(activity.occurredAt).toLocaleString()}
                </li>
              ))}
              {!state.dashboard.recentActivities.length && <li>{t('admin.noActivities')}</li>}
            </ul>
          </section>
        </section>
      )}
      {tab === 'hospitals' && (
        <section className="grid gap-4">
          <div className={cardClass}>
            <h2 className="text-xl font-bold">{t('admin.hospitalRegistry')}</h2>
            <form
              className="mt-4 grid gap-3 sm:grid-cols-2"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                const formElement = event.currentTarget;
                const hospital = Object.fromEntries(form.entries());
                if (!hospital.phone) delete hospital.phone;
                if (!hospital.contactEmail) delete hospital.contactEmail;
                if (!hospital.contactPerson) delete hospital.contactPerson;
                const longitude = hospital.longitude;
                const latitude = hospital.latitude;
                delete hospital.longitude;
                delete hospital.latitude;
                if (longitude !== '' && latitude !== '') {
                  hospital.location = {
                    type: 'Point',
                    coordinates: [Number(longitude), Number(latitude)],
                  };
                } else if (longitude !== '' || latitude !== '') {
                  setFeedback(t('admin.locationCoordinatesRequired'));
                  return;
                }
                hospital.address = {
                  village: hospital.village || undefined,
                  city: hospital.city || undefined,
                  mandal: hospital.mandal || undefined,
                  district: hospital.district || undefined,
                  state: hospital.state || undefined,
                  pinCode: hospital.pinCode || undefined,
                };
                delete hospital.village;
                delete hospital.city;
                delete hospital.mandal;
                delete hospital.district;
                delete hospital.state;
                delete hospital.pinCode;
                hospital.departments = String(hospital.departments || '')
                  .split(',')
                  .map((item) => item.trim())
                  .filter(Boolean);
                hospital.facilities = String(hospital.facilities || '')
                  .split(',')
                  .map((item) => item.trim())
                  .filter(Boolean);
                superAdminApi
                  .createHospital(hospital)
                  .then(() => {
                    setFeedback(t('admin.saved'));
                    formElement.reset();
                    view.reload();
                  })
                  .catch(() => setFeedback(t('admin.actionError')));
              }}
            >
              <label className="grid gap-1 font-semibold">
                {t('admin.code')}
                <input className={inputClass} name="code" required />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.name')}
                <input className={inputClass} name="name" required />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.hospitalType')}
                <select className={inputClass} name="type">
                  <option value="phc">PHC</option>
                  <option value="community_health_centre">CHC</option>
                  <option value="district_hospital">{t('admin.districtHospital')}</option>
                  <option value="other">{t('admin.other')}</option>
                </select>
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.phone')}
                <input className={inputClass} name="phone" />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.contactPerson')}
                <input className={inputClass} name="contactPerson" />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.contactEmail')}
                <input className={inputClass} name="contactEmail" type="email" />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.village')}
                <input className={inputClass} name="village" />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.city')}
                <input className={inputClass} name="city" />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.district')}
                <input className={inputClass} name="district" />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.mandal')}
                <input className={inputClass} name="mandal" />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.state')}
                <input className={inputClass} name="state" />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.pinCode')}
                <input
                  className={inputClass}
                  inputMode="numeric"
                  maxLength={6}
                  name="pinCode"
                  pattern="[0-9]{6}"
                />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.longitude')}
                <input
                  className={inputClass}
                  max="180"
                  min="-180"
                  name="longitude"
                  step="any"
                  type="number"
                />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.latitude')}
                <input
                  className={inputClass}
                  max="90"
                  min="-90"
                  name="latitude"
                  step="any"
                  type="number"
                />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.departments')}
                <input className={inputClass} name="departments" />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.facilities')}
                <input className={inputClass} name="facilities" />
              </label>
              <button className={buttonClass} type="submit">
                {t('admin.createHospital')}
              </button>
            </form>
          </div>
          <ul className="grid gap-3">
            {state.hospitals.map((hospital) => (
              <li className={`${cardClass} grid gap-3 sm:grid-cols-[1fr_auto]`} key={hospital._id}>
                <div>
                  <h3 className="font-bold">{hospital.name}</h3>
                  <p className="text-sm text-muted">
                    {hospital.code} · {hospital.address?.district} ·{' '}
                    {hospital.isActive ? t('admin.active') : t('admin.inactive')} ·{' '}
                    {hospital.isVerified ? t('admin.verified') : t('admin.unverified')}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <details className="rounded-xl border border-border p-3">
                    <summary className="cursor-pointer font-semibold">{t('admin.edit')}</summary>
                    <form
                      className="mt-3 grid gap-3"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const values = Object.fromEntries(
                          new FormData(event.currentTarget).entries(),
                        );
                        const update = {
                          name: values.name,
                          type: values.type,
                          phone: values.phone || undefined,
                          contactPerson: values.contactPerson || undefined,
                          contactEmail: values.contactEmail || undefined,
                          address: {
                            village: values.village || undefined,
                            city: values.city || undefined,
                            mandal: values.mandal || undefined,
                            district: values.district || undefined,
                            state: values.state || undefined,
                            pinCode: values.pinCode || undefined,
                          },
                          departments: String(values.departments || '')
                            .split(',')
                            .map((item) => item.trim())
                            .filter(Boolean),
                          facilities: String(values.facilities || '')
                            .split(',')
                            .map((item) => item.trim())
                            .filter(Boolean),
                        };
                        if (values.longitude !== '' && values.latitude !== '') {
                          update.location = {
                            type: 'Point',
                            coordinates: [Number(values.longitude), Number(values.latitude)],
                          };
                        } else if (values.longitude !== '' || values.latitude !== '') {
                          setFeedback(t('admin.locationCoordinatesRequired'));
                          return;
                        }
                        superAdminApi
                          .updateHospital(hospital._id, update)
                          .then(() => {
                            setFeedback(t('admin.saved'));
                            view.reload();
                          })
                          .catch(() => setFeedback(t('admin.actionError')));
                      }}
                    >
                      {[
                        'name',
                        'phone',
                        'contactPerson',
                        'contactEmail',
                        'village',
                        'city',
                        'mandal',
                        'district',
                        'state',
                        'pinCode',
                        'departments',
                        'facilities',
                      ].map((field) => (
                        <label className="grid gap-1 font-semibold" key={field}>
                          {t(`admin.${field}`)}
                          <input
                            className={inputClass}
                            defaultValue={
                              [
                                'village',
                                'city',
                                'mandal',
                                'district',
                                'state',
                                'pinCode',
                              ].includes(field)
                                ? hospital.address?.[field]
                                : ['departments', 'facilities'].includes(field)
                                  ? hospital[field]?.join(', ')
                                  : hospital[field]
                            }
                            name={field}
                            required={field === 'name'}
                            maxLength={field === 'pinCode' ? 6 : undefined}
                            pattern={field === 'pinCode' ? '[0-9]{6}' : undefined}
                            inputMode={field === 'pinCode' ? 'numeric' : undefined}
                            type={field === 'contactEmail' ? 'email' : 'text'}
                          />
                        </label>
                      ))}
                      <label className="grid gap-1 font-semibold">
                        {t('admin.hospitalType')}
                        <select className={inputClass} defaultValue={hospital.type} name="type">
                          <option value="phc">PHC</option>
                          <option value="community_health_centre">CHC</option>
                          <option value="district_hospital">{t('admin.districtHospital')}</option>
                          <option value="other">{t('admin.other')}</option>
                        </select>
                      </label>
                      <label className="grid gap-1 font-semibold">
                        {t('admin.longitude')}
                        <input
                          className={inputClass}
                          defaultValue={hospital.location?.coordinates?.[0]}
                          max="180"
                          min="-180"
                          name="longitude"
                          step="any"
                          type="number"
                        />
                      </label>
                      <label className="grid gap-1 font-semibold">
                        {t('admin.latitude')}
                        <input
                          className={inputClass}
                          defaultValue={hospital.location?.coordinates?.[1]}
                          max="90"
                          min="-90"
                          name="latitude"
                          step="any"
                          type="number"
                        />
                      </label>
                      <button className={buttonClass} type="submit">
                        {t('admin.save')}
                      </button>
                    </form>
                  </details>
                  <button
                    className={inputClass}
                    onClick={() => {
                      const departments = window.prompt(
                        t('admin.editDepartmentsPrompt'),
                        hospital.departments?.join(', ') || '',
                      );
                      if (departments !== null)
                        superAdminApi
                          .updateHospital(hospital._id, {
                            departments: departments
                              .split(',')
                              .map((item) => item.trim())
                              .filter(Boolean),
                          })
                          .then(view.reload)
                          .catch(() => setFeedback(t('admin.actionError')));
                    }}
                    type="button"
                  >
                    {t('admin.departments')}
                  </button>
                  <button
                    className={inputClass}
                    onClick={() =>
                      superAdminApi
                        .verifyHospital(hospital._id, !hospital.isVerified)
                        .then(view.reload)
                        .catch(() => setFeedback(t('admin.actionError')))
                    }
                    type="button"
                  >
                    {hospital.isVerified ? t('admin.revokeVerification') : t('admin.verify')}
                  </button>
                  <button
                    className={inputClass}
                    onClick={() =>
                      superAdminApi
                        .updateHospital(hospital._id, { isActive: !hospital.isActive })
                        .then(view.reload)
                        .catch(() => setFeedback(t('admin.actionError')))
                    }
                    type="button"
                  >
                    {hospital.isActive ? t('admin.deactivate') : t('admin.activate')}
                  </button>
                  {hospital.isActive && (
                    <button
                      className={inputClass}
                      onClick={() => {
                        if (window.confirm(t('admin.confirmHospitalDeactivation')))
                          superAdminApi
                            .deleteHospital(hospital._id)
                            .then(view.reload)
                            .catch(() => setFeedback(t('admin.actionError')));
                      }}
                      type="button"
                    >
                      {t('admin.delete')}
                    </button>
                  )}
                  <select
                    aria-label={t('admin.assignHospitalAdmin')}
                    className={inputClass}
                    defaultValue=""
                    onChange={(event) => {
                      if (event.target.value)
                        superAdminApi
                          .assignHospitalAdmin(hospital._id, event.target.value)
                          .then(() => setFeedback(t('admin.saved')))
                          .catch(() => setFeedback(t('admin.actionError')));
                    }}
                  >
                    <option value="">{t('admin.assignHospitalAdmin')}</option>
                    {state.users
                      .filter((user) => user.role === 'hospital_admin' && user.isActive)
                      .map((user) => (
                        <option key={user.id} value={user.id}>
                          {user.name}
                        </option>
                      ))}
                  </select>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {tab === 'doctors' && (
        <section className="grid gap-4">
          <div className={cardClass}>
            <h2 className="text-xl font-bold">{t('admin.doctorManagement')}</h2>
            <form
              className="mt-4 grid gap-3 sm:grid-cols-2"
              onSubmit={(event) => {
                event.preventDefault();
                const formElement = event.currentTarget;
                const form = Object.fromEntries(new FormData(formElement).entries());
                if (!form.phone) delete form.phone;
                form.experienceYears = Number(form.experienceYears || 0);
                if (!form.department) delete form.department;
                form.specialities = String(form.specialities)
                  .split(',')
                  .map((item) => item.trim())
                  .filter(Boolean);
                superAdminApi
                  .createDoctor(form)
                  .then((result) => {
                    setFeedback(
                      t('admin.temporaryPassword', { password: result.temporaryPassword }),
                    );
                    formElement.reset();
                    setDoctorHospitalId('');
                    setDoctorDepartment('');
                    view.reload();
                  })
                  .catch(() => setFeedback(t('admin.actionError')));
              }}
            >
              <label className="grid gap-1 font-semibold">
                {t('admin.name')}
                <input className={inputClass} name="name" required />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.email')}
                <input className={inputClass} name="email" required type="email" />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.phone')}
                <input className={inputClass} name="phone" />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.hospital')}
                <select
                  className={inputClass}
                  name="hospitalRef"
                  onChange={(event) => {
                    setDoctorHospitalId(event.target.value);
                    setDoctorDepartment('');
                  }}
                  required
                  value={doctorHospitalId}
                >
                  <option value="">{t('admin.selectHospital')}</option>
                  {state.hospitals
                    .filter((hospital) => hospital.isActive)
                    .map((hospital) => (
                      <option key={hospital._id} value={hospital._id}>
                        {hospital.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.doctorType')}
                <select className={inputClass} name="doctorType">
                  <option value="medical_officer">{t('admin.medicalOfficer')}</option>
                  <option value="specialist">{t('admin.specialist')}</option>
                </select>
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.qualification')}
                <input className={inputClass} name="qualification" required />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.department')}
                <select
                  className={inputClass}
                  name="department"
                  onChange={(event) => setDoctorDepartment(event.target.value)}
                  value={doctorDepartment}
                >
                  <option value="">{t('admin.selectDepartment')}</option>
                  {state.hospitals
                    .find((hospital) => hospital._id === doctorHospitalId)
                    ?.departments?.map((department) => (
                      <option key={department} value={department}>
                        {department}
                      </option>
                    ))}
                </select>
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.experienceYears')}
                <input
                  className={inputClass}
                  min="0"
                  max="80"
                  name="experienceYears"
                  type="number"
                />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.specialities')}
                <input className={inputClass} name="specialities" required />
              </label>
              <label className="grid gap-1 font-semibold">
                {t('admin.registrationNumber')}
                <input className={inputClass} name="registrationNumber" />
              </label>
              <button className={buttonClass} type="submit">
                {t('admin.createDoctor')}
              </button>
            </form>
          </div>
          {state.doctors.map((doctor) => (
            <article
              className={`${cardClass} flex flex-wrap items-center justify-between gap-3`}
              key={doctor.id}
            >
              <div>
                <h3 className="font-bold">{doctor.name}</h3>
                <p className="text-sm text-muted">
                  {doctor.profile?.qualification || doctor.doctorType} · {doctor.hospital?.name}
                </p>
                <p className="text-sm text-muted">
                  {doctor.profile?.department} · {doctor.profile?.experienceYears ?? 0}{' '}
                  {t('admin.years')}
                </p>
                <p className="text-sm text-muted">
                  {doctor.profile?.isVerified ? t('admin.verified') : t('admin.unverified')}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  className={inputClass}
                  onClick={() =>
                    superAdminApi
                      .verifyDoctor(doctor.id, !doctor.profile?.isVerified)
                      .then(view.reload)
                      .catch(() => setFeedback(t('admin.actionError')))
                  }
                  type="button"
                >
                  {doctor.profile?.isVerified
                    ? t('admin.revokeVerification')
                    : t('admin.verifyDoctor')}
                </button>
                <button
                  className={inputClass}
                  onClick={() => {
                    const qualification = window.prompt(
                      t('admin.editQualificationPrompt'),
                      doctor.profile?.qualification || '',
                    );
                    if (qualification?.trim())
                      superAdminApi
                        .updateDoctor(doctor.id, { qualification: qualification.trim() })
                        .then(view.reload)
                        .catch(() => setFeedback(t('admin.actionError')));
                  }}
                  type="button"
                >
                  {t('admin.edit')}
                </button>
                <button
                  className={inputClass}
                  onClick={() =>
                    superAdminApi
                      .updateDoctorStatus(doctor.id, !doctor.isActive)
                      .then(view.reload)
                      .catch(() => setFeedback(t('admin.actionError')))
                  }
                  type="button"
                >
                  {doctor.isActive ? t('admin.deactivate') : t('admin.activate')}
                </button>
              </div>
            </article>
          ))}
          {!state.doctors.length && <Empty>{t('admin.noDoctors')}</Empty>}
        </section>
      )}
      {tab === 'patients' && (
        <section className="grid gap-3">
          <div className={cardClass}>
            <h2 className="text-xl font-bold">{t('admin.patientManagement')}</h2>
            <p className="mt-2 text-sm text-muted">{t('admin.patientDirectoryPrivacy')}</p>
          </div>
          {state.patients.map((patient) => (
            <article className={cardClass} key={patient.id}>
              <h3 className="font-bold">{patient.name}</h3>
              <p className="text-sm text-muted">
                {patient.patientCode} · {patient.village} ·{' '}
                {patient.hospital?.name || t('admin.unassigned')}
              </p>
            </article>
          ))}
          {!state.patients.length && <Empty>{t('admin.noPatients')}</Empty>}
        </section>
      )}
      {tab === 'appointments' && (
        <section className="grid gap-3">
          <h2 className="text-xl font-bold">{t('admin.appointmentManagement')}</h2>
          {state.appointments.map((appointment) => (
            <article
              className={`${cardClass} flex flex-wrap items-center justify-between gap-3`}
              key={appointment._id}
            >
              <div>
                <h3 className="font-bold">
                  {appointment.patientRef?.name} · {appointment.patientRef?.patientCode}
                </h3>
                <p className="text-sm text-muted">
                  {appointment.doctorRef?.name} · {appointment.hospitalRef?.name} ·{' '}
                  {new Date(appointment.startsAt).toLocaleString()}
                </p>
                <p className="text-sm">
                  {t(`admin.statuses.${appointment.status}`, { defaultValue: appointment.status })}
                </p>
              </div>
              {appointment.status === 'requested' && (
                <button
                  className={inputClass}
                  onClick={() =>
                    superAdminApi
                      .updateAppointment(appointment._id, { action: 'confirm' })
                      .then(view.reload)
                      .catch(() => setFeedback(t('admin.actionError')))
                  }
                  type="button"
                >
                  {t('admin.confirmAppointment')}
                </button>
              )}
            </article>
          ))}
          {!state.appointments.length && <Empty>{t('admin.noAppointments')}</Empty>}
        </section>
      )}
      {tab === 'departments' && (
        <section className="grid gap-3">
          <h2 className="text-xl font-bold">{t('admin.departmentManagement')}</h2>
          {state.hospitals.map((hospital) => (
            <article
              className={`${cardClass} flex flex-wrap items-center justify-between gap-3`}
              key={hospital._id}
            >
              <div>
                <h3 className="font-bold">{hospital.name}</h3>
                <p className="text-sm text-muted">
                  {hospital.departments?.join(', ') || t('admin.noDepartments')}
                </p>
              </div>
              <button
                className={inputClass}
                onClick={() => {
                  const departments = window.prompt(
                    t('admin.editDepartmentsPrompt'),
                    hospital.departments?.join(', ') || '',
                  );
                  if (departments !== null)
                    superAdminApi
                      .updateHospital(hospital._id, {
                        departments: departments
                          .split(',')
                          .map((item) => item.trim())
                          .filter(Boolean),
                      })
                      .then(view.reload)
                      .catch(() => setFeedback(t('admin.actionError')));
                }}
                type="button"
              >
                {t('admin.edit')}
              </button>
            </article>
          ))}
        </section>
      )}
      {tab === 'qr' && (
        <section className="grid gap-3">
          <h2 className="text-xl font-bold">{t('admin.qrManagement')}</h2>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {['total', 'unused', 'used', 'revoked'].map((key) => (
              <div className={cardClass} key={key}>
                <dt className="text-sm text-muted">{t(`admin.qr.${key}`)}</dt>
                <dd className="mt-2 text-3xl font-bold">{state.qr[key]}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {tab === 'video' && (
        <section className="grid gap-3">
          <h2 className="text-xl font-bold">{t('admin.videoManagement')}</h2>
          <p className={cardClass}>
            {t('admin.totalVideoSessions')}: {state.video.total}
          </p>
          <Chart
            title={t('admin.videoSessionsByStatus')}
            items={state.video.byStatus.map((item) => ({ label: item._id, value: item.count }))}
          />
        </section>
      )}
      {tab === 'reports' && (
        <section className="grid gap-4">
          <h2 className="text-xl font-bold">{t('admin.reports')}</h2>
          <Chart
            title={t('admin.patientsByHospital')}
            items={state.reports.patientsByHospital.map((item) => ({
              label: item.label,
              value: item.count,
            }))}
          />
          <Chart
            title={t('admin.appointmentsByMonth')}
            items={state.reports.appointmentsByMonth.map((item) => ({
              label: item._id,
              value: item.count,
            }))}
          />
          <Chart
            title={t('admin.bookingsByDepartment')}
            items={state.reports.appointmentsByDepartment.map((item) => ({
              label: item._id,
              value: item.count,
            }))}
          />
        </section>
      )}
      {tab === 'users' && (
        <section className={cardClass}>
          <h2 className="text-xl font-bold">{t('admin.userManagement')}</h2>
          <form
            className="mt-4 grid gap-3 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const formElement = event.currentTarget;
              const user = Object.fromEntries(form.entries());
              if (!user.phone) delete user.phone;
              if (!user.hospitalRef) delete user.hospitalRef;
              if (!user.doctorType) delete user.doctorType;
              setBusy(true);
              superAdminApi
                .createUser(user)
                .then((result) => {
                  setFeedback(t('admin.temporaryPassword', { password: result.temporaryPassword }));
                  formElement.reset();
                  view.reload();
                })
                .catch(() => setFeedback(t('admin.actionError')))
                .finally(() => setBusy(false));
            }}
          >
            <label className="grid gap-1 font-semibold">
              {t('admin.name')}
              <input className={inputClass} name="name" required />
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.email')}
              <input className={inputClass} name="email" required type="email" />
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.phone')}
              <input className={inputClass} name="phone" />
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.role')}
              <select className={inputClass} name="role">
                <option value="health_worker">{t('roles.health_worker')}</option>
                <option value="doctor">{t('roles.doctor')}</option>
                <option value="navigator">{t('roles.navigator')}</option>
                <option value="hospital_admin">{t('roles.hospital_admin')}</option>
                <option value="district_officer">{t('roles.district_officer')}</option>
                <option value="super_admin">{t('roles.super_admin')}</option>
              </select>
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.doctorType')}
              <select className={inputClass} name="doctorType">
                <option value="">{t('admin.notApplicable')}</option>
                <option value="medical_officer">{t('admin.medicalOfficer')}</option>
                <option value="specialist">{t('admin.specialist')}</option>
              </select>
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.hospital')}
              <select className={inputClass} name="hospitalRef">
                <option value="">{t('admin.notApplicable')}</option>
                {state.hospitals.map((hospital) => (
                  <option key={hospital._id} value={hospital._id}>
                    {hospital.name}
                  </option>
                ))}
              </select>
            </label>
            <button className={buttonClass} type="submit">
              {t('admin.createUser')}
            </button>
          </form>
          <form
            className="mt-3 flex flex-wrap gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              refreshUsers();
            }}
          >
            <input
              aria-label={t('admin.searchUsers')}
              className={inputClass}
              onChange={(event) => setSearch(event.target.value)}
              value={search}
            />
            <button className={buttonClass} type="submit">
              {t('admin.search')}
            </button>
          </form>
          <ul className="mt-4 grid gap-3">
            {state.users.map((user) => (
              <li
                className={`${cardClass} flex flex-wrap items-center justify-between gap-3`}
                key={user.id}
              >
                <div>
                  <h3 className="font-bold">{user.name}</h3>
                  <p className="text-sm text-muted">
                    {user.email} · {t(`roles.${user.role}`)} ·{' '}
                    {user.isActive ? t('admin.active') : t('admin.inactive')}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <select
                      aria-label={t('admin.role')}
                      className={inputClass}
                      onChange={(event) =>
                        setRoleChoices((current) => ({ ...current, [user.id]: event.target.value }))
                      }
                      value={roleChoices[user.id] || user.role}
                    >
                      <option value="patient">{t('roles.patient')}</option>
                      <option value="health_worker">{t('roles.health_worker')}</option>
                      <option value="doctor">{t('roles.doctor')}</option>
                      <option value="navigator">{t('roles.navigator')}</option>
                      <option value="hospital_admin">{t('roles.hospital_admin')}</option>
                      <option value="district_officer">{t('roles.district_officer')}</option>
                      <option value="super_admin">{t('roles.super_admin')}</option>
                    </select>
                    <select
                      aria-label={t('admin.hospital')}
                      className={inputClass}
                      onChange={(event) =>
                        setHospitalChoices((current) => ({
                          ...current,
                          [user.id]: event.target.value,
                        }))
                      }
                      value={hospitalChoices[user.id] ?? user.hospitalRef ?? ''}
                    >
                      <option value="">{t('admin.notApplicable')}</option>
                      {state.hospitals.map((hospital) => (
                        <option key={hospital._id} value={hospital._id}>
                          {hospital.name}
                        </option>
                      ))}
                    </select>
                    <button
                      className={inputClass}
                      onClick={() => {
                        const role = roleChoices[user.id] || user.role;
                        const hospitalRef = hospitalChoices[user.id] ?? user.hospitalRef;
                        superAdminApi
                          .updateUser(user.id, {
                            action: 'set_role',
                            role,
                            ...(role === 'doctor' ? { doctorType: 'medical_officer' } : {}),
                            ...(['doctor', 'health_worker', 'hospital_admin'].includes(role) &&
                            hospitalRef
                              ? { hospitalRef }
                              : {}),
                          })
                          .then(() => refreshUsers())
                          .catch(() => setFeedback(t('admin.actionError')));
                      }}
                      type="button"
                    >
                      {t('admin.changeRole')}
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    className={inputClass}
                    onClick={() =>
                      superAdminApi
                        .updateUserStatus(user.id, !user.isActive)
                        .then(() => refreshUsers())
                        .catch(() => setFeedback(t('admin.actionError')))
                    }
                    type="button"
                  >
                    {user.isActive ? t('admin.disable') : t('admin.enable')}
                  </button>
                  <button
                    className={inputClass}
                    onClick={() =>
                      superAdminApi
                        .updateUser(user.id, { action: 'force_password_reset' })
                        .then(() => setFeedback(t('admin.saved')))
                        .catch(() => setFeedback(t('admin.actionError')))
                    }
                    type="button"
                  >
                    {t('admin.forcePasswordReset')}
                  </button>
                  <button
                    className={inputClass}
                    onClick={() =>
                      superAdminApi
                        .updateUser(user.id, { action: 'unlock' })
                        .then(() => setFeedback(t('admin.saved')))
                        .catch(() => setFeedback(t('admin.actionError')))
                    }
                    type="button"
                  >
                    {t('admin.unlock')}
                  </button>
                  {['doctor', 'hospital_admin', 'super_admin'].includes(user.role) && (
                    <button
                      className={inputClass}
                      onClick={() =>
                        superAdminApi
                          .updateUser(user.id, { action: 'reset_mfa' })
                          .then(() => setFeedback(t('admin.saved')))
                          .catch(() => setFeedback(t('admin.actionError')))
                      }
                      type="button"
                    >
                      {t('admin.resetMfa')}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {(tab === 'settings' || tab === 'ai') && (
        <section className={cardClass}>
          <h2 className="text-xl font-bold">
            {tab === 'ai' ? t('admin.tabs.ai') : t('admin.systemSettings')}
          </h2>
          <form
            className="mt-4 grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const settings = {
                provider: form.get('provider'),
                modelName: form.get('modelName'),
                urgentReferralSlaHours: Number(form.get('urgentReferralSlaHours')),
                enabledLanguages: String(form.get('enabledLanguages'))
                  .split(',')
                  .map((item) => item.trim())
                  .filter(Boolean),
                safetyText: form.get('safetyText'),
                disclaimerText: form.get('disclaimerText'),
                emergencyNumber: form.get('emergencyNumber'),
                avatarProviderEnabled: form.get('avatarProviderEnabled') === 'on',
                featureFlags: Object.fromEntries(
                  ['patient', 'screening', 'aiDoctor', 'teleconsultation', 'offlineSync'].map(
                    (key) => [key, form.get(`flag_${key}`) === 'on'],
                  ),
                ),
              };
              setBusy(true);
              superAdminApi
                .updateSettings(settings)
                .then(() => {
                  setFeedback(t('admin.saved'));
                  view.reload();
                })
                .catch(() => setFeedback(t('admin.actionError')))
                .finally(() => setBusy(false));
            }}
          >
            <label className="grid gap-1 font-semibold">
              {t('admin.aiProvider')}
              <select className={inputClass} defaultValue={state.settings.provider} name="provider">
                <option value="openai_compatible">OpenAI compatible</option>
                <option value="disabled">{t('admin.disabled')}</option>
              </select>
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.modelName')}
              <input
                className={inputClass}
                defaultValue={state.settings.modelName}
                name="modelName"
              />
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.enabledLanguages')}
              <input
                className={inputClass}
                defaultValue={state.settings.enabledLanguages?.join(', ')}
                name="enabledLanguages"
              />
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.safetyText')}
              <textarea
                className={inputClass}
                defaultValue={state.settings.safetyText}
                maxLength={1000}
                name="safetyText"
                required
                rows="3"
              />
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.disclaimerText')}
              <textarea
                className={inputClass}
                defaultValue={state.settings.disclaimerText}
                maxLength={1000}
                name="disclaimerText"
                required
                rows="2"
              />
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.emergencyNumber')}
              <input
                className={inputClass}
                defaultValue={state.settings.emergencyNumber || '112'}
                name="emergencyNumber"
              />
            </label>
            <label className="grid gap-1 font-semibold">
              {t('urgentSla.settingLabel')}
              <input
                className={inputClass}
                defaultValue={state.settings.urgentReferralSlaHours || 24}
                max={168}
                min={1}
                name="urgentReferralSlaHours"
                required
                type="number"
              />
              <span className="text-sm font-normal text-muted">{t('urgentSla.settingHelp')}</span>
            </label>
            <label className="flex min-h-touch items-center gap-2 font-semibold">
              <input
                defaultChecked={state.settings.avatarProviderEnabled}
                name="avatarProviderEnabled"
                type="checkbox"
              />
              {t('admin.avatarProvider')}
            </label>
            <fieldset className="grid gap-2 sm:grid-cols-2">
              <legend className="font-bold">{t('admin.featureFlags')}</legend>
              {Object.entries(state.settings.featureFlags || {}).map(([key, enabled]) => (
                <label className="flex min-h-touch items-center gap-2" key={key}>
                  <input defaultChecked={enabled} name={`flag_${key}`} type="checkbox" />
                  {t(`admin.flags.${key}`)}
                </label>
              ))}
            </fieldset>
            <p className="text-sm text-muted">
              {t('admin.safetyVersion')}: {state.settings.safetyVersion || 1}
            </p>
            <button className={buttonClass} disabled={busy} type="submit">
              {t('admin.save')}
            </button>
          </form>
        </section>
      )}
      {tab === 'health' && (
        <section className="grid gap-4">
          <div className={cardClass}>
            <h2 className="text-xl font-bold">{t('admin.systemHealth')}</h2>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {Object.entries(state.health.services).map(([name, status]) => (
                <li className="rounded-xl border border-border p-3" key={name}>
                  <span className="font-semibold">{t(`admin.services.${name}`)}:</span>{' '}
                  {t(`admin.serviceStates.${status}`, { defaultValue: status })}
                </li>
              ))}
            </ul>
          </div>
          <section className={cardClass}>
            <h3 className="font-bold">{t('admin.recentErrors')}</h3>
            <ul className="mt-3 grid gap-2">
              {state.health.recentErrors.map((error, index) => (
                <li className="text-sm" key={`${error.requestId}-${index}`}>
                  {new Date(error.occurredAt).toLocaleString()} · {error.method} {error.path} ·{' '}
                  {error.statusCode}
                </li>
              ))}
              {!state.health.recentErrors.length && (
                <li className="text-muted">{t('admin.noErrors')}</li>
              )}
            </ul>
          </section>
        </section>
      )}
      {tab === 'audit' && (
        <section className={cardClass}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold">{t('admin.auditLog')}</h2>
            <button
              className={buttonClass}
              onClick={() =>
                superAdminApi
                  .exportAudit(auditFilters)
                  .then((blob) => {
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement('a');
                    link.href = url;
                    link.download = 'audit-log.json';
                    link.click();
                    URL.revokeObjectURL(url);
                  })
                  .catch(() => setFeedback(t('admin.actionError')))
              }
              type="button"
            >
              {t('admin.exportAudit')}
            </button>
          </div>
          <form
            className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const filters = Object.fromEntries(form.entries());
              Object.keys(filters).forEach((key) => {
                if (!filters[key]) delete filters[key];
              });
              superAdminApi
                .getAudit(filters)
                .then((result) => {
                  setAuditFilters(filters);
                  view.setData((current) => ({ ...current, audit: result.entries }));
                })
                .catch(() => setFeedback(t('admin.actionError')));
            }}
          >
            <label className="grid gap-1 font-semibold">
              {t('admin.userRef')}
              <input className={inputClass} name="userRef" />
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.patientRef')}
              <input className={inputClass} name="patientRef" />
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.action')}
              <select className={inputClass} name="action">
                <option value="">{t('admin.allActions')}</option>
                {[
                  'login',
                  'failed_login',
                  'logout',
                  'read',
                  'create',
                  'update',
                  'export',
                  'password_change',
                  'role_change',
                ].map((action) => (
                  <option key={action} value={action}>
                    {action}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.fromDate')}
              <input className={inputClass} name="from" type="date" />
            </label>
            <label className="grid gap-1 font-semibold">
              {t('admin.toDate')}
              <input className={inputClass} name="to" type="date" />
            </label>
            <button className={buttonClass} type="submit">
              {t('admin.applyFilters')}
            </button>
          </form>
          <ul className="mt-4 grid gap-2">
            {state.audit.map((entry) => (
              <li className="rounded-xl border border-border p-3 text-sm" key={entry._id}>
                {new Date(entry.occurredAt).toLocaleString()} ·{' '}
                {entry.actorRole || t('admin.system')} · {entry.action} · {entry.resourceType} ·{' '}
                {entry.resourceId || '—'}
              </li>
            ))}
          </ul>
        </section>
      )}
      {tab === 'demo' && (
        <section className={cardClass}>
          <h2 className="text-xl font-bold">{t('admin.demoTools')}</h2>
          <p className="mt-2">{t('admin.demoDescription')}</p>
          {demoCredentials.length > 0 && (
            <section
              aria-label={t('admin.demoCredentialsTitle')}
              className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950"
              role="status"
            >
              <h3 className="font-bold">{t('admin.demoCredentialsTitle')}</h3>
              <p className="mt-2">{t('admin.demoCredentialsNotice')}</p>
              <ul className="mt-3 grid gap-2">
                {demoCredentials.map(({ email, role, temporaryPassword }) => (
                  <li className="break-all" key={email}>
                    <span className="font-semibold">{t(`roles.${role}`)} · {email}</span>
                    <br />
                    <code>{temporaryPassword}</code>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <button
            className={`${buttonClass} mt-4`}
            disabled={busy}
            onClick={() => {
              if (!window.confirm(t('admin.confirmDemoReset'))) return;
              setBusy(true);
              superAdminApi
                .resetDemo()
                .then((result) => {
                  setDemoCredentials(result.summary.temporaryCredentials || []);
                  setFeedback(t('admin.demoResetDone', { patients: result.summary.patients }));
                })
                .catch(() => setFeedback(t('admin.actionError')))
                .finally(() => setBusy(false));
            }}
            type="button"
          >
            {t('admin.resetAndReseed')}
          </button>
        </section>
      )}
      {tab === 'permissions' && (
        <section className={cardClass}>
          <h2 className="text-xl font-bold">{t('admin.permissionMatrix')}</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[35rem] border-collapse text-left">
              <thead>
                <tr>
                  <th className="border-b p-2">{t('admin.permission')}</th>
                  <th className="border-b p-2">{t('admin.description')}</th>
                  <th className="border-b p-2">{t('admin.allowedRoles')}</th>
                </tr>
              </thead>
              <tbody>
                {state.permissions.map((permission) => (
                  <tr key={permission.key}>
                    <td className="border-b p-2 font-mono text-sm">{permission.key}</td>
                    <td className="border-b p-2">{permission.description}</td>
                    <td className="border-b p-2">
                      {permission.roles.map((role) => t(`roles.${role}`)).join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {busy && <p role="status">{t('admin.saving')}</p>}
    </div>
  );
}
