import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { privacyApi } from '../services/privacyApi.js';

const consentTypes = ['examination', 'imaging', 'teleconsultation', 'data_processing'];
const cardClass = 'rounded-2xl border border-border bg-surface p-5';
const buttonClass =
  'min-h-touch rounded-xl bg-brand px-4 py-3 font-semibold text-white disabled:opacity-60';
const fieldClass = 'min-h-touch w-full rounded-xl border border-border bg-canvas px-3 text-ink';

export function ConsentCenterPage() {
  const { t, i18n } = useTranslation();
  const [consents, setConsents] = useState([]);
  const [history, setHistory] = useState([]);
  const [requests, setRequests] = useState([]);
  const [doctorAccessRequests, setDoctorAccessRequests] = useState([]);
  const [changes, setChanges] = useState({ name: '', phone: '', village: '' });
  const [readText, setReadText] = useState({});
  const [erasureConfirmed, setErasureConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    const [consentRows, accessRows, requestRows, doctorAccessRows] = await Promise.all([
      privacyApi.getConsents(),
      privacyApi.getAccessHistory(),
      privacyApi.getRequests(),
      privacyApi.getDoctorAccessRequests(),
    ]);
    setConsents(consentRows);
    setHistory(accessRows);
    setRequests(requestRows);
    setDoctorAccessRequests(doctorAccessRows);
  }, []);

  useEffect(() => {
    refresh().catch((loadError) => {
      setError(loadError.response?.data?.error?.message || t('consentCentre.loadError'));
    });
  }, [refresh, t]);

  const currentConsents = useMemo(() => {
    const latest = new Map();
    for (const consent of consents) {
      if (!latest.has(consent.consentType)) latest.set(consent.consentType, consent);
    }
    return latest;
  }, [consents]);

  async function runAction(action, successMessage) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      await refresh();
      setNotice(successMessage);
    } catch (actionError) {
      setError(actionError.response?.data?.error?.message || t('consentCentre.actionError'));
    } finally {
      setBusy(false);
    }
  }

  function grant(consentType) {
    return runAction(
      () =>
        privacyApi.grantConsent({
          consentType,
          language: i18n.resolvedLanguage === 'te' ? 'te' : 'en',
          textVersion: '1',
          method: 'digital',
        }),
      t('consentCentre.saved'),
    );
  }

  function withdraw(consentId) {
    return runAction(() => privacyApi.withdrawConsent(consentId), t('consentCentre.withdrawn'));
  }

  function submitCorrection(event) {
    event.preventDefault();
    const values = Object.fromEntries(
      Object.entries(changes).filter(([, value]) => value.trim().length > 0),
    );
    if (!Object.keys(values).length) {
      setError(t('consentCentre.correctionRequired'));
      return;
    }
    return runAction(
      () => privacyApi.createRequest({ requestType: 'correction', changes: values }),
      t('consentCentre.requestSent'),
    ).then(() => setChanges({ name: '', phone: '', village: '' }));
  }

  function submitErasure() {
    if (!erasureConfirmed) {
      setError(t('consentCentre.confirmErasure'));
      return;
    }
    return runAction(
      () => privacyApi.createRequest({ requestType: 'erasure' }),
      t('consentCentre.requestSent'),
    ).then(() => setErasureConfirmed(false));
  }

  return (
    <div className="grid gap-5">
      <header className={cardClass}>
        <h1 className="text-2xl font-bold">{t('consentCentre.title')}</h1>
        <p className="mt-2 text-muted">{t('consentCentre.description')}</p>
        <p className="mt-3 rounded-xl bg-warning-soft p-3 font-semibold" role="note">
          {t('app.simulation')}
        </p>
      </header>

      {error && (
        <p className="rounded-xl border border-danger p-4 text-danger" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="rounded-xl border border-success p-4" role="status">
          {notice}
        </p>
      )}

      <section className={cardClass} aria-labelledby="consent-list-heading">
        <h2 className="text-xl font-bold" id="consent-list-heading">
          {t('consentCentre.consents')}
        </h2>
        <div className="mt-4 grid gap-4">
          {consentTypes.map((type) => {
            const consent = currentConsents.get(type);
            const active = consent?.status === 'granted';
            return (
              <article className="rounded-xl border border-border p-4" key={type}>
                <h3 className="font-bold">{t(`consentCentre.types.${type}`)}</h3>
                <p className="mt-2 leading-7 text-muted">{t(`consentCentre.text.${type}`)}</p>
                <p className="mt-2 text-sm">
                  {t('consentCentre.status')}:{' '}
                  {t(`consentCentre.${active ? 'granted' : 'notGranted'}`)}
                  {consent?.createdAt ? ` · ${new Date(consent.createdAt).toLocaleString()}` : ''}
                </p>
                {!active ? (
                  <label className="mt-3 flex min-h-touch items-center gap-3">
                    <input
                      checked={Boolean(readText[type])}
                      className="h-5 w-5"
                      onChange={(event) =>
                        setReadText((current) => ({ ...current, [type]: event.target.checked }))
                      }
                      type="checkbox"
                    />
                    <span>{t('consentCentre.confirmRead')}</span>
                  </label>
                ) : null}
                <button
                  className={`${buttonClass} mt-3`}
                  disabled={busy || (!active && !readText[type])}
                  onClick={() => (active ? withdraw(consent._id) : grant(type))}
                  type="button"
                >
                  {active ? t('consentCentre.withdraw') : t('consentCentre.grant')}
                </button>
              </article>
            );
          })}
        </div>
      </section>

      <section className={cardClass} aria-labelledby="doctor-access-heading">
        <h2 className="text-xl font-bold" id="doctor-access-heading">
          {t('consentCentre.doctorAccessTitle')}
        </h2>
        <p className="mt-2 text-muted">{t('consentCentre.doctorAccessDescription')}</p>
        {!doctorAccessRequests.length ? (
          <p className="mt-4 text-muted">{t('consentCentre.noDoctorAccessRequests')}</p>
        ) : (
          <ul className="mt-4 grid gap-3">
            {doctorAccessRequests.map((request) => (
              <li className="rounded-xl border border-border p-4" key={request.id}>
                <h3 className="font-bold">
                  {request.doctor?.name || t('consentCentre.unknownDoctor')}
                </h3>
                <p className="mt-1 text-sm text-muted">{request.hospitalName || '—'}</p>
                <p className="mt-2">
                  {t('consentCentre.accessScope')}:{' '}
                  {t(`consentCentre.accessScopes.${request.scope}`)}
                </p>
                <p className="mt-2 leading-7">
                  {t('consentCentre.accessPurpose')}: {request.purpose}
                </p>
                <div className="mt-2 grid gap-1 text-sm text-muted">
                  <p>
                    {t('consentCentre.status')}:{' '}
                    {t(`consentCentre.accessStatuses.${request.status}`)}
                  </p>
                  <p>
                    {t('consentCentre.requestedAt')}:{' '}
                    {new Date(request.requestedAt).toLocaleString()}
                  </p>
                  {request.decidedAt && (
                    <p>
                      {t('consentCentre.decidedAt')}: {new Date(request.decidedAt).toLocaleString()}
                    </p>
                  )}
                  {request.revokedAt && (
                    <p>
                      {t('consentCentre.revokedAt')}: {new Date(request.revokedAt).toLocaleString()}
                    </p>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-3">
                  {request.status === 'pending' && (
                    <>
                      <button
                        className={buttonClass}
                        disabled={busy}
                        onClick={() =>
                          runAction(
                            () => privacyApi.approveDoctorAccess(request.id),
                            t('consentCentre.accessApproved'),
                          )
                        }
                        type="button"
                      >
                        {t('consentCentre.allow')}
                      </button>
                      <button
                        className="min-h-touch rounded-xl border border-danger px-4 py-3 font-semibold text-danger disabled:opacity-60"
                        disabled={busy}
                        onClick={() =>
                          runAction(
                            () => privacyApi.rejectDoctorAccess(request.id),
                            t('consentCentre.accessRejected'),
                          )
                        }
                        type="button"
                      >
                        {t('consentCentre.reject')}
                      </button>
                    </>
                  )}
                  {request.status === 'approved' && (
                    <button
                      className="min-h-touch rounded-xl border border-danger px-4 py-3 font-semibold text-danger disabled:opacity-60"
                      disabled={busy}
                      onClick={() =>
                        runAction(
                          () => privacyApi.revokeDoctorAccess(request.id),
                          t('consentCentre.accessRevoked'),
                        )
                      }
                      type="button"
                    >
                      {t('consentCentre.revokeAccess')}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={cardClass} aria-labelledby="correction-heading">
        <h2 className="text-xl font-bold" id="correction-heading">
          {t('consentCentre.correctionTitle')}
        </h2>
        <p className="mt-2 text-muted">{t('consentCentre.correctionDescription')}</p>
        <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={submitCorrection}>
          {['name', 'phone', 'village'].map((field) => (
            <label className="grid gap-1" key={field}>
              <span>{t(`consentCentre.fields.${field}`)}</span>
              <input
                autoComplete={field === 'phone' ? 'tel' : 'off'}
                className={fieldClass}
                onChange={(event) =>
                  setChanges((current) => ({ ...current, [field]: event.target.value }))
                }
                value={changes[field]}
              />
            </label>
          ))}
          <button className={`${buttonClass} sm:col-span-2`} disabled={busy} type="submit">
            {t('consentCentre.submitCorrection')}
          </button>
        </form>
      </section>

      <section className={cardClass} aria-labelledby="erasure-heading">
        <h2 className="text-xl font-bold" id="erasure-heading">
          {t('consentCentre.erasureTitle')}
        </h2>
        <p className="mt-2 text-muted">{t('consentCentre.erasureDescription')}</p>
        <label className="mt-3 flex min-h-touch items-center gap-3">
          <input
            checked={erasureConfirmed}
            className="h-5 w-5"
            onChange={(event) => setErasureConfirmed(event.target.checked)}
            type="checkbox"
          />
          <span>{t('consentCentre.erasureConfirmLabel')}</span>
        </label>
        <button
          className="mt-3 min-h-touch rounded-xl border border-danger px-4 py-3 font-semibold text-danger disabled:opacity-60"
          disabled={busy || !erasureConfirmed}
          onClick={submitErasure}
          type="button"
        >
          {t('consentCentre.submitErasure')}
        </button>
      </section>

      <section className={cardClass} aria-labelledby="requests-heading">
        <h2 className="text-xl font-bold" id="requests-heading">
          {t('consentCentre.requests')}
        </h2>
        {requests.length ? (
          <ul className="mt-3 grid gap-2">
            {requests.map((request) => (
              <li className="rounded-xl border border-border p-3" key={request._id}>
                {t(`consentCentre.requestTypes.${request.requestType}`)} ·{' '}
                {t(`consentCentre.requestStatuses.${request.status}`)} ·{' '}
                {new Date(request.createdAt).toLocaleDateString()}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-muted">{t('consentCentre.noRequests')}</p>
        )}
      </section>

      <section className={cardClass} aria-labelledby="history-heading">
        <h2 className="text-xl font-bold" id="history-heading">
          {t('consentCentre.accessHistory')}
        </h2>
        {history.length ? (
          <ul className="mt-3 grid gap-2">
            {history.map((entry, index) => (
              <li className="rounded-xl border border-border p-3" key={`${entry._id || index}`}>
                {t(`consentCentre.actions.${entry.action}`, { defaultValue: entry.action })} ·{' '}
                {t(`roles.${entry.actorRole}`, { defaultValue: t('consentCentre.system') })} ·{' '}
                {new Date(entry.occurredAt).toLocaleString()}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-muted">{t('consentCentre.noAccessHistory')}</p>
        )}
      </section>
    </div>
  );
}
