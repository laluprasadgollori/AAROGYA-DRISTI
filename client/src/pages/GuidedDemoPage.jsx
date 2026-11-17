import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { superAdminApi } from '../services/adminApi.js';

const cardClass = 'rounded-2xl border border-border bg-surface p-5';
const buttonClass =
  'min-h-touch rounded-xl border border-border px-4 py-2 font-semibold text-ink hover:bg-brand-soft disabled:opacity-60';

export function GuidedDemoPage() {
  const { t } = useTranslation();
  const [demo, setDemo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const response = await superAdminApi.getDemoMode();
      setDemo(response.demo);
    } catch {
      setError(t('guidedDemo.loadError'));
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  async function perform(action) {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const response = await action();
      setDemo(response.demo);
      setMessage(response.simulation ? t('guidedDemo.simulated') : t('guidedDemo.saved'));
    } catch {
      setError(t('guidedDemo.actionError'));
    } finally {
      setBusy(false);
    }
  }

  if (!demo && !error) {
    return (
      <p className={cardClass} role="status">
        {t('guidedDemo.loading')}
      </p>
    );
  }

  return (
    <div className="grid gap-5">
      <header className={cardClass}>
        <h2 className="text-xl font-bold">{t('guidedDemo.title')}</h2>
        <p className="mt-2 text-muted">{t('guidedDemo.description')}</p>
        <p className="mt-3 font-semibold text-brand">{t('guidedDemo.syntheticOnly')}</p>
        <label className="mt-4 flex min-h-touch items-center gap-3 font-semibold">
          <input
            checked={Boolean(demo?.enabled)}
            disabled={busy || !demo}
            onChange={(event) =>
              perform(() => superAdminApi.updateDemoMode({ enabled: event.target.checked }))
            }
            type="checkbox"
          />
          {t('guidedDemo.enabled')}
        </label>
      </header>

      {message && (
        <p className={cardClass} role="status" aria-live="polite">
          {message}
        </p>
      )}
      {error && (
        <div className={cardClass} role="alert">
          <p>{error}</p>
          <button className={`${buttonClass} mt-3`} disabled={busy} onClick={load} type="button">
            {t('guidedDemo.retry')}
          </button>
        </div>
      )}

      <section aria-labelledby="guided-demo-checklist" className={cardClass}>
        <h3 className="text-lg font-bold" id="guided-demo-checklist">
          {t('guidedDemo.checklist')}
        </h3>
        <ol className="mt-3 grid gap-2">
          {demo?.steps.map((step, index) => (
            <li className="flex min-h-touch items-center gap-3" key={step.key}>
              <input
                aria-label={t(`guidedDemo.steps.${step.key}`)}
                checked={Boolean(step.completedAt)}
                disabled={!demo.enabled || busy}
                onChange={(event) =>
                  perform(() =>
                    superAdminApi.updateDemoStep(step.key, { completed: event.target.checked }),
                  )
                }
                type="checkbox"
              />
              <span>
                {index + 1}. {t(`guidedDemo.steps.${step.key}`)}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="guided-demo-simulators" className={cardClass}>
        <h3 className="text-lg font-bold" id="guided-demo-simulators">
          {t('guidedDemo.simulators')}
        </h3>
        <p className="mt-2 text-muted">{t('guidedDemo.simulatorWarning')}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {demo?.simulations.map((simulation) => (
            <p className="rounded-lg bg-brand-soft px-3 py-2" key={simulation.key}>
              {t(`guidedDemo.scenarios.${simulation.key}`)} ({simulation.runCount})
            </p>
          ))}
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {[
            'poor_image',
            'network_failure',
            'missed_appointment',
            'unauthorized_access',
            'doctor_override',
            'language_switch',
            'offline_registration',
          ].map((scenario) => (
            <button
              className={buttonClass}
              disabled={!demo?.enabled || busy}
              key={scenario}
              onClick={() => perform(() => superAdminApi.runDemoSimulation({ scenario }))}
              type="button"
            >
              {t(`guidedDemo.scenarios.${scenario}`)}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
