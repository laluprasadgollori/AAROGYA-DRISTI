import { useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePatientLoad } from '../hooks/usePatientLoad.js';
import { patientApi } from '../services/patientApi.js';
import { GoogleHospitalMap } from '../components/GoogleHospitalMap.jsx';
import { AiDoctorPage } from './AiDoctorPage.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { useConnectivity } from '../hooks/useConnectivity.js';
import {
  cacheEducationItem,
  cacheEducationMedia,
  cacheReminderSchedules,
  deleteLocalReminder,
  getCachedEducationItems,
  getCachedReminderSchedules,
  saveLocalReminder,
} from '../utils/reminderSchedule.js';
import {
  getOutboxOperations,
  getPrivateRecords,
  queueOfflineOperation,
  savePrivateRecords,
} from '../services/offlineDatabase.js';
import {
  ArrowRight,
  Bell,
  CalendarDays,
  FileHeart,
  HeartPulse,
  MapPin,
  MessageCircleHeart,
  Pill,
  QrCode,
  ShieldAlert,
  UserRound,
} from 'lucide-react';

const cardClass = 'rounded-2xl border border-border bg-surface p-5';
const fieldClass = 'min-h-touch w-full rounded-xl border border-border bg-canvas px-3 text-ink';
const buttonClass =
  'min-h-touch rounded-xl bg-brand px-4 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60';

export function PatientDashboard() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const load = usePatientLoad(
    () =>
      Promise.all([
        patientApi.getDashboard(),
        patientApi.getAppointments(),
        patientApi.getReminders(),
        patientApi.getNotifications(),
      ]),
    [],
  );
  const [actionError, setActionError] = useState(false);
  const dashboard = load.data?.[0];
  const appointments = load.data?.[1] || [];
  const reminders = load.data?.[2]?.reminders || [];
  const notifications = load.data?.[3] || [];
  const patientProfile = dashboard?.patient;
  const nextAppointment = appointments.find(
    (item) =>
      ['requested', 'scheduled'].includes(item.status) && new Date(item.startsAt) >= new Date(),
  );
  const today = indiaDate(new Date());
  const weekday = indiaWeekday(new Date());
  const todaysReminders = reminders.filter(
    (item) =>
      item.isActive &&
      indiaDate(new Date(item.startsAt)) <= today &&
      (!item.endsAt || indiaDate(new Date(item.endsAt)) >= today) &&
      (item.repeat === 'daily' || item.repeatDays?.includes(weekday)),
  );

  if (load.isLoading) return <StateText>{t('patient.loading')}</StateText>;
  if (load.error) return <ErrorState onRetry={load.reload} />;

  return (
    <div className="grid gap-6">
      <section
        className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#064E3B] to-[#003B3B] p-6 text-white shadow-xl shadow-emerald-950/15 sm:p-8"
        id="overview"
      >
        <div className="pointer-events-none absolute -right-10 -top-20 h-64 w-64 rounded-full border-[38px] border-white/10" />
        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-2xl">
            <p className="font-semibold text-white/85">{t('patient.dashboardGreeting')}</p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
              {t('patient.welcomeName', { name: user?.name || t('patient.defaultName') })}
            </h2>
            <p className="mt-3 max-w-xl leading-7 text-white/90">
              {t('patient.dashboardDisclaimer')}
            </p>
            {patientProfile?.patientCode && (
              <p className="mt-2 font-semibold text-white/90">
                {t('patient.patientCode')}: {patientProfile.patientCode}
              </p>
            )}
            {patientProfile && (
              <div className="mt-5 flex flex-wrap items-center gap-4 rounded-2xl border border-white/20 bg-white/10 p-4">
                {patientProfile.profilePhotoUrl ? (
                  <img
                    alt={t('patient.profilePhoto')}
                    className="h-16 w-16 rounded-full border-2 border-white/70 object-cover"
                    src={patientProfile.profilePhotoUrl}
                  />
                ) : (
                  <span
                    aria-label={t('patient.noProfilePhoto')}
                    className="flex h-16 w-16 items-center justify-center rounded-full bg-white/20 text-2xl font-bold"
                  >
                    {patientProfile.name?.trim()?.[0]?.toLocaleUpperCase() || 'P'}
                  </span>
                )}
                <div className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                  <p>
                    {t('auth.age')}: {patientAge(patientProfile) ?? '—'}
                  </p>
                  <p>
                    {t('auth.sex')}: {t(`auth.${patientProfile.sex || 'unknown'}`)}
                  </p>
                  <p>
                    {t('auth.village')}: {patientProfile.village || '—'}
                  </p>
                  <p>
                    {t('auth.district')}: {patientProfile.district || '—'}
                  </p>
                  <p>
                    {t('patient.emergencyContact')}: {patientProfile.emergencyContact?.name || '—'}
                    {patientProfile.emergencyContact?.phone
                      ? ` · ${patientProfile.emergencyContact.phone}`
                      : ''}
                  </p>
                </div>
              </div>
            )}
            <Link
              className="mt-5 inline-flex min-h-touch items-center gap-2 rounded-xl bg-white px-4 font-bold text-brand transition hover:bg-emerald-50"
              to="/workspace/patient/profile"
            >
              <UserRound aria-hidden="true" size={18} />
              {t('patient.viewProfile')}
            </Link>
          </div>
          <div className="flex items-center gap-3 self-start rounded-2xl border border-white/25 bg-white/10 p-4 backdrop-blur sm:self-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15">
              <ShieldAlert aria-hidden="true" size={25} />
            </span>
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-white/85">
                {t('patient.emergencyTitle')}
              </p>
              <a
                className="mt-1 inline-flex min-h-touch items-center text-2xl font-extrabold"
                href="tel:112"
              >
                112
              </a>
            </div>
          </div>
        </div>
      </section>

      <section
        aria-label={t('patient.quickActions')}
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <DashboardShortcut
          description={t('patient.profile')}
          icon={UserRound}
          label={t('patient.viewProfile')}
          to="/workspace/patient/profile"
        />
        <DashboardShortcut
          description={t('patient.bookAppointment')}
          icon={CalendarDays}
          label={t('patient.bookAppointment')}
          to="/workspace/patient/hospitals"
        />
        <DashboardShortcut
          description={t('patient.myAppointments')}
          icon={CalendarDays}
          label={t('patient.myAppointments')}
          to="/workspace/patient/appointments"
        />
        <DashboardShortcut
          description={t('patient.medicalRecords')}
          icon={FileHeart}
          label={t('patient.openRecords')}
          to="/workspace/patient/medical-records"
        />
        <DashboardShortcut
          description={t('patient.prescriptions')}
          icon={Pill}
          label={t('patient.viewPrescriptions')}
          to="/workspace/patient/prescriptions"
        />
        <DashboardShortcut
          description={t('patient.reports')}
          icon={FileHeart}
          label={t('patient.reports')}
          to="/workspace/patient/reports"
        />
        <DashboardShortcut
          description={t('patient.aiAssistant')}
          icon={MessageCircleHeart}
          label={t('patient.openAssistant')}
          to="/workspace/patient/ai-doctor"
        />
        <DashboardShortcut
          description={t('patient.myReports')}
          icon={FileHeart}
          label={t('patient.openRecords')}
          to="/workspace/patient/reports"
        />
        <DashboardShortcut
          description={t('patient.findHospital')}
          icon={MapPin}
          label={t('patient.findHospital')}
          to="/workspace/patient/hospitals"
        />
        <DashboardShortcut
          description={t('patient.reminders')}
          icon={Pill}
          label={t('patient.openReminders')}
          to="/workspace/patient/reminders"
        />
        <DashboardShortcut
          description={t('patient.notifications')}
          icon={Bell}
          label={t('patient.recentNotifications')}
          to="#notifications"
        />
        <DashboardShortcut
          description={t('consentCentre.title')}
          icon={ShieldAlert}
          label={t('consentCentre.title')}
          to="/workspace/patient/consent"
        />
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <section className={`${cardClass} p-6 sm:p-7`} id="notifications">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <CalendarDays aria-hidden="true" size={22} />
              </span>
              <div>
                <h3 className="font-bold">{t('patient.nextAppointment')}</h3>
                <p className="text-sm text-muted">{t('patient.appointmentSubtitle')}</p>
              </div>
            </div>
            <Link
              aria-label={t('patient.myAppointments')}
              className="inline-flex min-h-touch min-w-touch items-center justify-center rounded-xl text-brand hover:bg-brand-soft"
              to="/workspace/patient/appointments"
            >
              <ArrowRight aria-hidden="true" size={20} />
            </Link>
          </div>
          {nextAppointment ? (
            <div className="mt-5 rounded-2xl bg-brand-soft/60 p-4">
              <p className="font-bold text-ink">
                {nextAppointment.hospitalRef?.name || t('patient.appointmentScheduled')}
              </p>
              <p className="mt-2 text-sm leading-6 text-muted">
                {new Date(nextAppointment.startsAt).toLocaleString()}
              </p>
              <p className="mt-2 text-sm font-semibold text-brand">
                {t('patient.appointmentStatus', { status: nextAppointment.status })}
              </p>
            </div>
          ) : (
            <div className="mt-5 rounded-2xl bg-canvas p-4">
              <p className="text-muted">{t('patient.noAppointments')}</p>
              <Link
                className="mt-3 inline-flex min-h-touch items-center gap-2 font-bold text-brand"
                to="/workspace/patient/hospitals"
              >
                {t('patient.findHospital')}
                <ArrowRight aria-hidden="true" size={16} />
              </Link>
            </div>
          )}
        </section>
        <section className={`${cardClass} p-6 sm:p-7`}>
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <Pill aria-hidden="true" size={22} />
            </span>
            <div>
              <h3 className="font-bold">{t('patient.todayReminders')}</h3>
              <p className="text-sm text-muted">{t('patient.remindersSubtitle')}</p>
            </div>
          </div>
          {todaysReminders.length ? (
            <ul className="mt-5 grid gap-3">
              {todaysReminders.map((item) => (
                <li className="flex items-start gap-3 rounded-xl bg-canvas p-3" key={item._id}>
                  <HeartPulse
                    aria-hidden="true"
                    className="mt-0.5 shrink-0 text-accent"
                    size={18}
                  />
                  <div>
                    <p className="font-semibold">{item.medicineName}</p>
                    <p className="mt-1 text-sm text-muted">{item.scheduleTimes.join(', ')}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-5 rounded-xl bg-canvas p-4 text-muted">{t('patient.noReminders')}</p>
          )}
          <Link
            className="mt-3 inline-flex min-h-touch items-center gap-2 font-bold text-brand"
            to="/workspace/patient/reminders"
          >
            {t('patient.openReminders')}
            <ArrowRight aria-hidden="true" size={16} />
          </Link>
        </section>
      </div>

      <section className={`${cardClass} p-6 sm:p-7`}>
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <Bell aria-hidden="true" size={21} />
          </span>
          <div>
            <h3 className="font-bold">{t('patient.recentNotifications')}</h3>
            <p className="text-sm text-muted">{t('patient.notificationsSubtitle')}</p>
          </div>
        </div>
        {actionError && (
          <p className="mt-2 text-red-700" role="alert">
            {t('patient.actionError')}
          </p>
        )}
        {notifications.length ? (
          <ul className="mt-5 grid gap-3 sm:grid-cols-2">
            {notifications.slice(0, 4).map((notification) => (
              <li className="rounded-xl border border-border p-4" key={notification._id}>
                <strong>{notification.title}</strong>
                <p className="mt-1 text-muted">{notification.body}</p>
                {!notification.readAt && (
                  <button
                    className="mt-2 min-h-touch rounded-xl border border-border px-3 font-semibold text-brand hover:bg-brand-soft"
                    onClick={async () => {
                      setActionError(false);
                      try {
                        await patientApi.markNotificationRead(notification._id);
                        await load.reload();
                      } catch {
                        setActionError(true);
                      }
                    }}
                    type="button"
                  >
                    {t('patient.markRead')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-5 rounded-xl bg-canvas p-4 text-muted">{t('patient.noNotifications')}</p>
        )}
      </section>
    </div>
  );
}

function DashboardShortcut({ description, icon: Icon, label, to }) {
  return (
    <Link
      className="group rounded-2xl border border-border bg-surface p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md"
      to={to}
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-soft text-brand transition group-hover:bg-brand group-hover:text-white">
        <Icon aria-hidden="true" size={23} />
      </span>
      <p className="mt-4 font-bold text-ink">{description}</p>
      <span className="mt-2 inline-flex min-h-touch items-center gap-2 text-sm font-bold text-brand">
        {label}
        <ArrowRight aria-hidden="true" size={16} />
      </span>
    </Link>
  );
}

DashboardShortcut.propTypes = {
  description: PropTypes.string.isRequired,
  icon: PropTypes.elementType.isRequired,
  label: PropTypes.string.isRequired,
  to: PropTypes.string.isRequired,
};

export function PatientFeaturePage({ feature }) {
  const pages = {
    profile: <PatientProfile />,
    'medical-records': <PatientMedicalRecords />,
    prescriptions: <PatientPrescriptions />,
    timeline: <PatientTimeline />,
    hospitals: <HospitalFinder />,
    appointments: <AppointmentsPage />,
    reports: <ReportsPage />,
    reminders: <RemindersPage />,
    content: <ContentPage />,
    'ai-doctor': <AiDoctorPage />,
  };
  return pages[feature] || <PatientDashboard />;
}

function PatientProfile() {
  const { t } = useTranslation();
  const load = usePatientLoad(() => patientApi.getProfile(), []);
  const [values, setValues] = useState(null);
  const [saved, setSaved] = useState(false);
  const [patientQr, setPatientQr] = useState(null);
  const [qrError, setQrError] = useState(false);
  const [photoError, setPhotoError] = useState(false);
  const [textSize, setTextSize] = useState(
    () => localStorage.getItem('aarogya-text-size') || 'normal',
  );

  useEffect(() => {
    if (load.data) setValues(load.data);
  }, [load.data]);
  useEffect(() => {
    document.documentElement.style.fontSize = textSize === 'large' ? '19px' : '16px';
  }, [textSize]);

  if (load.isLoading) return <StateText>{t('patient.loading')}</StateText>;
  if (load.error) return <ErrorState onRetry={load.reload} />;
  if (!values) return <StateText>{t('patient.empty')}</StateText>;

  async function submit(event) {
    event.preventDefault();
    setSaved(false);
    try {
      const patch = {
        name: values.name,
        phone: values.phone,
        village: values.village,
        age: values.age,
        dob: values.dob,
        sex: values.sex,
        mandal: values.mandal,
        district: values.district,
        state: values.state,
        pinCode: values.pinCode,
        allergies: values.allergies,
        medicalHistory: values.medicalHistory,
        preferredLanguage: values.preferredLanguage,
        emergencyContact: values.emergencyContact || {},
      };
      setValues(await patientApi.updateProfile(patch));
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }

  function change(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function changeContact(field, value) {
    setValues((current) => ({
      ...current,
      emergencyContact: { ...current.emergencyContact, [field]: value },
    }));
  }

  function setTextScale(value) {
    setTextSize(value);
    localStorage.setItem('aarogya-text-size', value);
    document.documentElement.style.fontSize = value === 'large' ? '19px' : '16px';
  }

  async function createQr() {
    setQrError(false);
    try {
      setPatientQr(await patientApi.createPatientQr());
    } catch {
      setQrError(true);
    }
  }

  async function uploadPhoto(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setPhotoError(false);
    try {
      setValues(await patientApi.uploadProfilePhoto(file));
    } catch {
      setPhotoError(true);
    } finally {
      event.target.value = '';
    }
  }

  return (
    <form className={`${cardClass} grid gap-4`} onSubmit={submit}>
      <h2 className="text-xl font-bold">{t('patient.profile')}</h2>
      <div className="flex flex-wrap items-center gap-4">
        {values.profilePhotoUrl ? (
          <img
            alt={t('patient.profilePhoto')}
            className="h-20 w-20 rounded-full object-cover"
            src={values.profilePhotoUrl}
          />
        ) : (
          <span
            aria-label={t('patient.noProfilePhoto')}
            className="flex h-20 w-20 items-center justify-center rounded-full bg-brand-soft text-2xl font-bold text-brand"
          >
            {values.name?.trim()?.[0]?.toLocaleUpperCase() || 'P'}
          </span>
        )}
        <label className="grid gap-1">
          <span className="font-semibold">{t('patient.uploadPhoto')}</span>
          <input
            accept="image/jpeg,image/png"
            aria-label={t('patient.uploadPhoto')}
            className="min-h-touch max-w-full"
            onChange={uploadPhoto}
            type="file"
          />
          <span className="text-sm text-muted">{t('patient.photoRequirements')}</span>
        </label>
      </div>
      {photoError && (
        <p className="text-sm text-red-700" role="alert">
          {t('patient.photoUploadError')}
        </p>
      )}
      <p className="text-muted">
        {t('patient.patientCode')}: {values.patientCode}
      </p>
      <label className="grid gap-2">
        {t('auth.email')}
        <input className={fieldClass} readOnly value={values.email || ''} />
      </label>
      <label className="grid gap-2">
        {t('patient.name')}
        <input
          className={fieldClass}
          onChange={(e) => change('name', e.target.value)}
          required
          value={values.name || ''}
        />
      </label>
      <label className="grid gap-2">
        {t('patient.phone')}
        <input
          className={fieldClass}
          onChange={(e) => change('phone', e.target.value)}
          required
          value={values.phone || ''}
        />
      </label>
      <label className="grid gap-2">
        {t('patient.village')}
        <input
          className={fieldClass}
          onChange={(e) => change('village', e.target.value)}
          required
          value={values.village || ''}
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        {[
          ['mandal', t('auth.mandal')],
          ['district', t('auth.district')],
          ['state', t('auth.state')],
          ['pinCode', t('auth.pinCode')],
        ].map(([field, label]) => (
          <label className="grid gap-2" key={field}>
            {label}
            <input
              className={fieldClass}
              inputMode={field === 'pinCode' ? 'numeric' : undefined}
              maxLength={field === 'pinCode' ? 6 : undefined}
              onChange={(e) => change(field, e.target.value)}
              value={values[field] || ''}
            />
          </label>
        ))}
        <label className="grid gap-2">
          {t('auth.age')}
          <input
            className={fieldClass}
            max="125"
            min="0"
            onChange={(e) => change('age', e.target.value ? Number(e.target.value) : undefined)}
            type="number"
            value={values.age ?? ''}
          />
        </label>
        <label className="grid gap-2">
          {t('auth.dob')}
          <input
            className={fieldClass}
            onChange={(e) => change('dob', e.target.value || undefined)}
            type="date"
            value={values.dob ? String(values.dob).slice(0, 10) : ''}
          />
        </label>
      </div>
      <label className="grid gap-2">
        {t('auth.sex')}
        <select
          className={fieldClass}
          onChange={(e) => change('sex', e.target.value)}
          value={values.sex || 'unknown'}
        >
          {['female', 'male', 'other', 'unknown'].map((option) => (
            <option key={option} value={option}>
              {t(`auth.${option}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-2">
        {t('auth.allergies')}
        <textarea
          className="min-h-24 w-full rounded-xl border border-border bg-surface px-4 py-3 text-ink"
          onChange={(e) => change('allergies', e.target.value)}
          value={values.allergies || ''}
        />
      </label>
      <label className="grid gap-2">
        {t('auth.medicalHistory')}
        <textarea
          className="min-h-24 w-full rounded-xl border border-border bg-surface px-4 py-3 text-ink"
          onChange={(e) => change('medicalHistory', e.target.value)}
          value={values.medicalHistory || ''}
        />
      </label>
      <label className="grid gap-2">
        {t('patient.language')}
        <select
          className={fieldClass}
          onChange={(e) => change('preferredLanguage', e.target.value)}
          value={values.preferredLanguage || 'en'}
        >
          <option value="en">{t('app.english')}</option>
          <option value="te">{t('app.telugu')}</option>
        </select>
      </label>
      <h3 className="mt-2 font-bold">{t('patient.emergencyContact')}</h3>
      <label className="grid gap-2">
        {t('patient.contactName')}
        <input
          className={fieldClass}
          onChange={(e) => changeContact('name', e.target.value)}
          value={values.emergencyContact?.name || ''}
        />
      </label>
      <label className="grid gap-2">
        {t('patient.contactPhone')}
        <input
          className={fieldClass}
          onChange={(e) => changeContact('phone', e.target.value)}
          value={values.emergencyContact?.phone || ''}
        />
      </label>
      <label className="grid gap-2">
        {t('patient.contactRelationship')}
        <input
          className={fieldClass}
          onChange={(e) => changeContact('relationship', e.target.value)}
          value={values.emergencyContact?.relationship || ''}
        />
      </label>
      <label className="grid gap-2">
        {t('patient.textSize')}
        <select
          className={fieldClass}
          onChange={(e) => setTextScale(e.target.value)}
          value={textSize}
        >
          <option value="normal">{t('patient.normalText')}</option>
          <option value="large">{t('patient.largeText')}</option>
        </select>
      </label>
      <button className={buttonClass} type="submit">
        {t('patient.save')}
      </button>
      {saved && <p role="status">{t('patient.saved')}</p>}
      <section className="mt-2 border-t border-border pt-4">
        <h3 className="flex items-center gap-2 font-bold">
          <QrCode aria-hidden="true" size={20} />
          {t('patient.personalQr')}
        </h3>
        <p className="mt-1 text-sm text-muted">{t('patient.personalQrPrivacy')}</p>
        <button
          className="mt-3 min-h-touch rounded-xl border border-border px-4 font-semibold"
          onClick={createQr}
          type="button"
        >
          {t('patient.generateQr')}
        </button>
        {qrError && (
          <p className="mt-2 text-sm text-red-700" role="alert">
            {t('patient.qrError')}
          </p>
        )}
        {patientQr?.qrCodeDataUrl && (
          <div className="mt-3 flex flex-wrap items-end gap-4">
            <img
              alt={t('patient.personalQr')}
              className="h-44 w-44 rounded-xl border border-border p-2"
              src={patientQr.qrCodeDataUrl}
            />
            <a
              className="inline-flex min-h-touch items-center rounded-xl bg-brand px-4 font-semibold text-white"
              download="aarogya-patient-qr.png"
              href={patientQr.qrCodeDataUrl}
            >
              {t('patient.downloadQr')}
            </a>
          </div>
        )}
      </section>
    </form>
  );
}

function PatientMedicalRecords() {
  const { t } = useTranslation();
  const load = usePatientLoad(() => patientApi.getMedicalRecords(), []);

  if (load.isLoading) return <StateText>{t('patient.loading')}</StateText>;
  if (load.error) return <ErrorState onRetry={load.reload} />;

  return (
    <section className={cardClass}>
      <h2 className="text-xl font-bold">{t('patient.medicalRecords')}</h2>
      <p className="mt-2 text-sm text-muted">{t('patient.recordsArePrivate')}</p>
      {!load.data?.length ? (
        <p className="mt-5 rounded-xl bg-canvas p-4 text-muted">{t('patient.noMedicalRecords')}</p>
      ) : (
        <ul className="mt-5 grid gap-3">
          {load.data.map((record) => (
            <li className="rounded-xl border border-border p-4" key={`${record.type}-${record.id}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold">
                    {record.title || t(`patient.recordType.${record.type}`)}
                  </h3>
                  <p className="mt-1 text-sm text-muted">
                    {t(`patient.recordType.${record.type}`)} ·{' '}
                    {new Date(record.occurredAt).toLocaleString()}
                  </p>
                </div>
                {record.downloadUrl && (
                  <a
                    className="inline-flex min-h-touch items-center rounded-xl border border-border px-4 font-semibold text-brand"
                    href={record.downloadUrl}
                    rel="noreferrer"
                    target="_blank"
                  >
                    {t('patient.openReport')}
                  </a>
                )}
              </div>
              {record.details && <p className="mt-3 leading-7">{record.details}</p>}
              {record.conclusion && (
                <p className="mt-3 leading-7">
                  <strong>{t('patient.clinicianConclusion')}: </strong>
                  {record.conclusion}
                </p>
              )}
              {record.nextAction && <p className="mt-2 text-muted">{record.nextAction}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PatientPrescriptions() {
  const { t } = useTranslation();
  const load = usePatientLoad(() => patientApi.getPrescriptions(), []);

  if (load.isLoading) return <StateText>{t('patient.loading')}</StateText>;
  if (load.error) return <ErrorState onRetry={load.reload} />;
  return (
    <section className={cardClass}>
      <h2 className="text-xl font-bold">{t('patient.prescriptions')}</h2>
      <p className="mt-2 text-sm text-muted">{t('patient.prescriptionSafety')}</p>
      {!load.data?.length ? (
        <p className="mt-5 rounded-xl bg-canvas p-4 text-muted">{t('patient.noPrescriptions')}</p>
      ) : (
        <ul className="mt-5 grid gap-4">
          {load.data.map((prescription) => (
            <li className="rounded-xl border border-border p-4" key={prescription._id}>
              <h3 className="font-bold">{new Date(prescription.issuedAt).toLocaleDateString()}</h3>
              {prescription.clinicianName && (
                <p className="mt-1 text-sm text-muted">{prescription.clinicianName}</p>
              )}
              <ul className="mt-3 grid gap-2">
                {prescription.items.map((item, index) => (
                  <li className="rounded-lg bg-canvas p-3" key={`${item.name}-${index}`}>
                    <strong>{item.name}</strong>
                    <p>{item.instructions}</p>
                    {item.duration && <p className="text-sm text-muted">{item.duration}</p>}
                  </li>
                ))}
              </ul>
              {prescription.notes && <p className="mt-3">{prescription.notes}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PatientTimeline() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const load = usePatientLoad(() => patientApi.getTimeline(), []);
  const [cachedEvents, setCachedEvents] = useState([]);
  const [cacheError, setCacheError] = useState(false);
  const loadError = load.error;
  useEffect(() => {
    if (load.data && user?.id) {
      savePrivateRecords(
        user.id,
        load.data.map((event, index) => ({
          ...event,
          id: `timeline:${event.type}:${event.occurredAt || index}`,
        })),
      )
        .then(() => setCacheError(false))
        .catch(() => setCacheError(true));
    }
  }, [load.data, user?.id]);
  useEffect(() => {
    if (!loadError || !user?.id) return;
    getPrivateRecords(user.id)
      .then((records) => setCachedEvents(records.filter((item) => item.id.startsWith('timeline:'))))
      .then(() => setCacheError(false))
      .catch(() => setCacheError(true));
  }, [loadError, user?.id]);
  const timeline = load.data || cachedEvents;
  const [filter, setFilter] = useState('all');
  const events = useMemo(
    () => timeline.filter((event) => filter === 'all' || event.type === filter),
    [timeline, filter],
  );
  if (load.isLoading) return <StateText>{t('patient.loading')}</StateText>;
  if (load.error && !cachedEvents.length) return <ErrorState onRetry={load.reload} />;
  return (
    <section className={cardClass}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">{t('patient.timeline')}</h2>
        <button
          className={`${buttonClass} print:hidden`}
          onClick={() => window.print()}
          type="button"
        >
          {t('patient.print')}
        </button>
      </div>
      {cacheError && (
        <p className="mt-3 text-red-700" role="alert">
          {t('offline.storageUnavailable')}
        </p>
      )}
      <label className="mt-4 grid max-w-sm gap-2 print:hidden">
        {t('patient.filter')}
        <select
          className={fieldClass}
          onChange={(event) => setFilter(event.target.value)}
          value={filter}
        >
          <option value="all">{t('patient.allEvents')}</option>
          {['appointment', 'screening', 'referral', 'investigation', 'clinical_review'].map(
            (value) => (
              <option key={value} value={value}>
                {t(`patient.event.${value}`)}
              </option>
            ),
          )}
        </select>
      </label>
      {events.length ? (
        <ol className="mt-5 grid gap-4">
          {events.map((event, index) => (
            <li
              className="border-l-2 border-brand pl-4"
              key={`${event.type}-${event.occurredAt}-${index}`}
            >
              <strong>{t(`patient.event.${event.type}`)}</strong>
              <p>{new Date(event.occurredAt).toLocaleString()}</p>
              {event.status && (
                <p className="text-muted">
                  {t('patient.status')}: {event.status}
                </p>
              )}
              {event.conclusion && (
                <p className="mt-2 leading-7">
                  <strong>{t('patient.clinicianConclusion')}: </strong>
                  {event.conclusion}
                </p>
              )}
              {event.nextSteps && (
                <p className="mt-1 leading-7">
                  <strong>{t('patient.nextSteps')}: </strong>
                  {event.nextSteps}
                </p>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <StateText>{t('patient.noTimeline')}</StateText>
      )}
    </section>
  );
}

function HospitalFinder() {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [department, setDepartment] = useState('');
  const [hospitals, setHospitals] = useState([]);
  const [searchCenter, setSearchCenter] = useState(null);
  const [origin, setOrigin] = useState(null);
  const [searchState, setSearchState] = useState('idle');
  const [locationNotice, setLocationNotice] = useState('');
  const [searchError, setSearchError] = useState(false);

  function getFilters() {
    return {
      ...(type ? { type } : {}),
      ...(department.trim() ? { department: department.trim() } : {}),
    };
  }

  async function searchHospitals(event) {
    event.preventDefault();
    const searchTerm = query.trim();
    if (searchTerm.length < 2) return;
    setSearchState('loading');
    setLocationNotice('');
    setSearchError(false);
    setHospitals([]);
    setSearchCenter(null);
    setOrigin(null);
    try {
      const result = await patientApi.searchHospitals({ query: searchTerm, ...getFilters() });
      setHospitals(result.hospitals);
      setSearchCenter(result.searchCenter);
      setSearchState('ready');
    } catch {
      setSearchError(true);
      setSearchState('error');
    }
  }

  async function locate() {
    setLocationNotice('');
    setSearchError(false);
    if (!navigator.geolocation) {
      setLocationNotice(t('patient.locationUnavailable'));
      return;
    }
    setSearchState('loading');
    setHospitals([]);
    setSearchCenter(null);
    try {
      const position = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          maximumAge: 60000,
          timeout: 8000,
        });
      });
      const coordinates = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      };
      const result = await patientApi.getNearbyHospitals({ ...coordinates, ...getFilters() });
      setHospitals(result.hospitals);
      setSearchCenter(coordinates);
      setOrigin(coordinates);
      setSearchState('ready');
    } catch (error) {
      if (error?.code === 1 || error?.code === 2 || error?.code === 3) {
        setLocationNotice(t('patient.locationUnavailable'));
        setSearchState('idle');
        return;
      }
      setSearchError(true);
      setSearchState('error');
    }
  }

  return (
    <div className="grid gap-4">
      <form className={cardClass} onSubmit={searchHospitals}>
        <h2 className="text-xl font-bold">{t('patient.hospitalFinder')}</h2>
        <div className="mt-4 flex flex-wrap gap-3">
          <input
            aria-label={t('patient.searchHospitals')}
            className={`${fieldClass} min-w-56 flex-1`}
            onChange={(event) => setQuery(event.target.value)}
            minLength={2}
            placeholder={t('patient.searchLocationPlaceholder')}
            required
            value={query}
          />
          <button className={buttonClass} disabled={searchState === 'loading'} type="submit">
            {t('patient.search')}
          </button>
          <button
            className="min-h-touch rounded-xl border border-border px-4"
            disabled={searchState === 'loading'}
            onClick={locate}
            type="button"
          >
            {t('patient.useLocation')}
          </button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="grid gap-2 font-semibold" htmlFor="hospital-type-filter">
            {t('patient.hospitalTypeFilter')}
            <select
              className={fieldClass}
              id="hospital-type-filter"
              onChange={(event) => setType(event.target.value)}
              value={type}
            >
              <option value="">{t('patient.allHospitalTypes')}</option>
              <option value="phc">{t('patient.hospitalTypes.phc')}</option>
              <option value="community_health_centre">
                {t('patient.hospitalTypes.community_health_centre')}
              </option>
              <option value="district_hospital">
                {t('patient.hospitalTypes.district_hospital')}
              </option>
              <option value="other">{t('patient.hospitalTypes.other')}</option>
            </select>
          </label>
          <label className="grid gap-2 font-semibold" htmlFor="hospital-department-filter">
            {t('patient.departmentFilter')}
            <input
              className={fieldClass}
              id="hospital-department-filter"
              maxLength={100}
              onChange={(event) => setDepartment(event.target.value)}
              value={department}
            />
          </label>
        </div>
        <p className="mt-3 text-sm text-muted">{t('patient.verifiedFilterNote')}</p>
        {locationNotice && (
          <p className="mt-3 text-muted" role="status">
            {locationNotice}
          </p>
        )}
        {searchError && (
          <p className="mt-3 text-red-700" role="alert">
            {t('patient.hospitalSearchError')}
          </p>
        )}
      </form>
      {searchState === 'loading' && <StateText>{t('patient.searchingHospitals')}</StateText>}
      {searchState === 'ready' && hospitals.length > 0 && (
        <GoogleHospitalMap
          apiKey={import.meta.env.VITE_MAPS_KEY || ''}
          center={searchCenter}
          hospitals={hospitals}
        />
      )}
      {searchState === 'ready' && hospitals.length === 0 && (
        <StateText>{t('patient.noHospitals')}</StateText>
      )}
      {hospitals.length > 0 && (
        <ul className="grid gap-4">
          {hospitals.map((hospital) => (
            <HospitalCard
              hospital={hospital}
              key={hospital.placeId || hospital.hospitalId || hospital.id}
              origin={origin}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/* eslint-disable react/prop-types -- Search result fields vary by source; the shape below documents the optional contract. */
function HospitalCard({ hospital, origin }) {
  const { t } = useTranslation();
  const [details, setDetails] = useState(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailsError, setDetailsError] = useState(false);
  const [directionsUrl, setDirectionsUrl] = useState('');
  const [directionsError, setDirectionsError] = useState(false);

  async function loadDetails() {
    setDetailsOpen((open) => !open);
    if (details) return;
    try {
      setDetails(await patientApi.getLocationHospital(hospital.hospitalId || hospital.placeId));
      setDetailsError(false);
    } catch {
      setDetailsError(true);
    }
  }

  async function openDirections() {
    const tab = window.open('about:blank', '_blank');
    if (tab) tab.opener = null;
    const params = hospital.hospitalId
      ? { hospitalId: hospital.hospitalId }
      : { placeId: hospital.placeId };
    if (origin) {
      params.originLatitude = origin.latitude;
      params.originLongitude = origin.longitude;
    }
    try {
      const { url } = await patientApi.getHospitalDirections(params);
      if (tab) tab.location.href = url;
      else setDirectionsUrl(url);
      setDirectionsError(false);
    } catch {
      tab?.close();
      setDirectionsError(true);
    }
  }

  return (
    <li className={cardClass}>
      <h3 className="font-bold">{hospital.name}</h3>
      {hospital.source && (
        <p className="mt-1 text-sm text-muted">{t(`patient.hospitalSources.${hospital.source}`)}</p>
      )}
      {hospital.address && <p className="mt-2 text-muted">{hospital.address}</p>}
      {hospital.departments?.length > 0 && (
        <p className="mt-1">{hospital.departments.join(', ')}</p>
      )}
      {Number.isFinite(hospital.distanceMeters) && (
        <p className="mt-1">
          {t('patient.distance', { distance: (hospital.distanceMeters / 1000).toFixed(1) })}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-3">
        {hospital.phone && (
          <a
            className="inline-flex min-h-touch items-center font-semibold text-brand"
            href={`tel:${hospital.phone}`}
          >
            {t('patient.callHospital')}
          </a>
        )}
        {hospital.contactEmail && (
          <a
            className="inline-flex min-h-touch items-center font-semibold text-brand"
            href={`mailto:${hospital.contactEmail}`}
          >
            {hospital.contactEmail}
          </a>
        )}
        {hospital.website && (
          <a
            className="inline-flex min-h-touch items-center font-semibold text-brand"
            href={hospital.website}
            rel="noreferrer"
            target="_blank"
          >
            {t('patient.hospitalWebsite')}
          </a>
        )}
        <button
          className="inline-flex min-h-touch items-center font-semibold text-brand"
          onClick={openDirections}
          type="button"
        >
          {t('patient.directions')}
        </button>
        <button
          className="inline-flex min-h-touch items-center font-semibold text-brand"
          onClick={loadDetails}
          type="button"
        >
          {detailsOpen ? t('patient.hideHospitalDetails') : t('patient.viewHospitalDetails')}
        </button>
        {hospital.hospitalId && (
          <Link
            className="inline-flex min-h-touch items-center font-semibold text-brand"
            to={`/workspace/patient/appointments?hospital=${hospital.hospitalId}`}
          >
            {t('patient.book')}
          </Link>
        )}
      </div>
      {directionsUrl && (
        <a
          className="mt-2 inline-flex min-h-touch items-center font-semibold text-brand"
          href={directionsUrl}
          rel="noreferrer"
          target="_blank"
        >
          {t('patient.openDirections')}
        </a>
      )}
      {directionsError && (
        <p className="mt-2 text-sm text-red-700" role="alert">
          {t('patient.directionsError')}
        </p>
      )}
      {detailsOpen && (
        <div className="mt-3 border-t border-border pt-3">
          {detailsError && <p role="alert">{t('patient.hospitalDetailsError')}</p>}
          {details?.contactPerson && (
            <p>
              <strong>{t('patient.hospitalContactPerson')}: </strong>
              {details.contactPerson}
            </p>
          )}
          {details?.contactEmail && (
            <p>
              <strong>{t('patient.hospitalEmail')}: </strong>
              <a className="underline" href={`mailto:${details.contactEmail}`}>
                {details.contactEmail}
              </a>
            </p>
          )}
          {details?.facilities?.length > 0 && (
            <p>
              <strong>{t('patient.facilities')}: </strong>
              {details.facilities.join(', ')}
            </p>
          )}
          {details?.openingHours &&
            Object.entries(details.openingHours).some(([, hours]) => hours) && (
              <>
                <p className="mt-2 font-semibold">{t('patient.hospitalOpeningHours')}</p>
                {Object.entries(details.openingHours)
                  .filter(([, hours]) => hours)
                  .map(([day, hours]) => (
                    <p key={day}>
                      {t(`patient.weekdays.${day}`)}: {hours}
                    </p>
                  ))}
              </>
            )}
        </div>
      )}
    </li>
  );
}

HospitalCard.propTypes = {
  hospital: PropTypes.shape({
    name: PropTypes.string.isRequired,
    hospitalId: PropTypes.string,
    placeId: PropTypes.string,
    address: PropTypes.string,
    departments: PropTypes.arrayOf(PropTypes.string),
    distanceMeters: PropTypes.number,
    phone: PropTypes.string,
    contactEmail: PropTypes.string,
    website: PropTypes.string,
    source: PropTypes.string,
  }).isRequired,
  origin: PropTypes.shape({
    latitude: PropTypes.number,
    longitude: PropTypes.number,
  }),
};

HospitalCard.defaultProps = {
  origin: null,
};
/* eslint-enable react/prop-types */

function AppointmentsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const load = usePatientLoad(() => patientApi.getAppointments(), []);
  const [actionError, setActionError] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [pendingAppointments, setPendingAppointments] = useState([]);
  const appointments = load.data || [];
  useEffect(() => {
    if (!user?.id) return;
    getOutboxOperations(user.id)
      .then((operations) =>
        setPendingAppointments(
          operations.filter(
            (operation) =>
              operation.type === 'appointment_request' &&
              ['pending', 'conflict', 'failed'].includes(operation.status),
          ),
        ),
      )
      .catch(() => setActionError(true));
  }, [user?.id, load.data]);
  if (load.isLoading) return <StateText>{t('patient.loading')}</StateText>;

  async function cancel(id) {
    setActionError(false);
    try {
      await patientApi.cancelAppointment(id);
      await load.reload();
    } catch {
      setActionError(true);
    }
  }

  async function reschedule(id, startsAt) {
    setActionError(false);
    try {
      await patientApi.rescheduleAppointment(id, startsAt);
      await load.reload();
    } catch {
      setActionError(true);
    }
  }

  return (
    <div className="grid gap-4">
      {confirmation && (
        <section className={`${cardClass} print:!border-0`}>
          <h2 className="text-xl font-bold">{t('patient.confirmationTitle')}</h2>
          {confirmation.status === 'pending' && (
            <p className="mt-2 rounded-xl bg-amber-50 p-3 text-amber-950">
              {t('offline.appointmentWaiting')}
            </p>
          )}
          <p className="mt-3">
            {confirmation.hospitalRef?.name} · {new Date(confirmation.startsAt).toLocaleString()}
          </p>
          <button
            className={`${buttonClass} mt-4 print:hidden`}
            onClick={() => window.print()}
            type="button"
          >
            {t('patient.printSlip')}
          </button>
        </section>
      )}
      <BookingForm
        onBooked={(appointment) => {
          setConfirmation(appointment);
          if (appointment.status === 'pending') {
            getOutboxOperations(user.id)
              .then((operations) =>
                setPendingAppointments(
                  operations.filter(
                    (operation) =>
                      operation.type === 'appointment_request' &&
                      ['pending', 'conflict', 'failed'].includes(operation.status),
                  ),
                ),
              )
              .catch(() => setActionError(true));
          }
          load.reload();
        }}
      />
      <section className={cardClass}>
        <h2 className="text-xl font-bold">{t('patient.myAppointments')}</h2>
        {actionError && (
          <p className="mt-3 text-red-700" role="alert">
            {t('patient.actionError')}
          </p>
        )}
        {!appointments.length ? (
          !pendingAppointments.length && <StateText>{t('patient.noAppointments')}</StateText>
        ) : (
          <ul className="mt-4 grid gap-4">
            {appointments.map((appointment) => (
              <AppointmentCard
                appointment={appointment}
                key={appointment._id}
                onCancel={cancel}
                onReschedule={reschedule}
              />
            ))}
          </ul>
        )}
        {pendingAppointments.length > 0 && (
          <section aria-label={t('offline.pendingAppointments')} className="mt-4">
            <h3 className="font-bold">{t('offline.pendingAppointments')}</h3>
            <ul className="mt-3 grid gap-3">
              {pendingAppointments.map((item) => (
                <li
                  className="rounded-xl border border-amber-400 bg-amber-50 p-3"
                  key={item.clientOpId}
                >
                  <strong>{item.payload.hospitalName || t('patient.hospital')}</strong>
                  <p>{new Date(item.payload.startsAt).toLocaleString()}</p>
                  <p className="mt-1 text-sm">{t('offline.appointmentWaiting')}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </section>
    </div>
  );
}

function BookingForm({ onBooked }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { isOnline } = useConnectivity();
  const location = new URLSearchParams(window.location.search);
  const [hospitals, setHospitals] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [slots, setSlots] = useState([]);
  const [hospitalId, setHospitalId] = useState(location.get('hospital') || '');
  const [department, setDepartment] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [date, setDate] = useState('');
  const [slot, setSlot] = useState('');
  const [type, setType] = useState('consultation');
  const [mode, setMode] = useState('in_person');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [hospitalLoadFailed, setHospitalLoadFailed] = useState(false);
  const [lookupError, setLookupError] = useState(false);
  const [slotsLoading, setSlotsLoading] = useState(false);

  useEffect(() => {
    patientApi
      .getHospitals()
      .then((items) => {
        setHospitals(items);
        setHospitalLoadFailed(false);
      })
      .catch(() => setHospitalLoadFailed(true));
  }, []);

  useEffect(() => {
    if (!hospitalId) {
      setDoctors([]);
      return;
    }
    let active = true;
    setLookupError(false);
    setDoctors([]);
    setSlots([]);
    patientApi
      .getDoctors(hospitalId)
      .then((items) => {
        if (active) setDoctors(items);
      })
      .catch(() => {
        if (active) {
          setDoctors([]);
          setLookupError(true);
        }
      });
    return () => {
      active = false;
    };
  }, [hospitalId]);

  useEffect(() => {
    if (!doctorId || !date) {
      setSlots([]);
      setSlot('');
      setSlotsLoading(false);
      return;
    }
    let active = true;
    setLookupError(false);
    setSlotsLoading(true);
    setSlots([]);
    setSlot('');
    patientApi
      .getSlots(doctorId, date, hospitalId, department)
      .then((items) => {
        if (active) setSlots(items);
      })
      .catch(() => {
        if (active) {
          setSlots([]);
          setLookupError(true);
        }
      })
      .finally(() => {
        if (active) setSlotsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [doctorId, date, hospitalId, department]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setFailed(false);
    const appointmentRequest = {
      hospitalId,
      doctorId,
      ...(department ? { department } : {}),
      startsAt: slot,
      type,
      mode,
      notes,
    };
    try {
      let appointment;
      if (!isOnline) {
        await queueOfflineOperation('appointment_request', appointmentRequest, user.id);
        appointment = {
          ...appointmentRequest,
          _id: crypto.randomUUID(),
          status: 'pending',
          hospitalRef: hospitals.find((item) => item._id === hospitalId),
        };
      } else {
        appointment = await patientApi.createAppointment(appointmentRequest);
        appointment.hospitalRef = hospitals.find((item) => item._id === hospitalId);
      }
      onBooked(appointment);
      setSlot('');
    } catch (requestError) {
      if (!navigator.onLine || requestError.code === 'ERR_NETWORK') {
        try {
          await queueOfflineOperation('appointment_request', appointmentRequest, user.id);
          onBooked({
            ...appointmentRequest,
            _id: crypto.randomUUID(),
            status: 'pending',
            hospitalRef: hospitals.find((item) => item._id === hospitalId),
          });
          setSlot('');
        } catch {
          setFailed(true);
        }
      } else {
        setFailed(true);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={cardClass} onSubmit={submit}>
      <h2 className="text-xl font-bold">{t('patient.bookAppointment')}</h2>
      {hospitalLoadFailed && (
        <ErrorState
          onRetry={() =>
            patientApi
              .getHospitals()
              .then((items) => {
                setHospitals(items);
                setHospitalLoadFailed(false);
              })
              .catch(() => setHospitalLoadFailed(true))
          }
        />
      )}
      {lookupError && (
        <p className="mt-3 text-red-700" role="alert">
          {t('patient.loadError')}
        </p>
      )}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="grid gap-2">
          {t('patient.hospital')}
          <select
            className={fieldClass}
            onChange={(e) => {
              setHospitalId(e.target.value);
              setDepartment('');
              setDoctorId('');
            }}
            required
            value={hospitalId}
          >
            <option value="">{t('patient.choose')}</option>
            {hospitals.map((item) => (
              <option key={item._id} value={item._id}>
                {item.name}
              </option>
            ))}
          </select>
          {hospitalId && doctors.length === 0 && !lookupError && (
            <span className="text-muted">{t('patient.noDoctors')}</span>
          )}
        </label>
        <label className="grid gap-2">
          {t('patient.department')}
          <select
            className={fieldClass}
            onChange={(e) => {
              setDepartment(e.target.value);
              setDoctorId('');
            }}
            value={department}
          >
            <option value="">{t('patient.choose')}</option>
            {hospitals
              .find((item) => item._id === hospitalId)
              ?.departments?.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
          </select>
        </label>
        <label className="grid gap-2">
          {t('patient.doctor')}
          <select
            className={fieldClass}
            onChange={(e) => setDoctorId(e.target.value)}
            required
            value={doctorId}
          >
            <option value="">{t('patient.choose')}</option>
            {doctors
              .filter((item) => !department || item.department === department)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · {item.specialities?.join(', ') || item.doctorType}
                </option>
              ))}
          </select>
        </label>
        <label className="grid gap-2">
          {t('patient.date')}
          <input
            className={fieldClass}
            min={new Date().toISOString().slice(0, 10)}
            onChange={(e) => setDate(e.target.value)}
            required
            type="date"
            value={date}
          />
        </label>
        <label className="grid gap-2">
          {t('patient.appointmentType')}
          <select
            className={fieldClass}
            onChange={(e) => {
              setType(e.target.value);
              if (e.target.value === 'screening') setMode('in_person');
            }}
            value={type}
          >
            <option value="consultation">{t('patient.consultation')}</option>
            <option value="screening">{t('patient.screening')}</option>
            <option value="follow_up">{t('patient.followUp')}</option>
          </select>
        </label>
        <label className="grid gap-2">
          {t('patient.visitMode')}
          <select
            className={fieldClass}
            disabled={type === 'screening'}
            onChange={(e) => setMode(e.target.value)}
            value={mode}
          >
            <option value="in_person">{t('patient.appointmentModes.inPerson')}</option>
            <option value="video">{t('patient.appointmentModes.video')}</option>
          </select>
        </label>
      </div>
      <label className="mt-4 grid gap-2">
        {t('patient.appointmentReason')}
        <textarea
          className={fieldClass}
          maxLength="1000"
          onChange={(e) => setNotes(e.target.value)}
          rows="3"
          value={notes}
        />
      </label>
      {date && doctorId && (
        <label className="mt-4 grid gap-2">
          {t('patient.availableSlot')}
          <select
            className={fieldClass}
            onChange={(e) => setSlot(e.target.value)}
            required
            value={slot}
          >
            <option value="">{t('patient.choose')}</option>
            {slots.map((item) => (
              <option key={item.startsAt} value={item.startsAt}>
                {item.localTime} (IST)
              </option>
            ))}
          </select>
          {!slots.length && !slotsLoading && !lookupError && (
            <span className="text-muted">{t('patient.noSlots')}</span>
          )}
        </label>
      )}
      {failed && (
        <p className="mt-3 text-red-700" role="alert">
          {t('patient.actionError')}
        </p>
      )}
      <button className={`${buttonClass} mt-4`} disabled={busy || !slot} type="submit">
        {busy ? t('patient.loading') : t('patient.confirmBooking')}
      </button>
    </form>
  );
}

function AppointmentCard({ appointment, onCancel, onReschedule }) {
  const { t } = useTranslation();
  const upcoming =
    ['requested', 'scheduled'].includes(appointment.status) &&
    new Date(appointment.startsAt) > new Date();
  const appointmentEnd = new Date(
    appointment.endsAt || new Date(appointment.startsAt).getTime() + 30 * 60 * 1000,
  );
  const canJoinVideo =
    appointment.mode === 'video' &&
    appointment.status === 'scheduled' &&
    Date.now() >= new Date(appointment.startsAt).getTime() - 15 * 60 * 1000 &&
    Date.now() <= appointmentEnd.getTime() + 30 * 60 * 1000;
  const [date, setDate] = useState('');
  const [slots, setSlots] = useState([]);
  const [slotLoadError, setSlotLoadError] = useState(false);
  useEffect(() => {
    if (!date) {
      setSlots([]);
      setSlotLoadError(false);
      return;
    }
    let active = true;
    setSlots([]);
    setSlotLoadError(false);
    patientApi
      .getSlots(
        appointment.doctorRef?._id,
        date,
        appointment.hospitalRef?._id,
        appointment.department,
      )
      .then((items) => {
        if (active) setSlots(items);
      })
      .catch(() => {
        if (active) {
          setSlots([]);
          setSlotLoadError(true);
        }
      });
    return () => {
      active = false;
    };
  }, [appointment.department, appointment.doctorRef?._id, appointment.hospitalRef?._id, date]);
  return (
    <li className="rounded-xl border border-border p-4">
      <strong>{appointment.hospitalRef?.name || t('patient.hospital')}</strong>
      <p className="mt-1">
        {new Date(appointment.startsAt).toLocaleString()} ·{' '}
        {t(`patient.statuses.${appointment.status}`)}
      </p>
      <p className="mt-1 text-sm text-muted">
        {t(`patient.appointmentModes.${appointment.mode === 'video' ? 'video' : 'inPerson'}`)}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {canJoinVideo && (
          <Link
            className="min-h-touch inline-flex items-center rounded-xl bg-brand px-4 py-3 font-semibold text-white"
            to={`/video/appointments/${appointment._id}`}
          >
            {t('patient.joinVideo')}
          </Link>
        )}
        {upcoming && (
          <button
            className="min-h-touch rounded-xl border border-border px-3"
            onClick={() => onCancel(appointment._id)}
            type="button"
          >
            {t('patient.cancel')}
          </button>
        )}
        {upcoming && (
          <label className="flex flex-wrap items-center gap-2">
            {t('patient.reschedule')}
            <input
              className={`${fieldClass} w-auto`}
              min={new Date().toISOString().slice(0, 10)}
              onChange={(e) => setDate(e.target.value)}
              type="date"
              value={date}
            />
            {slots.length > 0 && (
              <select
                aria-label={t('patient.availableSlot')}
                className={fieldClass}
                onChange={(e) => e.target.value && onReschedule(appointment._id, e.target.value)}
                defaultValue=""
              >
                <option value="">{t('patient.choose')}</option>
                {slots.map((item) => (
                  <option key={item.startsAt} value={item.startsAt}>
                    {item.localTime} IST
                  </option>
                ))}
              </select>
            )}
            {slotLoadError && <span className="text-red-700">{t('patient.loadError')}</span>}
            {!slots.length && !slotLoadError && date && (
              <span className="text-muted">{t('patient.noSlots')}</span>
            )}
          </label>
        )}
      </div>
    </li>
  );
}

function ReportsPage() {
  const { t, i18n } = useTranslation();
  const load = usePatientLoad(() => patientApi.getReports(), []);
  const [title, setTitle] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(false);
  const [explanations, setExplanations] = useState({});
  if (load.isLoading) return <StateText>{t('patient.loading')}</StateText>;
  if (load.error) return <ErrorState onRetry={load.reload} />;

  async function upload(event) {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setActionError(false);
    try {
      await patientApi.uploadReport(file, title);
      setTitle('');
      setFile(null);
      event.target.reset();
      await load.reload();
    } catch {
      setActionError(true);
    } finally {
      setBusy(false);
    }
  }

  async function explain(id) {
    const terms = (explanations[id]?.terms || '')
      .split(',')
      .map((term) => term.trim())
      .filter(Boolean);
    if (!terms.length) return;
    setExplanations((current) => ({
      ...current,
      [id]: { ...current[id], loading: true, result: null },
    }));
    try {
      const result = await patientApi.explainReport(id, terms, i18n.language);
      setExplanations((current) => ({
        ...current,
        [id]: { ...current[id], loading: false, result },
      }));
    } catch {
      setExplanations((current) => ({
        ...current,
        [id]: { ...current[id], loading: false, failed: true },
      }));
    }
  }

  return (
    <div className="grid gap-4">
      <form className={cardClass} onSubmit={upload}>
        <h2 className="text-xl font-bold">{t('patient.reports')}</h2>
        <p className="mt-2 text-muted">{t('patient.reportPrivacy')}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="grid gap-2">
            {t('patient.reportTitle')}
            <input
              className={fieldClass}
              maxLength="180"
              onChange={(e) => setTitle(e.target.value)}
              required
              value={title}
            />
          </label>
          <label className="grid gap-2">
            {t('patient.chooseFile')}
            <input
              accept="application/pdf,image/jpeg,image/png"
              className="min-h-touch"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              required
              type="file"
            />
          </label>
        </div>
        {actionError && (
          <p className="mt-3 text-red-700" role="alert">
            {t('patient.actionError')}
          </p>
        )}
        <button className={`${buttonClass} mt-4`} disabled={busy || !file} type="submit">
          {t('patient.upload')}
        </button>
      </form>
      {!load.data.length ? (
        <section className={cardClass}>
          <StateText>{t('patient.noReports')}</StateText>
        </section>
      ) : (
        <ul className="grid gap-4">
          {load.data.map((report) => (
            <li className={cardClass} key={report.id}>
              <h3 className="font-bold">{report.title}</h3>
              <p className="mt-1 text-muted">
                {report.originalName} · {new Date(report.createdAt).toLocaleDateString()}
              </p>
              <a
                className="mt-3 inline-flex min-h-touch items-center font-semibold text-brand"
                href={report.downloadUrl}
              >
                {t('patient.viewReport')}
              </a>
              <p className="mt-3 rounded-xl bg-brand-soft p-3 font-semibold">
                {t('patient.notDiagnosis')}
              </p>
              <label className="mt-3 grid gap-2">
                {t('patient.explainTerms')}
                <input
                  className={fieldClass}
                  onChange={(e) =>
                    setExplanations((current) => ({
                      ...current,
                      [report.id]: { ...current[report.id], terms: e.target.value },
                    }))
                  }
                  placeholder={t('patient.termExample')}
                  value={explanations[report.id]?.terms || ''}
                />
              </label>
              <button
                className="mt-3 min-h-touch rounded-xl border border-border px-4"
                disabled={explanations[report.id]?.loading}
                onClick={() => explain(report.id)}
                type="button"
              >
                {t('patient.explain')}
              </button>
              {explanations[report.id]?.failed && (
                <p className="mt-2 text-red-700" role="alert">
                  {t('patient.actionError')}
                </p>
              )}
              {explanations[report.id]?.result && (
                <p className="mt-3 leading-7">
                  {explanations[report.id].result.explanation}
                  <br />
                  <strong>{explanations[report.id].result.disclaimer}</strong>
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RemindersPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { isOnline } = useConnectivity();
  const load = usePatientLoad(() => patientApi.getReminders(), []);
  const reminderData = load.data;
  const reloadReminders = load.reload;
  const [medicineName, setMedicineName] = useState('');
  const [instructions, setInstructions] = useState('');
  const [times, setTimes] = useState('09:00');
  const [repeat, setRepeat] = useState('daily');
  const [repeatDays, setRepeatDays] = useState([]);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(false);
  const [cachedReminders, setCachedReminders] = useState([]);

  useEffect(() => {
    if (!user?.id) return;
    getCachedReminderSchedules(user.id)
      .then(setCachedReminders)
      .catch(() => setActionError(true));
  }, [user?.id]);

  useEffect(() => {
    if (reminderData?.reminders && user?.id)
      cacheReminderSchedules(reminderData.reminders, user.id).catch(() => setActionError(true));
  }, [reminderData, user?.id]);
  useEffect(() => {
    if (isOnline) void reloadReminders();
  }, [isOnline, reloadReminders]);
  useEffect(() => {
    if (!('Notification' in window) || Notification.permission !== 'granted') return undefined;
    const notifyDue = () => {
      const now = new Date();
      const today = indiaDate(now);
      const indiaParts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).formatToParts(now);
      const localTime = `${indiaParts.find((part) => part.type === 'hour').value}:${indiaParts.find((part) => part.type === 'minute').value}`;
      const weekday = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Kolkata',
        weekday: 'short',
      }).format(now);
      const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(weekday);
      const currentReminders = load.data?.reminders || cachedReminders;
      const overrides = cachedReminders.filter(
        (item) => item.offlineOnly || item.id?.startsWith('local-'),
      );
      const reminders = currentReminders.map(
        (item) =>
          overrides.find((local) => String(local.id) === String(item.id || item._id)) || item,
      );
      reminders.push(
        ...overrides.filter(
          (local) =>
            !currentReminders.some((item) => String(item.id || item._id) === String(local.id)),
        ),
      );
      reminders
        .filter((item) => item.isActive && item.scheduleTimes.includes(localTime))
        .filter((item) => indiaDate(new Date(item.startsAt)) <= today)
        .filter((item) => !item.endsAt || indiaDate(new Date(item.endsAt)) >= today)
        .filter((item) => item.repeat === 'daily' || item.repeatDays.includes(day))
        .forEach((item) => {
          const key = `aarogya-reminder-notified-${item.id || item._id}-${today}-${localTime}`;
          if (localStorage.getItem(key)) return;
          const options = { body: t('patient.reminderNotificationBody') };
          if ('serviceWorker' in navigator) {
            navigator.serviceWorker.ready
              .then((registration) =>
                registration.showNotification(t('patient.reminderNotificationTitle'), options),
              )
              .catch(() => {
                if ('Notification' in window)
                  new Notification(t('patient.reminderNotificationTitle'), options);
              });
          } else {
            new Notification(t('patient.reminderNotificationTitle'), options);
          }
          localStorage.setItem(key, 'true');
        });
    };
    notifyDue();
    const timer = window.setInterval(notifyDue, 60000);
    return () => window.clearInterval(timer);
  }, [load.data, cachedReminders, t]);
  if (load.isLoading) return <StateText>{t('patient.loading')}</StateText>;
  async function addReminder(event) {
    event.preventDefault();
    setBusy(true);
    setActionError(false);
    try {
      if ('Notification' in window && Notification.permission === 'default')
        await Notification.requestPermission();
      const reminder = {
        medicineName,
        instructions,
        scheduleTimes: times.split(',').map((value) => value.trim()),
        repeat,
        repeatDays: repeat === 'weekly' ? repeatDays : [],
        startsAt: new Date().toISOString(),
        isActive: true,
      };
      if (!isOnline) {
        const saved = await saveLocalReminder(reminder, user.id);
        setCachedReminders((items) => [...items.filter((item) => item.id !== saved.id), saved]);
      } else {
        await patientApi.createReminder(reminder);
        await load.reload();
      }
      setMedicineName('');
      setInstructions('');
    } catch (requestError) {
      if (!navigator.onLine || requestError.code === 'ERR_NETWORK') {
        try {
          const saved = await saveLocalReminder(
            {
              medicineName,
              instructions,
              scheduleTimes: times.split(',').map((value) => value.trim()),
              repeat,
              repeatDays: repeat === 'weekly' ? repeatDays : [],
              startsAt: new Date().toISOString(),
              isActive: true,
            },
            user.id,
          );
          setCachedReminders((items) => [...items, saved]);
        } catch {
          setActionError(true);
        }
      } else {
        setActionError(true);
      }
    } finally {
      setBusy(false);
    }
  }

  async function record(reminder, status) {
    try {
      if (!isOnline || reminder.offlineOnly || reminder.id?.startsWith('local-')) {
        const saved = await saveLocalReminder(
          {
            ...reminder,
            lastLocalLog: { status, occurredAt: new Date().toISOString() },
          },
          user.id,
        );
        setCachedReminders((items) =>
          items.map((item) => (String(item.id || item._id) === String(saved.id) ? saved : item)),
        );
      } else {
        await patientApi.logReminder(reminder._id, new Date().toISOString(), status);
        await load.reload();
      }
    } catch (requestError) {
      if (requestError.code === 'ERR_NETWORK' || !navigator.onLine) {
        try {
          const saved = await saveLocalReminder(
            {
              ...reminder,
              lastLocalLog: { status, occurredAt: new Date().toISOString() },
            },
            user.id,
          );
          setCachedReminders((items) =>
            items.map((item) => (String(item.id || item._id) === String(saved.id) ? saved : item)),
          );
        } catch {
          setActionError(true);
        }
      } else {
        setActionError(true);
      }
    }
  }

  async function remove(id) {
    try {
      if (!isOnline || String(id).startsWith('local-')) {
        await deleteLocalReminder(id);
        setCachedReminders((items) => items.filter((item) => String(item.id) !== String(id)));
      } else {
        await patientApi.deleteReminder(id);
        await load.reload();
      }
    } catch {
      setActionError(true);
    }
  }

  const currentReminders = load.data?.reminders || cachedReminders;
  const localOverrides = cachedReminders.filter(
    (item) => item.offlineOnly || item.id?.startsWith('local-'),
  );
  const visibleReminders = currentReminders.map(
    (item) =>
      localOverrides.find((local) => String(local.id) === String(item.id || item._id)) || item,
  );
  visibleReminders.push(
    ...localOverrides.filter(
      (local) => !currentReminders.some((item) => String(item.id || item._id) === String(local.id)),
    ),
  );

  return (
    <div className="grid gap-4">
      <form className={cardClass} onSubmit={addReminder}>
        <h2 className="text-xl font-bold">{t('patient.reminders')}</h2>
        <p className="mt-2 text-muted">{t('patient.reminderDisclaimer')}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="grid gap-2">
            {t('patient.medicineName')}
            <input
              className={fieldClass}
              onChange={(e) => setMedicineName(e.target.value)}
              required
              value={medicineName}
            />
          </label>
          <label className="grid gap-2">
            {t('patient.doseInstructions')}
            <input
              className={fieldClass}
              onChange={(e) => setInstructions(e.target.value)}
              value={instructions}
            />
          </label>
          <label className="grid gap-2">
            {t('patient.scheduleTimes')}
            <input
              className={fieldClass}
              onChange={(e) => setTimes(e.target.value)}
              placeholder="09:00, 21:00"
              required
              value={times}
            />
          </label>
          <label className="grid gap-2">
            {t('patient.repeat')}
            <select
              className={fieldClass}
              onChange={(e) => setRepeat(e.target.value)}
              value={repeat}
            >
              <option value="daily">{t('patient.repeatDaily')}</option>
              <option value="weekly">{t('patient.repeatWeekly')}</option>
              <option value="custom">{t('patient.repeatCustom')}</option>
            </select>
          </label>
        </div>
        {repeat !== 'daily' && (
          <label className="mt-3 grid gap-2">
            {t('patient.repeatDays')}
            <input
              className={fieldClass}
              onChange={(e) =>
                setRepeatDays(
                  e.target.value
                    .split(',')
                    .map((value) => Number(value.trim()))
                    .filter((value) => Number.isInteger(value) && value >= 0 && value <= 6),
                )
              }
              placeholder="0, 2, 4"
              value={repeatDays.join(', ')}
            />
          </label>
        )}
        {(!isOnline || load.error) && (
          <p className="mt-3 text-muted">{t('patient.offlineReminders')}</p>
        )}
        <button className={`${buttonClass} mt-4`} disabled={busy} type="submit">
          {t('patient.addReminder')}
        </button>
      </form>
      {actionError && (
        <p className="text-red-700" role="alert">
          {t('patient.actionError')}
        </p>
      )}
      {visibleReminders.filter((item) => item.isActive).length === 0 ? (
        <section className={cardClass}>
          <StateText>{t('patient.noReminders')}</StateText>
        </section>
      ) : (
        <ul className="grid gap-4">
          {visibleReminders
            .filter((item) => item.isActive)
            .map((reminder) => (
              <li className={cardClass} key={reminder._id || reminder.id}>
                <h3 className="font-bold">{reminder.medicineName}</h3>
                <p className="mt-1">
                  {reminder.scheduleTimes.join(', ')} · {reminder.instructions || ''}
                </p>
                {(reminder.offlineOnly || reminder.id?.startsWith('local-')) && (
                  <p className="mt-2 text-sm text-amber-800">{t('offline.deviceOnlyReminder')}</p>
                )}
                {(isOnline || reminder.offlineOnly || reminder.id?.startsWith('local-')) && (
                  <ReminderEditor
                    onSave={async (values) => {
                      try {
                        if (
                          !isOnline ||
                          reminder.offlineOnly ||
                          reminder.id?.startsWith('local-')
                        ) {
                          const saved = await saveLocalReminder(
                            { ...reminder, ...values },
                            user.id,
                          );
                          setCachedReminders((items) =>
                            items.map((item) =>
                              String(item.id || item._id) === String(reminder.id || reminder._id)
                                ? saved
                                : item,
                            ),
                          );
                        } else {
                          await patientApi.updateReminder(reminder._id, values);
                          await load.reload();
                        }
                      } catch {
                        setActionError(true);
                      }
                    }}
                    reminder={reminder}
                  />
                )}
                <div className="mt-3 flex flex-wrap gap-3">
                  {(isOnline || reminder.offlineOnly || reminder.id?.startsWith('local-')) && (
                    <button
                      className="min-h-touch rounded-xl border border-border px-3"
                      onClick={() => record(reminder, 'taken')}
                      type="button"
                    >
                      {t('patient.markTaken')}
                    </button>
                  )}
                  {(isOnline || reminder.offlineOnly || reminder.id?.startsWith('local-')) && (
                    <button
                      className="min-h-touch rounded-xl border border-border px-3"
                      onClick={() => record(reminder, 'skipped')}
                      type="button"
                    >
                      {t('patient.markSkipped')}
                    </button>
                  )}
                  {(isOnline || reminder.id?.startsWith('local-')) && (
                    <button
                      className="min-h-touch rounded-xl border border-border px-3"
                      onClick={() => remove(reminder.id || reminder._id)}
                      type="button"
                    >
                      {t('patient.removeReminder')}
                    </button>
                  )}
                </div>
                {reminder.lastLocalLog && (
                  <p className="mt-2 text-sm text-muted">
                    {t(
                      reminder.lastLocalLog.status === 'taken'
                        ? 'patient.markTaken'
                        : 'patient.markSkipped',
                    )}
                    {' · '}
                    {new Date(reminder.lastLocalLog.occurredAt).toLocaleString()}
                  </p>
                )}
              </li>
            ))}
        </ul>
      )}
      {!load.error && (
        <section className={cardClass}>
          <h3 className="font-bold">{t('patient.reminderHistory')}</h3>
          {load.data.history.length ? (
            <ul className="mt-3 grid gap-2">
              {load.data.history.map((item) => (
                <li key={item._id}>
                  {new Date(item.recordedAt).toLocaleString()} · {item.status}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-muted">{t('patient.noHistory')}</p>
          )}
        </section>
      )}
    </div>
  );
}

function ContentPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { isOnline } = useConnectivity();
  const [department, setDepartment] = useState('');
  const [topic, setTopic] = useState('');
  const load = usePatientLoad(
    () => patientApi.getContent(i18n.language, topic || undefined, department),
    [i18n.language, topic, department],
  );
  const departmentsLoad = usePatientLoad(() => patientApi.getDepartments(), []);
  const progressLoad = usePatientLoad(() => patientApi.getEducationProgress(), []);
  const [errors, setErrors] = useState({});
  const [cacheLoadError, setCacheLoadError] = useState(false);
  const [cachedItems, setCachedItems] = useState([]);
  const [progressValues, setProgressValues] = useState({});
  const [savedProgress, setSavedProgress] = useState({});
  const [pendingProgress, setPendingProgress] = useState({});
  const [downloaded, setDownloaded] = useState({});
  const [mediaSources, setMediaSources] = useState({});
  const mediaUrlsRef = useRef(new Set());
  const availableItems = load.data || cachedItems;
  const items = useMemo(
    () =>
      availableItems.filter(
        (item) =>
          !department ||
          !item.department ||
          item.department.toLocaleLowerCase() === department.toLocaleLowerCase(),
      ),
    [availableItems, department],
  );
  const filteredItems = useMemo(
    () => items.filter((item) => !topic || item.category === topic),
    [items, topic],
  );
  useEffect(() => {
    let active = true;
    Promise.all(
      items
        .filter((item) => item.mediaUrl)
        .map(async (item) => {
          const response = await caches.match(item.mediaUrl);
          if (!response) return null;
          const source = URL.createObjectURL(await response.blob());
          mediaUrlsRef.current.add(source);
          return [item._id || item.id, source];
        }),
    )
      .then((entries) => {
        if (active)
          setMediaSources((current) => ({
            ...current,
            ...Object.fromEntries(entries.filter(Boolean)),
          }));
      })
      .catch(() => {
        if (active) setCacheLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [items]);
  useEffect(
    () => () => {
      mediaUrlsRef.current.forEach((source) => URL.revokeObjectURL(source));
    },
    [],
  );
  useEffect(() => {
    if (!user?.id) return undefined;
    const refreshPendingProgress = async () => {
      try {
        const operations = await getOutboxOperations(user.id);
        const pending = operations
          .filter(
            (operation) =>
              operation.type === 'learning_progress' &&
              ['pending', 'failed', 'conflict'].includes(operation.status),
          )
          .reduce((state, operation) => {
            state[operation.payload.contentId] = true;
            return state;
          }, {});
        setPendingProgress(pending);
      } catch {
        setCacheLoadError(true);
      }
    };
    window.addEventListener('aarogya:sync-complete', refreshPendingProgress);
    void refreshPendingProgress();
    return () => window.removeEventListener('aarogya:sync-complete', refreshPendingProgress);
  }, [user?.id]);
  useEffect(() => {
    if (load.data) {
      Promise.all(load.data.map((item) => cacheEducationItem(item)))
        .then(() => setCacheLoadError(false))
        .catch(() => setCacheLoadError(true));
    }
  }, [load.data]);
  useEffect(() => {
    if (!progressLoad.data) return;
    setProgressValues((current) => {
      const progress = { ...current };
      for (const entry of progressLoad.data) {
        if (progress[entry.contentId] === undefined)
          progress[entry.contentId] = entry.progressPercent;
      }
      return progress;
    });
  }, [progressLoad.data]);

  useEffect(() => {
    if (!load.error) return;
    getCachedEducationItems(i18n.language)
      .then(setCachedItems)
      .catch(() => {
        setCachedItems([]);
        setCacheLoadError(true);
      });
  }, [load.error, i18n.language]);
  if (load.isLoading) return <StateText>{t('patient.loading')}</StateText>;
  const educationFilters = (
    <>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="grid gap-2 font-semibold">
          {t('patient.educationLanguage')}
          <select
            className={fieldClass}
            onChange={(event) => void i18n.changeLanguage(event.target.value)}
            value={i18n.language.startsWith('te') ? 'te' : 'en'}
          >
            <option value="en">{t('app.english')}</option>
            <option value="te">{t('app.telugu')}</option>
          </select>
        </label>
        <label className="grid gap-2 font-semibold">
          {t('patient.educationTopic')}
          <select
            className={fieldClass}
            onChange={(event) => setTopic(event.target.value)}
            value={topic}
          >
            <option value="">{t('patient.allEducationTopics')}</option>
            {['prevention', 'symptoms', 'screening', 'care', 'wellbeing'].map((value) => (
              <option key={value} value={value}>
                {t(`patient.educationCategories.${value}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-2 font-semibold">
          {t('patient.educationDepartment')}
          <select
            className={fieldClass}
            onChange={(event) => setDepartment(event.target.value)}
            value={department}
          >
            <option value="">{t('patient.allDepartments')}</option>
            {(departmentsLoad.data || []).map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
      </div>
      {departmentsLoad.error && (
        <p className="mt-2 text-red-700" role="alert">
          {t('patient.departmentLoadError')}
        </p>
      )}
      {progressLoad.error && (
        <p className="mt-2 text-red-700" role="alert">
          {t('patient.progressLoadError')}
        </p>
      )}
    </>
  );
  if (load.error && !filteredItems.length)
    return (
      <section className={cardClass}>
        <ErrorState onRetry={load.reload} />
        {educationFilters}
      </section>
    );
  if (!filteredItems.length)
    return (
      <section className={cardClass}>
        <h2 className="text-xl font-bold">{t('patient.education')}</h2>
        {educationFilters}
        {cacheLoadError && (
          <p className="text-red-700" role="alert">
            {t('offline.storageUnavailable')}
          </p>
        )}
        <StateText>{t('patient.noContent')}</StateText>
      </section>
    );

  async function saveProgress(item, value) {
    try {
      if (!isOnline) {
        await queueOfflineOperation(
          'learning_progress',
          { contentId: item._id || item.id, progressPercent: value },
          user.id,
        );
        setPendingProgress((current) => ({ ...current, [item._id || item.id]: true }));
      } else {
        await patientApi.updateProgress(item._id || item.id, value);
        setPendingProgress((current) => ({ ...current, [item._id || item.id]: false }));
      }
      setSavedProgress((current) => ({ ...current, [item._id || item.id]: true }));
    } catch (requestError) {
      if (requestError.code === 'ERR_NETWORK' || !navigator.onLine) {
        try {
          await queueOfflineOperation(
            'learning_progress',
            { contentId: item._id || item.id, progressPercent: value },
            user.id,
          );
          setSavedProgress((current) => ({ ...current, [item._id || item.id]: true }));
          setPendingProgress((current) => ({ ...current, [item._id || item.id]: true }));
          return;
        } catch {
          setErrors((current) => ({ ...current, [item._id || item.id]: true }));
          return;
        }
      }
      setErrors((current) => ({ ...current, [item._id || item.id]: true }));
    }
  }

  async function download(item) {
    try {
      await cacheEducationItem(item);
      await cacheEducationMedia(item);
      if (item.mediaUrl) {
        const response = await caches.match(item.mediaUrl);
        if (response) {
          const source = URL.createObjectURL(await response.blob());
          mediaUrlsRef.current.add(source);
          setMediaSources((current) => ({ ...current, [item._id || item.id]: source }));
        }
      }
      setDownloaded((current) => ({ ...current, [item._id || item.id]: true }));
    } catch {
      setErrors((current) => ({ ...current, [item._id || item.id]: true }));
    }
  }

  return (
    <section className={cardClass}>
      <h2 className="text-xl font-bold">{t('patient.education')}</h2>
      {educationFilters}
      <Link
        className="mt-2 inline-flex min-h-touch items-center font-semibold text-brand"
        to="/offline/education"
      >
        {t('patient.openOfflineEducation')}
      </Link>
      {load.error && <p className="mt-2 text-muted">{t('patient.offlineEducation')}</p>}
      <ul className="mt-4 grid gap-4">
        {filteredItems.map((item) => (
          <li className="rounded-xl border border-border p-4" key={item._id || item.id}>
            <h3 className="font-bold">{item.title}</h3>
            <p className="mt-1 text-sm text-muted">
              {t(`patient.educationCategories.${item.category}`)}
            </p>
            <p className="mt-2 leading-7">{item.body}</p>
            {item.mediaUrl && (
              <video
                className="mt-3 max-h-80 w-full rounded-xl"
                controls
                preload="none"
                src={mediaSources[item._id || item.id] || item.mediaUrl}
              >
                {(item.captions || []).map((caption) => (
                  <track
                    default={caption.language === (i18n.language.startsWith('te') ? 'te' : 'en')}
                    key={caption.language}
                    kind="captions"
                    label={t(caption.language === 'te' ? 'app.telugu' : 'app.english')}
                    src={caption.url}
                    srcLang={caption.language}
                  />
                ))}
                {t('patient.videoUnsupported')}
              </video>
            )}
            <label className="mt-4 grid gap-2">
              {t('patient.progress')}
              <input
                aria-label={`${t('patient.progress')} ${item.title}`}
                className="w-full accent-brand"
                max="100"
                min="0"
                onChange={(e) =>
                  setProgressValues((current) => ({
                    ...current,
                    [item._id || item.id]: Number(e.target.value),
                  }))
                }
                type="range"
                value={progressValues[item._id || item.id] ?? 0}
              />
            </label>
            <button
              className="mt-3 min-h-touch rounded-xl border border-border px-4"
              onClick={() => saveProgress(item, progressValues[item._id || item.id] ?? 0)}
              type="button"
            >
              {t('patient.saveProgress')}
            </button>
            <button
              className="mt-3 min-h-touch rounded-xl border border-border px-4 sm:ml-2"
              onClick={() => download(item)}
              type="button"
            >
              {t('patient.downloadOffline')}
            </button>
            {savedProgress[item._id || item.id] && (
              <p className="mt-2 text-muted">
                {pendingProgress[item._id || item.id]
                  ? t('offline.progressPending')
                  : t('patient.progressSaved')}
              </p>
            )}
            {downloaded[item._id || item.id] && (
              <p className="mt-2 text-muted">{t('patient.contentDownloaded')}</p>
            )}
            {errors[item._id || item.id] && (
              <p className="mt-2 text-red-700" role="alert">
                {t('patient.actionError')}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function ReminderEditor({ reminder, onSave }) {
  const { t } = useTranslation();
  const [medicineName, setMedicineName] = useState(reminder.medicineName);
  const [instructions, setInstructions] = useState(reminder.instructions || '');
  const [times, setTimes] = useState(reminder.scheduleTimes.join(', '));
  const [repeat, setRepeat] = useState(reminder.repeat || 'daily');
  const [repeatDays, setRepeatDays] = useState((reminder.repeatDays || []).join(', '));

  async function submit(event) {
    event.preventDefault();
    await onSave({
      medicineName,
      instructions,
      scheduleTimes: times.split(',').map((value) => value.trim()),
      repeat,
      repeatDays:
        repeat === 'daily' ? [] : repeatDays.split(',').map((value) => Number(value.trim())),
    });
  }

  return (
    <details className="mt-3">
      <summary className="min-h-touch cursor-pointer font-semibold text-brand">
        {t('patient.editReminder')}
      </summary>
      <form className="mt-3 grid gap-3" onSubmit={submit}>
        <label className="grid gap-2">
          {t('patient.medicineName')}
          <input
            className={fieldClass}
            onChange={(e) => setMedicineName(e.target.value)}
            required
            value={medicineName}
          />
        </label>
        <label className="grid gap-2">
          {t('patient.doseInstructions')}
          <input
            className={fieldClass}
            onChange={(e) => setInstructions(e.target.value)}
            value={instructions}
          />
        </label>
        <label className="grid gap-2">
          {t('patient.scheduleTimes')}
          <input
            className={fieldClass}
            onChange={(e) => setTimes(e.target.value)}
            required
            value={times}
          />
        </label>
        <label className="grid gap-2">
          {t('patient.repeat')}
          <select className={fieldClass} onChange={(e) => setRepeat(e.target.value)} value={repeat}>
            <option value="daily">{t('patient.repeatDaily')}</option>
            <option value="weekly">{t('patient.repeatWeekly')}</option>
            <option value="custom">{t('patient.repeatCustom')}</option>
          </select>
        </label>
        {repeat !== 'daily' && (
          <label className="grid gap-2">
            {t('patient.repeatDays')}
            <input
              className={fieldClass}
              onChange={(e) => setRepeatDays(e.target.value)}
              placeholder="0, 2, 4"
              value={repeatDays}
            />
          </label>
        )}
        <button
          className="min-h-touch rounded-xl border border-border px-4 font-semibold"
          type="submit"
        >
          {t('patient.save')}
        </button>
      </form>
    </details>
  );
}

export function EmergencyPage() {
  const { t } = useTranslation();
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <section className={`${cardClass} text-center`}>
        <h1 className="text-3xl font-bold">{t('patient.emergencyTitle')}</h1>
        <p className="mx-auto mt-4 max-w-xl text-lg leading-8">{t('patient.emergencyGuidance')}</p>
        <a
          className="mt-6 inline-flex min-h-[64px] min-w-[220px] items-center justify-center rounded-2xl bg-red-700 px-6 text-2xl font-bold text-white"
          href="tel:112"
        >
          {t('patient.call112')}
        </a>
        <p className="mt-3 text-muted">{t('patient.emergencyOffline')}</p>
        <Link
          className="mt-4 inline-flex min-h-touch items-center font-semibold text-brand"
          to="/workspace/patient/hospitals"
        >
          {t('patient.nearestHospital')}
        </Link>
      </section>
    </main>
  );
}

export function OfflineEducationPage() {
  const { t, i18n } = useTranslation();
  const [items, setItems] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);
  const [mediaSources, setMediaSources] = useState({});

  useEffect(() => {
    getCachedEducationItems(i18n.language)
      .then(setItems)
      .catch(() => setError(true))
      .finally(() => setIsLoading(false));
  }, [i18n.language]);
  useEffect(() => {
    let active = true;
    const objectUrls = [];
    Promise.all(
      items
        .filter((item) => item.mediaUrl)
        .map(async (item) => {
          const cached = await caches.match(item.mediaUrl);
          if (!cached) return null;
          const blobUrl = URL.createObjectURL(await cached.blob());
          objectUrls.push(blobUrl);
          return [item.id, blobUrl];
        }),
    )
      .then((entries) => {
        if (active) setMediaSources(Object.fromEntries(entries.filter(Boolean)));
      })
      .catch(() => {
        if (active) setMediaSources({});
      });
    return () => {
      active = false;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [items]);

  if (isLoading) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8">
        <StateText>{t('patient.loading')}</StateText>
      </main>
    );
  }
  if (error) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8">
        <ErrorState onRetry={() => window.location.reload()} />
      </main>
    );
  }
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <section className={cardClass}>
        <h1 className="text-2xl font-bold">{t('patient.offlineEducationTitle')}</h1>
        {!items.length ? (
          <StateText>{t('patient.noOfflineEducation')}</StateText>
        ) : (
          <ul className="mt-4 grid gap-4">
            {items.map((item) => (
              <li className="rounded-xl border border-border p-4" key={item.id}>
                <h2 className="font-bold">{item.title}</h2>
                <p className="mt-2 leading-7">{item.body}</p>
                {item.mediaUrl && (
                  <video
                    className="mt-3 max-h-80 w-full rounded-xl"
                    controls
                    preload="none"
                    src={mediaSources[item.id] || item.mediaUrl}
                  >
                    {t('patient.videoUnsupported')}
                  </video>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

PatientFeaturePage.propTypes = {
  feature: PropTypes.string.isRequired,
};
HospitalCard.propTypes = {
  hospital: PropTypes.shape({
    _id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    phone: PropTypes.string,
    address: PropTypes.shape({
      city: PropTypes.string,
      district: PropTypes.string,
      state: PropTypes.string,
    }),
    departments: PropTypes.arrayOf(PropTypes.string),
    location: PropTypes.shape({
      coordinates: PropTypes.arrayOf(PropTypes.number),
    }),
  }).isRequired,
  position: PropTypes.shape({
    latitude: PropTypes.number,
    longitude: PropTypes.number,
  }),
};
BookingForm.propTypes = {
  onBooked: PropTypes.func.isRequired,
};
AppointmentCard.propTypes = {
  appointment: PropTypes.shape({
    _id: PropTypes.string.isRequired,
    status: PropTypes.string.isRequired,
    startsAt: PropTypes.string.isRequired,
    endsAt: PropTypes.string,
    mode: PropTypes.string,
    department: PropTypes.string,
    doctorRef: PropTypes.shape({ _id: PropTypes.string }),
    hospitalRef: PropTypes.shape({ _id: PropTypes.string, name: PropTypes.string }),
  }).isRequired,
  onCancel: PropTypes.func.isRequired,
  onReschedule: PropTypes.func.isRequired,
};
ReminderEditor.propTypes = {
  reminder: PropTypes.shape({
    medicineName: PropTypes.string.isRequired,
    instructions: PropTypes.string,
    scheduleTimes: PropTypes.arrayOf(PropTypes.string).isRequired,
    repeat: PropTypes.string,
    repeatDays: PropTypes.arrayOf(PropTypes.number),
  }).isRequired,
  onSave: PropTypes.func.isRequired,
};
FeatureLink.propTypes = {
  to: PropTypes.string.isRequired,
  label: PropTypes.string.isRequired,
};
StateText.propTypes = {
  children: PropTypes.node.isRequired,
};
ErrorState.propTypes = {
  onRetry: PropTypes.func.isRequired,
};

function FeatureLink({ to, label }) {
  return (
    <Link
      className="inline-flex min-h-touch items-center justify-center rounded-xl bg-brand px-4 py-3 text-center font-semibold text-white"
      to={to}
    >
      {label}
    </Link>
  );
}

function StateText({ children }) {
  return (
    <p className="rounded-xl border border-border bg-surface p-5 text-muted" role="status">
      {children}
    </p>
  );
}

function ErrorState({ onRetry }) {
  const { t } = useTranslation();
  return (
    <div className="rounded-xl border border-border bg-surface p-5">
      <p role="alert">{t('patient.loadError')}</p>
      <button
        className="mt-3 min-h-touch rounded-xl border border-border px-4"
        onClick={onRetry}
        type="button"
      >
        {t('patient.retry')}
      </button>
    </div>
  );
}

function patientAge(patient) {
  if (Number.isFinite(Number(patient?.age)) && Number(patient.age) > 0) {
    return Number(patient.age);
  }
  if (!patient?.dateOfBirth) return null;
  const birthDate = new Date(patient.dateOfBirth);
  if (Number.isNaN(birthDate.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const beforeBirthday =
    today.getMonth() < birthDate.getMonth() ||
    (today.getMonth() === birthDate.getMonth() && today.getDate() < birthDate.getDate());
  if (beforeBirthday) age -= 1;
  return age >= 0 ? age : null;
}

function indiaDate(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  return `${parts.find((part) => part.type === 'year').value}-${parts.find((part) => part.type === 'month').value}-${parts.find((part) => part.type === 'day').value}`;
}

function indiaWeekday(date) {
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
  }).format(date);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(weekday);
}
