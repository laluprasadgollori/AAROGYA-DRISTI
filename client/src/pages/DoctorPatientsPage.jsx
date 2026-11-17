import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePatientLoad } from '../hooks/usePatientLoad.js';
import { doctorApi } from '../services/doctorApi.js';

const cardClass = 'rounded-2xl border border-border bg-surface p-5';
const fieldClass = 'min-h-touch w-full rounded-xl border border-border bg-canvas px-3 text-ink';
const buttonClass = 'min-h-touch rounded-xl bg-brand px-4 py-3 font-semibold text-white disabled:opacity-60';

export function DoctorPatientsPage() {
  const { t, i18n } = useTranslation();
  const load = usePatientLoad(() => doctorApi.getPatients(), []);
  const [values, setValues] = useState({});
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function requestAccess(patientId) {
    const form = values[patientId] || { scope: 'clinical_case', purpose: '' };
    if (form.purpose.trim().length < 10) {
      setError(t('doctorDashboard.purposeRequired'));
      return;
    }
    setBusyId(patientId);
    setError('');
    setNotice('');
    try {
      await doctorApi.requestPatientAccess({
        patientId,
        scope: form.scope,
        purpose: form.purpose.trim(),
        language: i18n.resolvedLanguage === 'te' ? 'te' : 'en',
      });
      setNotice(t('doctorDashboard.requestSent'));
      await load.reload();
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message || t('doctorDashboard.actionError'));
    } finally {
      setBusyId('');
    }
  }

  if (load.isLoading) return <p className={cardClass} role="status">{t('doctorDashboard.loading')}</p>;
  if (load.error) {
    return (
      <section className={cardClass}>
        <p role="alert">{t('doctorDashboard.loadError')}</p>
        <button className="mt-3 min-h-touch rounded-xl border border-border px-4" onClick={load.reload} type="button">
          {t('doctorDashboard.retry')}
        </button>
      </section>
    );
  }

  return (
    <section className={cardClass}>
      <h1 className="text-2xl font-bold">{t('doctorDashboard.myPatients')}</h1>
      <p className="mt-2 text-muted">{t('doctorDashboard.permissionHint')}</p>
      {error && <p className="mt-3 text-red-700" role="alert">{error}</p>}
      {notice && <p className="mt-3 text-green-800" role="status">{notice}</p>}
      {!load.data?.length ? (
        <p className="mt-4 text-muted">{t('doctorDashboard.noPatients')}</p>
      ) : (
        <ul className="mt-4 grid gap-4">
          {load.data.map((patient) => {
            const access = patient.access || [];
            const activeCaseAccess = access.find(
              (item) => item.scope === 'clinical_case' && item.status === 'approved',
            );
            const hasPending = access.some(
              (item) => item.scope === 'clinical_case' && item.status === 'pending',
            );
            const value = values[patient.id] || { scope: 'clinical_case', purpose: '' };
            return (
              <li className="rounded-xl border border-border p-4" key={patient.id}>
                <h2 className="font-bold">{patient.name}</h2>
                <p className="mt-1 text-sm text-muted">
                  {patient.patientCode} · {patient.village}
                </p>
                {activeCaseAccess ? (
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <p className="text-sm text-green-800">{t('doctorDashboard.accessApproved')}</p>
                    <Link
                      className="inline-flex min-h-touch items-center rounded-xl border border-border px-4 font-semibold"
                      to={`/workspace/doctor/cases/${patient.id}`}
                    >
                      {t('doctorDashboard.openRecords')}
                    </Link>
                  </div>
                ) : (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="grid gap-1">
                      <span>{t('doctorDashboard.accessScope')}</span>
                      <select
                        className={fieldClass}
                        onChange={(event) =>
                          setValues((current) => ({
                            ...current,
                            [patient.id]: { ...value, scope: event.target.value },
                          }))
                        }
                        value={value.scope}
                      >
                        <option value="clinical_case">{t('doctorDashboard.scope.clinical_case')}</option>
                        <option value="consultations">{t('doctorDashboard.scope.consultations')}</option>
                        <option value="prescriptions">{t('doctorDashboard.scope.prescriptions')}</option>
                      </select>
                    </label>
                    <label className="grid gap-1 sm:col-span-2">
                      <span>{t('doctorDashboard.accessPurpose')}</span>
                      <textarea
                        className="min-h-24 rounded-xl border border-border bg-canvas p-3"
                        maxLength={500}
                        onChange={(event) =>
                          setValues((current) => ({
                            ...current,
                            [patient.id]: { ...value, purpose: event.target.value },
                          }))
                        }
                        value={value.purpose}
                      />
                    </label>
                    <button
                      className={`${buttonClass} sm:col-span-2`}
                      disabled={busyId === patient.id || hasPending}
                      onClick={() => requestAccess(patient.id)}
                      type="button"
                    >
                      {busyId === patient.id
                        ? t('doctorDashboard.sending')
                        : hasPending
                          ? t('doctorDashboard.awaitingPatient')
                          : t('doctorDashboard.requestAccess')}
                    </button>
                    {access.filter((item) => item.scope === value.scope).map((item) => (
                      <p className="text-sm text-muted sm:col-span-2" key={item.requestId}>
                        {t(`doctorDashboard.requestStatus.${item.status}`)}
                      </p>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
