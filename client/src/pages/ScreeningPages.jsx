import PropTypes from 'prop-types';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePatientLoad } from '../hooks/usePatientLoad.js';
import { screeningApi } from '../services/screeningApi.js';
import { ScreeningCapturePanel } from '../components/ScreeningCapturePanel.jsx';
import { useAuth } from '../hooks/useAuth.js';

const cardClass = 'rounded-2xl border border-border bg-surface p-5';
const buttonClass =
  'min-h-touch rounded-xl bg-brand px-4 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60';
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
const exposureKeys = ['smoking', 'chewingTobacco', 'gutkha', 'arecaNut', 'reverseSmoking', 'other'];

function emptyFindings() {
  return Object.fromEntries(symptomKeys.map((key) => [key, { present: false }]));
}

function emptyExposureHistory() {
  return Object.fromEntries(exposureKeys.map((key) => [key, { status: 'unknown' }]));
}

function SecureScreeningImage({ media, viewerId, t }) {
  const [imageUrl, setImageUrl] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl;
    screeningApi
      .getMediaImage(media.url)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setImageUrl(objectUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [media.url]);

  if (failed) return <p role="alert">{t('screening.mediaError')}</p>;
  if (!imageUrl) return <p role="status">{t('screening.mediaLoading')}</p>;
  return (
    <figure className="relative overflow-hidden rounded-xl border border-border">
      <img
        alt={t(`oralScreening.sites.${media.bodySite}`)}
        className="aspect-video w-full object-contain"
        src={imageUrl}
      />
      <figcaption className="absolute bottom-2 right-2 rounded bg-black/75 px-2 py-1 text-xs text-white">
        {t('screening.viewerWatermark', { viewer: viewerId })}
      </figcaption>
    </figure>
  );
}

SecureScreeningImage.propTypes = {
  media: PropTypes.shape({
    url: PropTypes.string.isRequired,
    bodySite: PropTypes.string.isRequired,
    createdAt: PropTypes.string,
  }).isRequired,
  viewerId: PropTypes.string.isRequired,
  t: PropTypes.func.isRequired,
};

export function HealthWorkerScreeningPage() {
  const { t, i18n } = useTranslation();
  const load = usePatientLoad(async () => {
    const [patients, screenings] = await Promise.all([
      screeningApi.getAssignedPatients(),
      screeningApi.getScreenings(),
    ]);
    return { patients, screenings };
  }, []);
  const [patientRef, setPatientRef] = useState('');
  const [activeScreeningId, setActiveScreeningId] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [consentMethod, setConsentMethod] = useState('verbal');
  const [findings, setFindings] = useState(emptyFindings);
  const [exposureHistory, setExposureHistory] = useState(emptyExposureHistory);
  const [notes, setNotes] = useState('');
  const [voiceNotesCaptured, setVoiceNotesCaptured] = useState(false);
  const [voiceNotesVerified, setVoiceNotesVerified] = useState(false);
  const [voiceError, setVoiceError] = useState(false);
  const speechRecognitionRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);

  useEffect(
    () => () => {
      speechRecognitionRef.current?.stop();
      window.speechSynthesis?.cancel();
    },
    [],
  );

  function startVoiceNotes() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    setError(false);
    if (!SpeechRecognition) {
      setVoiceError(true);
      return;
    }
    setVoiceError(false);
    const recognition = new SpeechRecognition();
    recognition.lang = i18n.language === 'te' ? 'te-IN' : 'en-IN';
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0].transcript)
        .join(' ')
        .trim();
      setNotes(transcript);
      setVoiceNotesCaptured(true);
      setVoiceNotesVerified(false);
      setVoiceError(false);
    };
    recognition.onerror = () => setVoiceError(true);
    recognition.onend = () => {
      speechRecognitionRef.current = null;
    };
    speechRecognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      speechRecognitionRef.current = null;
      setVoiceError(true);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (voiceNotesCaptured && !voiceNotesVerified) {
      setError(true);
      return;
    }
    setBusy(true);
    setMessage('');
    setError(false);
    try {
      const screening = await screeningApi.createScreening({
        patientRef,
        consentAccepted,
        consentMethod,
        findings,
        exposureHistory,
        notes,
      });
      setActiveScreeningId(screening._id);
      setMessage(t('screening.saved'));
      setPatientRef('');
      setConsentAccepted(false);
      setFindings(emptyFindings());
      setExposureHistory(emptyExposureHistory());
      setNotes('');
      setVoiceNotesCaptured(false);
      setVoiceNotesVerified(false);
      setVoiceError(false);
      await load.reload();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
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
        <h2 className="text-xl font-bold">{t('screening.workerTitle')}</h2>
        <p className="mt-2 text-muted">{t('screening.workerDescription')}</p>
        <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
          {t('screening.aiUnavailable')}
        </p>
        {!load.data.patients.length ? (
          <p className="mt-4 text-muted">{t('screening.noAssignedPatients')}</p>
        ) : (
          <form className="mt-4 grid gap-5" onSubmit={submit}>
            <label className="grid gap-2 font-semibold" htmlFor="screening-patient">
              {t('screening.patient')}
              <select
                className="min-h-touch rounded-xl border border-border bg-canvas px-3 text-ink"
                id="screening-patient"
                onChange={(event) => setPatientRef(event.target.value)}
                required
                value={patientRef}
              >
                <option value="">{t('screening.choosePatient')}</option>
                {load.data.patients.map((patient) => (
                  <option key={patient._id} value={patient._id}>
                    {patient.name} · {patient.patientCode} · {patient.village}
                  </option>
                ))}
              </select>
            </label>

            <fieldset className="grid gap-3">
              <legend className="font-bold">{t('screening.findings')}</legend>
              {symptomKeys.map((key) => (
                <label className="flex min-h-touch items-center gap-3" key={key}>
                  <input
                    checked={findings[key].present}
                    className="min-h-touch min-w-touch"
                    onChange={(event) =>
                      setFindings((current) => ({
                        ...current,
                        [key]: { ...current[key], present: event.target.checked },
                      }))
                    }
                    type="checkbox"
                  />
                  <span>{t(`screening.symptoms.${key}`)}</span>
                  {findings[key].present && (
                    <input
                      aria-label={t('screening.durationDays', {
                        symptom: t(`screening.symptoms.${key}`),
                      })}
                      className="ml-auto min-h-touch w-32 rounded-xl border border-border bg-canvas px-3"
                      min="0"
                      max="36500"
                      onChange={(event) =>
                        setFindings((current) => ({
                          ...current,
                          [key]: {
                            ...current[key],
                            durationDays: event.target.value
                              ? Number(event.target.value)
                              : undefined,
                          },
                        }))
                      }
                      placeholder={t('screening.days')}
                      type="number"
                    />
                  )}
                </label>
              ))}
            </fieldset>

            <fieldset className="grid gap-3 sm:grid-cols-2">
              <legend className="font-bold">{t('screening.exposureHistory')}</legend>
              {exposureKeys.map((key) => (
                <label className="grid gap-2" key={key}>
                  <span>{t(`screening.exposures.${key}`)}</span>
                  <select
                    className="min-h-touch rounded-xl border border-border bg-canvas px-3 text-ink"
                    onChange={(event) =>
                      setExposureHistory((current) => ({
                        ...current,
                        [key]: { ...current[key], status: event.target.value },
                      }))
                    }
                    value={exposureHistory[key].status}
                  >
                    {['unknown', 'never', 'current', 'former'].map((status) => (
                      <option key={status} value={status}>
                        {t(`screening.exposureStatus.${status}`)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </fieldset>

            <label className="grid gap-2 font-semibold" htmlFor="screening-notes">
              {t('screening.notes')}
              <textarea
                className="min-h-24 rounded-xl border border-border bg-canvas p-3 text-ink"
                id="screening-notes"
                maxLength={1500}
                onChange={(event) => setNotes(event.target.value)}
                value={notes}
              />
            </label>
            <div className="grid gap-3">
              <button
                className="min-h-touch w-fit rounded-xl border border-border px-4 py-2 font-semibold"
                onClick={startVoiceNotes}
                type="button"
              >
                {t('screening.voiceNotes')}
              </button>
              <p className="text-sm text-muted">{t('screening.translationReview')}</p>
              <p className="text-sm text-muted">{t('screening.voicePrivacyNotice')}</p>
              {voiceError && (
                <p className="text-red-700" role="alert">
                  {t('screening.voiceUnavailable')}
                </p>
              )}
              {voiceNotesCaptured && (
                <label className="flex min-h-touch items-start gap-3">
                  <input
                    checked={voiceNotesVerified}
                    className="mt-1 min-h-touch min-w-touch"
                    onChange={(event) => setVoiceNotesVerified(event.target.checked)}
                    type="checkbox"
                  />
                  <span>{t('screening.verifyVoiceNotes')}</span>
                </label>
              )}
            </div>

            <fieldset className="grid gap-3">
              <legend className="font-bold">{t('screening.consentTitle')}</legend>
              <label className="flex items-start gap-3">
                <input
                  checked={consentAccepted}
                  className="min-h-touch min-w-touch"
                  onChange={(event) => setConsentAccepted(event.target.checked)}
                  required
                  type="checkbox"
                />
                <span>{t('screening.consent')}</span>
              </label>
              <label className="grid max-w-sm gap-2" htmlFor="screening-consent-method">
                {t('screening.consentMethod')}
                <select
                  className="min-h-touch rounded-xl border border-border bg-canvas px-3 text-ink"
                  id="screening-consent-method"
                  onChange={(event) => setConsentMethod(event.target.value)}
                  value={consentMethod}
                >
                  {['verbal', 'written', 'digital'].map((method) => (
                    <option key={method} value={method}>
                      {t(`screening.consentMethods.${method}`)}
                    </option>
                  ))}
                </select>
              </label>
            </fieldset>

            {error && (
              <p className="text-red-700" role="alert">
                {voiceNotesCaptured && !voiceNotesVerified
                  ? t('screening.verifyVoiceNotesNext')
                  : t('screening.saveError')}
              </p>
            )}
            {message && (
              <p className="text-green-800" role="status">
                {message}
              </p>
            )}
            <button className={buttonClass} disabled={busy || !consentAccepted} type="submit">
              {busy ? t('screening.saving') : t('screening.save')}
            </button>
          </form>
        )}
      </section>

      {activeScreeningId && <ScreeningCapturePanel screeningId={activeScreeningId} />}

      <section className={cardClass}>
        <h2 className="text-xl font-bold">{t('screening.recentTitle')}</h2>
        {!load.data.screenings.length ? (
          <p className="mt-3 text-muted">{t('screening.empty')}</p>
        ) : (
          <ul className="mt-4 grid gap-3">
            {load.data.screenings.map((screening) => (
              <li className="rounded-xl border border-border p-4" key={screening._id}>
                <p className="font-semibold">{screening.patientRef?.name}</p>
                <p className="text-sm text-muted">
                  {screening.patientRef?.patientCode} ·{' '}
                  {new Date(screening.screenedAt || screening.createdAt).toLocaleString()}
                </p>
                <p className="mt-1 text-sm">
                  {['scheduled', 'in_progress'].includes(screening.status)
                    ? t('screening.draft')
                    : t('screening.awaitingDoctor')}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function DoctorScreeningQueuePage() {
  const { t } = useTranslation();
  const load = usePatientLoad(() => screeningApi.getScreenings(), []);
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
    <section className={cardClass}>
      <h2 className="text-xl font-bold">{t('screening.doctorQueue')}</h2>
      <p className="mt-2 text-muted">{t('screening.doctorQueueDescription')}</p>
      {!load.data.length ? (
        <p className="mt-4 text-muted">{t('screening.empty')}</p>
      ) : (
        <ul className="mt-4 grid gap-3">
          {load.data.map((screening) => (
            <li className="rounded-xl border border-border p-4" key={screening._id}>
              <h3 className="font-bold">{screening.patientRef?.name}</h3>
              <p className="text-sm text-muted">
                {screening.patientRef?.patientCode} · {screening.patientRef?.village}
              </p>
              <p className="mt-1">
                {new Date(screening.screenedAt || screening.createdAt).toLocaleString()}
              </p>
              {screening.latestReview && (
                <p className="mt-1 text-sm">
                  {t('screening.reviewVersion', { version: screening.latestReview.version })}
                </p>
              )}
              {screening.latestAiOutput && (
                <p className="mt-1 text-sm text-muted">
                  {t('screening.advisoryAvailable')}:{' '}
                  {t(`screening.aiStates.${screening.latestAiOutput.state}`)}
                </p>
              )}
              <Link
                className="mt-3 inline-flex min-h-touch items-center rounded-xl border border-border px-4 py-3 font-semibold"
                to={`/workspace/doctor/screenings/${screening._id}`}
              >
                {t('screening.openReview')}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function DoctorScreeningReviewPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const { user } = useAuth();
  const load = usePatientLoad(() => screeningApi.getReviewContext(id), [id]);
  const [aiOutputRef, setAiOutputRef] = useState('');
  const [decision, setDecision] = useState('defer');
  const [conclusion, setConclusion] = useState('');
  const [nextSteps, setNextSteps] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(false);
    setSaved(false);
    try {
      await screeningApi.signReview(id, {
        decision,
        conclusion,
        nextSteps,
        ...(aiOutputRef ? { aiOutputRef } : {}),
      });
      setConclusion('');
      setNextSteps('');
      setSaved(true);
      await load.reload();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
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
  const { screening, patient, aiOutputs, reviews, media, investigations } = load.data;
  return (
    <div className="grid gap-5">
      <section className={cardClass}>
        <Link
          className="inline-flex min-h-touch items-center text-brand underline"
          to="/workspace/doctor/screenings"
        >
          {t('screening.backToQueue')}
        </Link>
        <h2 className="mt-3 text-xl font-bold">{t('screening.reviewTitle')}</h2>
        <p className="mt-2">
          {patient.name} · {patient.patientCode} · {patient.village}
        </p>
        <p className="text-sm text-muted">
          {t('screening.screenedAt')}:{' '}
          {new Date(screening.screenedAt || screening.createdAt).toLocaleString()}
        </p>
        <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
          {t('screening.advisoryDisclaimer')}
        </p>
        <h3 className="mt-4 font-bold">{t('screening.findings')}</h3>
        <ul className="mt-2 grid gap-2">
          {symptomKeys.map((key) => {
            const finding = screening.findings?.[key];
            return finding?.present ? (
              <li className="rounded-lg border border-border p-3" key={key}>
                {t(`screening.symptoms.${key}`)}
                {finding.durationDays !== undefined
                  ? ` · ${t('screening.daysValue', { count: finding.durationDays })}`
                  : ''}
                {finding.site ? ` · ${finding.site}` : ''}
              </li>
            ) : null;
          })}
        </ul>
        <h3 className="mt-4 font-bold">{t('screening.exposureHistory')}</h3>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {exposureKeys.map((key) => (
            <li className="rounded-lg border border-border p-3" key={key}>
              {t(`screening.exposures.${key}`)}:{' '}
              {t(
                `screening.exposureStatus.${screening.exposureHistory?.[key]?.status || 'unknown'}`,
              )}
            </li>
          ))}
        </ul>
        {screening.notes && (
          <p className="mt-4">
            {t('screening.workerNotes')}: {screening.notes}
          </p>
        )}
      </section>

      <section className={cardClass}>
        <h3 className="text-lg font-bold">{t('screening.mediaTitle')}</h3>
        {!media?.length ? (
          <p className="mt-2 text-muted">{t('screening.noMedia')}</p>
        ) : (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {media.map((item) => (
              <li className="rounded-xl border border-border p-3" key={item.id}>
                <p className="mb-2 font-semibold">{t(`oralScreening.sites.${item.bodySite}`)}</p>
                <SecureScreeningImage media={item} viewerId={user?.id || ''} t={t} />
                <time className="mt-2 block text-sm text-muted" dateTime={item.createdAt}>
                  {new Date(item.createdAt).toLocaleString()}
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={cardClass}>
        <h3 className="text-lg font-bold">{t('screening.aiOutputTitle')}</h3>
        {!aiOutputs.length ? (
          <p className="mt-2 text-muted">{t('screening.noAiOutput')}</p>
        ) : (
          <div className="mt-3 grid gap-3">
            {aiOutputs.map((output) => (
              <label
                className="flex min-h-touch items-center gap-3 rounded-xl border border-border p-3"
                key={output._id}
              >
                <input
                  checked={aiOutputRef === output._id}
                  className="min-h-touch min-w-touch"
                  name="aiOutputRef"
                  onChange={() => setAiOutputRef(output._id)}
                  type="radio"
                />
                <span>
                  {t(`screening.aiStates.${output.state}`)} ·{' '}
                  {new Date(output.generatedAt).toLocaleString()}
                  <span className="block text-sm text-muted">{t('screening.advisoryOnly')}</span>
                  <span className="block text-sm text-muted">
                    {output.modelName} · {output.modelVersion} · {output.limitations}
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}
      </section>

      <section className={cardClass}>
        <h3 className="text-lg font-bold">{t('oralScreening.diagnosticsTitle')}</h3>
        {!investigations?.length ? (
          <p className="mt-2 text-muted">{t('oralScreening.noInvestigations')}</p>
        ) : (
          <ul className="mt-3 grid gap-3">
            {investigations.map((item) => (
              <li className="rounded-xl border border-border p-3" key={item._id}>
                <p className="font-semibold">{t(`oralScreening.orderTypes.${item.type}`)}</p>
                <p>{item.details}</p>
                <p>
                  {t(`oralScreening.states.${item.state}`)} ·{' '}
                  {t(`oralScreening.classifications.${item.classification}`)}
                </p>
                {item.nextAction && (
                  <p>
                    {t('oralScreening.nextAction')}: {item.nextAction}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={cardClass}>
        <h3 className="text-lg font-bold">{t('screening.reviewTitle')}</h3>
        <form className="mt-4 grid gap-4" onSubmit={submit}>
          <label className="grid gap-2" htmlFor="review-decision">
            {t('screening.decision')}
            <select
              className="min-h-touch rounded-xl border border-border bg-canvas px-3 text-ink"
              id="review-decision"
              onChange={(event) => setDecision(event.target.value)}
              value={decision}
            >
              {['agree', 'disagree', 'defer']
                .filter((value) => aiOutputs.length > 0 || value === 'defer')
                .map((value) => (
                  <option key={value} value={value}>
                    {t(`screening.decisions.${value}`)}
                  </option>
                ))}
            </select>
          </label>
          <label className="grid gap-2" htmlFor="review-conclusion">
            {t('screening.conclusion')}
            <textarea
              className="min-h-32 rounded-xl border border-border bg-canvas p-3 text-ink"
              id="review-conclusion"
              maxLength={3000}
              onChange={(event) => setConclusion(event.target.value)}
              required
              value={conclusion}
            />
          </label>
          <label className="grid gap-2" htmlFor="review-next-steps">
            {t('screening.nextSteps')}
            <textarea
              className="min-h-24 rounded-xl border border-border bg-canvas p-3 text-ink"
              id="review-next-steps"
              maxLength={2000}
              onChange={(event) => setNextSteps(event.target.value)}
              value={nextSteps}
            />
          </label>
          {error && (
            <p className="text-red-700" role="alert">
              {t('screening.reviewError')}
            </p>
          )}
          {saved && (
            <p className="text-green-800" role="status">
              {t('screening.reviewSaved')}
            </p>
          )}
          <button
            className={buttonClass}
            disabled={busy || conclusion.trim().length < 2}
            type="submit"
          >
            {busy ? t('screening.saving') : t('screening.signReview')}
          </button>
        </form>
      </section>

      <section className={cardClass}>
        <h3 className="text-lg font-bold">{t('screening.reviewHistory')}</h3>
        {!reviews.length ? (
          <p className="mt-2 text-muted">{t('screening.noReviews')}</p>
        ) : (
          <ol className="mt-3 grid gap-3">
            {reviews.map((review) => (
              <li className="rounded-xl border border-border p-4" key={review._id}>
                <p className="font-semibold">
                  {t('screening.reviewVersion', { version: review.version })} ·{' '}
                  {t(`screening.decisions.${review.decision}`)}
                </p>
                <p className="mt-1 text-sm text-muted">
                  {review.signedBy?.name} · {new Date(review.signedAt).toLocaleString()}
                </p>
                <p className="mt-2 whitespace-pre-wrap">{review.conclusion}</p>
                {review.nextSteps && (
                  <p className="mt-2 whitespace-pre-wrap">
                    {t('screening.nextSteps')}: {review.nextSteps}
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
