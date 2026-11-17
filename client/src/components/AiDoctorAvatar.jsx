import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

const stateColors = {
  IDLE: 'border-emerald-500',
  LISTENING: 'border-teal-500',
  THINKING: 'border-amber-500',
  SPEAKING: 'border-brand',
  ERROR: 'border-red-500',
};

function visemeAtTime(stream, now) {
  if (!Array.isArray(stream)) return '';
  return stream.find((item) => item.endsAt > now)?.viseme || '';
}

export function AiDoctorAvatar({
  gender = 'male',
  state = 'IDLE',
  visemeStream = [],
  mode = 'cached',
  streamUrl = '',
}) {
  const { t } = useTranslation();
  const [blink, setBlink] = useState(false);
  const [smile, setSmile] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    let timeout;
    let active = true;
    const blinkAgain = () => {
      if (!active) return;
      setBlink(true);
      window.setTimeout(() => setBlink(false), 140);
      timeout = window.setTimeout(blinkAgain, 2200 + Math.random() * 3000);
    };
    timeout = window.setTimeout(blinkAgain, 1400 + Math.random() * 1900);
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, []);

  useEffect(() => {
    const smileTimer = window.setInterval(() => {
      setSmile(true);
      window.setTimeout(() => setSmile(false), 1800);
    }, 17000);
    return () => window.clearInterval(smileTimer);
  }, []);

  useEffect(() => {
    if (state !== 'SPEAKING') return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 50);
    return () => window.clearInterval(timer);
  }, [state, visemeStream]);

  const label = t(`aiDoctor.states.${state.toLowerCase()}`);
  const avatarLabel = t('aiDoctor.avatarLabel', { gender: t(`aiDoctor.${gender}`) });
  const faceColor = gender === 'male' ? '#d2a183' : '#b87953';
  const viseme = state === 'SPEAKING' ? visemeAtTime(visemeStream, now) : '';
  const mouth =
    viseme === 'wide'
      ? 'M78 115 Q100 124 122 115'
      : viseme
        ? 'M83 112 Q100 142 117 112'
        : smile
          ? 'M78 115 Q100 136 122 115'
          : 'M82 115 Q100 120 118 115';

  return (
    <section
      aria-label={avatarLabel}
      className={`relative mx-auto w-full max-w-sm overflow-hidden rounded-3xl border-4 ${stateColors[state]} bg-gradient-to-b from-emerald-50 to-teal-100 p-3 shadow-lg`}
    >
      {mode === 'live' && streamUrl ? (
        <video
          aria-label={avatarLabel}
          autoPlay
          className="aspect-[4/5] w-full rounded-2xl object-cover"
          loop
          muted
          playsInline
          src={streamUrl}
        />
      ) : (
        <svg
          aria-hidden="true"
          className={`doctor-avatar aspect-[4/5] w-full rounded-2xl ${state === 'SPEAKING' ? 'doctor-avatar-speaking' : ''}`}
          role="img"
          viewBox="0 0 320 400"
        >
          <defs>
            <linearGradient id="room" x2="0" y2="1">
              <stop offset="0" stopColor="#ecfdf5" />
              <stop offset="1" stopColor="#ccfbf1" />
            </linearGradient>
            <linearGradient id="coat" x2="0" y2="1">
              <stop offset="0" stopColor="#fff" />
              <stop offset="1" stopColor="#e5eeeb" />
            </linearGradient>
            <radialGradient id="face" cx="50%" cy="35%" r="70%">
              <stop offset="0" stopColor={gender === 'male' ? '#e8b99a' : '#dc9a78'} />
              <stop offset="1" stopColor={faceColor} />
            </radialGradient>
          </defs>
          <rect width="320" height="400" fill="url(#room)" />
          <circle cx="40" cy="55" r="20" fill="#ffffff" opacity=".55" />
          <circle cx="280" cy="90" r="30" fill="#ffffff" opacity=".35" />
          <path d="M25 400c10-95 54-142 135-142s125 47 135 142" fill="url(#coat)" />
          <path d="M128 260l32 50 32-50" fill="#064e3b" />
          <path d="M148 270h24v90h-24z" fill="#f2f7f5" />
          <path
            d="M126 291c0 47 11 67 34 67s34-20 34-67"
            fill="none"
            stroke="#688d80"
            strokeWidth="5"
          />
          <circle cx="126" cy="293" r="7" fill="#0d9488" />
          <circle cx="194" cy="293" r="7" fill="#0d9488" />
          <g className="doctor-head" data-gender={gender}>
            <path
              d="M100 121c0-53 24-83 60-83s60 30 60 83v70c0 43-27 70-60 70s-60-27-60-70z"
              fill="url(#face)"
            />
            {gender === 'female' ? (
              <path
                d="M99 118c-7-55 18-89 65-89 42 0 64 28 62 77-8 22-10 48-5 77-19-9-23-44-22-66-25 16-61 20-101 18 2 22 0 38-9 49-9-27-7-46 10-66z"
                fill="#2f2a28"
              />
            ) : (
              <path
                d="M95 126c-7-41 0-80 25-101 18-16 38-20 59-16 34 6 50 33 49 69 0 12-2 23-5 34-11-9-18-26-22-44-16 14-35 22-57 26-14 3-29 4-44 3l-5 29z"
                fill="#624b3d"
              />
            )}
            <path d="M103 129c-13 9-17 26-9 37 4 6 9 8 15 7" fill={faceColor} />
            <path d="M217 129c13 9 17 26 9 37-4 6-9 8-15 7" fill={faceColor} />
            <g className={blink ? 'doctor-eyes-closed' : ''}>
              <ellipse
                className={blink ? 'hidden' : ''}
                cx="131"
                cy="139"
                rx="10"
                ry="5"
                fill="#fbf8f2"
              />
              <ellipse
                className={blink ? 'hidden' : ''}
                cx="189"
                cy="139"
                rx="10"
                ry="5"
                fill="#fbf8f2"
              />
              <path
                d="M119 137q12-8 24 0"
                fill="none"
                stroke="#382d29"
                strokeLinecap="round"
                strokeWidth="4"
              />
              <path
                d="M177 137q12-8 24 0"
                fill="none"
                stroke="#382d29"
                strokeLinecap="round"
                strokeWidth="4"
              />
              {!blink && (
                <>
                  <circle cx="131" cy="139" r="3" fill="#302925" />
                  <circle cx="189" cy="139" r="3" fill="#302925" />
                </>
              )}
            </g>
            <path
              d="M160 143l-5 25 10 2"
              fill="none"
              stroke={gender === 'male' ? '#9a6d52' : '#915d43'}
              strokeLinecap="round"
              strokeWidth="3"
            />
            <path
              d={mouth}
              fill={viseme && state === 'SPEAKING' ? '#6d3029' : 'none'}
              stroke={smile ? '#783e38' : '#553a34'}
              strokeLinecap="round"
              strokeWidth="4"
            />
          </g>
          <path d="M93 264l34 27 33-16-23 125H82z" fill="#fff" opacity=".94" />
          <path d="M227 264l-34 27-33-16 23 125h43z" fill="#fff" opacity=".94" />
          <path d="M216 284h14v72h-14z" fill="#064e3b" opacity=".7" />
          <text
            x="160"
            y="382"
            fill="#36594e"
            fontFamily="sans-serif"
            fontSize="12"
            textAnchor="middle"
          >
            {t('aiDoctor.syntheticAvatar')}
          </text>
        </svg>
      )}
      <div
        aria-live="polite"
        className="absolute bottom-6 left-6 rounded-full bg-white/95 px-4 py-2 text-sm font-bold text-[#003B3B] shadow"
        role="status"
      >
        {label}
      </div>
      <div className="absolute right-6 top-6 rounded-full bg-white/95 px-3 py-2 text-xs font-bold text-[#003B3B] shadow">
        {t('aiDoctor.aiBadge')}
      </div>
    </section>
  );
}

AiDoctorAvatar.propTypes = {
  gender: PropTypes.oneOf(['male', 'female']),
  state: PropTypes.oneOf(['IDLE', 'LISTENING', 'THINKING', 'SPEAKING', 'ERROR']),
  visemeStream: PropTypes.arrayOf(
    PropTypes.shape({ viseme: PropTypes.string, endsAt: PropTypes.number }),
  ),
  mode: PropTypes.oneOf(['live', 'cached']),
  streamUrl: PropTypes.string,
};
