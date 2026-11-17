import PropTypes from 'prop-types';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../hooks/useAuth.js';
import {
  deletePrivateRecord,
  getPrivateRecords,
  savePrivateRecords,
} from '../services/offlineDatabase.js';
import { screeningApi } from '../services/screeningApi.js';
import { assessImageQuality } from '../utils/imageQuality.js';

const sites = ['tongue', 'left_cheek', 'right_cheek', 'palate', 'gums', 'floor_of_mouth'];
const cardClass = 'rounded-2xl border border-border bg-surface p-5';
const buttonClass =
  'min-h-touch rounded-xl bg-brand px-4 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60';

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not securely save the captured image.'));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl) {
  return fetch(dataUrl).then((response) => response.blob());
}

export function ScreeningCapturePanel({ screeningId }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraConsentOpen, setCameraConsentOpen] = useState(false);
  const [siteIndex, setSiteIndex] = useState(0);
  const [photos, setPhotos] = useState([]);
  const [qualityMessage, setQualityMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (cameraOn && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => setError(t('oralScreening.cameraError')));
    }
  }, [cameraOn, t]);

  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  useEffect(() => {
    if (!user?.id) return undefined;
    let active = true;
    async function flushOfflinePhotos() {
      try {
        const records = await getPrivateRecords(user.id);
        const pending = records.filter(
          (record) =>
            record.offlineType === 'screening-image' &&
            record.screeningId === screeningId &&
            record.imageData,
        );
        for (const record of pending) {
          if (!active) return;
          const blob = await dataUrlToBlob(record.imageData);
          const media = await screeningApi.uploadImage(screeningId, blob, record.bodySite);
          await deletePrivateRecord(record.id);
          setPhotos((current) => [
            ...current,
            { ...record, media, pending: false, imageData: record.imageData },
          ]);
        }
      } catch {
        if (active) setError(t('oralScreening.offlineImageUploadError'));
      }
    }
    if (navigator.onLine) void flushOfflinePhotos();
    const onOnline = () => void flushOfflinePhotos();
    window.addEventListener('online', onOnline);
    return () => {
      active = false;
      window.removeEventListener('online', onOnline);
    };
  }, [screeningId, t, user?.id]);

  async function startCamera() {
    setError('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(t('oralScreening.cameraUnavailable'));
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' } },
      });
      streamRef.current = stream;
      setCameraOn(true);
    } catch {
      setError(t('oralScreening.cameraDenied'));
    }
  }

  async function requestCamera() {
    setError('');
    if (!navigator.onLine) {
      setError(t('oralScreening.imagingConsentCheckOffline'));
      return;
    }
    try {
      const consentGranted = await screeningApi.getImagingConsent(screeningId);
      if (!consentGranted) {
        setError(t('oralScreening.imagingConsentRequired'));
        return;
      }
      setCameraConsentOpen(true);
    } catch {
      setError(t('oralScreening.imagingConsentCheckError'));
    }
  }

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraOn(false);
  }

  async function capture() {
    const video = videoRef.current;
    if (!video?.videoWidth || !video?.videoHeight) {
      setError(t('oralScreening.cameraNotReady'));
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
      setError(t('oralScreening.qualityUnavailable'));
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const quality = assessImageQuality(context.getImageData(0, 0, canvas.width, canvas.height));
    if (!quality.passed) {
      setQualityMessage(t(`oralScreening.quality.${quality.issue}`));
      return;
    }
    setQualityMessage(t('oralScreening.quality.pass'));
    setBusy(true);
    setError('');
    try {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
      if (!blob) throw new Error(t('oralScreening.captureError'));
      const imageData = await blobToDataUrl(blob);
      const bodySite = sites[siteIndex];
      if (navigator.onLine) {
        const media = await screeningApi.uploadImage(screeningId, blob, bodySite);
        setPhotos((current) => [
          ...current,
          { id: media.id, bodySite, imageData, media, pending: false },
        ]);
      } else {
        if (!user?.id) throw new Error(t('oralScreening.offlineSignInRequired'));
        const id = `screening-image:${screeningId}:${crypto.randomUUID()}`;
        const record = {
          id,
          offlineType: 'screening-image',
          screeningId,
          bodySite,
          contentType: blob.type,
          imageData,
        };
        await savePrivateRecords(user.id, [record]);
        setPhotos((current) => [...current, { ...record, pending: true }]);
      }
      setSiteIndex((current) => Math.min(current + 1, sites.length - 1));
    } catch (captureError) {
      setError(
        captureError.response?.data?.error?.code === 'IMAGING_CONSENT_REQUIRED'
          ? t('oralScreening.imagingConsentRequired')
          : t('oralScreening.captureError'),
      );
    } finally {
      setBusy(false);
    }
  }

  async function assess(mediaId) {
    setBusy(true);
    setError('');
    try {
      const output = await screeningApi.assessImage(screeningId, mediaId);
      setPhotos((current) =>
        current.map((photo) => (photo.media?.id === mediaId ? { ...photo, output } : photo)),
      );
    } catch {
      setError(t('oralScreening.assessmentError'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={cardClass}>
      <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 font-bold text-amber-950">
        {t('app.simulation')}
      </p>
      <h2 className="mt-4 text-xl font-bold">{t('oralScreening.captureTitle')}</h2>
      <p className="mt-2 text-muted">{t('oralScreening.captureDisclaimer')}</p>
      <div className="mt-4 rounded-xl border border-brand/30 bg-brand-soft p-4">
        <p className="font-bold">{t(`oralScreening.sites.${sites[siteIndex]}`)}</p>
        <p className="mt-1 text-sm">{t(`oralScreening.lighting.${sites[siteIndex]}`)}</p>
        <p className="mt-2 text-sm text-muted">{t('oralScreening.framingTip')}</p>
        <button
          className="mt-3 min-h-touch rounded-xl border border-border px-4 py-2 font-semibold"
          onClick={() => {
            if (!('speechSynthesis' in window)) {
              setError(t('oralScreening.voiceGuidanceUnavailable'));
              return;
            }
            window.speechSynthesis.cancel();
            const instruction = new SpeechSynthesisUtterance(
              `${t(`oralScreening.sites.${sites[siteIndex]}`)}. ${t(`oralScreening.lighting.${sites[siteIndex]}`)}`,
            );
            instruction.lang = i18n.language === 'te' ? 'te-IN' : 'en-IN';
            window.speechSynthesis.speak(instruction);
          }}
          type="button"
        >
          {t('oralScreening.speakCaptureInstructions')}
        </button>
      </div>
      {cameraOn ? (
        <div className="mt-4 grid gap-3">
          <div className="relative overflow-hidden rounded-xl bg-black">
            <video
              aria-label={t(`oralScreening.sites.${sites[siteIndex]}`)}
              className="aspect-video w-full object-cover"
              playsInline
              ref={videoRef}
            />
            <div className="pointer-events-none absolute inset-8 rounded-[45%] border-2 border-dashed border-white/80" />
            <div className="pointer-events-none absolute bottom-2 right-2 rounded bg-black/70 px-2 py-1 text-xs text-white">
              {t('app.simulation')} · {user?.id || t('oralScreening.viewer')}
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <button className={buttonClass} disabled={busy} onClick={capture} type="button">
              {busy ? t('oralScreening.saving') : t('oralScreening.capture')}
            </button>
            <button
              className="min-h-touch rounded-xl border border-border px-4 py-3 font-semibold"
              onClick={stopCamera}
              type="button"
            >
              {t('oralScreening.stopCamera')}
            </button>
          </div>
        </div>
      ) : (
        <>
          <button
            className={`${buttonClass} mt-4`}
            onClick={() => void requestCamera()}
            type="button"
          >
            {t('oralScreening.startCamera')}
          </button>
          {cameraConsentOpen && (
            <div
              aria-labelledby="camera-consent-title"
              aria-modal="true"
              className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4"
              role="alertdialog"
            >
              <section className="w-full max-w-lg rounded-2xl bg-surface p-6 text-ink shadow-xl">
                <h3 className="text-lg font-bold" id="camera-consent-title">
                  {t('oralScreening.cameraConsentTitle')}
                </h3>
                <p className="mt-3">{t('oralScreening.cameraConsentDescription')}</p>
                <p className="mt-2 text-sm text-muted">
                  {t('oralScreening.cameraDiagnosisNotice')}
                </p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <button
                    className={buttonClass}
                    onClick={() => {
                      setCameraConsentOpen(false);
                      void startCamera();
                    }}
                    type="button"
                  >
                    {t('oralScreening.cameraConsentAgree')}
                  </button>
                  <button
                    className="min-h-touch rounded-xl border border-border px-4 py-3 font-semibold"
                    onClick={() => setCameraConsentOpen(false)}
                    type="button"
                  >
                    {t('oralScreening.cameraConsentCancel')}
                  </button>
                </div>
              </section>
            </div>
          )}
        </>
      )}
      {qualityMessage && (
        <p className="mt-3" role="status">
          {qualityMessage}
        </p>
      )}
      {error && (
        <p className="mt-3 rounded-xl bg-red-50 p-3 text-red-800" role="alert">
          {error}
        </p>
      )}
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {photos.map((photo, index) => (
          <li
            className="rounded-xl border border-border p-3"
            key={photo.id || `${photo.bodySite}-${index}`}
          >
            <div className="relative overflow-hidden rounded-lg">
              <img
                alt={t(`oralScreening.sites.${photo.bodySite}`)}
                className="aspect-video w-full object-cover"
                src={photo.imageData}
              />
              <span className="pointer-events-none absolute bottom-2 right-2 rounded bg-black/70 px-2 py-1 text-xs text-white">
                {t('app.simulation')} · {user?.id || t('oralScreening.viewer')}
              </span>
            </div>
            <p className="mt-2 font-semibold">{t(`oralScreening.sites.${photo.bodySite}`)}</p>
            <p className="text-sm text-muted">
              {photo.pending ? t('oralScreening.waitingUpload') : t('oralScreening.uploaded')}
            </p>
            <button
              className="mt-2 min-h-touch rounded-xl border border-border px-3 py-2 font-semibold"
              onClick={() => {
                setSiteIndex(sites.indexOf(photo.bodySite));
                if (!cameraOn) void requestCamera();
              }}
              type="button"
            >
              {t('oralScreening.recapture')}
            </button>
            {photo.media?.id && (
              <button
                className="mt-2 min-h-touch rounded-xl border border-border px-3 py-2 font-semibold"
                disabled={busy}
                onClick={() => assess(photo.media.id)}
                type="button"
              >
                {t('oralScreening.assessIllustrative')}
              </button>
            )}
            {photo.output && (
              <p className="mt-2 rounded-lg bg-amber-50 p-2 text-sm">
                {t(`screening.aiStates.${photo.output.state}`)} · {photo.output.modelName}{' '}
                {photo.output.modelVersion}
                <span className="block">{photo.output.limitations}</span>
                <span className="block font-bold">{t('screening.advisoryDisclaimer')}</span>
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

ScreeningCapturePanel.propTypes = {
  screeningId: PropTypes.string.isRequired,
};
