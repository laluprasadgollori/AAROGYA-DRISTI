import { Link } from 'react-router-dom';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePatientLoad } from '../hooks/usePatientLoad.js';
import { videoApi } from '../services/videoApi.js';

const cardClass = 'rounded-2xl border border-border bg-surface p-5';

export function DoctorAppointmentsPage() {
  const { t } = useTranslation();
  const load = usePatientLoad(() => videoApi.getDoctorAppointments(), []);
  const [busyId, setBusyId] = useState('');
  const [actionError, setActionError] = useState(false);

  async function confirm(id) {
    setBusyId(id);
    setActionError(false);
    try {
      await videoApi.confirmAppointment(id);
      await load.reload();
    } catch {
      setActionError(true);
    } finally {
      setBusyId('');
    }
  }

  if (load.isLoading) {
    return (
      <p className={cardClass} role="status">
        {t('video.loading')}
      </p>
    );
  }
  if (load.error) {
    return (
      <section className={cardClass}>
        <p role="alert">{t('video.loadError')}</p>
        <button
          className="mt-3 min-h-touch rounded-xl border border-border px-4"
          onClick={load.reload}
        >
          {t('video.retry')}
        </button>
      </section>
    );
  }

  return (
    <section className={cardClass}>
      <h2 className="text-xl font-bold">{t('video.doctorAppointments')}</h2>
      {actionError && (
        <p className="mt-3 text-red-700" role="alert">
          {t('video.actionError')}
        </p>
      )}
      {!load.data?.length ? (
        <p className="mt-3 text-muted">{t('video.noAppointments')}</p>
      ) : (
        <ul className="mt-4 grid gap-3">
          {load.data.map((appointment) => {
            const startsAt = new Date(appointment.startsAt);
            const endsAt = new Date(appointment.endsAt || startsAt.getTime() + 30 * 60 * 1000);
            const canJoin =
              appointment.mode === 'video' &&
              appointment.status === 'scheduled' &&
              Date.now() >= startsAt.getTime() - 15 * 60 * 1000 &&
              Date.now() <= endsAt.getTime() + 30 * 60 * 1000;
            return (
              <li className="rounded-xl border border-border p-4" key={appointment._id}>
                <h3 className="font-bold">{appointment.patientRef?.name || t('video.patient')}</h3>
                <p className="text-sm text-muted">
                  {appointment.patientRef?.patientCode || ''} ·{' '}
                  {appointment.hospitalRef?.name || t('patient.hospital')}
                </p>
                <p className="mt-1">
                  {startsAt.toLocaleString()} · {t(`patient.statuses.${appointment.status}`)}
                </p>
                <p className="mt-1 text-sm text-muted">
                  {t(
                    `patient.appointmentModes.${appointment.mode === 'video' ? 'video' : 'inPerson'}`,
                  )}
                </p>
                <div className="mt-3 flex flex-wrap gap-3">
                  {appointment.patientRef?._id && (
                    <Link
                      className="min-h-touch inline-flex items-center rounded-xl border border-border px-4 py-3 font-semibold"
                      to={`/workspace/doctor/cases/${appointment.patientRef._id}`}
                    >
                      {t('doctorCase.openCase')}
                    </Link>
                  )}
                  {appointment.status === 'requested' && startsAt > new Date() && (
                    <button
                      className="min-h-touch rounded-xl bg-brand px-4 py-3 font-semibold text-white disabled:opacity-60"
                      disabled={busyId === appointment._id}
                      onClick={() => confirm(appointment._id)}
                      type="button"
                    >
                      {busyId === appointment._id ? t('video.saving') : t('video.confirm')}
                    </button>
                  )}
                  {canJoin && (
                    <Link
                      className="min-h-touch inline-flex items-center rounded-xl border border-border px-4 py-3 font-semibold"
                      to={`/video/appointments/${appointment._id}`}
                    >
                      {t('patient.joinVideo')}
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
