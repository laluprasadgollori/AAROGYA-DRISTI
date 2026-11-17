import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useTranslation } from 'react-i18next';

const promptClass =
  'fixed bottom-4 left-4 right-4 z-50 mx-auto my-2 flex max-w-6xl flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 shadow-lg';

export function PwaPrompts() {
  const { t } = useTranslation();
  const [installPrompt, setInstallPrompt] = useState(null);
  const [offlineReady, setOfflineReady] = useState(false);
  const [needRefresh, setNeedRefresh] = useState(false);
  const { updateServiceWorker } = useRegisterSW({
    immediate: true,
    onOfflineReady: () => setOfflineReady(true),
    onNeedRefresh: () => setNeedRefresh(true),
  });

  useEffect(() => {
    const captureInstallPrompt = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    const installed = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', captureInstallPrompt);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('beforeinstallprompt', captureInstallPrompt);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);

  const dismiss = () => {
    setOfflineReady(false);
    setNeedRefresh(false);
  };

  return (
    <>
      {installPrompt && (
        <div className={promptClass} role="status">
          <span>{t('offline.installDescription')}</span>
          <button
            className="min-h-touch rounded-xl bg-brand px-4 font-semibold text-white"
            onClick={async () => {
              await installPrompt.prompt();
              await installPrompt.userChoice;
              setInstallPrompt(null);
            }}
            type="button"
          >
            {t('offline.install')}
          </button>
        </div>
      )}
      {offlineReady && (
        <div className={promptClass} role="status">
          <span>{t('offline.ready')}</span>
          <button className="min-h-touch px-3 font-semibold" onClick={dismiss} type="button">
            {t('app.dismiss')}
          </button>
        </div>
      )}
      {needRefresh && (
        <div className={promptClass} role="alert">
          <span>{t('offline.updateAvailable')}</span>
          <div className="flex gap-2">
            <button
              className="min-h-touch rounded-xl bg-brand px-4 font-semibold text-white"
              onClick={() => updateServiceWorker(true)}
              type="button"
            >
              {t('offline.update')}
            </button>
            <button className="min-h-touch px-3 font-semibold" onClick={dismiss} type="button">
              {t('app.dismiss')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
