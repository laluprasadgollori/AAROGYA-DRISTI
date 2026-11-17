import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { navigationApi } from '../services/phase10Api.js';

const card = 'rounded-2xl border border-border bg-surface p-4 sm:p-5';
const input = 'min-h-touch w-full rounded-xl border border-border bg-canvas px-3 py-2';

export function NavigationWorkspacePage() {
  const { t } = useTranslation();
  const [tasks, setTasks] = useState([]);
  const [filters, setFilters] = useState({
    village: '',
    priority: '',
    type: '',
    olderThanDays: '',
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const query = Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== ''));
      const result = await navigationApi.getTasks(query);
      setTasks(result.tasks);
    } catch {
      setError(t('navigation.loadError'));
    } finally {
      setLoading(false);
    }
  }, [filters, t]);
  useEffect(() => {
    load();
  }, [load]);

  async function act(action) {
    try {
      await action();
      setMessage(t('navigation.saved'));
      await load();
    } catch {
      setMessage(t('navigation.actionError'));
    }
  }

  return (
    <div className="mx-auto grid max-w-6xl gap-5 px-4 py-6 sm:px-6">
      <header className={card}>
        <p className="font-bold text-danger">{t('app.simulation')}</p>
        <h1 className="mt-2 text-2xl font-bold">{t('navigation.title')}</h1>
        <p className="mt-2 text-muted">{t('navigation.description')}</p>
      </header>
      <section className={`${card} grid gap-3 sm:grid-cols-3`}>
        <label className="grid gap-1 font-semibold">
          {t('navigation.village')}
          <input
            className={input}
            value={filters.village}
            onChange={(event) => setFilters({ ...filters, village: event.target.value })}
          />
        </label>
        <label className="grid gap-1 font-semibold">
          {t('navigation.priority')}
          <select
            className={input}
            value={filters.priority}
            onChange={(event) => setFilters({ ...filters, priority: event.target.value })}
          >
            <option value="">{t('navigation.all')}</option>
            {['urgent', 'priority', 'routine'].map((value) => (
              <option key={value} value={value}>
                {t(`navigation.priorities.${value}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 font-semibold">
          {t('navigation.minimumAgeDays')}
          <input
            className={input}
            min="0"
            type="number"
            value={filters.olderThanDays}
            onChange={(event) => setFilters({ ...filters, olderThanDays: event.target.value })}
          />
        </label>
        <label className="grid gap-1 font-semibold">
          {t('navigation.taskType')}
          <select
            className={input}
            value={filters.type}
            onChange={(event) => setFilters({ ...filters, type: event.target.value })}
          >
            <option value="">{t('navigation.all')}</option>
            {[
              'specialist_assessment',
              'investigation',
              'treatment_linkage',
              'appointment_follow_up',
            ].map((value) => (
              <option key={value} value={value}>
                {t(`navigation.types.${value}`)}
              </option>
            ))}
          </select>
        </label>
      </section>
      {message && (
        <p className={card} role="status">
          {message}
        </p>
      )}
      {error && (
        <p className={card} role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p className={card} role="status">
          {t('navigation.loading')}
        </p>
      ) : tasks.length === 0 ? (
        <p className={card}>{t('navigation.empty')}</p>
      ) : (
        <ul className="grid gap-4">
          {tasks.map((task) => (
            <li className={card} key={task._id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">{t(`navigation.types.${task.type}`)}</h2>
                  <p>
                    {task.patientRef?.name} · {task.patientRef?.village}
                  </p>
                  <p className="text-sm text-muted">{task.notes}</p>
                  <p className="text-sm">
                    {t('navigation.due')}:{' '}
                    {task.dueAt
                      ? new Date(task.dueAt).toLocaleDateString()
                      : t('navigation.notSet')}
                  </p>
                </div>
                <span className="rounded-full border border-border px-3 py-1 font-semibold">
                  {t(`navigation.priorities.${task.priority}`)}
                </span>
              </div>
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                <form
                  className="grid gap-2 sm:grid-cols-[1fr_auto]"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const form = new FormData(event.currentTarget);
                    act(() =>
                      navigationApi.addContact(task._id, {
                        method: form.get('method'),
                        outcome: form.get('outcome'),
                      }),
                    );
                    event.currentTarget.reset();
                  }}
                >
                  <select
                    className={input}
                    name="method"
                    aria-label={t('navigation.contactMethod')}
                  >
                    {['phone', 'home_visit', 'sms', 'other'].map((value) => (
                      <option key={value} value={value}>
                        {t(`navigation.methods.${value}`)}
                      </option>
                    ))}
                  </select>
                  <input
                    className={input}
                    name="outcome"
                    maxLength="300"
                    required
                    placeholder={t('navigation.contactOutcome')}
                  />
                  <button
                    className="min-h-touch rounded-xl bg-brand px-4 font-semibold text-white sm:col-span-2"
                    type="submit"
                  >
                    {t('navigation.logContact')}
                  </button>
                </form>
                <div className="grid gap-2 sm:grid-cols-2">
                  {!task.assignedTo && (
                    <button
                      className="min-h-touch rounded-xl border border-border px-3 font-semibold"
                      onClick={() => act(() => navigationApi.claimTask(task._id))}
                      type="button"
                    >
                      {t('navigation.claim')}
                    </button>
                  )}
                  <button
                    className="min-h-touch rounded-xl border border-border px-3 font-semibold"
                    onClick={() =>
                      act(() => navigationApi.updateTask(task._id, { status: 'in_progress' }))
                    }
                    type="button"
                  >
                    {t('navigation.start')}
                  </button>
                  <button
                    className="min-h-touch rounded-xl border border-border px-3 font-semibold"
                    onClick={() =>
                      act(() => navigationApi.updateTask(task._id, { status: 'completed' }))
                    }
                    type="button"
                  >
                    {t('navigation.complete')}
                  </button>
                </div>
              </div>
              <form
                className="mt-3 grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  act(() =>
                    navigationApi.updateTransport(task._id, {
                      distanceKm: form.get('distanceKm')
                        ? Number(form.get('distanceKm'))
                        : undefined,
                      vehicleNeeded: form.get('vehicleNeeded') === 'on',
                      ambulanceNeeded: form.get('ambulanceNeeded') === 'on',
                      status: 'requested',
                    }),
                  );
                }}
              >
                <label className="grid gap-1">
                  {t('navigation.distanceKm')}
                  <input
                    className={input}
                    min="0"
                    max="2000"
                    name="distanceKm"
                    type="number"
                    step="0.1"
                  />
                </label>
                <label className="flex min-h-touch items-center gap-2">
                  <input name="vehicleNeeded" type="checkbox" />
                  {t('navigation.vehicleNeeded')}
                </label>
                <label className="flex min-h-touch items-center gap-2">
                  <input name="ambulanceNeeded" type="checkbox" />
                  {t('navigation.ambulanceNeeded')}
                </label>
                <button
                  className="min-h-touch rounded-xl border border-border px-3 font-semibold"
                  type="submit"
                >
                  {t('navigation.requestTransport')}
                </button>
              </form>
              <form
                className="mt-3 grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  const milestones = Object.fromEntries(
                    ['consultationAt', 'investigationAt', 'reportAt', 'treatmentStartAt']
                      .filter((name) => form.get(name))
                      .map((name) => [name, new Date(`${form.get(name)}T00:00:00`).toISOString()]),
                  );
                  if (Object.keys(milestones).length)
                    act(() => navigationApi.updateMilestones(task._id, milestones));
                }}
              >
                {['consultationAt', 'investigationAt', 'reportAt', 'treatmentStartAt'].map(
                  (field) => (
                    <label className="grid gap-1" key={field}>
                      {t(`navigation.milestones.${field}`)}
                      <input className={input} name={field} type="date" />
                    </label>
                  ),
                )}
                <button
                  className="min-h-touch rounded-xl border border-border px-3 font-semibold sm:col-span-2"
                  type="submit"
                >
                  {t('navigation.saveMilestones')}
                </button>
              </form>
              <div className="mt-3 flex flex-wrap gap-2 text-sm text-muted">
                <span>
                  {t('navigation.contactAttempts')}: {task.contactAttempts?.length || 0}
                </span>
                <span>
                  {t('navigation.transportStatus')}:{' '}
                  {t(`navigation.transport.${task.transportSupport?.status || 'not_requested'}`)}
                </span>
                {task.escalationSentAt && <span>{t('navigation.escalated')}</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
