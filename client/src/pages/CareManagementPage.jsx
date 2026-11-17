import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../hooks/useAuth.js';
import { usePatientLoad } from '../hooks/usePatientLoad.js';
import { careManagementApi } from '../services/careManagementApi.js';

const cardClass = 'rounded-2xl border border-border bg-surface p-5';
const buttonClass =
  'min-h-touch rounded-xl bg-brand px-4 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60';

export function CareManagementPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';
  const [hospitalRef, setHospitalRef] = useState('');
  const load = usePatientLoad(
    () => careManagementApi.getData(hospitalRef || undefined),
    [hospitalRef],
  );
  const [selectedPatient, setSelectedPatient] = useState('');
  const [selectedLinkPatient, setSelectedLinkPatient] = useState('');
  const [selectedAssignee, setSelectedAssignee] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (isSuperAdmin && !hospitalRef && load.data?.hospitals?.length) {
      setHospitalRef(String(load.data.hospitals[0]._id));
    }
  }, [hospitalRef, isSuperAdmin, load.data]);

  const linkablePatients = useMemo(() => {
    if (!load.data) return [];
    const patients = [...(load.data.patients || []), ...(load.data.unlinkedPatients || [])];
    return [...new Map(patients.map((patient) => [patient._id, patient])).values()];
  }, [load.data]);

  async function perform(action, successMessage) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setNotice(t(successMessage));
      await load.reload();
    } catch (actionError) {
      setError(
        t(
          actionError?.response?.data?.error?.code === 'CARE_MANAGEMENT_UNAVAILABLE'
            ? 'careManagement.transactionUnavailable'
            : 'careManagement.actionError',
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  if (load.isLoading && !load.data) {
    return (
      <p className={cardClass} role="status">
        {t('careManagement.loading')}
      </p>
    );
  }
  if (load.error && !load.data) {
    return (
      <section className={cardClass}>
        <p role="alert">{t('careManagement.loadError')}</p>
        <button className={`${buttonClass} mt-3`} onClick={load.reload} type="button">
          {t('careManagement.retry')}
        </button>
      </section>
    );
  }

  const data = load.data || {};
  return (
    <div className="grid gap-5">
      <section className={cardClass}>
        <h2 className="text-xl font-bold">{t('careManagement.title')}</h2>
        <p className="mt-2 text-muted">{t('careManagement.description')}</p>
        {isSuperAdmin && (
          <label className="mt-4 grid max-w-xl gap-2 font-semibold" htmlFor="care-hospital">
            {t('careManagement.hospital')}
            <select
              className="min-h-touch rounded-xl border border-border bg-canvas px-3 text-ink"
              id="care-hospital"
              onChange={(event) => {
                setHospitalRef(event.target.value);
                setSelectedPatient('');
                setSelectedAssignee('');
              }}
              value={hospitalRef}
            >
              <option value="">{t('careManagement.chooseHospital')}</option>
              {(data.hospitals || []).map((hospital) => (
                <option key={hospital._id} value={hospital._id}>
                  {hospital.name} · {hospital.code}
                </option>
              ))}
            </select>
          </label>
        )}
        {load.error && (
          <p className="mt-3 text-red-700" role="alert">
            {t('careManagement.loadError')}
          </p>
        )}
        {error && (
          <p className="mt-3 text-red-700" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="mt-3 text-green-800" role="status">
            {notice}
          </p>
        )}
        {isSuperAdmin && !data.hospitals?.length && (
          <p className="mt-4 text-muted">{t('careManagement.noHospitals')}</p>
        )}
      </section>

      {isSuperAdmin && !!data.unlinkedAssignments?.length && (
        <section className={cardClass}>
          <h3 className="text-lg font-bold">{t('careManagement.unlinkedAssignments')}</h3>
          <p className="mt-2 text-muted">{t('careManagement.unlinkedAssignmentsDescription')}</p>
          <ul className="mt-4 grid gap-3">
            {data.unlinkedAssignments.map((assignment) => (
              <li
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4"
                key={assignment._id}
              >
                <span>
                  <strong>{assignment.patientRef.name}</strong> ·{' '}
                  {assignment.patientRef.patientCode}
                  <span className="block text-sm text-muted">
                    {t('careManagement.legacyAssignmentStaff')}
                  </span>
                </span>
                <button
                  className="min-h-touch rounded-xl border border-red-300 px-4 py-2 font-semibold text-red-800"
                  disabled={busy}
                  onClick={() =>
                    perform(
                      () => careManagementApi.cancelAssignment(assignment._id),
                      'careManagement.assignmentCancelled',
                    )
                  }
                  type="button"
                >
                  {t('careManagement.cancelAction')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {isSuperAdmin && data.hospital && (
        <section className={cardClass}>
          <h3 className="text-lg font-bold">{t('careManagement.linkPatient')}</h3>
          <p className="mt-2 text-muted">{t('careManagement.linkDescription')}</p>
          {!linkablePatients.length ? (
            <p className="mt-3 text-muted">{t('careManagement.noLinkablePatients')}</p>
          ) : (
            <form
              className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]"
              onSubmit={(event) => {
                event.preventDefault();
                if (!selectedLinkPatient) return;
                perform(
                  () => careManagementApi.linkPatient(selectedLinkPatient, hospitalRef),
                  'careManagement.patientLinked',
                );
              }}
            >
              <label className="grid gap-2 font-semibold" htmlFor="link-patient">
                {t('careManagement.patient')}
                <select
                  className="min-h-touch rounded-xl border border-border bg-canvas px-3 text-ink"
                  id="link-patient"
                  onChange={(event) => setSelectedLinkPatient(event.target.value)}
                  required
                  value={selectedLinkPatient}
                >
                  <option value="">{t('careManagement.choosePatient')}</option>
                  {linkablePatients.map((patient) => (
                    <option key={patient._id} value={patient._id}>
                      {patient.name} · {patient.patientCode} · {patient.village}
                    </option>
                  ))}
                </select>
              </label>
              <button className={`${buttonClass} self-end`} disabled={busy || !selectedLinkPatient}>
                {t('careManagement.linkAction')}
              </button>
            </form>
          )}
          {!!data.patients?.length && (
            <ul className="mt-4 grid gap-2">
              {data.patients.map((patient) => (
                <li
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3"
                  key={patient._id}
                >
                  <span>
                    {patient.name} · {patient.patientCode} · {patient.village}
                  </span>
                  <button
                    className="min-h-touch rounded-xl border border-border px-4 py-2 font-semibold"
                    disabled={busy}
                    onClick={() =>
                      perform(
                        () => careManagementApi.linkPatient(patient._id, null),
                        'careManagement.patientUnlinked',
                      )
                    }
                    type="button"
                  >
                    {t('careManagement.unlinkAction')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {data.hospital && (
        <>
          <section className={cardClass}>
            <h3 className="text-lg font-bold">{t('careManagement.assignStaff')}</h3>
            {!data.patients?.length ? (
              <p className="mt-3 text-muted">{t('careManagement.noPatients')}</p>
            ) : !data.staff?.length ? (
              <p className="mt-3 text-muted">{t('careManagement.noStaff')}</p>
            ) : (
              <form
                className="mt-4 grid gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!selectedPatient || !selectedAssignee) return;
                  perform(
                    () =>
                      careManagementApi.createAssignment(
                        isSuperAdmin ? hospitalRef : undefined,
                        selectedPatient,
                        selectedAssignee,
                      ),
                    'careManagement.assignmentCreated',
                  );
                }}
              >
                <label className="grid gap-2 font-semibold" htmlFor="assigned-patient">
                  {t('careManagement.patient')}
                  <select
                    className="min-h-touch rounded-xl border border-border bg-canvas px-3 text-ink"
                    id="assigned-patient"
                    onChange={(event) => setSelectedPatient(event.target.value)}
                    required
                    value={selectedPatient}
                  >
                    <option value="">{t('careManagement.choosePatient')}</option>
                    {data.patients.map((patient) => (
                      <option key={patient._id} value={patient._id}>
                        {patient.name} · {patient.patientCode} · {patient.village}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-2 font-semibold" htmlFor="assigned-staff">
                  {t('careManagement.staff')}
                  <select
                    className="min-h-touch rounded-xl border border-border bg-canvas px-3 text-ink"
                    id="assigned-staff"
                    onChange={(event) => setSelectedAssignee(event.target.value)}
                    required
                    value={selectedAssignee}
                  >
                    <option value="">{t('careManagement.chooseStaff')}</option>
                    {data.staff.map((staff) => (
                      <option key={staff._id} value={staff._id}>
                        {staff.name} · {t(`roles.${staff.role}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className={buttonClass}
                  disabled={busy || !selectedPatient || !selectedAssignee}
                >
                  {t('careManagement.assignAction')}
                </button>
              </form>
            )}
          </section>

          <section className={cardClass}>
            <h3 className="text-lg font-bold">{t('careManagement.activeAssignments')}</h3>
            {!data.assignments?.length ? (
              <p className="mt-3 text-muted">{t('careManagement.noAssignments')}</p>
            ) : (
              <ul className="mt-4 grid gap-3">
                {data.assignments.map((assignment) => (
                  <li
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4"
                    key={assignment._id}
                  >
                    <span>
                      <strong>{assignment.patientRef.name}</strong> ·{' '}
                      {assignment.patientRef.patientCode}
                      <span className="block text-sm text-muted">
                        {assignment.assigneeRef
                          ? `${assignment.assigneeRef.name} · ${t(`roles.${assignment.assigneeRef.role}`)}`
                          : t('careManagement.legacyAssignmentStaff')}
                      </span>
                    </span>
                    <button
                      className="min-h-touch rounded-xl border border-red-300 px-4 py-2 font-semibold text-red-800"
                      disabled={busy}
                      onClick={() =>
                        perform(
                          () => careManagementApi.cancelAssignment(assignment._id),
                          'careManagement.assignmentCancelled',
                        )
                      }
                      type="button"
                    >
                      {t('careManagement.cancelAction')}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
