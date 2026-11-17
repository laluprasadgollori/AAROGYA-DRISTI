import { useTranslation } from 'react-i18next';

export function LanguageSwitcher() {
  const { i18n, t } = useTranslation();
  const language = i18n.resolvedLanguage === 'te' ? 'te' : 'en';

  return (
    <label className="flex min-h-touch items-center gap-2 text-sm font-medium">
      <span className="sr-only">{t('app.language')}</span>
      <select
        aria-label={t('app.language')}
        className="min-h-touch rounded-xl border border-border bg-surface px-3 text-ink"
        value={language}
        onChange={(event) => i18n.changeLanguage(event.target.value)}
      >
        <option value="en">{t('app.english')}</option>
        <option value="te">{t('app.telugu')}</option>
      </select>
    </label>
  );
}
