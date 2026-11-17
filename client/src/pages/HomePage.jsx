import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  CalendarDays,
  ExternalLink,
  HeartHandshake,
  HeartPulse,
  MessageCircleHeart,
  ShieldCheck,
  Stethoscope,
  Video,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../hooks/useAuth.js';
import { AiDoctorAvatar } from '../components/AiDoctorAvatar.jsx';
import { demoDoctors } from '../data/demoData.js';

export function HomePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const patientOrLogin = (path) =>
    user?.role === 'patient'
      ? `/workspace/patient/${path}`
      : user
        ? '/dashboard'
        : '/login/patient';
  const primaryAction =
    user?.role === 'patient'
      ? '/workspace/patient/timeline'
      : user
        ? '/dashboard'
        : '/login/patient';
  const appointmentAction = patientOrLogin('appointments');
  const departmentAction = '/departments';

  return (
    <div className="overflow-hidden">
      <section
        className="relative isolate bg-gradient-to-br from-canvas via-surface to-canvas"
        id="home"
      >
        <div className="pointer-events-none absolute -right-36 -top-32 -z-10 h-96 w-96 rounded-full bg-brand-soft/70 blur-3xl" />
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1.05fr_.95fr] lg:gap-6 lg:py-20">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-border bg-surface/80 px-4 py-2 text-sm font-bold text-brand shadow-sm">
              <HeartPulse aria-hidden="true" size={17} />
              {t('home.eyebrow')}
            </p>
            <h1 className="mt-6 text-4xl font-extrabold leading-tight tracking-tight text-ink sm:text-5xl lg:text-6xl">
              {t('home.heroTitle')}
              <span className="mt-1 block text-brand">{t('home.heroAccent')}</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-8 text-muted">
              {t('home.heroDescription')}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                className="inline-flex min-h-touch items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 font-bold text-white shadow-lg shadow-emerald-950/15 transition hover:-translate-y-0.5 hover:shadow-xl"
                to={primaryAction}
              >
                {t(user ? 'home.openDashboard' : 'landing.startScreening')}
                <ArrowRight aria-hidden="true" size={18} />
              </Link>
              <Link
                className="inline-flex min-h-touch items-center justify-center gap-2 rounded-xl border border-border bg-surface px-5 py-3 font-bold text-brand shadow-sm transition hover:bg-brand-soft"
                to={departmentAction}
              >
                {t('landing.exploreDepartments')}
                <ArrowRight aria-hidden="true" size={18} />
              </Link>
              <Link
                className="inline-flex min-h-touch items-center gap-2 px-2 font-semibold text-brand underline underline-offset-4"
                to={appointmentAction}
              >
                <CalendarDays aria-hidden="true" size={17} />
                {t('home.bookAppointment')}
              </Link>
            </div>
            <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-muted">
              <span className="inline-flex items-center gap-2">
                <ShieldCheck aria-hidden="true" className="text-accent" size={17} />
                {t('home.secureCare')}
              </span>
              <span className="inline-flex items-center gap-2">
                <HeartHandshake aria-hidden="true" className="text-accent" size={17} />
                {t('home.bilingualSupport')}
              </span>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[34rem]">
            <div className="absolute -left-3 top-14 z-10 hidden max-w-52 rounded-2xl border border-border bg-surface p-4 shadow-xl sm:block">
              <p className="text-xs font-bold uppercase tracking-wide text-brand">
                {t('home.assistantCardEyebrow')}
              </p>
              <p className="mt-1 font-bold text-ink">{t('home.assistantCardTitle')}</p>
              <p className="mt-1 text-sm leading-5 text-muted">{t('home.assistantCardBody')}</p>
            </div>
            <div className="absolute -right-2 bottom-12 z-10 hidden rounded-2xl border border-border bg-surface px-4 py-3 shadow-xl sm:block">
              <p className="flex items-center gap-2 text-sm font-bold text-ink">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-teal-500" />
                {t('home.syntheticAssistant')}
              </p>
              <p className="mt-1 text-xs text-muted">{t('home.notClinical')}</p>
            </div>
            <div className="rounded-[2rem] border border-border bg-surface/75 p-3 shadow-2xl shadow-emerald-950/10 backdrop-blur sm:p-5">
              <AiDoctorAvatar gender="female" mode="cached" state="IDLE" />
            </div>
          </div>
        </div>
      </section>

      <section
        aria-label={t('home.servicesTitle')}
        className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:py-16"
        id="services"
      >
        <div className="mx-auto max-w-2xl text-center">
          <p className="font-bold text-brand">{t('home.servicesEyebrow')}</p>
          <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
            {t('home.servicesTitle')}
          </h2>
          <p className="mt-3 leading-7 text-muted">{t('home.servicesDescription')}</p>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: 'home.featureAi',
              body: 'home.featureAiBody',
              Icon: MessageCircleHeart,
              to: patientOrLogin('ai-doctor'),
            },
            {
              title: 'home.featureScreening',
              body: 'home.featureScreeningBody',
              Icon: Stethoscope,
              to: patientOrLogin('timeline'),
            },
            {
              title: 'home.featureTelemedicine',
              body: 'home.featureTelemedicineBody',
              Icon: Video,
              to: patientOrLogin('appointments'),
            },
            {
              title: 'home.featureRecords',
              body: 'home.featureRecordsBody',
              Icon: HeartPulse,
              to: patientOrLogin('reports'),
            },
          ].map(({ title, body, Icon, to }) => (
            <Link
              className="group min-h-48 rounded-2xl border border-border bg-surface p-5 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-emerald-300 hover:shadow-lg"
              key={title}
              to={to}
            >
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand transition group-hover:bg-brand group-hover:text-white">
                <Icon aria-hidden="true" size={23} />
              </span>
              <h3 className="mt-4 font-bold text-ink">{t(title)}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{t(body)}</p>
              <span className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-brand">
                {t('home.explore')}
                <ArrowRight aria-hidden="true" size={15} />
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:py-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="font-bold text-brand">{t('landing.demoDirectory')}</p>
            <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-ink">
              {t('landing.doctorsTitle')}
            </h2>
            <p className="mt-3 leading-7 text-muted">{t('landing.doctorsDescription')}</p>
          </div>
          <Link
            className="inline-flex min-h-touch items-center gap-2 font-bold text-brand"
            to="/departments"
          >
            {t('landing.exploreDepartments')}
            <ArrowRight aria-hidden="true" size={17} />
          </Link>
        </div>
        <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {demoDoctors.map((doctor) => (
            <article
              className="rounded-2xl border border-border bg-surface p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg"
              key={doctor.name}
            >
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <Stethoscope aria-hidden="true" size={21} />
              </span>
              <h3 className="mt-4 font-bold text-ink">{doctor.name}</h3>
              <p className="mt-1 text-sm font-semibold text-brand">
                {t(`departments.items.${doctor.department}.title`)}
              </p>
              <p className="mt-2 text-sm text-muted">
                {t('landing.experience', { count: doctor.experience })}
              </p>
              <span className="mt-4 inline-flex rounded-full bg-canvas px-3 py-1 text-xs font-bold text-muted">
                {t('landing.demoDirectory')}
              </span>
            </article>
          ))}
        </div>
      </section>

      <section className="bg-brand-soft/60">
        <div className="mx-auto grid max-w-7xl gap-5 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:py-16">
          <article className="rounded-3xl border border-border bg-surface p-6 sm:p-8">
            <ShieldCheck aria-hidden="true" className="text-brand" size={28} />
            <h2 className="mt-4 text-2xl font-extrabold text-ink">{t('landing.awarenessTitle')}</h2>
            <p className="mt-3 leading-7 text-muted">{t('landing.awarenessDescription')}</p>
            <Link
              className="mt-5 inline-flex min-h-touch items-center gap-2 font-bold text-brand"
              to={patientOrLogin('content')}
            >
              {t('landing.educationOpen')}
              <ArrowRight aria-hidden="true" size={17} />
            </Link>
          </article>
          <article className="rounded-3xl border border-border bg-surface p-6 sm:p-8">
            <HeartPulse aria-hidden="true" className="text-brand" size={28} />
            <h2 className="mt-4 text-2xl font-extrabold text-ink">
              {t('landing.precautionsTitle')}
            </h2>
            <p className="mt-3 leading-7 text-muted">{t('landing.precautionsDescription')}</p>
          </article>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:py-16" id="education">
        <div className="mx-auto max-w-2xl text-center">
          <p className="font-bold text-brand">{t('landing.demoTestimonial')}</p>
          <h2 className="mt-3 text-3xl font-extrabold text-ink">{t('landing.educationTitle')}</h2>
          <p className="mt-3 leading-7 text-muted">{t('landing.educationDescription')}</p>
        </div>
        <div className="mt-7 grid gap-4 sm:grid-cols-3">
          {['oralHealthVideo', 'screeningVideo', 'preventionVideo'].map((topic) => (
            <article className="rounded-2xl border border-border bg-surface p-5" key={topic}>
              <BookOpen aria-hidden="true" className="text-brand" size={24} />
              <h3 className="mt-3 font-bold text-ink">{t(`landing.${topic}`)}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{t('landing.videoDisclosure')}</p>
              <Link
                className="mt-4 inline-flex min-h-touch items-center gap-2 font-bold text-brand"
                to={patientOrLogin('content')}
              >
                {t('landing.educationOpen')}
                <ArrowRight aria-hidden="true" size={16} />
              </Link>
              <a
                className="mt-2 inline-flex min-h-touch items-center gap-2 text-sm font-semibold text-muted underline underline-offset-2"
                href={`https://www.youtube.com/results?search_query=${encodeURIComponent(t(`landing.${topic}`))}`}
                rel="noreferrer"
                target="_blank"
              >
                {t('landing.searchVideos')}
                <ExternalLink aria-hidden="true" size={14} />
              </a>
            </article>
          ))}
        </div>
      </section>

      <section className="bg-canvas">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:py-16">
          <div className="mx-auto max-w-2xl text-center">
            <p className="font-bold text-brand">{t('landing.demoTestimonial')}</p>
            <h2 className="mt-3 text-3xl font-extrabold text-ink">
              {t('landing.testimonialsTitle')}
            </h2>
            <p className="mt-3 leading-7 text-muted">{t('landing.testimonialsDescription')}</p>
          </div>
          <div className="mt-7 grid gap-4 md:grid-cols-3">
            {['testimonialOne', 'testimonialTwo', 'testimonialThree'].map((key) => (
              <blockquote
                className="rounded-2xl border border-border bg-surface p-5 shadow-sm"
                key={key}
              >
                <HeartHandshake aria-hidden="true" className="text-brand" size={22} />
                <p className="mt-3 leading-7 text-ink">“{t(`landing.${key}`)}”</p>
                <footer className="mt-4 text-xs font-bold uppercase tracking-wide text-muted">
                  {t('landing.demoTestimonial')}
                </footer>
              </blockquote>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-brand-soft/60" id="about">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[.8fr_1.2fr] lg:items-center lg:py-16">
          <div>
            <p className="font-bold text-brand">{t('home.aboutEyebrow')}</p>
            <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
              {t('home.aboutTitle')}
            </h2>
            <p className="mt-4 leading-7 text-muted">{t('home.aboutDescription')}</p>
            <a
              className="mt-6 inline-flex min-h-touch items-center gap-2 font-bold text-brand"
              href="#services"
            >
              {t('home.exploreServices')}
              <ArrowDown aria-hidden="true" size={17} />
            </a>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              'home.benefitAccess',
              'home.benefitOffline',
              'home.benefitLanguage',
              'home.benefitPrivacy',
            ].map((key, index) => {
              const icons = [HeartHandshake, Video, MessageCircleHeart, ShieldCheck];
              const Icon = icons[index];
              return (
                <article
                  className="rounded-2xl border border-border bg-surface p-5 shadow-sm"
                  key={key}
                >
                  <Icon aria-hidden="true" className="text-brand" size={24} />
                  <h3 className="mt-3 font-bold text-ink">{t(key)}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted">{t(`${key}Body`)}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section
        className="mx-auto grid max-w-7xl gap-6 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:items-center"
        id="resources"
      >
        <div>
          <p className="font-bold text-brand">{t('home.resourcesEyebrow')}</p>
          <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-ink">
            {t('home.resourcesTitle')}
          </h2>
          <p className="mt-3 leading-7 text-muted">{t('home.resourcesDescription')}</p>
        </div>
        <div className="rounded-2xl border border-border bg-brand-soft p-6 sm:p-8">
          <p className="text-sm font-bold uppercase tracking-wide text-brand">
            {t('home.emergencyTitle')}
          </p>
          <p className="mt-2 text-xl font-extrabold text-ink">{t('home.emergencyDescription')}</p>
          <Link
            className="mt-4 inline-flex min-h-touch items-center gap-2 rounded-xl bg-brand px-4 font-bold text-white"
            to="/emergency"
          >
            {t('patient.emergency')}
            <ArrowRight aria-hidden="true" size={18} />
          </Link>
        </div>
      </section>

      <footer className="border-t border-border bg-surface" id="contact">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-7 text-sm text-muted sm:px-6 md:flex-row md:items-center md:justify-between">
          <p className="font-bold text-ink">{t('app.name')}</p>
          <p>{t('home.contactDescription')}</p>
          <Link
            className="inline-flex min-h-touch items-center font-bold text-brand"
            to={user ? '/dashboard' : '/portals'}
          >
            {t(user ? 'auth.goToDashboard' : 'auth.login')}
            <ArrowRight aria-hidden="true" className="ml-1" size={16} />
          </Link>
        </div>
      </footer>
    </div>
  );
}
