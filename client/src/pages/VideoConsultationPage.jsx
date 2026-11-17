import { useCallback, useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../hooks/useAuth.js';
import { usePatientLoad } from '../hooks/usePatientLoad.js';
import { videoApi } from '../services/videoApi.js';
import { showToast } from '../utils/toast.js';

const cardClass = 'rounded-2xl border border-border bg-surface p-5';
const buttonClass =
  'min-h-touch rounded-xl bg-brand px-4 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60';

export function VideoConsultationPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const load = usePatientLoad(() => videoApi.getAppointment(id), [id]);
  const callRef = useRef(null);
  const previewRef = useRef(null);
  const previewStreamRef = useRef(null);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [mediaReady, setMediaReady] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [microphoneOn, setMicrophoneOn] = useState(false);
  const [participants, setParticipants] = useState([]);
  const [callStatus, setCallStatus] = useState('idle');
  const [networkStatus, setNetworkStatus] = useState('unknown');
  const [callError, setCallError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState('');
  const [notesSaved, setNotesSaved] = useState(false);

  useEffect(() => {
    if (load.data?.consultationNotes) setNotes(load.data.consultationNotes);
  }, [load.data?.consultationNotes]);

  const stopDevicePreview = useCallback(() => {
    const stream = previewStreamRef.current;
    previewStreamRef.current = null;
    stream?.getTracks().forEach((track) => track.stop());
    if (previewRef.current) previewRef.current.srcObject = null;
  }, []);

  const clearCall = useCallback(async () => {
    const call = callRef.current;
    callRef.current = null;
    stopDevicePreview();
    if (!call) return;
    try {
      await call.leave();
    } finally {
      call.destroy();
    }
  }, [stopDevicePreview]);

  useEffect(
    () => () => {
      clearCall().catch(() => {});
    },
    [clearCall],
  );

  function updateParticipants(call) {
    setParticipants(
      Object.entries(call.participants()).map(([id, participant]) => ({ id, participant })),
    );
  }

  function listenToCall(call) {
    const refresh = () => updateParticipants(call);
    const onNetworkChange = (event) => {
      setNetworkStatus(event?.networkQualityState || event?.state || 'unknown');
    };
    const onError = () => {
      setCallError(t('video.connectionError'));
      setCallStatus('error');
    };
    for (const event of [
      'participant-joined',
      'participant-updated',
      'participant-left',
      'track-started',
      'track-stopped',
    ]) {
      call.on(event, refresh);
    }
    call.on('network-quality-change', onNetworkChange);
    call.on('error', onError);
    call.on('left-meeting', () => setCallStatus('left'));
  }

  async function createCall() {
    const joinInfo = await videoApi.joinAppointment(id);
    const dailyModule = await import('@daily-co/daily-js');
    const daily = dailyModule.default || dailyModule;
    const call = daily.createCallObject({ dailyConfig: { avoidEval: true } });
    callRef.current = call;
    listenToCall(call);
    return { call, joinInfo };
  }

  async function previewDevices() {
    if (!consentAccepted) return;
    setBusy(true);
    setCallError('');
    try {
      await clearCall();
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      if (stream.getVideoTracks().length === 0) {
        stream.getTracks().forEach((track) => track.stop());
        throw new Error('No camera track is available for preview.');
      }
      previewStreamRef.current = stream;
      if (previewRef.current) previewRef.current.srcObject = stream;
      setMediaReady(true);
      setCameraOn(true);
      setCallStatus('ready');
    } catch {
      stopDevicePreview();
      setCallError(t('video.deviceError'));
      setMediaReady(false);
    } finally {
      setBusy(false);
    }
  }

  async function joinAudioOnly() {
    if (!consentAccepted) return;
    setBusy(true);
    setCallError('');
    try {
      stopDevicePreview();
      setMediaReady(false);
      setCameraOn(false);
      const { call, joinInfo } = await createCall();
      await call.join({
        url: joinInfo.provider.url,
        token: joinInfo.token,
        startVideoOff: true,
        startAudioOff: true,
        lang: i18n.language === 'te' ? 'user' : 'en',
      });
      await call.setLocalAudio(true);
      setCallStatus('joined');
      setMicrophoneOn(true);
      updateParticipants(call);
    } catch {
      await clearCall().catch(() => {});
      setCallError(t('video.audioOnlyError'));
      setCallStatus('error');
    } finally {
      setBusy(false);
    }
  }

  async function joinVideoCall() {
    if (!mediaReady) return;
    setBusy(true);
    setCallError('');
    try {
      stopDevicePreview();
      setMediaReady(false);
      setCameraOn(false);
      const { call, joinInfo } = await createCall();
      await call.join({
        url: joinInfo.provider.url,
        token: joinInfo.token,
        startVideoOff: true,
        startAudioOff: true,
        lang: i18n.language === 'te' ? 'user' : 'en',
      });
      await call.setLocalVideo(true);
      setCallStatus('joined');
      setCameraOn(true);
      setMicrophoneOn(false);
      updateParticipants(call);
    } catch {
      await clearCall().catch(() => {});
      setCallError(t('video.joinError'));
      setCallStatus('error');
    } finally {
      setBusy(false);
    }
  }

  async function toggleCamera() {
    const call = callRef.current;
    if (!call) return;
    setCallError('');
    try {
      await call.setLocalVideo(!cameraOn);
      setCameraOn(!cameraOn);
    } catch {
      setCallError(t('video.deviceError'));
    }
  }

  async function toggleMicrophone() {
    const call = callRef.current;
    if (!call) return;
    setCallError('');
    try {
      await call.setLocalAudio(!microphoneOn);
      setMicrophoneOn(!microphoneOn);
    } catch {
      setCallError(t('video.deviceError'));
    }
  }

  async function leaveCall() {
    setBusy(true);
    const cleanupSucceeded = await clearCall()
      .then(() => true)
      .catch(() => false);
    try {
      await videoApi.leaveAppointment(id);
    } catch {
      showToast(t('video.leaveError'));
    }
    if (!cleanupSucceeded) showToast(t('video.connectionError'));
    setBusy(false);
    navigate(
      user?.role === 'doctor'
        ? '/workspace/doctor/appointments'
        : '/workspace/patient/appointments',
    );
  }

  async function endCall() {
    setBusy(true);
    setCallError('');
    try {
      await videoApi.endAppointment(id);
      const cleanupSucceeded = await clearCall()
        .then(() => true)
        .catch(() => false);
      if (!cleanupSucceeded) showToast(t('video.connectionError'));
      navigate('/workspace/doctor/appointments');
    } catch {
      setCallError(t('video.endError'));
      setBusy(false);
    }
  }

  async function saveNotes(event) {
    event.preventDefault();
    setBusy(true);
    setCallError('');
    try {
      await videoApi.saveNotes(id, notes);
      setNotesSaved(true);
    } catch {
      setCallError(t('video.notesError'));
    } finally {
      setBusy(false);
    }
  }

  if (load.isLoading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-8">
        <p className={cardClass} role="status">
          {t('video.loading')}
        </p>
      </main>
    );
  }
  if (load.error || !load.data) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-8">
        <section className={cardClass}>
          <p role="alert">{t('video.loadError')}</p>
          <button className={`${buttonClass} mt-4`} onClick={load.reload} type="button">
            {t('video.retry')}
          </button>
        </section>
      </main>
    );
  }

  const { appointment, participantRole, providerAvailable } = load.data;
  const appointmentStart = new Date(appointment.startsAt);
  const canJoin = appointment.canJoin;
  const isDoctor = participantRole === 'doctor';
  const hasJoined = callStatus === 'joined';

  return (
    <main className="mx-auto grid max-w-5xl gap-4 px-4 py-8">
      <section className={cardClass}>
        <h1 className="text-2xl font-bold">{t('video.title')}</h1>
        <p className="mt-2">{appointmentStart.toLocaleString()}</p>
        <p className="mt-2 rounded-xl border border-border bg-canvas p-3">
          {t('video.liveOnlyNotice')}
        </p>
        <p className="mt-2 text-muted">{t('video.cameraNotice')}</p>
        <Link
          className="mt-3 inline-flex min-h-touch items-center rounded-xl border border-red-700 px-4 py-3 font-semibold text-red-800"
          to="/emergency"
        >
          {t('video.emergencyCall')}
        </Link>
      </section>

      {load.data.caseSummary && (
        <section className={cardClass}>
          <h2 className="text-lg font-bold">{t('video.caseSummary')}</h2>
          <p className="mt-2 text-sm text-muted">
            {load.data.caseSummary.patientCode} ? {load.data.caseSummary.village} ?{' '}
            {load.data.caseSummary.age ?? '?'}
          </p>
          <p className="mt-2 text-sm">{t('video.caseSummaryNotice')}</p>
        </section>
      )}
      {appointment.status === 'requested' && (
        <section className={cardClass}>
          <p role="status">{t('video.awaitingConfirmation')}</p>
        </section>
      )}
      {!providerAvailable && appointment.status !== 'requested' && (
        <section className={cardClass}>
          <p role="alert">{t('video.providerUnavailable')}</p>
        </section>
      )}
      {providerAvailable && !canJoin && appointment.status !== 'requested' && (
        <section className={cardClass}>
          <p role="status">
            {appointment.visitEnded ? t('video.visitEnded') : t('video.outsideJoinWindow')}
          </p>
        </section>
      )}

      {providerAvailable && canJoin && (
        <section className={cardClass}>
          {!hasJoined && (
            <>
              <label className="flex items-start gap-3">
                <input
                  checked={consentAccepted}
                  className="mt-1 min-h-touch min-w-touch"
                  onChange={(event) => setConsentAccepted(event.target.checked)}
                  type="checkbox"
                />
                <span>{t('video.consent')}</span>
              </label>
              {mediaReady && (
                <div className="mt-4 max-w-xl">
                  <video
                    aria-label={t('video.localPreview')}
                    autoPlay
                    className="aspect-video w-full rounded-xl bg-slate-950 object-cover"
                    muted
                    playsInline
                    ref={previewRef}
                  />
                  <p className="mt-2 text-sm text-muted">{t('video.localPreviewOnly')}</p>
                </div>
              )}
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  className={buttonClass}
                  disabled={!consentAccepted || busy}
                  onClick={previewDevices}
                  type="button"
                >
                  {busy ? t('video.preparing') : t('video.checkDevices')}
                </button>
                {mediaReady && (
                  <button
                    className="min-h-touch rounded-xl border border-border px-4 py-3 font-semibold"
                    disabled={busy}
                    onClick={joinVideoCall}
                    type="button"
                  >
                    {t('video.join')}
                  </button>
                )}
                <button
                  className="min-h-touch rounded-xl border border-border px-4 py-3 font-semibold"
                  disabled={!consentAccepted || busy}
                  onClick={joinAudioOnly}
                  type="button"
                >
                  {t('video.joinAudioOnly')}
                </button>
              </div>
            </>
          )}

          {hasJoined && (
            <>
              <p className="mb-3" role="status">
                {t('video.connected')}
              </p>
              <p className="mb-3 text-sm text-muted">
                {t('video.networkStatus')}:{' '}
                {t(`video.network.${networkStatus}`, { defaultValue: t('video.network.unknown') })}
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {participants.map(({ id: participantId, participant }) => (
                  <ParticipantTile
                    key={participantId}
                    label={participant.local ? t('video.you') : t('video.otherParticipant')}
                    participant={participant}
                  />
                ))}
              </div>
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  className="min-h-touch rounded-xl border border-border px-4 py-3"
                  onClick={toggleMicrophone}
                  type="button"
                >
                  {microphoneOn ? t('video.mute') : t('video.unmute')}
                </button>
                <button
                  className="min-h-touch rounded-xl border border-border px-4 py-3"
                  onClick={toggleCamera}
                  type="button"
                >
                  {cameraOn ? t('video.turnCameraOff') : t('video.turnCameraOn')}
                </button>
                <button
                  className="min-h-touch rounded-xl border border-border px-4 py-3"
                  disabled={busy}
                  onClick={leaveCall}
                  type="button"
                >
                  {t('video.leave')}
                </button>
                {isDoctor && (
                  <button
                    className="min-h-touch rounded-xl bg-red-700 px-4 py-3 font-semibold text-white"
                    disabled={busy}
                    onClick={endCall}
                    type="button"
                  >
                    {t('video.endVisit')}
                  </button>
                )}
              </div>
              {isDoctor && (
                <form className="mt-5 grid gap-3 border-t border-border pt-5" onSubmit={saveNotes}>
                  <label className="grid gap-2 font-semibold" htmlFor="clinician-notes">
                    {t('video.clinicianNotes')}
                  </label>
                  <textarea
                    className="min-h-32 rounded-xl border border-border bg-canvas p-3 text-ink"
                    id="clinician-notes"
                    maxLength={5000}
                    onChange={(event) => {
                      setNotes(event.target.value);
                      setNotesSaved(false);
                    }}
                    required
                    value={notes}
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    <button className={buttonClass} disabled={busy || !notes.trim()} type="submit">
                      {t('video.saveNotes')}
                    </button>
                    {notesSaved && <span role="status">{t('video.notesSaved')}</span>}
                  </div>
                </form>
              )}
            </>
          )}
          {callError && (
            <p className="mt-3 text-red-700" role="alert">
              {callError}
            </p>
          )}
        </section>
      )}

      <Link
        className="min-h-touch inline-flex w-fit items-center rounded-xl border border-border px-4 py-3 font-semibold"
        to={isDoctor ? '/workspace/doctor/appointments' : '/workspace/patient/appointments'}
      >
        {t('video.backToAppointments')}
      </Link>
    </main>
  );
}

function ParticipantTile({ participant, label }) {
  const videoRef = useRef(null);
  const audioRef = useRef(null);

  useEffect(() => {
    const videoElement = videoRef.current;
    const audioElement = audioRef.current;
    const tracks = participant.tracks || {};
    const video = tracks.video?.persistentTrack || tracks.video?.track;
    const audio = tracks.audio?.persistentTrack || tracks.audio?.track;
    if (videoElement) {
      videoElement.srcObject = video?.readyState === 'live' ? new MediaStream([video]) : null;
    }
    if (audioElement && !participant.local) {
      audioElement.srcObject = audio?.readyState === 'live' ? new MediaStream([audio]) : null;
    }
    return () => {
      if (videoElement) videoElement.srcObject = null;
      if (audioElement) audioElement.srcObject = null;
    };
  }, [participant]);

  const hasVideo = participant.tracks?.video?.state === 'playable';
  return (
    <div className="relative aspect-video overflow-hidden rounded-xl bg-slate-950">
      <video
        aria-label={label}
        autoPlay
        className={`h-full w-full object-cover ${hasVideo ? '' : 'hidden'}`}
        muted={participant.local}
        playsInline
        ref={videoRef}
      />
      <audio autoPlay className="hidden" ref={audioRef} />
      {!hasVideo && (
        <div className="flex h-full items-center justify-center p-4 text-center text-white">
          {label}
        </div>
      )}
      <span className="absolute bottom-2 left-2 rounded-lg bg-slate-950/75 px-2 py-1 text-sm text-white">
        {label}
      </span>
    </div>
  );
}

ParticipantTile.propTypes = {
  label: PropTypes.string.isRequired,
  participant: PropTypes.shape({
    local: PropTypes.bool,
    tracks: PropTypes.objectOf(
      PropTypes.shape({
        state: PropTypes.string,
        track: PropTypes.object,
        persistentTrack: PropTypes.object,
      }),
    ),
  }).isRequired,
};
