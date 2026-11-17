import { useTranslation } from 'react-i18next';

export function SimulationBanner() {
  const { t } = useTranslation();

  return (
    <div className="bg-amber-100 px-4 py-3 text-center text-sm font-bold tracking-wide text-amber-950">
      {t('app.simulation')}
    </div>
  );
}
