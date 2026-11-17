import { useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePatientLoad } from '../hooks/usePatientLoad.js';
import { doctorApi } from '../services/doctorApi.js';

const cardClass = 'rounded-2xl border border-border bg-surface p-5';
const buttonClass =
  'min-h-touch rounded-xl border border-border px-4 py-2 font-semibold disabled:opacity-60';

function formatLocalDate(value) {
  return value ? new Date(value).toLocaleString() : 'â€”';
}

function ReviewCountdown({ dueAt }) {
  const { t } = useTranslation();
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  if (!dueAt) return null;
  const remainingMinutes = Math.ceil((new Date(dueAt).getTime() - now) / 60_000);
  const hours = Math.max(0, Math.floor(Math.max(0, remainingMinutes) / 60));
  const minutes = Math.max(0, remainingMinutes % 60);
  const label =
    remainingMinutes <= 0 ? t('urgentSla.overdue') : t('urgentSla.countdown', { hours, minutes });
  return (
    <p className="mt-2 font-semibold text-amber-800" aria-live="polite">
      <span aria-hidden="true">◷ </span>
      {label} · {formatLocalDate(dueAt)}
    </p>
  );
}
ReviewCountdown.propTypes = { dueAt: PropTypes.string };

function DoctorCaseMedia({ media }) {
  const { t } = useTranslation();
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [zoom, setZoom] = useState(1);

  useEffect(() => () => url && URL.revokeObjectURL(url), [url]);

  async function loadMedia() {
    setLoading(true);
    setError(false);
    try {
      const blob = await doctorApi.getMedia(media.url);
      setUrl(URL.createObjectURL(blob));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <li className="rounded-xl border border-border p-3">
      <p className="text-sm text-muted">{formatLocalDate(media.createdAt)}</p>
      {url ? (
        <div className="mt-2 max-h-80 overflow-auto rounded-xl bg-slate-950 p-2">
          <div className="mb-2 flex items-center gap-2 text-white">
            <button
              aria-label="Zoom out"
              className="rounded border px-2"
              onClick={() => setZoom((value) => Math.max(1, value - 0.25))}
              type="button"
            >
              -
            </button>
            <span className="text-sm">{Math.round(zoom * 100)}%</span>
            <button
              aria-label="Zoom in"
              className="rounded border px-2"
              onClick={() => setZoom((value) => Math.min(3, value + 0.25))}
              type="button"
            >
              +
            </button>
            <span className="text-xs">Scroll to pan</span>
          </div>
          <img
            alt={t('doctorCase.mediaAlt')}
            className="max-h-none max-w-none rounded"
            src={url}
            style={{ width: `${zoom * 100}%` }}
          />
        </div>
      ) : (
        <button
          className={`${buttonClass} mt-2`}
          disabled={loading}
          onClick={loadMedia}
          type="button"
        >
          {loading ? t('doctorCase.loadingMedia') : t('doctorCase.viewMedia')}
        </button>
      )}
      {error && (
        <p className="mt-2 text-red-700" role="alert">
          {t('doctorCase.mediaError')}
        </p>
      )}
    </li>
  );
}

DoctorCaseMedia.propTypes = {
  media: PropTypes.shape({
    url: PropTypes.string.isRequired,
    createdAt: PropTypes.string,
  }).isRequired,
};

export function DoctorCaseQueuePage() {
  const { t } = useTranslation();
  const [filters, setFilters] = useState({ priority: '', status: '', village: '', date: '' });
  const load = usePatientLoad(() => doctorApi.getQueue(filters), [filters]);
  const cases = load.data || [];

  function updateFilter(event) {
    setFilters((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  if (load.isLoading && !load.data) {
    return (
      <p className={cardClass} role="status">
        {t('doctorCase.loading')}
      </p>
    );
  }
  if (load.error && !load.data) {
    return (
      <section className={cardClass}>
        <p role="alert">{t('doctorCase.loadError')}</p>
        <button className={`${buttonClass} mt-3`} onClick={load.reload} type="button">
          {t('doctorCase.retry')}
        </button>
      </section>
    );
  }

  return (
    <div className="grid gap-5">
      <section className={cardClass}>
        <h2 className="text-xl font-bold">{t('doctorCase.queueTitle')}</h2>
        <p className="mt-2 text-muted">{t('doctorCase.queueDescription')}</p>
        <form
          className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
          onSubmit={(event) => event.preventDefault()}
        >
          <label className="grid gap-1 font-semibold">
            {t('doctorCase.priority')}
            <select
              className="min-h-touch rounded-xl border border-border bg-canvas px-3"
              name="priority"
              onChange={updateFilter}
              value={filters.priority}
            >
              <option value="">{t('doctorCase.all')}</option>
              <option value="urgent">{t('doctorCase.urgent')}</option>
              <option value="specialist">{t('doctorCase.specialist')}</option>
              <option value="routine">{t('doctorCase.routine')}</option>
            </select>
          </label>
          <label className="grid gap-1 font-semibold">
            {t('doctorCase.status')}
            <select
              className="min-h-touch rounded-xl border border-border bg-canvas px-3"
              name="status"
              onChange={updateFilter}
              value={filters.status}
            >
              <option value="">{t('doctorCase.all')}</option>
              {[
                'new',
                'scheduled',
                'in_progress',
                'completed',
                'referred',
                'recapture_requested',
              ].map((status) => (
                <option key={status} value={status}>
                  {t(`doctorCase.statuses.${status}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 font-semibold">
            {t('doctorCase.village')}
            <input
              className="min-h-touch rounded-xl border border-border bg-canvas px-3"
              maxLength={120}
              name="village"
              onChange={updateFilter}
              value={filters.village}
            />
          </label>
          <label className="grid gap-1 font-semibold">
            {t('doctorCase.date')}
            <input
              className="min-h-touch rounded-xl border border-border bg-canvas px-3"
              name="date"
              onChange={updateFilter}
              type="date"
              value={filters.date}
            />
          </label>
        </form>
      </section>
      {load.error && (
        <p className={cardClass} role="alert">
          {t('doctorCase.loadError')}
        </p>
      )}
      {!cases.length ? (
        <p className={cardClass}>{t('doctorCase.empty')}</p>
      ) : (
        <ul className="grid gap-3">
          {cases.map(({ patient, screening, referral, priority, status, accessRequired }) => (
            <li className={cardClass} key={patient.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold">{patient.name}</h3>
                  <p className="text-sm text-muted">
                    {patient.patientCode} Â· {patient.village}
                  </p>
                  {accessRequired ? (
                    <p className="mt-2 text-sm text-muted">{t('doctorCase.accessRequired')}</p>
                  ) : (
                    <>
                      <p className="mt-2">
                        {t('doctorCase.status')}: {t(`doctorCase.statuses.${status}`)}
                      </p>
                      <p>
                        {t('doctorCase.priority')}: {t(`doctorCase.priorities.${priority}`)}
                      </p>
                      {screening && (
                        <p className="text-sm text-muted">
                          {t('doctorCase.lastScreening')}: {formatLocalDate(screening.screenedAt)}
                        </p>
                      )}
                      {referral && (
                        <p className="text-sm text-muted">
                          {t('doctorCase.referralStatus')}:{' '}
                          {t(`doctorCase.referralStatuses.${referral.status}`)}
                        </p>
                      )}
                      {priority === 'urgent' && referral && !referral.reviewEscalatedAt && (
                        <ReviewCountdown dueAt={referral.reviewDueAt} />
                      )}
                      {priority === 'urgent' && referral?.reviewEscalatedAt && (
                        <p className="mt-2 font-semibold text-amber-800">
                          ◷ {t('urgentSla.escalated')}
                        </p>
                      )}
                    </>
                  )}
                </div>
                {accessRequired ? (
                  <Link
                    className={`${buttonClass} inline-flex items-center`}
                    to="/workspace/doctor/patients"
                  >
                    {t('doctorCase.requestAccess')}
                  </Link>
                ) : (
                  <Link
                    className={`${buttonClass} inline-flex items-center`}
                    to={`/workspace/doctor/cases/${patient.id}`}
                  >
                    {t('doctorCase.openCase')}
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function DoctorCaseDetailPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const load = usePatientLoad(() => doctorApi.getCase(id), [id]);
  const data = load.data;
  const patient = data?.patient;
  const symptomEntries = useMemo(
    () => Object.entries(patient?.symptoms || {}).filter(([, value]) => value?.present),
    [patient],
  );
  const exposures = useMemo(
    () =>
      Object.entries(patient?.exposureHistory || {}).filter(
        ([, value]) => value?.status && value.status !== 'never' && value.status !== 'unknown',
      ),
    [patient],
  );

  if (load.isLoading && !data)
    return (
      <p className={cardClass} role="status">
        {t('doctorCase.loading')}
      </p>
    );
  if (load.error && !data) {
    return (
      <section className={cardClass}>
        <p role="alert">{t('doctorCase.caseLoadError')}</p>
        <Link
          className={`${buttonClass} mt-3 inline-flex items-center`}
          to="/workspace/doctor/queue"
        >
          {t('doctorCase.backToQueue')}
        </Link>
      </section>
    );
  }

  return (
    <div className="grid gap-5">
      <Link
        className={`${buttonClass} inline-flex w-fit items-center`}
        to="/workspace/doctor/queue"
      >
        {t('doctorCase.backToQueue')}
      </Link>
      <section className={cardClass}>
        <h2 className="text-xl font-bold">{patient.name}</h2>
        <p className="text-muted">
          {patient.patientCode} Â· {patient.village} Â· {patient.age ?? 'â€”'} Â·{' '}
          {t(`patient.sex.${patient.sex}`, patient.sex)}
        </p>
        <p className="mt-2">{t('doctorCase.caseDisclaimer')}</p>
      </section>
      <DoctorCaseActions
        caseId={id}
        patientId={id}
        screenings={data.screenings}
        reload={load.reload}
      />
      <section className={cardClass}>
        <h3 className="text-lg font-bold">{t('doctorCase.symptoms')}</h3>
        {symptomEntries.length ? (
          <ul className="mt-2 grid gap-2">
            {symptomEntries.map(([key, value]) => (
              <li key={key}>
                {t(`screening.symptoms.${key}`)}
                {value.durationDays != null
                  ? ` Â· ${t('doctorCase.durationDays', { count: value.durationDays })}`
                  : ''}
                {value.site ? ` Â· ${value.site}` : ''}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-muted">{t('doctorCase.noSymptoms')}</p>
        )}
        <h3 className="mt-4 text-lg font-bold">{t('doctorCase.exposureHistory')}</h3>
        {exposures.length ? (
          <ul className="mt-2 grid gap-2">
            {exposures.map(([key, value]) => (
              <li key={key}>
                {t(`screening.exposures.${key}`)} Â· {t(`screening.exposureStatus.${value.status}`)}
                {value.durationYears
                  ? ` Â· ${t('doctorCase.durationYears', { count: value.durationYears })}`
                  : ''}
                {value.details ? ` Â· ${value.details}` : ''}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-muted">{t('doctorCase.noExposure')}</p>
        )}
      </section>
      <section className={cardClass}>
        <h3 className="text-lg font-bold">{t('doctorCase.screenings')}</h3>
        {!data.screenings.length ? (
          <p className="mt-2 text-muted">{t('doctorCase.noScreenings')}</p>
        ) : (
          data.screenings.map((item) => (
            <article className="mt-3 rounded-xl border border-border p-4" key={item._id}>
              <p>
                {formatLocalDate(item.screenedAt)} Â· {t(`doctorCase.statuses.${item.status}`)}
              </p>
              <ul className="mt-2 grid gap-1">
                {Object.entries(item.findings || {})
                  .filter(([, value]) => value?.present)
                  .map(([key, value]) => (
                    <li key={key}>
                      {t(`screening.symptoms.${key}`)}
                      {value.durationDays != null
                        ? ` Â· ${t('doctorCase.durationDays', { count: value.durationDays })}`
                        : ''}
                    </li>
                  ))}
              </ul>
              {item.notes && (
                <p className="mt-2">
                  {t('doctorCase.workerNotes')}: {item.notes}
                </p>
              )}
            </article>
          ))
        )}
      </section>
      <section className={cardClass}>
        <h3 className="text-lg font-bold">{t('doctorCase.media')}</h3>
        <p className="mt-1 text-muted">{t('doctorCase.mediaDisclaimer')}</p>
        {data.media.length ? (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {data.media.map((item) => (
              <DoctorCaseMedia key={item.id} media={item} />
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-muted">{t('doctorCase.noMedia')}</p>
        )}
      </section>
      <section className={cardClass}>
        <h3 className="text-lg font-bold">{t('doctorCase.aiOutputs')}</h3>
        {!data.aiOutputs.length ? (
          <p className="mt-2 text-muted">{t('doctorCase.noAiOutputs')}</p>
        ) : (
          <ul className="mt-2 grid gap-3">
            {data.aiOutputs.map((item) => (
              <li className="rounded-xl border border-amber-300 bg-amber-50 p-3" key={item._id}>
                <strong>{t('doctorCase.aiAdvisoryOnly')}</strong>
                <p>
                  {t('doctorCase.aiState')}: {t(`screening.aiStates.${item.state}`, item.state)}
                </p>
                <p>
                  {item.modelName} Â· {item.modelVersion} Â· {formatLocalDate(item.generatedAt)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className={cardClass}>
        <h3 className="text-lg font-bold">{t('doctorCase.reviewHistory')}</h3>
        {!data.reviews.length ? (
          <p className="mt-2 text-muted">{t('doctorCase.noReviews')}</p>
        ) : (
          <ol className="mt-3 grid gap-3">
            {data.reviews.map((review) => (
              <li className="rounded-xl border border-border p-3" key={review._id}>
                <p className="font-semibold">
                  {t('doctorCase.signedVersion', { version: review.version })} ?{' '}
                  {formatLocalDate(review.signedAt)}
                </p>
                <p>{t(`doctorCase.decisions.${review.decision}`)}</p>
                <p>{review.conclusion}</p>
                <p className="text-sm text-muted">{review.signedBy?.name || 'Doctor'}</p>
              </li>
            ))}
          </ol>
        )}
      </section>
      <section className={cardClass}>
        <h3 className="text-lg font-bold">{t('doctorCase.history')}</h3>
        {!data.timeline.length ? (
          <p className="mt-2 text-muted">{t('doctorCase.noHistory')}</p>
        ) : (
          <ol className="mt-3 grid gap-3">
            {data.timeline.map((event, index) => (
              <li
                className="border-l-2 border-brand pl-3"
                key={`${event.type}-${event.occurredAt}-${index}`}
              >
                <p className="font-semibold">
                  {t(`doctorCase.eventTypes.${event.type}`)} Â· {formatLocalDate(event.occurredAt)}
                </p>
                <p>
                  {t('doctorCase.status')}: {event.status}
                </p>
                {event.conclusion && <p>{event.conclusion}</p>}
                {event.nextSteps && (
                  <p>
                    {t('screening.nextSteps')}: {event.nextSteps}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function DoctorCaseActions({ caseId, patientId, screenings, reload }) {
  const { t } = useTranslation();
  const [decision, setDecision] = useState('defer');
  const [findings, setFindings] = useState('');
  const [notes, setNotes] = useState('');
  const [requestRecapture, setRequestRecapture] = useState(false);
  const [requestMoreInfo, setRequestMoreInfo] = useState(false);
  const [signing, setSigning] = useState(false);
  const [signed, setSigned] = useState(null);
  const [specialty, setSpecialty] = useState('');
  const [hospital, setHospital] = useState('');
  const [priority, setPriority] = useState('');
  const [reason, setReason] = useState('');
  const [referral, setReferral] = useState(null);
  const [slipUrl, setSlipUrl] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => () => slipUrl && URL.revokeObjectURL(slipUrl), [slipUrl]);

  async function signReview(event) {
    event.preventDefault();
    setSigning(true);
    setError(false);
    try {
      const review = await doctorApi.signReview(caseId, {
        decision,
        findings: findings.trim(),
        notes: notes.trim(),
        requestRecapture,
        requestMoreInfo,
        ...(screenings[0]?._id ? { screeningRef: screenings[0]._id } : {}),
      });
      setSigned(review);
      await reload();
    } catch {
      setError(true);
    } finally {
      setSigning(false);
    }
  }

  async function makeReferral(event) {
    event.preventDefault();
    setSigning(true);
    setError(false);
    try {
      const created = await doctorApi.createReferral({
        patientId,
        specialty,
        hospital,
        reason,
        ...(priority ? { priority } : {}),
      });
      setReferral(created);
      const pdf = await doctorApi.getReferralSlip(created._id);
      setSlipUrl(URL.createObjectURL(pdf));
      await reload();
    } catch {
      setError(true);
    } finally {
      setSigning(false);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <form className={cardClass} onSubmit={signReview}>
        <h3 className="text-lg font-bold">{t('doctorCase.reviewTitle')}</h3>
        <p className="mt-1 text-sm text-muted">{t('doctorCase.reviewAppendOnly')}</p>
        <label className="mt-3 grid gap-1 font-semibold">
          {t('doctorCase.decision')}
          <select
            className="min-h-touch rounded-xl border border-border bg-canvas px-3"
            onChange={(event) => setDecision(event.target.value)}
            value={decision}
          >
            <option value="agree">{t('doctorCase.agree')}</option>
            <option value="disagree">{t('doctorCase.disagree')}</option>
            <option value="defer">{t('doctorCase.defer')}</option>
          </select>
        </label>
        <label className="mt-3 grid gap-1 font-semibold">
          {t('doctorCase.findings')}
          <textarea
            className="min-h-24 rounded-xl border border-border bg-canvas p-3"
            maxLength={3000}
            onChange={(event) => setFindings(event.target.value)}
            required
            value={findings}
          />
        </label>
        <label className="mt-3 grid gap-1 font-semibold">
          {t('doctorCase.reviewNotes')}
          <textarea
            className="min-h-20 rounded-xl border border-border bg-canvas p-3"
            maxLength={3000}
            onChange={(event) => setNotes(event.target.value)}
            value={notes}
          />
        </label>
        <label className="mt-3 flex items-center gap-2">
          <input
            checked={requestRecapture}
            onChange={(event) => setRequestRecapture(event.target.checked)}
            type="checkbox"
          />
          {t('doctorCase.requestRecapture')}
        </label>
        <label className="mt-2 flex items-center gap-2">
          <input
            checked={requestMoreInfo}
            onChange={(event) => setRequestMoreInfo(event.target.checked)}
            type="checkbox"
          />
          {t('doctorCase.requestMoreInfo')}
        </label>
        <button
          className={`${buttonClass} mt-4 bg-brand text-white`}
          disabled={signing || !findings.trim()}
          type="submit"
        >
          {signing ? t('doctorCase.saving') : t('doctorCase.signReview')}
        </button>
        {signed && (
          <p className="mt-3 text-sm" role="status">
            {t('doctorCase.signedVersion', { version: signed.version })}
          </p>
        )}
        {error && (
          <p className="mt-3 text-red-700" role="alert">
            {t('doctorCase.actionError')}
          </p>
        )}
      </form>
      <form className={cardClass} onSubmit={makeReferral}>
        <h3 className="text-lg font-bold">{t('doctorCase.referralTitle')}</h3>
        <p className="mt-1 text-sm text-muted">{t('doctorCase.ruleSuggestionDisclaimer')}</p>
        <label className="mt-3 grid gap-1 font-semibold">
          {t('doctorCase.specialty')}
          <input
            className="min-h-touch rounded-xl border border-border bg-canvas px-3"
            maxLength={180}
            onChange={(event) => setSpecialty(event.target.value)}
            required
            value={specialty}
          />
        </label>
        <label className="mt-3 grid gap-1 font-semibold">
          {t('doctorCase.hospital')}
          <input
            className="min-h-touch rounded-xl border border-border bg-canvas px-3"
            maxLength={180}
            onChange={(event) => setHospital(event.target.value)}
            value={hospital}
          />
        </label>
        <label className="mt-3 grid gap-1 font-semibold">
          {t('doctorCase.priority')}
          <select
            className="min-h-touch rounded-xl border border-border bg-canvas px-3"
            onChange={(event) => setPriority(event.target.value)}
            value={priority}
          >
            <option value="">{t('doctorCase.useRuleSuggestion')}</option>
            <option value="routine">{t('doctorCase.routine')}</option>
            <option value="specialist">{t('doctorCase.specialist')}</option>
            <option value="urgent">{t('doctorCase.urgent')}</option>
          </select>
        </label>
        <label className="mt-3 grid gap-1 font-semibold">
          {t('doctorCase.referralReason')}
          <textarea
            className="min-h-20 rounded-xl border border-border bg-canvas p-3"
            maxLength={1500}
            onChange={(event) => setReason(event.target.value)}
            required
            value={reason}
          />
        </label>
        <button
          className={`${buttonClass} mt-4 bg-brand text-white`}
          disabled={signing}
          type="submit"
        >
          {signing ? t('doctorCase.saving') : t('doctorCase.createReferral')}
        </button>
        {referral && (
          <p className="mt-3" role="status">
            {referral.referenceNumber} ? {t(`doctorCase.priorities.${referral.priority}`)}
          </p>
        )}
        {slipUrl && (
          <a
            className="mt-3 inline-flex min-h-touch items-center rounded-xl border border-border px-4 py-2 font-semibold"
            href={slipUrl}
            rel="noreferrer"
            target="_blank"
          >
            {t('doctorCase.openReferralSlip')}
          </a>
        )}
        {error && (
          <p className="mt-3 text-red-700" role="alert">
            {t('doctorCase.actionError')}
          </p>
        )}
      </form>
    </div>
  );
}

DoctorCaseActions.propTypes = {
  caseId: PropTypes.string.isRequired,
  patientId: PropTypes.string.isRequired,
  screenings: PropTypes.arrayOf(PropTypes.shape({ _id: PropTypes.string })),
  reload: PropTypes.func.isRequired,
};
