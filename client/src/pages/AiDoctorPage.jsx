import { useCallback, useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AiDoctorAvatar } from '../components/AiDoctorAvatar.jsx';
import { aiApi } from '../services/aiApi.js';
import { createAvatarProvider } from '../services/avatarProviders.js';
import { useConnectivity } from '../hooks/useConnectivity.js';
import { useAuth } from '../hooks/useAuth.js';
import { patientApi } from '../services/patientApi.js';
import { cacheAvatarClip, saveOfflineChatNote } from '../services/offlineDatabase.js';
import {
  checkLocalAiCapability,
  getOfflineAiReply,
  loadLocalAiModel,
} from '../services/offlineAi.js';

const cardClass = 'rounded-2xl border border-border bg-surface p-5';
const buttonClass =
  'min-h-touch rounded-xl bg-brand px-4 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60';

export function AiDoctorPage() {
  const { t, i18n } = useTranslation();
  const { isOnline } = useConnectivity();
  const { user } = useAuth();
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [session, setSession] = useState(null);
  const [aiLanguage, setAiLanguage] = useState(i18n.language);
  const [enabledLanguages, setEnabledLanguages] = useState(['en', 'te']);
  const [messages, setMessages] = useState([]);
  const [message, setMessage] = useState('');
  const [state, setState] = useState('IDLE');
  const [error, setError] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [voicePaused, setVoicePaused] = useState(false);
  const [gender, setGender] = useState('male');
  const [visemeStream, setVisemeStream] = useState([]);
  const [mediaRequest, setMediaRequest] = useState('');
  const [mediaAgreed, setMediaAgreed] = useState(false);
  const [cameraStream, setCameraStream] = useState(null);
  const [isRecording, setIsRecording] = useState(false);
  const [summary, setSummary] = useState(null);
  const [appointments, setAppointments] = useState([]);
  const [appointmentId, setAppointmentId] = useState('');
  const [attached, setAttached] = useState(false);
  const [externalAvatarEnabled, setExternalAvatarEnabled] = useState(false);
  const [cloudTtsEnabled, setCloudTtsEnabled] = useState(false);
  const [cloudSttEnabled, setCloudSttEnabled] = useState(false);
  const [aiStatus, setAiStatus] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyDetails, setHistoryDetails] = useState({});
  const [historyError, setHistoryError] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [nearbyHospitals, setNearbyHospitals] = useState([]);
  const [hospitalDepartment, setHospitalDepartment] = useState('');
  const [hospitalLocationQuery, setHospitalLocationQuery] = useState('');
  const [hospitalSearchState, setHospitalSearchState] = useState('idle');
  const [hospitalLocationUnavailable, setHospitalLocationUnavailable] = useState(false);
  const [modelState, setModelState] = useState('checking');
  const [modelProgress, setModelProgress] = useState('');
  const [localAiDevice, setLocalAiDevice] = useState('');
  const [offlineAvatarUrl, setOfflineAvatarUrl] = useState('');
  const [avatarCacheState, setAvatarCacheState] = useState('');
  const inputRef = useRef(null);
  const videoRef = useRef(null);
  const recognitionRef = useRef(null);
  const recorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const audioRef = useRef(null);
  const audioContextRef = useRef(null);
  const animationRef = useRef(0);
  const ignoreRecordingRef = useRef(false);
  const sendingRef = useRef(false);
  const speechGenerationRef = useRef(0);

  const loadHistory = useCallback(async () => {
    if (!isOnline) return;
    setHistoryLoading(true);
    setHistoryError(false);
    try {
      setHistory(await aiApi.history());
    } catch {
      setHistoryError(true);
    } finally {
      setHistoryLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    checkLocalAiCapability()
      .then(({ supported, device }) => {
        setModelState(supported ? 'available' : 'unsupported');
        setLocalAiDevice(device);
      })
      .catch(() => setModelState('unsupported'));
  }, []);

  useEffect(() => {
    if (videoRef.current && cameraStream) videoRef.current.srcObject = cameraStream;
  }, [cameraStream]);

  useEffect(
    () => () => {
      cameraStream?.getTracks().forEach((track) => track.stop());
      window.speechSynthesis?.cancel();
      audioRef.current?.pause();
      if (audioRef.current?.src.startsWith('blob:')) URL.revokeObjectURL(audioRef.current.src);
      audioContextRef.current?.close?.();
      window.cancelAnimationFrame(animationRef.current);
      recognitionRef.current?.abort?.();
    },
    [cameraStream],
  );

  useEffect(() => {
    if (!summary || !isOnline) return;
    aiApi
      .appointments()
      .then(setAppointments)
      .catch(() => setError(t('aiDoctor.appointmentLoadError')));
  }, [summary, t, isOnline]);

  useEffect(() => {
    if (!isOnline) return;
    aiApi
      .languages()
      .then((languages) => {
        setEnabledLanguages(languages);
        setAiLanguage((selected) =>
          languages.includes(selected) ? selected : languages[0] || 'en',
        );
      })
      .catch(() => setError(t('aiDoctor.languageLoadError')));
  }, [t, isOnline]);

  useEffect(() => {
    if (!isOnline) return;
    aiApi
      .status()
      .then(setAiStatus)
      .catch(() => setAiStatus({ statusUnavailable: true }));
    loadHistory();
  }, [isOnline, loadHistory]);

  async function loadHistorySession(id) {
    try {
      const sessionDetails = await aiApi.historySession(id);
      setHistoryDetails((current) => ({ ...current, [id]: sessionDetails }));
    } catch {
      setHistoryError(true);
    }
  }

  function speak(text) {
    const generation = ++speechGenerationRef.current;
    if (isMuted) {
      setState('IDLE');
      setVisemeStream([]);
      return;
    }
    if (session && cloudTtsEnabled && isOnline) {
      aiApi
        .synthesize(session.id, text)
        .then(async (blob) => {
          if (generation !== speechGenerationRef.current) return;
          window.speechSynthesis?.cancel();
          const audioUrl = URL.createObjectURL(blob);
          const audio = new Audio(audioUrl);
          audioRef.current = audio;
          const AudioContext = window.AudioContext || window.webkitAudioContext;
          if (AudioContext) {
            const context = new AudioContext();
            const analyser = context.createAnalyser();
            analyser.fftSize = 256;
            const source = context.createMediaElementSource(audio);
            source.connect(analyser);
            analyser.connect(context.destination);
            audioContextRef.current = context;
            const samples = new Uint8Array(analyser.frequencyBinCount);
            const animate = () => {
              analyser.getByteFrequencyData(samples);
              const amplitude =
                samples.reduce((total, sample) => total + sample, 0) / samples.length;
              if (amplitude > 7) {
                setVisemeStream([
                  { viseme: amplitude > 28 ? 'open' : 'wide', endsAt: Date.now() + 110 },
                ]);
              } else {
                setVisemeStream([]);
              }
              animationRef.current = window.requestAnimationFrame(animate);
            };
            animationRef.current = window.requestAnimationFrame(animate);
          }
          audio.onended = () => {
            if (audioRef.current !== audio) return;
            window.cancelAnimationFrame(animationRef.current);
            audioContextRef.current?.close?.();
            audioContextRef.current = null;
            URL.revokeObjectURL(audioUrl);
            setVisemeStream([]);
            setState('IDLE');
          };
          audio.onerror = () => {
            if (audioRef.current !== audio) return;
            window.cancelAnimationFrame(animationRef.current);
            audioContextRef.current?.close?.();
            audioContextRef.current = null;
            URL.revokeObjectURL(audioUrl);
            audioRef.current = null;
            setVisemeStream([]);
            speakWithBrowser(text, generation);
          };
          await audio.play();
          if (generation === speechGenerationRef.current) setState('SPEAKING');
        })
        .catch(() => {
          if (generation === speechGenerationRef.current) speakWithBrowser(text, generation);
        });
      return;
    }
    speakWithBrowser(text, generation);
  }

  function speakWithBrowser(text, generation) {
    if (!('speechSynthesis' in window)) {
      setState('IDLE');
      setError(t('aiDoctor.voiceUnavailable'));
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = aiLanguage.length === 2 ? `${aiLanguage}-IN` : aiLanguage;
    utterance.onboundary = (event) => {
      if (generation !== speechGenerationRef.current) return;
      if (event.name !== 'word') return;
      const current = text.slice(event.charIndex, event.charIndex + 8);
      setVisemeStream((items) => [
        ...items.filter((item) => item.endsAt > Date.now()),
        { viseme: /[aeiou]/i.test(current) ? 'open' : 'wide', endsAt: Date.now() + 180 },
      ]);
    };
    utterance.onend = () => {
      if (generation !== speechGenerationRef.current) return;
      setState('IDLE');
      setVisemeStream([]);
      setVoicePaused(false);
    };
    utterance.onerror = () => {
      if (generation !== speechGenerationRef.current) return;
      setState('ERROR');
      setError(t('aiDoctor.voiceUnavailable'));
    };
    window.speechSynthesis.speak(utterance);
    setState('SPEAKING');
  }

  async function startConversation() {
    if (isOnline && aiStatus?.aiConfigured !== true) return;
    setError('');
    setSummary(null);
    setAttached(false);
    setAppointmentId('');
    setFeedbackSent(false);
    setNearbyHospitals([]);
    setHospitalSearchState('idle');
    if (!isOnline) {
      const localSession = { id: crypto.randomUUID(), isOffline: true };
      setSession(localSession);
      setMessages([
        {
          role: 'assistant',
          content: t('offlineAi.welcome'),
          sourceTag: 'preloaded',
        },
      ]);
      setState('IDLE');
      setConsentAccepted(false);
      return;
    }
    try {
      const result = await aiApi.start(aiLanguage);
      setSession(result.session);
      setMessages(
        result.session.messages.map((item) =>
          item.role === 'assistant' ? { ...item, sourceTag: 'online_ai' } : item,
        ),
      );
      setExternalAvatarEnabled(result.settings.avatarProviderEnabled);
      setCloudTtsEnabled(result.settings.cloudTtsEnabled);
      setCloudSttEnabled(result.settings.cloudSttEnabled);
      setAiStatus((current) => ({
        ...current,
        aiConfigured: result.settings.aiConfigured,
        statusUnavailable: false,
      }));
      setConsentAccepted(false);
      setState('IDLE');
    } catch (requestError) {
      if (requestError.code === 'ERR_NETWORK') {
        setSession({ id: crypto.randomUUID(), isOffline: true });
        setMessages([
          {
            role: 'assistant',
            content: t('offlineAi.welcome'),
            sourceTag: 'preloaded',
          },
        ]);
        setState('IDLE');
        return;
      }
      setError(requestError.message || t('aiDoctor.startError'));
      setState('ERROR');
    }
  }

  async function submitMessage(text = message) {
    const clean = text.trim();
    if (!session || !clean || sendingRef.current) return;
    sendingRef.current = true;
    setIsSending(true);
    setError('');
    setMessage('');
    stopSpeech();
    setVisemeStream([]);
    const userTurn = { role: 'user', content: clean };
    const assistantTurn = { role: 'assistant', content: '' };
    setMessages((items) => [...items, userTurn, assistantTurn]);
    setState('THINKING');
    try {
      if (session.isOffline || !isOnline) {
        const reply = await getOfflineAiReply(clean, aiLanguage);
        const assistantMessage = {
          role: 'assistant',
          content:
            reply.source === 'preloaded' && reply.text.startsWith('offlineAi.')
              ? t(reply.text)
              : reply.text,
          sourceTag: reply.source,
        };
        const nextMessages = [...messages, userTurn, assistantMessage];
        setMessages(nextMessages);
        await saveOfflineChatNote(user?.id || 'guest', {
          sessionId: session.id,
          language: aiLanguage,
          messages: nextMessages,
          updatedAt: new Date().toISOString(),
        });
        speak(assistantMessage.content);
        return;
      }
      const reply = await aiApi.chat(session.id, clean, (partial) => {
        setState('THINKING');
        setMessages((items) => {
          const next = [...items];
          next[next.length - 1] = {
            ...assistantTurn,
            content: partial,
            sourceTag: 'online_ai',
          };
          return next;
        });
      });
      setMessages((items) => {
        const next = [...items];
        next[next.length - 1] = {
          ...assistantTurn,
          content: reply,
          sourceTag: 'online_ai',
        };
        return next;
      });
      speak(reply);
    } catch (requestError) {
      if (requestError.code === 'ERR_NETWORK') {
        const reply = await getOfflineAiReply(clean, aiLanguage);
        const assistantMessage = {
          role: 'assistant',
          content:
            reply.source === 'preloaded' && reply.text.startsWith('offlineAi.')
              ? t(reply.text)
              : reply.text,
          sourceTag: reply.source,
        };
        const nextMessages = [...messages, userTurn, assistantMessage];
        setMessages(nextMessages);
        setSession((current) => ({ ...current, isOffline: true }));
        await saveOfflineChatNote(user?.id || 'guest', {
          sessionId: session.id,
          language: aiLanguage,
          messages: nextMessages,
          updatedAt: new Date().toISOString(),
        });
        speak(assistantMessage.content);
      } else {
        setError(requestError.message || t('aiDoctor.sendError'));
        setMessages((items) => items.filter((item) => item !== assistantTurn));
        setState('ERROR');
      }
    } finally {
      sendingRef.current = false;
      setIsSending(false);
      inputRef.current?.focus();
    }
  }

  async function submitVoice(audio) {
    if (!session || sendingRef.current) return;
    sendingRef.current = true;
    setIsSending(true);
    setError('');
    setMessage('');
    stopSpeech();
    const pendingUserTurn = { role: 'user', content: t('aiDoctor.transcribing') };
    const pendingAssistantTurn = { role: 'assistant', content: '' };
    setMessages((items) => [...items, pendingUserTurn, pendingAssistantTurn]);
    setState('THINKING');
    try {
      const result = await aiApi.voice(session.id, audio);
      setMessages((items) => [
        ...items.slice(0, -2),
        { role: 'user', content: result.transcript },
        { role: 'assistant', content: result.reply, sourceTag: 'online_ai' },
      ]);
      speak(result.reply);
    } catch (requestError) {
      setMessages((items) => items.slice(0, -2));
      setError(
        requestError.response?.data?.error?.message ||
          requestError.message ||
          t('aiDoctor.sendError'),
      );
      setState('ERROR');
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  }

  async function requestMedia() {
    if (!mediaAgreed || !mediaRequest) return;
    setError('');
    try {
      if (mediaRequest === 'camera') {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        setCameraStream(stream);
      } else {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
          if (!cloudSttEnabled || !isOnline) {
            throw new Error(
              isOnline ? t('aiDoctor.speechRecognitionUnavailable') : t('offlineAi.voiceTextOnly'),
            );
          }
          await startCloudRecording();
          return;
        }
        const temporaryStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        temporaryStream.getTracks().forEach((track) => track.stop());
        window.speechSynthesis?.cancel();
        setState('LISTENING');
        const recognition = new SpeechRecognition();
        recognition.lang = aiLanguage.length === 2 ? `${aiLanguage}-IN` : aiLanguage;
        recognition.interimResults = true;
        recognition.continuous = false;
        recognition.onresult = (event) => {
          const transcript = Array.from(event.results)
            .map((result) => result[0].transcript)
            .join(' ');
          setMessage(transcript);
          if (event.results[event.results.length - 1].isFinal) {
            recognition.stop();
            submitMessage(transcript);
          }
        };
        recognition.onerror = () => {
          recognitionRef.current = null;
          if (!cloudSttEnabled) {
            setState('ERROR');
            setError(t('aiDoctor.voiceUnavailable'));
            return;
          }
          startCloudRecording().catch((requestError) => {
            setState('ERROR');
            setError(requestError.message || t('aiDoctor.voiceUnavailable'));
          });
        };
        recognition.onend = () => {
          setState((current) => (current === 'LISTENING' ? 'IDLE' : current));
        };
        recognitionRef.current = recognition;
        recognition.start();
      }
    } catch (requestError) {
      setState('ERROR');
      setError(requestError.message || t('aiDoctor.mediaDenied'));
    } finally {
      setMediaRequest('');
      setMediaAgreed(false);
    }
  }

  async function startCloudRecording() {
    if (!isOnline) throw new Error(t('offlineAi.voiceTextOnly'));
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (!window.MediaRecorder) {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error(t('aiDoctor.speechRecognitionUnavailable'));
    }
    const recorder = new MediaRecorder(stream);
    audioChunksRef.current = [];
    ignoreRecordingRef.current = false;
    recorder.ondataavailable = (event) => {
      if (event.data.size) audioChunksRef.current.push(event.data);
    };
    recorder.onstop = async () => {
      setIsRecording(false);
      stream.getTracks().forEach((track) => track.stop());
      if (ignoreRecordingRef.current) {
        ignoreRecordingRef.current = false;
        return;
      }
      const audio = new Blob(audioChunksRef.current, {
        type: recorder.mimeType.split(';')[0] || 'audio/webm',
      });
      await submitVoice(audio);
    };
    window.speechSynthesis?.cancel();
    setState('LISTENING');
    recorderRef.current = recorder;
    recorder.start();
    setIsRecording(true);
  }

  function stopSpeech() {
    speechGenerationRef.current += 1;
    window.speechSynthesis?.cancel();
    audioRef.current?.pause();
    if (audioRef.current?.src.startsWith('blob:')) URL.revokeObjectURL(audioRef.current.src);
    audioRef.current = null;
    audioContextRef.current?.close?.();
    audioContextRef.current = null;
    window.cancelAnimationFrame(animationRef.current);
    recognitionRef.current?.stop?.();
    if (recorderRef.current?.state === 'recording') {
      ignoreRecordingRef.current = true;
      recorderRef.current.stop();
    }
    setVisemeStream([]);
    setVoicePaused(false);
    setState('IDLE');
  }

  async function endConversation() {
    if (!session) return;
    stopSpeech();
    setError('');
    if (session.isOffline) {
      const userMessages = messages
        .filter((item) => item.role === 'user')
        .map((item) => item.content);
      const assistantMessages = messages
        .filter((item) => item.role === 'assistant')
        .map((item) => item.content);
      setSummary({
        sessionId: session.id,
        isOffline: true,
        patientReportedText: userMessages,
        symptoms: [],
        followUp: [],
        informationShared: assistantMessages,
        suggestedNextSteps: [t('offlineAi.responses.nextSteps')],
        suggestedDepartment: t('offlineAi.responses.clinician'),
        dateTime: new Date().toISOString(),
      });
      setSession(null);
      setFeedbackSent(false);
      return;
    }
    try {
      await aiApi.end(session.id);
      setSession(null);
      setSummary(await aiApi.summary(session.id));
      setFeedbackSent(false);
      loadHistory();
    } catch (requestError) {
      setError(requestError.message || t('aiDoctor.summaryError'));
    }
  }

  async function downloadSummary() {
    if (summary?.isOffline) return;
    try {
      await aiApi.download(summary.sessionId || session?.id);
    } catch (requestError) {
      setError(requestError.message || t('aiDoctor.downloadError'));
    }
  }

  async function attachSummary() {
    if (summary?.isOffline) return;
    try {
      await aiApi.attach(summary.sessionId, appointmentId);
      setAttached(true);
    } catch (requestError) {
      setError(requestError.message || t('aiDoctor.attachError'));
    }
  }

  async function submitFeedback(rating) {
    try {
      await aiApi.feedback(summary.sessionId, rating);
      setFeedbackSent(true);
    } catch (requestError) {
      setError(
        requestError.response?.data?.error?.message ||
          requestError.message ||
          t('aiDoctor.feedbackError'),
      );
    }
  }

  async function findNearbyHospitals() {
    setHospitalSearchState('loading');
    setHospitalLocationUnavailable(false);
    setNearbyHospitals([]);
    try {
      let position = null;
      const locationQuery = hospitalLocationQuery.trim();
      if (!locationQuery && navigator.geolocation) {
        position = await new Promise((resolve) => {
          navigator.geolocation.getCurrentPosition(
            ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
            () => resolve(null),
            { maximumAge: 60000, timeout: 8000 },
          );
        });
      }
      setHospitalLocationUnavailable(!position && !locationQuery);
      if (!position && !locationQuery) {
        setNearbyHospitals([]);
        setHospitalSearchState('ready');
        return;
      }
      const filters = hospitalDepartment.trim() ? { department: hospitalDepartment.trim() } : {};
      const result = position
        ? await patientApi.getNearbyHospitals({ ...position, ...filters })
        : await patientApi.searchHospitals({ query: locationQuery, ...filters });
      setNearbyHospitals(result.hospitals.slice(0, 5));
      setHospitalSearchState('ready');
    } catch {
      setHospitalSearchState('error');
    }
  }

  const avatarProvider = createAvatarProvider({
    enabled: externalAvatarEnabled,
    streamUrl: import.meta.env.VITE_AI_AVATAR_STREAM_URL,
  });
  const avatarStreamUrl = avatarProvider.getSource();
  useEffect(() => {
    if (isOnline || !avatarStreamUrl || !('caches' in window)) {
      setOfflineAvatarUrl('');
      return undefined;
    }
    let active = true;
    let objectUrl = '';
    caches
      .match(avatarStreamUrl)
      .then(async (response) => {
        if (!response) return;
        objectUrl = URL.createObjectURL(await response.blob());
        if (active) setOfflineAvatarUrl(objectUrl);
      })
      .catch(() => setOfflineAvatarUrl(''));
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [isOnline, avatarStreamUrl]);

  return (
    <div className="grid gap-5">
      {!session && !summary && (
        <section className={cardClass}>
          <h2 className="text-xl font-bold">{t('aiDoctor.title')}</h2>
          <p className="mt-3 leading-7 text-muted">{t('aiDoctor.intro')}</p>
          <p className="mt-2 leading-7 text-muted">{t('aiDoctor.disclaimer')}</p>
          {aiStatus?.aiConfigured === false && (
            <div
              className="mt-3 rounded-xl border border-amber-400 bg-amber-50 p-3 text-amber-950"
              role="alert"
            >
              <p>{t('aiDoctor.aiNotConfigured')}</p>
              <a
                className="mt-2 inline-flex min-h-touch items-center font-bold underline"
                href="tel:112"
              >
                {t('aiDoctor.call112')}
              </a>
            </div>
          )}
          {aiStatus?.statusUnavailable && (
            <p
              className="mt-3 rounded-xl border border-amber-400 bg-amber-50 p-3 text-amber-950"
              role="alert"
            >
              {t('aiDoctor.statusUnavailable')}
              <a
                className="mt-2 inline-flex min-h-touch items-center font-bold underline"
                href="tel:112"
              >
                {t('aiDoctor.call112')}
              </a>
            </p>
          )}
          {isOnline && aiStatus === null && (
            <p className="mt-3 text-sm text-muted" role="status">
              {t('aiDoctor.statusChecking')}
            </p>
          )}
          <label className="mt-4 grid max-w-sm gap-2 font-semibold" htmlFor="ai-language">
            {t('aiDoctor.chooseLanguage')}
            <select
              className="min-h-touch rounded-xl border border-border bg-canvas px-3 text-ink"
              id="ai-language"
              onChange={(event) => setAiLanguage(event.target.value)}
              value={aiLanguage}
            >
              {enabledLanguages.map((languageCode) => (
                <option key={languageCode} value={languageCode}>
                  {languageCode === 'en'
                    ? t('aiDoctor.english')
                    : languageCode === 'te'
                      ? t('aiDoctor.telugu')
                      : languageCode}
                </option>
              ))}
            </select>
          </label>
          <label className="mt-4 flex min-h-touch items-center gap-3">
            <input
              checked={consentAccepted}
              className="h-5 w-5 accent-emerald-700"
              onChange={(event) => setConsentAccepted(event.target.checked)}
              type="checkbox"
            />
            <span>{t('aiDoctor.consent')}</span>
          </label>
          <button
            className={`${buttonClass} mt-4`}
            disabled={!consentAccepted || (isOnline && aiStatus?.aiConfigured !== true)}
            onClick={startConversation}
            type="button"
          >
            {t('aiDoctor.start')}
          </button>
          {error && (
            <p className="mt-2 text-sm text-red-700" role="alert">
              {error}
            </p>
          )}
          {isOnline && (
            <section className="mt-5 border-t border-border pt-4">
              <h3 className="font-bold">{t('aiDoctor.historyTitle')}</h3>
              {historyLoading && (
                <p className="mt-2 text-sm text-muted">{t('aiDoctor.historyLoading')}</p>
              )}
              {historyError && (
                <p className="mt-2 text-sm text-red-700" role="alert">
                  {t('aiDoctor.historyError')}
                  <button className="ml-2 underline" onClick={loadHistory} type="button">
                    {t('aiDoctor.retry')}
                  </button>
                </p>
              )}
              {!historyLoading && !historyError && history.length === 0 && (
                <p className="mt-2 text-sm text-muted">{t('aiDoctor.noHistory')}</p>
              )}
              <ul className="mt-3 grid gap-2">
                {history.map((item) => (
                  <li className="rounded-xl border border-border p-3" key={item.id}>
                    <details
                      onToggle={(event) => {
                        if (event.currentTarget.open && !historyDetails[item.id])
                          loadHistorySession(item.id);
                      }}
                    >
                      <summary className="cursor-pointer font-semibold">
                        {new Date(item.createdAt).toLocaleString()} ·{' '}
                        {t('aiDoctor.historyMessages', { count: item.messageCount })}
                      </summary>
                      {historyDetails[item.id] ? (
                        <ol className="mt-3 grid gap-2">
                          {historyDetails[item.id].messages.map((entry, index) => (
                            <li
                              className="rounded-lg bg-brand-soft p-3"
                              key={`${item.id}-${index}`}
                            >
                              <strong className="mr-2">
                                {entry.role === 'assistant'
                                  ? t('aiDoctor.aiSpeaker')
                                  : t('aiDoctor.you')}
                              </strong>
                              {entry.content}
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="mt-2 text-sm text-muted">{t('aiDoctor.historyLoading')}</p>
                      )}
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="mt-4 rounded-xl border border-border p-4">
            <p className="font-semibold">{t('offlineAi.title')}</p>
            <p className="mt-1 text-sm text-muted">{t('offlineAi.notice')}</p>
            {modelState === 'unsupported' ? (
              <p className="mt-2 text-sm" role="status">
                {t('offlineAi.unsupported')}
              </p>
            ) : modelState === 'ready' ? (
              <p className="mt-2 text-sm text-emerald-800" role="status">
                {t('offlineAi.ready')}
              </p>
            ) : (
              <button
                className="mt-2 min-h-touch rounded-xl border border-border px-4 font-semibold"
                disabled={!isOnline || modelState === 'checking' || modelState === 'loading'}
                onClick={async () => {
                  setModelState('loading');
                  setModelProgress(t('offlineAi.downloading'));
                  try {
                    await loadLocalAiModel((progress) => {
                      if (typeof progress?.progress === 'number') {
                        setModelProgress(
                          `${t('offlineAi.downloading')} ${Math.round(progress.progress)}%`,
                        );
                      }
                    });
                    setModelState('ready');
                    setModelProgress('');
                  } catch (modelError) {
                    setModelState(
                      modelError.message === 'offlineAi.unsupported' ? 'unsupported' : 'error',
                    );
                    setModelProgress(t('offlineAi.modelError'));
                  }
                }}
                type="button"
              >
                {modelState === 'loading' ? modelProgress : t('offlineAi.downloadModel')}
              </button>
            )}
            {localAiDevice && modelState === 'available' && (
              <p className="mt-1 text-xs text-muted">
                {t('offlineAi.device', { device: localAiDevice })}
              </p>
            )}
            {!isOnline && modelState === 'available' && (
              <p className="mt-1 text-sm text-muted">{t('offlineAi.connectToDownload')}</p>
            )}
            {modelProgress && modelState === 'error' && (
              <p className="mt-2 text-sm text-red-700" role="alert">
                {modelProgress}
              </p>
            )}
          </div>
        </section>
      )}

      {session && (
        <>
          <div className="grid gap-5 lg:grid-cols-[minmax(18rem,0.8fr)_minmax(0,1.2fr)]">
            <div className="grid content-start gap-3">
              <AiDoctorAvatar
                gender={gender}
                mode={isOnline ? avatarProvider.getMode() : offlineAvatarUrl ? 'live' : 'cached'}
                state={state}
                streamUrl={isOnline ? avatarStreamUrl : offlineAvatarUrl}
                visemeStream={visemeStream}
              />
              {isOnline && avatarProvider.getMode() === 'live' && avatarStreamUrl && (
                <div>
                  <button
                    className="min-h-touch rounded-xl border border-border px-4 font-semibold"
                    disabled={avatarCacheState === 'saving'}
                    onClick={async () => {
                      setAvatarCacheState('saving');
                      try {
                        await cacheAvatarClip(avatarStreamUrl);
                        setAvatarCacheState('saved');
                      } catch {
                        setAvatarCacheState('error');
                      }
                    }}
                    type="button"
                  >
                    {t('offlineAi.cacheAvatar')}
                  </button>
                  {avatarCacheState && (
                    <p
                      className="mt-2 text-sm"
                      role={avatarCacheState === 'error' ? 'alert' : 'status'}
                    >
                      {t(`offlineAi.avatarCache.${avatarCacheState}`)}
                    </p>
                  )}
                </div>
              )}
              <label className="grid gap-2 text-sm font-semibold">
                {t('aiDoctor.avatarGender')}
                <select
                  className="min-h-touch rounded-xl border border-border bg-canvas px-3 text-ink"
                  onChange={(event) => setGender(event.target.value)}
                  value={gender}
                >
                  <option value="female">{t('aiDoctor.female')}</option>
                  <option value="male">{t('aiDoctor.male')}</option>
                </select>
              </label>
              <p className="rounded-xl bg-brand-soft p-3 text-sm">{t('aiDoctor.cameraNotice')}</p>
              {cameraStream && (
                <div>
                  <video
                    aria-label={t('aiDoctor.localCameraPreview')}
                    autoPlay
                    className="w-full rounded-xl"
                    muted
                    playsInline
                    ref={videoRef}
                  />
                  <button
                    className="mt-2 min-h-touch rounded-xl border border-border px-4"
                    onClick={() => {
                      cameraStream.getTracks().forEach((track) => track.stop());
                      setCameraStream(null);
                    }}
                    type="button"
                  >
                    {t('aiDoctor.stopCamera')}
                  </button>
                </div>
              )}
            </div>
            <section
              aria-label={t('aiDoctor.conversation')}
              className={`${cardClass} grid min-h-[30rem] grid-rows-[1fr_auto]`}
            >
              {aiStatus?.aiConfigured === false && !session.isOffline && (
                <p
                  className="mb-3 rounded-xl border border-amber-400 bg-amber-50 p-3 text-amber-950"
                  role="alert"
                >
                  {t('aiDoctor.aiNotConfigured')}
                </p>
              )}
              <ol aria-live="polite" className="grid content-start gap-3 overflow-y-auto">
                {messages.map((item, index) => (
                  <li
                    className={`max-w-[95%] rounded-2xl p-4 leading-7 ${item.role === 'user' ? 'ml-auto bg-brand text-white' : 'bg-brand-soft text-ink'}`}
                    key={`${index}-${item.role}`}
                  >
                    <span className="block text-xs font-bold">
                      {item.role === 'assistant' ? t('aiDoctor.aiSpeaker') : t('aiDoctor.you')}
                    </span>
                    {item.role === 'assistant' && item.sourceTag && (
                      <span className="mb-1 block text-xs font-medium text-muted">
                        {t(`offlineAi.sources.${item.sourceTag}`)}
                      </span>
                    )}
                    {item.content || t('aiDoctor.thinking')}
                    {item.role === 'assistant' && item.content?.includes('112') && (
                      <a
                        className="mt-3 inline-flex min-h-touch items-center rounded-xl bg-red-700 px-5 font-bold text-white"
                        href="tel:112"
                      >
                        {t('aiDoctor.call112')}
                      </a>
                    )}
                  </li>
                ))}
              </ol>
              <form
                className="mt-4 grid gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  submitMessage();
                }}
              >
                {error && (
                  <p className="text-sm text-red-700" role="alert">
                    {error}
                  </p>
                )}
                <label className="sr-only" htmlFor="ai-message">
                  {t('aiDoctor.messageLabel')}
                </label>
                <textarea
                  className="min-h-24 w-full rounded-xl border border-border bg-canvas p-3 text-ink"
                  disabled={isSending}
                  id="ai-message"
                  maxLength={2000}
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder={t('aiDoctor.messagePlaceholder')}
                  ref={inputRef}
                  value={message}
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    className={buttonClass}
                    disabled={isSending || !message.trim()}
                    type="submit"
                  >
                    {t('aiDoctor.send')}
                  </button>
                  <button
                    className="min-h-touch rounded-xl border border-border px-4 font-semibold"
                    onClick={() => {
                      stopSpeech();
                      setMediaRequest('microphone');
                      setMediaAgreed(false);
                    }}
                    type="button"
                  >
                    {t('aiDoctor.microphone')}
                  </button>
                  <button
                    className="min-h-touch rounded-xl border border-border px-4 font-semibold"
                    onClick={() => {
                      setMediaRequest('camera');
                      setMediaAgreed(false);
                    }}
                    type="button"
                  >
                    {t('aiDoctor.camera')}
                  </button>
                  {isRecording && (
                    <button
                      className="min-h-touch rounded-xl bg-red-700 px-4 font-semibold text-white"
                      onClick={() => recorderRef.current?.stop()}
                      type="button"
                    >
                      {t('aiDoctor.stopRecording')}
                    </button>
                  )}
                  <button
                    aria-pressed={isMuted}
                    className="min-h-touch rounded-xl border border-border px-4 font-semibold"
                    onClick={() => {
                      stopSpeech();
                      setIsMuted((muted) => !muted);
                    }}
                    type="button"
                  >
                    {isMuted ? t('aiDoctor.unmute') : t('aiDoctor.mute')}
                  </button>
                  <button
                    className="min-h-touch rounded-xl border border-border px-4 font-semibold"
                    disabled={state !== 'SPEAKING'}
                    onClick={() => {
                      window.speechSynthesis?.pause();
                      audioRef.current?.pause();
                      setVoicePaused(true);
                    }}
                    type="button"
                  >
                    {t('aiDoctor.pause')}
                  </button>
                  <button
                    className="min-h-touch rounded-xl border border-border px-4 font-semibold"
                    disabled={!voicePaused}
                    onClick={() => {
                      window.speechSynthesis?.resume();
                      audioRef.current?.play().catch(() => {});
                      setVoicePaused(false);
                    }}
                    type="button"
                  >
                    {t('aiDoctor.resume')}
                  </button>
                  <button
                    className="min-h-touch rounded-xl border border-border px-4 font-semibold"
                    onClick={stopSpeech}
                    type="button"
                  >
                    {t('aiDoctor.stop')}
                  </button>
                  <button
                    className="min-h-touch rounded-xl border border-border px-4 font-semibold"
                    disabled={isSending}
                    onClick={endConversation}
                    type="button"
                  >
                    {t('aiDoctor.end')}
                  </button>
                </div>
              </form>
              <form
                className="mt-4 border-t border-border pt-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  findNearbyHospitals();
                }}
              >
                <h3 className="font-bold">{t('aiDoctor.hospitalFinderTitle')}</h3>
                <label className="mt-2 grid gap-2 text-sm font-semibold">
                  {t('aiDoctor.hospitalLocationQuery')}
                  <input
                    className="min-h-touch rounded-xl border border-border bg-canvas px-3 text-ink"
                    maxLength={120}
                    minLength={2}
                    onChange={(event) => setHospitalLocationQuery(event.target.value)}
                    value={hospitalLocationQuery}
                  />
                </label>
                <label className="mt-2 grid gap-2 text-sm font-semibold">
                  {t('aiDoctor.departmentFilter')}
                  <input
                    className="min-h-touch rounded-xl border border-border bg-canvas px-3 text-ink"
                    maxLength={100}
                    onChange={(event) => setHospitalDepartment(event.target.value)}
                    value={hospitalDepartment}
                  />
                </label>
                <button
                  className={`${buttonClass} mt-3`}
                  disabled={hospitalSearchState === 'loading' || !isOnline}
                  type="submit"
                >
                  {hospitalSearchState === 'loading'
                    ? t('aiDoctor.searchingHospitals')
                    : t('aiDoctor.findHospitals')}
                </button>
                {hospitalLocationUnavailable && hospitalSearchState === 'ready' && (
                  <p className="mt-2 text-sm text-muted" role="status">
                    {t('aiDoctor.locationUnavailable')}{' '}
                    <Link className="font-semibold underline" to="/workspace/patient/hospitals">
                      {t('aiDoctor.manualHospitalSearch')}
                    </Link>
                  </p>
                )}
                {hospitalSearchState === 'error' && (
                  <p className="mt-2 text-sm text-red-700" role="alert">
                    {t('aiDoctor.hospitalSearchError')}
                  </p>
                )}
                {hospitalSearchState === 'ready' &&
                  nearbyHospitals.length === 0 &&
                  !hospitalLocationUnavailable && (
                    <p className="mt-2 text-sm text-muted">{t('aiDoctor.noHospitals')}</p>
                  )}
                <ul className="mt-3 grid gap-2">
                  {nearbyHospitals.map((hospital) => (
                    <li
                      className="rounded-xl border border-border p-3"
                      key={hospital.placeId || hospital.id}
                    >
                      <strong>{hospital.name}</strong>
                      {hospital.address && <p className="text-sm text-muted">{hospital.address}</p>}
                      {Number.isFinite(hospital.distanceMeters) && (
                        <p className="text-sm text-muted">
                          {t('aiDoctor.hospitalDistance', {
                            distance: (hospital.distanceMeters / 1000).toFixed(1),
                          })}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-3">
                        {hospital.phone && (
                          <a className="font-semibold text-brand" href={`tel:${hospital.phone}`}>
                            {t('aiDoctor.callHospital')}
                          </a>
                        )}
                        {hospital.hospitalId && (
                          <Link
                            className="font-semibold text-brand"
                            to={`/workspace/patient/appointments?hospital=${hospital.hospitalId}`}
                          >
                            {t('aiDoctor.bookAppointment')}
                          </Link>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </form>
            </section>
          </div>

          {mediaRequest && (
            <div
              aria-labelledby="media-consent-title"
              aria-modal="true"
              className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
              role="dialog"
            >
              <section className={`${cardClass} w-full max-w-lg`}>
                <h2 className="text-xl font-bold" id="media-consent-title">
                  {t('aiDoctor.mediaConsentTitle')}
                </h2>
                <p className="mt-3 leading-7">{t('aiDoctor.mediaConsentText')}</p>
                <p className="mt-2 leading-7">{t('aiDoctor.cameraNotice')}</p>
                <label className="mt-4 flex min-h-touch items-center gap-3">
                  <input
                    checked={mediaAgreed}
                    className="h-5 w-5"
                    onChange={(event) => setMediaAgreed(event.target.checked)}
                    type="checkbox"
                  />
                  <span>
                    {mediaRequest === 'camera'
                      ? t('aiDoctor.cameraConsent')
                      : t('aiDoctor.microphoneConsent')}
                  </span>
                </label>
                <div className="mt-4 flex gap-3">
                  <button
                    className={buttonClass}
                    disabled={!mediaAgreed}
                    onClick={requestMedia}
                    type="button"
                  >
                    {t('aiDoctor.allowMedia')}
                  </button>
                  <button
                    className="min-h-touch rounded-xl border border-border px-4"
                    onClick={() => setMediaRequest('')}
                    type="button"
                  >
                    {t('aiDoctor.cancel')}
                  </button>
                </div>
              </section>
            </div>
          )}
        </>
      )}

      {summary && (
        <section className={cardClass}>
          <h2 className="text-xl font-bold">{t('aiDoctor.summaryTitle')}</h2>
          <p className="mt-2 rounded-xl bg-amber-50 p-3 font-semibold text-amber-950">
            {t('aiDoctor.summaryDisclaimer')}
          </p>
          <dl className="mt-4 grid gap-4">
            <SummaryList label={t('aiDoctor.concerns')} items={summary.patientReportedText} />
            <SummaryList label={t('aiDoctor.symptoms')} items={summary.symptoms} />
            <SummaryList label={t('aiDoctor.followUp')} items={summary.followUp} />
            <SummaryList
              label={t('aiDoctor.informationShared')}
              items={summary.informationShared}
            />
            <SummaryList label={t('aiDoctor.nextSteps')} items={summary.suggestedNextSteps} />
            <div>
              <dt className="font-bold">{t('aiDoctor.suggestedDepartment')}</dt>
              <dd className="mt-1">{summary.suggestedDepartment}</dd>
            </div>
            <div>
              <dt className="font-bold">{t('aiDoctor.summaryDate')}</dt>
              <dd className="mt-1">{new Date(summary.dateTime).toLocaleString()}</dd>
            </div>
          </dl>
          {!summary.isOffline && (
            <div className="mt-4 border-t border-border pt-4">
              <p className="font-semibold">{t('aiDoctor.feedbackPrompt')}</p>
              {feedbackSent ? (
                <p className="mt-2 text-sm text-emerald-800" role="status">
                  {t('aiDoctor.feedbackThanks')}
                </p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    className="min-h-touch rounded-xl border border-border px-4 font-semibold"
                    onClick={() => submitFeedback('helpful')}
                    type="button"
                  >
                    {t('aiDoctor.feedbackHelpful')}
                  </button>
                  <button
                    className="min-h-touch rounded-xl border border-border px-4 font-semibold"
                    onClick={() => submitFeedback('not_helpful')}
                    type="button"
                  >
                    {t('aiDoctor.feedbackNotHelpful')}
                  </button>
                </div>
              )}
            </div>
          )}
          <div className="mt-5 flex flex-wrap gap-3">
            {!summary.isOffline && (
              <button className={buttonClass} onClick={downloadSummary} type="button">
                {t('aiDoctor.downloadPdf')}
              </button>
            )}
            {summary.isOffline && (
              <p className="text-sm text-muted" role="status">
                {t('offlineAi.localSummaryNotice')}
              </p>
            )}
            {!summary.isOffline && !attached && appointments.length > 0 && (
              <>
                <label className="sr-only" htmlFor="summary-appointment">
                  {t('aiDoctor.attachAppointment')}
                </label>
                <select
                  className="min-h-touch rounded-xl border border-border bg-canvas px-3 text-ink"
                  id="summary-appointment"
                  onChange={(event) => setAppointmentId(event.target.value)}
                  value={appointmentId}
                >
                  <option value="">{t('aiDoctor.chooseAppointment')}</option>
                  {appointments.map((appointment) => (
                    <option key={appointment._id} value={appointment._id}>
                      {new Date(appointment.startsAt).toLocaleString()}
                    </option>
                  ))}
                </select>
                <button
                  className="min-h-touch rounded-xl border border-border px-4 font-semibold"
                  disabled={!appointmentId}
                  onClick={attachSummary}
                  type="button"
                >
                  {t('aiDoctor.attachAppointment')}
                </button>
              </>
            )}
            {attached && (
              <p className="self-center text-emerald-800" role="status">
                {t('aiDoctor.attached')}
              </p>
            )}
            <button
              className="min-h-touch rounded-xl border border-border px-4 font-semibold"
              onClick={() => {
                setSummary(null);
                setMessages([]);
                setFeedbackSent(false);
              }}
              type="button"
            >
              {t('aiDoctor.newConversation')}
            </button>
          </div>
          {error && (
            <p className="mt-3 text-red-700" role="alert">
              {error}
            </p>
          )}
        </section>
      )}
    </div>
  );
}

function SummaryList({ label, items }) {
  return (
    <div>
      <dt className="font-bold">{label}</dt>
      {items?.length ? (
        <dd>
          <ul className="mt-1 list-disc pl-6">
            {items.map((item, index) => (
              <li key={`${index}-${item}`}>{item}</li>
            ))}
          </ul>
        </dd>
      ) : (
        <dd className="mt-1 text-muted">—</dd>
      )}
    </div>
  );
}

SummaryList.propTypes = {
  label: PropTypes.string.isRequired,
  items: PropTypes.arrayOf(PropTypes.string),
};

SummaryList.defaultProps = {
  items: [],
};
