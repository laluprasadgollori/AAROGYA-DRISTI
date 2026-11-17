import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiClient } from '../services/apiClient.js';

const initialConfiguration = {
  provider: 'openai_compatible',
  enabledLanguages: ['en', 'te'],
  safetyText: '',
  avatarProviderEnabled: false,
  modelName: '',
  disclaimerText: 'Informational only. Not a medical diagnosis or a substitute for clinical care.',
  emergencyNumber: '112',
  featureFlags: {
    patient: true,
    screening: true,
    aiDoctor: true,
    teleconsultation: true,
    offlineSync: true,
  },
};

export function AiAdminSettingsPage() {
  const { t } = useTranslation();
  const [values, setValues] = useState(initialConfiguration);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [customLanguages, setCustomLanguages] = useState('');

  useEffect(() => {
    apiClient
      .get('/admin/ai-settings')
      .then(({ data }) => {
        const configuration = data.configuration || data;
        setValues({
          ...initialConfiguration,
          provider: configuration.provider,
          enabledLanguages: configuration.enabledLanguages,
          safetyText: configuration.safetyText,
          avatarProviderEnabled: configuration.avatarProviderEnabled,
          modelName: configuration.modelName || '',
          disclaimerText: configuration.disclaimerText || initialConfiguration.disclaimerText,
          emergencyNumber: configuration.emergencyNumber || '112',
          featureFlags: configuration.featureFlags || initialConfiguration.featureFlags,
        });
        setCustomLanguages(
          configuration.enabledLanguages
            .filter((language) => !['en', 'te'].includes(language))
            .join(', '),
        );
      })
      .catch(() => setError(t('aiDoctor.adminLoadError')))
      .finally(() => setLoading(false));
  }, [t]);

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const enabledLanguages = [
        ...values.enabledLanguages.filter((language) => ['en', 'te'].includes(language)),
        ...customLanguages
          .split(',')
          .map((language) => language.trim())
          .filter(Boolean),
      ];
      const { data } = await apiClient.put('/admin/ai-settings', {
        ...values,
        enabledLanguages: [...new Set(enabledLanguages)],
      });
      setValues(data.configuration);
      setCustomLanguages(
        data.configuration.enabledLanguages
          .filter((language) => !['en', 'te'].includes(language))
          .join(', '),
      );
      setSaved(true);
    } catch {
      setError(t('aiDoctor.adminSaveError'));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p role="status">{t('aiDoctor.adminLoading')}</p>;

  return (
    <section className="rounded-2xl border border-border bg-surface p-5">
      <h2 className="text-xl font-bold">{t('aiDoctor.adminTitle')}</h2>
      <p className="mt-2 leading-7 text-muted">{t('aiDoctor.adminProviderNote')}</p>
      {error && (
        <p className="mt-3 text-red-700" role="alert">
          {error}
        </p>
      )}
      {saved && (
        <p className="mt-3 text-emerald-800" role="status">
          {t('aiDoctor.adminSaved')}
        </p>
      )}
      <form className="mt-5 grid gap-4" onSubmit={save}>
        <label className="grid gap-2 font-semibold" htmlFor="ai-provider">
          {t('aiDoctor.provider')}
          <select
            className="min-h-touch rounded-xl border border-border bg-canvas px-3 text-ink"
            id="ai-provider"
            onChange={(event) => setValues({ ...values, provider: event.target.value })}
            value={values.provider}
          >
            <option value="openai_compatible">{t('aiDoctor.openAiCompatible')}</option>
            <option value="disabled">{t('aiDoctor.disabled')}</option>
          </select>
        </label>
        <fieldset className="grid gap-2">
          <legend className="font-semibold">{t('aiDoctor.enabledLanguages')}</legend>
          {[
            ['en', t('aiDoctor.english')],
            ['te', t('aiDoctor.telugu')],
          ].map(([language, label]) => (
            <label className="flex min-h-touch items-center gap-3" key={language}>
              <input
                checked={values.enabledLanguages.includes(language)}
                className="h-5 w-5"
                onChange={(event) => {
                  const enabledLanguages = event.target.checked
                    ? [...values.enabledLanguages, language]
                    : values.enabledLanguages.filter((item) => item !== language);
                  setValues({ ...values, enabledLanguages });
                }}
                type="checkbox"
              />
              {label}
            </label>
          ))}
        </fieldset>
        <label className="grid gap-2 font-semibold" htmlFor="ai-custom-languages">
          {t('aiDoctor.customLanguages')}
          <input
            className="min-h-touch rounded-xl border border-border bg-canvas px-3 font-normal text-ink"
            id="ai-custom-languages"
            onChange={(event) => setCustomLanguages(event.target.value)}
            placeholder="hi, ta"
            value={customLanguages}
          />
        </label>
        <p className="text-sm text-muted">{t('aiDoctor.customLanguageNote')}</p>
        <label className="grid gap-2 font-semibold" htmlFor="ai-safety-text">
          {t('aiDoctor.safetyText')}
          <textarea
            className="min-h-28 rounded-xl border border-border bg-canvas p-3 font-normal text-ink"
            id="ai-safety-text"
            maxLength={1000}
            minLength={20}
            onChange={(event) => setValues({ ...values, safetyText: event.target.value })}
            required
            value={values.safetyText}
          />
        </label>
        <label className="flex min-h-touch items-center gap-3">
          <input
            checked={values.avatarProviderEnabled}
            className="h-5 w-5"
            onChange={(event) =>
              setValues({ ...values, avatarProviderEnabled: event.target.checked })
            }
            type="checkbox"
          />
          {t('aiDoctor.enableAvatarProvider')}
        </label>
        <p className="text-sm text-muted">{t('aiDoctor.avatarProviderNote')}</p>
        <button
          className="min-h-touch rounded-xl bg-brand px-4 font-semibold text-white"
          disabled={saving}
          type="submit"
        >
          {saving ? t('aiDoctor.saving') : t('aiDoctor.saveSettings')}
        </button>
      </form>
    </section>
  );
}
