import { Wifi, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useConnectivity } from '../hooks/useConnectivity.js';

export function ConnectivityBadge() {
  const { t } = useTranslation();
  const { connection } = useConnectivity();
  const statusKey = {
    online: 'app.online',
    offline: 'app.offline',
    checking: 'app.checkingConnection',
    'server-unavailable': 'app.serverUnavailable',
  }[connection];

  return (
    <span
      aria-label={`${t('app.connectionStatus')}: ${t(statusKey)}`}
      className={`inline-flex min-h-touch w-48 shrink-0 items-center justify-center gap-2 rounded-full px-3 text-sm font-medium ${
        connection === 'online' ? 'bg-brand-soft text-brand' : 'bg-rose-100 text-rose-900'
      }`}
      role="status"
    >
      {connection === 'online' ? (
        <Wifi aria-hidden="true" size={16} />
      ) : (
        <WifiOff aria-hidden="true" size={16} />
      )}
      {t(statusKey)}
    </span>
  );
}
