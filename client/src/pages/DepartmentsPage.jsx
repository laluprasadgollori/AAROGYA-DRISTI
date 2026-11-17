import { useMemo, useState } from 'react';
import {
  Apple,
  ArrowRight,
  Brain,
  BriefcaseMedical,
  Cross,
  Ear,
  HeartPulse,
  Microscope,
  Ribbon,
  ScanFace,
  Search,
  ShieldCheck,
  Smile,
  Stethoscope,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { demoDepartments, demoDoctors } from '../data/demoData.js';

const departmentIcons = {
  apple: Apple,
  brain: Brain,
  briefcaseMedical: BriefcaseMedical,
  cross: Cross,
  ear: Ear,
  heartPulse: HeartPulse,
  microscope: Microscope,
  ribbon: Ribbon,
  scanFace: ScanFace,
  shieldCheck: ShieldCheck,
  smile: Smile,
  stethoscope: Stethoscope,
};

export function DepartmentsPage() {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [expandedDepartment, setExpandedDepartment] = useState(null);
  const filteredDepartments = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    if (!normalizedQuery) return demoDepartments;
    return demoDepartments.filter(({ titleKey }) => {
      const title = t(`departments.items.${titleKey}.title`).toLocaleLowerCase();
      const description = t(`departments.items.${titleKey}.description`).toLocaleLowerCase();
      return title.includes(normalizedQuery) || description.includes(normalizedQuery);
    });
  }, [query, t]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
      <header className="mx-auto max-w-3xl text-center">
        <span className="inline-flex rounded-full bg-brand-soft px-4 py-2 text-sm font-bold text-brand">
          {t('departments.demoLabel')}
        </span>
        <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-ink sm:text-5xl">
          {t('departments.title')}
        </h1>
        <p className="mt-4 leading-7 text-muted">{t('departments.description')}</p>
      </header>

      <div className="mx-auto mt-8 max-w-xl">
        <label className="sr-only" htmlFor="department-search">
          {t('departments.search')}
        </label>
        <div className="relative">
          <Search
            aria-hidden="true"
            className="absolute left-4 top-1/2 -translate-y-1/2 text-muted"
            size={18}
          />
          <input
            className="min-h-touch w-full rounded-2xl border-border bg-surface pl-11 pr-4 text-ink"
            id="department-search"
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('departments.search')}
            type="search"
            value={query}
          />
        </div>
      </div>

      {filteredDepartments.length ? (
        <section
          aria-label={t('departments.title')}
          className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {filteredDepartments.map(({ id, icon, titleKey }) => {
            const Icon = departmentIcons[icon];
            const departmentDoctors = demoDoctors.filter(
              (doctor) => doctor.department === titleKey,
            );
            const expanded = expandedDepartment === id;
            return (
              <article
                className="flex flex-col rounded-3xl border border-border bg-surface p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg sm:p-6"
                key={id}
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
                    <Icon aria-hidden="true" size={23} />
                  </span>
                  <span className="rounded-full bg-canvas px-3 py-1 text-xs font-semibold text-muted">
                    {t('departments.demoData')}
                  </span>
                </div>
                <h2 className="mt-4 text-lg font-bold text-ink">
                  {t(`departments.items.${titleKey}.title`)}
                </h2>
                <p className="mt-2 flex-1 text-sm leading-6 text-muted">
                  {t(`departments.items.${titleKey}.description`)}
                </p>
                <p className="mt-4 text-sm font-semibold text-brand">
                  {t('departments.doctorCount', { count: departmentDoctors.length })}
                </p>
                {expanded && (
                  <div className="mt-3 rounded-xl bg-canvas p-3 text-sm text-muted">
                    <p className="font-semibold text-ink">{t('departments.demoNotice')}</p>
                    {departmentDoctors.length ? (
                      <ul className="mt-2 space-y-1">
                        {departmentDoctors.map((doctor) => (
                          <li key={doctor.name}>
                            {doctor.name} · {doctor.experience} {t('departments.yearsExperience')}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2">{t('departments.noDemoDoctors')}</p>
                    )}
                  </div>
                )}
                <div className="mt-5 flex flex-wrap gap-2">
                  <button
                    aria-expanded={expanded}
                    className="min-h-touch rounded-xl border border-border px-3 text-sm font-semibold text-brand hover:bg-brand-soft"
                    onClick={() => setExpandedDepartment(expanded ? null : id)}
                    type="button"
                  >
                    {t(expanded ? 'departments.hideDetails' : 'departments.viewDetails')}
                  </button>
                  <Link
                    className="inline-flex min-h-touch items-center gap-2 rounded-xl bg-brand px-3 text-sm font-bold text-white hover:brightness-110"
                    to="/login/patient"
                  >
                    {t('departments.bookAppointment')}
                    <ArrowRight aria-hidden="true" size={15} />
                  </Link>
                </div>
              </article>
            );
          })}
        </section>
      ) : (
        <p className="mt-10 text-center text-muted" role="status">
          {t('departments.noResults')}
        </p>
      )}
    </div>
  );
}
