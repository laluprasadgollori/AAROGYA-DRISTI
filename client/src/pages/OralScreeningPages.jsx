import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../hooks/useAuth.js';
import { usePatientLoad } from '../hooks/usePatientLoad.js';
import { screeningApi } from '../services/screeningApi.js';
import { queueOfflineOperation } from '../services/offlineDatabase.js';

const cardClass = 'rounded-2xl border border-border bg-surface p-5';
const buttonClass =
  'min-h-touch rounded-xl bg-brand px-4 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60';
const exposureKeys = ['smoking', 'chewingTobacco', 'gutkha', 'arecaNut', 'reverseSmoking', 'other'];
const symptomKeys = [
  'ulcer',
  'whitePatch',
  'redPatch',
  'pain',
  'swallowingDifficulty',
  'restrictedMouthOpening',
  'bleeding',
  'visibleGrowth',
];

const emptyExposure = () =>
  Object.fromEntries(
    exposureKeys.map((key) => [key, { status: 'unknown', durationYears: 0, frequency: '' }]),
  );
const emptySymptoms = () =>
  Object.fromEntries(symptomKeys.map((key) => [key, { present: false, durationDays: undefined }]));

export function HealthWorkerRegistrationPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [form, setForm] = useState({
    name: '',
    age: '',
    sex: 'unknown',
    phone: '',
    village: '',
    habitation: '',
    gramPanchayat: '',
    mandal: '',
    phc: '',
    aadhaarLast4: '',
    priorScreeningHistory: '',
    priorReferralHistory: '',
    exposureHistory: emptyExposure(),
    symptoms: emptySymptoms(),
    consents: {
      oralExamination: false,
      imaging: false,
      teleconsultation: false,
      dataProcessing: false,
    },
    consentMethod: 'verbal',
  });
  const [matches, setMatches] = useState(null);
  const [duplicateChoice, setDuplicateChoice] = useState('');
  const [existingPatientRef, setExistingPatientRef] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function updateField(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
    setMatches(null);
    setDuplicateChoice('');
    setExistingPatientRef('');
  }

  async function checkDuplicates() {
    setBusy(true);
    setError('');
    try {
      const { name, age, phone, village } = form;
      const found = await screeningApi.checkRegistrationDuplicates({
        name,
        ...(age ? { age: Number(age) } : {}),
        phone,
        village,
      });
      setMatches(found);
      setDuplicateChoice(found.length ? '' : 'confirm_new');
    } catch {
      if (!navigator.onLine) {
        setMatches([]);
        setDuplicateChoice('confirm_new');
        setError(t('oralScreening.duplicateOffline'));
      } else {
        setError(t('oralScreening.duplicateError'));
      }
    } finally {
      setBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    const payload = {
      ...form,
      age: form.age ? Number(form.age) : undefined,
      aadhaarLast4: form.aadhaarLast4 || undefined,
      duplicateChoice,
      ...(duplicateChoice === 'use_existing' ? { existingPatientRef } : {}),
    };
    try {
      if (navigator.onLine) {
        if (matches === null) {
          setError(t('oralScreening.checkDuplicatesFirst'));
          return;
        }
        const result = await screeningApi.registerPatient(payload);
        setMessage(
          result.created
            ? t('oralScreening.registered', { code: result.patient.patientCode })
            : t('oralScreening.linked', { code: result.patient.patientCode }),
        );
      } else {
        if (!user?.id) {
          setError(t('oralScreening.offlineSignInRequired'));
          return;
        }
        if (!duplicateChoice) {
          setError(t('oralScreening.chooseDuplicateAction'));
          return;
        }
        await queueOfflineOperation('patient_registration', payload, user.id);
        setMessage(t('oralScreening.queued'));
      }
      setForm((current) => ({
        ...current,
        name: '',
        age: '',
        phone: '',
        village: '',
        habitation: '',
        gramPanchayat: '',
        mandal: '',
        phc: '',
        aadhaarLast4: '',
        priorScreeningHistory: '',
        priorReferralHistory: '',
        exposureHistory: emptyExposure(),
        symptoms: emptySymptoms(),
        consents: {
          oralExamination: false,
          imaging: false,
          teleconsultation: false,
          dataProcessing: false,
        },
      }));
      setMatches(null);
      setDuplicateChoice('');
      setExistingPatientRef('');
    } catch {
      setError(t('oralScreening.saveError'));
    } finally {
      setBusy(false);
    }
  }

  const identity = {
    name: form.name,
    age: form.age,
    phone: form.phone,
    village: form.village,
  };
  const canCheckDuplicates = Object.values(identity).every(Boolean);

  return (
    <div className="grid gap-5">
      <section className={cardClass}>
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 font-bold text-amber-950">
          {t('app.simulation')}
        </p>
        <h2 className="mt-4 text-xl font-bold">{t('oralScreening.registrationTitle')}</h2>
        <p className="mt-2 text-muted">{t('oralScreening.registrationDescription')}</p>
        <form className="mt-5 grid gap-5" onSubmit={submit}>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              ['name', 'name'],
              ['age', 'age'],
              ['phone', 'phone'],
              ['village', 'village'],
              ['habitation', 'habitation'],
              ['gramPanchayat', 'gramPanchayat'],
              ['mandal', 'mandal'],
              ['phc', 'phc'],
              ['aadhaarLast4', 'aadhaarLast4'],
            ].map(([key, label]) => (
              <label className="grid gap-1 font-semibold" key={key}>
                {t(`oralScreening.fields.${label}`)}
                <input
                  className="min-h-touch rounded-xl border border-border bg-canvas px-3 text-ink"
                  maxLength={key === 'name' ? 120 : key === 'aadhaarLast4' ? 4 : 160}
                  min={key === 'age' ? 0 : undefined}
                  max={key === 'age' ? 125 : undefined}
                  inputMode={key === 'aadhaarLast4' ? 'numeric' : undefined}
                  onChange={(event) => updateField(key, event.target.value)}
                  pattern={key === 'aadhaarLast4' ? '[0-9]{4}' : undefined}
                  required={['name', 'age', 'phone', 'village'].includes(key)}
                  type={key === 'age' ? 'number' : 'text'}
                  value={form[key]}
                />
              </label>
            ))}
            <label className="grid gap-1 font-semibold">
              {t('oralScreening.fields.sex')}
              <select
                className="min-h-touch rounded-xl border border-border bg-canvas px-3 text-ink"
                onChange={(event) => updateField('sex', event.target.value)}
                value={form.sex}
              >
                {['female', 'male', 'other', 'unknown'].map((value) => (
                  <option key={value} value={value}>
                    {t(`patient.sex.${value}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {['priorScreeningHistory', 'priorReferralHistory'].map((key) => (
              <label className="grid gap-1 font-semibold" key={key}>
                {t(`oralScreening.fields.${key}`)}
                <textarea
                  className="min-h-24 rounded-xl border border-border bg-canvas p-3 text-ink"
                  maxLength={1500}
                  onChange={(event) => updateField(key, event.target.value)}
                  value={form[key]}
                />
              </label>
            ))}
          </div>

          <section className="rounded-xl border border-border p-4">
            <h3 className="font-bold">{t('oralScreening.duplicateTitle')}</h3>
            <button
              className="mt-3 min-h-touch rounded-xl border border-brand px-4 py-2 font-semibold text-brand disabled:opacity-50"
              disabled={!canCheckDuplicates || busy || !navigator.onLine}
              onClick={checkDuplicates}
              type="button"
            >
              {t('oralScreening.checkDuplicates')}
            </button>
            {!navigator.onLine && (
              <button
                className="mt-2 min-h-touch rounded-xl border border-border px-4 py-2 font-semibold"
                onClick={() => {
                  setMatches([]);
                  setDuplicateChoice('confirm_new');
                  setError(t('oralScreening.duplicateOffline'));
                }}
                type="button"
              >
                {t('oralScreening.continueOffline')}
              </button>
            )}
            {matches && (
              <div className="mt-3 grid gap-2">
                {matches.length ? (
                  <>
                    <p>{t('oralScreening.matchesFound')}</p>
                    {matches.map((patient) => (
                      <label className="flex min-h-touch items-center gap-3" key={patient._id}>
                        <input
                          checked={
                            duplicateChoice === 'use_existing' && existingPatientRef === patient._id
                          }
                          className="min-h-touch min-w-touch"
                          name="duplicate"
                          onChange={() => {
                            setDuplicateChoice('use_existing');
                            setExistingPatientRef(patient._id);
                          }}
                          type="radio"
                        />
                        <span>
                          {patient.name} · {patient.patientCode} · {patient.village}
                        </span>
                      </label>
                    ))}
                    <label className="flex min-h-touch items-center gap-3">
                      <input
                        checked={duplicateChoice === 'confirm_new'}
                        className="min-h-touch min-w-touch"
                        name="duplicate"
                        onChange={() => {
                          setDuplicateChoice('confirm_new');
                          setExistingPatientRef('');
                        }}
                        type="radio"
                      />
                      <span>{t('oralScreening.confirmNew')}</span>
                    </label>
                  </>
                ) : (
                  <label className="flex min-h-touch items-center gap-3">
                    <input
                      checked={duplicateChoice === 'confirm_new'}
                      className="min-h-touch min-w-touch"
                      onChange={() => setDuplicateChoice('confirm_new')}
                      required
                      type="checkbox"
                    />
                    <span>{t('oralScreening.confirmNew')}</span>
                  </label>
                )}
              </div>
            )}
          </section>

          <fieldset className="grid gap-3">
            <legend className="font-bold">{t('oralScreening.exposureTitle')}</legend>
            {exposureKeys.map((key) => (
              <div
                className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-4"
                key={key}
              >
                <span className="font-semibold">{t(`screening.exposures.${key}`)}</span>
                <select
                  className="min-h-touch rounded-xl border border-border bg-canvas px-2"
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      exposureHistory: {
                        ...current.exposureHistory,
                        [key]: { ...current.exposureHistory[key], status: event.target.value },
                      },
                    }))
                  }
                  value={form.exposureHistory[key].status}
                >
                  {['unknown', 'never', 'current', 'former'].map((status) => (
                    <option key={status} value={status}>
                      {t(`screening.exposureStatus.${status}`)}
                    </option>
                  ))}
                </select>
                <input
                  aria-label={t('oralScreening.durationYears', {
                    exposure: t(`screening.exposures.${key}`),
                  })}
                  className="min-h-touch rounded-xl border border-border px-2"
                  min="0"
                  max="120"
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      exposureHistory: {
                        ...current.exposureHistory,
                        [key]: {
                          ...current.exposureHistory[key],
                          durationYears: Number(event.target.value || 0),
                        },
                      },
                    }))
                  }
                  placeholder={t('oralScreening.years')}
                  type="number"
                  value={form.exposureHistory[key].durationYears}
                />
                <input
                  aria-label={t('oralScreening.frequency', {
                    exposure: t(`screening.exposures.${key}`),
                  })}
                  className="min-h-touch rounded-xl border border-border px-2"
                  maxLength={120}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      exposureHistory: {
                        ...current.exposureHistory,
                        [key]: { ...current.exposureHistory[key], frequency: event.target.value },
                      },
                    }))
                  }
                  placeholder={t('oralScreening.frequencyPlaceholder')}
                  value={form.exposureHistory[key].frequency}
                />
              </div>
            ))}
          </fieldset>

          <fieldset className="grid gap-3">
            <legend className="font-bold">{t('screening.findings')}</legend>
            {symptomKeys.map((key) => (
              <label className="flex min-h-touch items-center gap-3" key={key}>
                <input
                  checked={form.symptoms[key].present}
                  className="min-h-touch min-w-touch"
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      symptoms: {
                        ...current.symptoms,
                        [key]: { ...current.symptoms[key], present: event.target.checked },
                      },
                    }))
                  }
                  type="checkbox"
                />
                <span>{t(`screening.symptoms.${key}`)}</span>
                {form.symptoms[key].present && (
                  <input
                    aria-label={t('screening.durationDays', {
                      symptom: t(`screening.symptoms.${key}`),
                    })}
                    className="ml-auto min-h-touch w-32 rounded-xl border border-border px-3"
                    min="0"
                    max="36500"
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        symptoms: {
                          ...current.symptoms,
                          [key]: {
                            ...current.symptoms[key],
                            durationDays: Number(event.target.value || 0),
                          },
                        },
                      }))
                    }
                    placeholder={t('screening.days')}
                    type="number"
                    value={form.symptoms[key].durationDays ?? ''}
                  />
                )}
              </label>
            ))}
          </fieldset>

          <fieldset className="grid gap-3">
            <legend className="font-bold">{t('oralScreening.consentsTitle')}</legend>
            {[
              ['oralExamination', 'oralExamination'],
              ['imaging', 'imaging'],
              ['teleconsultation', 'teleconsultation'],
              ['dataProcessing', 'dataProcessing'],
            ].map(([key, label]) => (
              <label className="flex min-h-touch items-center gap-3" key={key}>
                <input
                  checked={form.consents[key]}
                  className="min-h-touch min-w-touch"
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      consents: { ...current.consents, [key]: event.target.checked },
                    }))
                  }
                  type="checkbox"
                />
                <span>{t(`oralScreening.consents.${label}`)}</span>
              </label>
            ))}
            <label className="grid max-w-sm gap-1 font-semibold">
              {t('oralScreening.consentMethod')}
              <select
                className="min-h-touch rounded-xl border border-border bg-canvas px-3"
                onChange={(event) =>
                  setForm((current) => ({ ...current, consentMethod: event.target.value }))
                }
                value={form.consentMethod}
              >
                {['written', 'verbal', 'digital'].map((method) => (
                  <option key={method} value={method}>
                    {t(`screening.consentMethods.${method}`)}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
          {error && (
            <p className="rounded-xl bg-red-50 p-3 text-red-800" role="alert">
              {error}
            </p>
          )}
          {message && (
            <p className="rounded-xl bg-green-50 p-3 text-green-900" role="status">
              {message}
            </p>
          )}
          <button
            className={buttonClass}
            disabled={
              busy ||
              !duplicateChoice ||
              !form.consents.oralExamination ||
              !form.consents.dataProcessing ||
              (duplicateChoice === 'use_existing' && !existingPatientRef)
            }
            type="submit"
          >
            {busy ? t('oralScreening.saving') : t('oralScreening.saveRegistration')}
          </button>
        </form>
      </section>
    </div>
  );
}

export function DiagnosticQueuePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const load = usePatientLoad(() => screeningApi.getDiagnostics(), []);
  const screenings = usePatientLoad(
    () => (user?.role === 'doctor' ? screeningApi.getScreenings() : Promise.resolve([])),
    [user?.role],
  );
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState({});
  const [newOrder, setNewOrder] = useState({
    screeningRef: '',
    type: 'clinical_reexamination',
    details: '',
    classification: 'screen_positive',
    state: 'advised',
    nextAction: '',
  });

  async function createOrder(event) {
    event.preventDefault();
    setError(false);
    setMessage('');
    setBusy(true);
    try {
      await screeningApi.createInvestigation(newOrder);
      setNewOrder((current) => ({ ...current, details: '' }));
      setMessage(t('oralScreening.orderCreated'));
      await load.reload();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function updateOrder(id) {
    setError(false);
    setMessage('');
    setBusy(true);
    try {
      await screeningApi.updateInvestigation(id, drafts[id] || {});
      setMessage(t('oralScreening.orderUpdated'));
      await load.reload();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function uploadReport(investigationId, file) {
    setError(false);
    setMessage('');
    try {
      await screeningApi.uploadInvestigationReport(investigationId, file, file.name);
      setMessage(t('oralScreening.reportUploaded'));
      await load.reload();
    } catch {
      setError(true);
    }
  }

  if (load.isLoading)
    return (
      <p className={cardClass} role="status">
        {t('screening.loading')}
      </p>
    );
  if (load.error || !load.data) {
    return (
      <section className={cardClass}>
        <p role="alert">{t('screening.loadError')}</p>
        <button className={`${buttonClass} mt-3`} onClick={load.reload} type="button">
          {t('screening.retry')}
        </button>
      </section>
    );
  }
  return (
    <div className="grid gap-5">
      <section className={cardClass}>
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 font-bold text-amber-950">
          {t('app.simulation')}
        </p>
        <h2 className="mt-4 text-xl font-bold">{t('oralScreening.diagnosticsTitle')}</h2>
        <p className="mt-2 text-muted">{t('oralScreening.diagnosticsDisclaimer')}</p>
        {user?.role === 'doctor' && (
          <form
            className="mt-5 grid gap-3 rounded-xl border border-border p-4"
            onSubmit={createOrder}
          >
            <h3 className="font-bold">{t('oralScreening.createOrder')}</h3>
            <label className="grid gap-1 font-semibold">
              {t('oralScreening.screening')}
              <select
                className="min-h-touch rounded-xl border border-border bg-canvas px-3"
                onChange={(event) =>
                  setNewOrder((current) => ({ ...current, screeningRef: event.target.value }))
                }
                required
                value={newOrder.screeningRef}
              >
                <option value="">{t('oralScreening.chooseScreening')}</option>
                {screenings.data?.map((screening) => (
                  <option key={screening._id} value={screening._id}>
                    {screening.patientRef?.name} · {screening.patientRef?.patientCode} ·{' '}
                    {new Date(screening.screenedAt || screening.createdAt).toLocaleDateString()}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 font-semibold">
              {t('oralScreening.orderType')}
              <select
                className="min-h-touch rounded-xl border border-border bg-canvas px-3"
                onChange={(event) =>
                  setNewOrder((current) => ({
                    ...current,
                    type: event.target.value,
                    classification:
                      event.target.value === 'histopathology' ||
                      current.classification !== 'pathology_confirmed'
                        ? current.classification
                        : 'screen_positive',
                  }))
                }
                value={newOrder.type}
              >
                {['clinical_reexamination', 'biopsy', 'histopathology', 'ct', 'mri', 'other'].map(
                  (type) => (
                    <option key={type} value={type}>
                      {t(`oralScreening.orderTypes.${type}`)}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label className="grid gap-1 font-semibold">
              {t('oralScreening.details')}
              <textarea
                className="min-h-24 rounded-xl border border-border bg-canvas p-3"
                maxLength={1500}
                minLength={2}
                onChange={(event) =>
                  setNewOrder((current) => ({ ...current, details: event.target.value }))
                }
                required
                value={newOrder.details}
              />
            </label>
            <label className="grid gap-1 font-semibold">
              {t('oralScreening.classification')}
              <select
                className="min-h-touch rounded-xl border border-border bg-canvas px-3"
                onChange={(event) =>
                  setNewOrder((current) => ({ ...current, classification: event.target.value }))
                }
                value={newOrder.classification}
              >
                {['screen_positive', 'clinical_suspicion', 'precancer', 'pathology_confirmed'].map(
                  (value) => (
                    <option
                      disabled={
                        value === 'pathology_confirmed' && newOrder.type !== 'histopathology'
                      }
                      key={value}
                      value={value}
                    >
                      {t(`oralScreening.classifications.${value}`)}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label className="grid gap-1 font-semibold">
              {t('oralScreening.nextAction')}
              <textarea
                className="min-h-20 rounded-xl border border-border bg-canvas p-3"
                maxLength={1500}
                onChange={(event) =>
                  setNewOrder((current) => ({ ...current, nextAction: event.target.value }))
                }
                value={newOrder.nextAction}
              />
            </label>
            <button
              className={buttonClass}
              disabled={busy || screenings.isLoading || !screenings.data?.length}
              type="submit"
            >
              {t('oralScreening.createOrder')}
            </button>
            {screenings.error && <p role="alert">{t('oralScreening.screeningListError')}</p>}
            {!screenings.isLoading && !screenings.error && !screenings.data?.length && (
              <p className="text-muted">{t('oralScreening.noAssignedScreenings')}</p>
            )}
          </form>
        )}
        {error && (
          <p className="mt-3 text-red-800" role="alert">
            {t('oralScreening.actionError')}
          </p>
        )}
        {message && (
          <p className="mt-3 text-green-900" role="status">
            {message}
          </p>
        )}
        {!load.data.length ? (
          <p className="mt-4 text-muted">{t('oralScreening.noInvestigations')}</p>
        ) : (
          <ul className="mt-4 grid gap-3">
            {load.data.map((item) => (
              <li
                className="grid gap-3 rounded-xl border border-border p-4 sm:grid-cols-[1fr_auto]"
                key={item._id}
              >
                <div>
                  <h3 className="font-bold">
                    {item.patientRef?.name} · {item.patientRef?.patientCode}
                  </h3>
                  <p>
                    {t(`oralScreening.orderTypes.${item.type}`)} ·{' '}
                    {t(`oralScreening.states.${item.state}`)}
                  </p>
                  <p className="text-sm text-muted">{item.details}</p>
                  <p className="mt-1 text-sm font-semibold">
                    {t(`oralScreening.classifications.${item.classification}`)}
                  </p>
                  {item.reportFileName && (
                    <p className="text-sm text-muted">{t('oralScreening.reportReceived')}</p>
                  )}
                  {user?.role === 'doctor' && (
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <label className="grid gap-1 text-sm font-semibold">
                        {t('oralScreening.statesLabel')}
                        <select
                          className="min-h-touch rounded-xl border border-border bg-canvas px-2"
                          onChange={(event) =>
                            setDrafts((current) => ({
                              ...current,
                              [item._id]: { ...current[item._id], state: event.target.value },
                            }))
                          }
                          value={drafts[item._id]?.state || item.state}
                        >
                          {[
                            'advised',
                            'scheduled',
                            'sample_collected',
                            'report_pending',
                            'report_received',
                            'clinician_reviewed',
                            'next_action',
                          ].map((state) => (
                            <option key={state} value={state}>
                              {t(`oralScreening.states.${state}`)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="grid gap-1 text-sm font-semibold">
                        {t('oralScreening.classification')}
                        <select
                          className="min-h-touch rounded-xl border border-border bg-canvas px-2"
                          onChange={(event) =>
                            setDrafts((current) => ({
                              ...current,
                              [item._id]: {
                                ...current[item._id],
                                classification: event.target.value,
                              },
                            }))
                          }
                          value={drafts[item._id]?.classification || item.classification}
                        >
                          {[
                            'screen_positive',
                            'clinical_suspicion',
                            'precancer',
                            'pathology_confirmed',
                          ].map((value) => (
                            <option
                              disabled={
                                value === 'pathology_confirmed' && item.type !== 'histopathology'
                              }
                              key={value}
                              value={value}
                            >
                              {t(`oralScreening.classifications.${value}`)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        className="min-h-touch rounded-xl border border-brand px-3 py-2 font-semibold text-brand sm:col-span-2"
                        disabled={busy || !Object.keys(drafts[item._id] || {}).length}
                        onClick={() => void updateOrder(item._id)}
                        type="button"
                      >
                        {t('oralScreening.saveOrder')}
                      </button>
                    </div>
                  )}
                </div>
                {!item.reportFileName && (
                  <label className="inline-flex min-h-touch cursor-pointer items-center justify-center rounded-xl border border-brand px-4 py-2 font-semibold text-brand">
                    {t('oralScreening.uploadReport')}
                    <input
                      accept="application/pdf,image/jpeg,image/png"
                      className="sr-only"
                      onChange={(event) => {
                        const [file] = event.target.files || [];
                        if (file) void uploadReport(item._id, file);
                      }}
                      type="file"
                    />
                  </label>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function CaseTimelinePage() {
  const { t } = useTranslation();
  const [patientId, setPatientId] = useState('');
  const patients = usePatientLoad(() => screeningApi.getAssignedPatients(), []);
  const timeline = usePatientLoad(
    () => (patientId ? screeningApi.getTimeline(patientId) : Promise.resolve([])),
    [patientId],
  );
  return (
    <section className={cardClass}>
      <h2 className="text-xl font-bold">{t('oralScreening.timelineTitle')}</h2>
      <p className="mt-2 text-muted">{t('oralScreening.timelineDescription')}</p>
      {patients.isLoading ? (
        <p className="mt-3" role="status">
          {t('screening.loading')}
        </p>
      ) : patients.error || !patients.data ? (
        <p className="mt-3 text-red-800" role="alert">
          {t('screening.loadError')}
        </p>
      ) : (
        <label className="mt-4 grid max-w-lg gap-2 font-semibold">
          {t('screening.patient')}
          <select
            className="min-h-touch rounded-xl border border-border bg-canvas px-3"
            onChange={(event) => setPatientId(event.target.value)}
            value={patientId}
          >
            <option value="">{t('screening.choosePatient')}</option>
            {patients.data.map((patient) => (
              <option key={patient._id} value={patient._id}>
                {patient.name} · {patient.patientCode}
              </option>
            ))}
          </select>
        </label>
      )}
      {timeline.isLoading && patientId && (
        <p className="mt-4" role="status">
          {t('screening.loading')}
        </p>
      )}
      {timeline.error && (
        <p className="mt-4 text-red-800" role="alert">
          {t('screening.loadError')}
        </p>
      )}
      {patientId && timeline.data?.length === 0 && !timeline.isLoading && (
        <p className="mt-4 text-muted">{t('oralScreening.emptyTimeline')}</p>
      )}
      <ol className="mt-4 grid gap-3">
        {timeline.data?.map((event, index) => (
          <li
            className="rounded-xl border border-border p-3"
            key={`${event.type}-${event._id || event.id || index}`}
          >
            <p className="font-semibold">{t(`oralScreening.timelineEvents.${event.type}`)}</p>
            <time className="text-sm text-muted" dateTime={event.occurredAt}>
              {event.occurredAt ? new Date(event.occurredAt).toLocaleString() : '—'}
            </time>
            {event.state && <p>{t(`oralScreening.states.${event.state}`)}</p>}
            {event.classification && (
              <p>{t(`oralScreening.classifications.${event.classification}`)}</p>
            )}
            {event.classificationSignedAt && (
              <p>
                {t('oralScreening.classificationSigned', {
                  actor: event.classificationSignedBy?.name || '',
                  date: new Date(event.classificationSignedAt).toLocaleString(),
                })}
              </p>
            )}
            {event.version && (
              <p>
                {t('oralScreening.currentVersion', {
                  version: event.version,
                  actor: event.updatedBy?.name || event.advisedBy?.name || '',
                })}
              </p>
            )}
            {event.changeHistory?.map((change) => (
              <p
                className="mt-2 border-l-2 border-border pl-3 text-sm text-muted"
                key={change.version}
              >
                {t('oralScreening.versionHistory', {
                  version: change.version,
                  date: change.changedAt ? new Date(change.changedAt).toLocaleString() : '',
                  actor: change.changedBy?.name || '',
                })}
                {' · '}
                {t(`oralScreening.states.${change.state}`)}
                {' · '}
                {t(`oralScreening.classifications.${change.classification}`)}
              </p>
            ))}
            {event.conclusion && <p>{event.conclusion}</p>}
            {event.priorScreeningHistory && (
              <p>
                {t('oralScreening.priorScreeningHistory')}: {event.priorScreeningHistory}
              </p>
            )}
            {event.priorReferralHistory && (
              <p>
                {t('oralScreening.priorReferralHistory')}: {event.priorReferralHistory}
              </p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
