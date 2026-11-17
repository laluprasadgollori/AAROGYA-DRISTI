import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

export function ToastViewport() {
  const { t } = useTranslation();
  const [message, setMessage] = useState('');

  useEffect(() => {
    const handleToast = (event) => {
      setMessage(event.detail.message);
      window.setTimeout(() => setMessage(''), 5000);
    };

    window.addEventListener('app:toast', handleToast);
    return () => window.removeEventListener('app:toast', handleToast);
  }, []);

  if (!message) return null;

  return (
    <div
      aria-live="assertive"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-lg items-start justify-between gap-4 rounded-2xl bg-ink p-4 text-surface shadow-lg"
      role="alert"
    >
      <p>{message}</p>
      <button
        aria-label={t('app.dismiss')}
        className="min-h-touch min-w-touch rounded-lg text-sm font-semibold hover:bg-white/10"
        onClick={() => setMessage('')}
        type="button"
      >
        ×
      </button>
    </div>
  );
}
