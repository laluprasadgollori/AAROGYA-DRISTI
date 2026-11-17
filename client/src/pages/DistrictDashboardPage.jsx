import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { districtApi } from '../services/phase10Api.js';

const card = 'rounded-2xl border border-border bg-surface p-4 sm:p-5';
const input = 'min-h-touch rounded-xl border border-border bg-canvas px-3 py-2';

export function DistrictDashboardPage() {
  const { t } = useTranslation();
  const [filters, setFilters] = useState({ village: '', mandal: '', phc: '', from: '', to: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    setError(false);
    try {
      const query = Object.fromEntries(Object.entries(filters).filter(([, value]) => value));
      setData(await districtApi.getDashboard(query));
    } catch {
      setError(true);
    }
  }, [filters]);
  useEffect(() => {
    load();
  }, [load]);

  async function exportCsv() {
    try {
      const query = Object.fromEntries(Object.entries(filters).filter(([, value]) => value));
      const blob = await districtApi.exportCsv(query);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'district-aggregate.csv';
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError(true);
    }
  }

  return (
    <div className="mx-auto grid max-w-6xl gap-5 px-4 py-6 sm:px-6">
      <header className={card}>
        <p className="font-bold text-danger">{t('app.simulation')}</p>
        <h1 className="mt-2 text-2xl font-bold">{t('district.title')}</h1>
        <p className="mt-2 text-muted">{t('district.privacy')}</p>
      </header>
      <form
        className={`${card} grid gap-3 sm:grid-cols-2 lg:grid-cols-5`}
        onSubmit={(event) => {
          event.preventDefault();
          load();
        }}
      >
        {['village', 'mandal', 'phc', 'from', 'to'].map((field) => (
          <label className="grid gap-1 font-semibold" key={field}>
            {t(`district.filters.${field}`)}
            <input
              className={input}
              type={field === 'from' || field === 'to' ? 'date' : 'text'}
              value={filters[field]}
              onChange={(event) => setFilters({ ...filters, [field]: event.target.value })}
            />
          </label>
        ))}
        <button
          className="min-h-touch rounded-xl bg-brand px-4 font-semibold text-white"
          type="submit"
        >
          {t('district.apply')}
        </button>
        <button
          className="min-h-touch rounded-xl border border-border px-4 font-semibold"
          onClick={exportCsv}
          type="button"
        >
          {t('district.export')}
        </button>
      </form>
      {error && (
        <p className={card} role="alert">
          {t('district.loadError')}
        </p>
      )}
      {data && (
        <>
          {data.totals ? (
            <section
              aria-label={t('district.indicators')}
              className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
            >
              {['cases', 'screened', 'reviewed', 'referred', 'diagnostics', 'treatment'].map(
                (key) => (
                  <article className={card} key={key}>
                    <p className="text-sm text-muted">{t(`district.indicator.${key}`)}</p>
                    <p className="text-3xl font-bold">
                      {data.totals[key] ?? t('district.suppressedValue')}
                    </p>
                  </article>
                ),
              )}
            </section>
          ) : (
            <p className={card}>{t('district.suppressed')}</p>
          )}
          <section className={card}>
            <h2 className="text-xl font-bold">{t('district.funnel')}</h2>
            <ol className="mt-3 grid gap-3">
              {data.funnel.map((item) => (
                <li className="grid gap-1" key={item.stage}>
                  <div className="flex justify-between gap-2">
                    <span>
                      {t(
                        `district.indicator.${
                          {
                            screening: 'screened',
                            review: 'reviewed',
                            referral: 'referred',
                            diagnostics: 'diagnostics',
                            treatment: 'treatment',
                          }[item.stage]
                        }`,
                      )}
                    </span>
                    <strong>{item.cases ?? t('district.suppressedValue')}</strong>
                  </div>
                  <div aria-hidden="true" className="h-4 rounded bg-brand/20">
                    <div
                      className="h-4 rounded bg-brand"
                      style={{
                        width: `${
                          data.totals?.cases && item.cases !== null
                            ? Math.max(2, (item.cases / data.totals.cases) * 100)
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </li>
              ))}
            </ol>
          </section>
          <section aria-label={t('district.averageDays')} className="grid gap-3 sm:grid-cols-3">
            {[
              ['screeningToReviewDays', 'averageScreeningReview'],
              ['reviewToSpecialistDays', 'averageReviewSpecialist'],
              ['specialistToDiagnosisDays', 'averageSpecialistDiagnosis'],
            ].map(([metric, label]) => (
              <article className={card} key={metric}>
                <p className="text-sm text-muted">{t(`district.${label}`)}</p>
                <p className="text-2xl font-bold">{data.averages[metric] ?? '—'}</p>
              </article>
            ))}
          </section>
          <section className={card}>
            <h2 className="text-xl font-bold">{t('district.hotspots')}</h2>
            <p className="mt-1 text-sm text-muted">{t('district.patternNote')}</p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[35rem] text-left">
                <thead>
                  <tr>
                    {['village', 'mandal', 'phc', 'cases'].map((key) => (
                      <th className="border-b border-border p-2" key={key}>
                        {t(`district.table.${key}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.hotspots.map((row, index) => (
                    <tr key={`${row.village}-${index}`}>
                      <td className="border-b border-border p-2">{row.village}</td>
                      <td className="border-b border-border p-2">{row.mandal}</td>
                      <td className="border-b border-border p-2">{row.phc}</td>
                      <td className="border-b border-border p-2 font-bold">{row.cases}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className={card}>
            <h2 className="text-xl font-bold">{t('district.lossToFollowUp')}</h2>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {data.lossToFollowUp.map((item, index) => (
                <li
                  className="rounded-xl border border-border p-3"
                  key={`${item.village}-${index}`}
                >
                  <span>
                    {item.village} · {item.mandal}
                  </span>
                  <strong className="ml-2">{item.cases}</strong>
                </li>
              ))}
              {data.lossToFollowUp.length === 0 && (
                <li className="text-muted">{t('district.noLossToFollowUp')}</li>
              )}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
