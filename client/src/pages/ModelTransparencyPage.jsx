import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { aiApi } from '../services/aiApi.js';

const cardClass = 'rounded-2xl border border-border bg-surface p-5';

export function ModelTransparencyPage() {
  const { t } = useTranslation();
  const [report, setReport] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    aiApi
      .modelTransparency()
      .then(setReport)
      .catch(() => setError(true));
  }, []);

  if (!report && !error) {
    return (
      <p className={cardClass} role="status">
        {t('modelTransparency.loading')}
      </p>
    );
  }
  if (error) {
    return (
      <section className={cardClass}>
        <p role="alert">{t('modelTransparency.loadError')}</p>
        <button
          className="mt-3 min-h-touch rounded-xl border border-border px-4 py-2 font-semibold"
          onClick={() => window.location.reload()}
          type="button"
        >
          {t('modelTransparency.retry')}
        </button>
      </section>
    );
  }

  return (
    <div className="grid gap-5">
      <section className={cardClass} aria-labelledby="model-card-heading">
        <h2 className="text-xl font-bold" id="model-card-heading">
          {t('modelTransparency.modelCard')}
        </h2>
        <p className="mt-3 rounded-xl border-2 border-amber-700 p-3 font-bold text-amber-900">
          {t('modelTransparency.notForClinicalUse')}
        </p>
        <dl className="mt-4 grid gap-3">
          {[
            ['name', report.model.name],
            ['version', report.model.version],
            ['provenance', report.model.provenance],
            ['intendedUse', report.model.intendedUse],
            ['limitations', report.model.limitations],
            ['validationStatus', report.model.validationStatus],
          ].map(([label, value]) => (
            <div
              className="grid gap-1 border-b border-border pb-2 sm:grid-cols-[12rem_1fr]"
              key={label}
            >
              <dt className="font-semibold">{t(`modelTransparency.fields.${label}`)}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className={cardClass} aria-labelledby="model-analytics-heading">
        <h2 className="text-xl font-bold" id="model-analytics-heading">
          {t('modelTransparency.analytics')}
        </h2>
        <p className="mt-2 text-muted">{t('modelTransparency.aggregateOnly')}</p>
        {report.analytics.length ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <caption className="sr-only">{t('modelTransparency.analyticsCaption')}</caption>
              <thead>
                <tr>
                  {['model', 'version', 'agree', 'disagree', 'defer', 'total'].map((column) => (
                    <th className="border-b border-border p-2" key={column} scope="col">
                      {t(`modelTransparency.columns.${column}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.analytics.map((row) => (
                  <tr key={`${row.modelName}-${row.modelVersion}`}>
                    <th className="border-b border-border p-2 font-medium" scope="row">
                      {row.modelName}
                    </th>
                    <td className="border-b border-border p-2">{row.modelVersion}</td>
                    <td className="border-b border-border p-2">{row.agree}</td>
                    <td className="border-b border-border p-2">{row.disagree}</td>
                    <td className="border-b border-border p-2">{row.defer}</td>
                    <td className="border-b border-border p-2">{row.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-3">{t('modelTransparency.noReviews')}</p>
        )}
      </section>
    </div>
  );
}
