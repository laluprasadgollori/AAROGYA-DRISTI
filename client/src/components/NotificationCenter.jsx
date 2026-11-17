import { useCallback, useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { io } from 'socket.io-client';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../hooks/useAuth.js';
import { getAccessToken } from '../services/apiClient.js';
import { notificationsApi } from '../services/phase10Api.js';

export function NotificationCenter() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [open, setOpen] = useState(false);

  const reload = useCallback(async () => {
    if (!user) return;
    try {
      const result = await notificationsApi.list();
      setNotifications(result.notifications);
    } catch {
      // REST failures remain visible through the shared API toast handler.
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      return undefined;
    }
    reload();
    const timer = window.setInterval(reload, 60_000);
    const token = getAccessToken();
    const socket = token
      ? io(window.location.origin, { auth: { token }, reconnection: true })
      : null;
    socket?.on('notification', (notification) => {
      setNotifications((current) => [notification, ...current].slice(0, 100));
    });
    return () => {
      window.clearInterval(timer);
      socket?.disconnect();
    };
  }, [reload, user]);

  if (!user) return null;
  const unread = notifications.filter((item) => !item.readAt).length;
  return (
    <div className="relative">
      <button
        aria-expanded={open}
        aria-label={`${t('notifications.title')}${unread ? `, ${unread}` : ''}`}
        className="relative inline-flex min-h-touch min-w-touch items-center justify-center rounded-xl border border-border"
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        <Bell aria-hidden="true" size={18} />
        {unread > 0 && (
          <span className="absolute right-1 top-1 rounded-full bg-danger px-1 text-xs text-white">
            {unread}
          </span>
        )}
      </button>
      {open && (
        <section
          aria-label={t('notifications.title')}
          className="absolute right-0 z-30 mt-2 max-h-96 w-80 overflow-auto rounded-2xl border border-border bg-surface p-3 shadow-xl"
        >
          <h2 className="font-bold">{t('notifications.title')}</h2>
          <p className="text-sm text-muted">{t('notifications.realtimeFallback')}</p>
          {notifications.length === 0 ? (
            <p className="py-4 text-sm text-muted">{t('notifications.empty')}</p>
          ) : (
            <ul className="mt-2 grid gap-2">
              {notifications.map((item) => (
                <li className="rounded-xl border border-border p-3" key={item._id}>
                  <p className="font-semibold">{item.title}</p>
                  <p className="text-sm">{item.body}</p>
                  {!item.readAt && (
                    <button
                      className="mt-2 min-h-touch text-sm font-semibold text-brand underline"
                      onClick={() => {
                        notificationsApi
                          .markRead(item._id)
                          .then(({ notification }) =>
                            setNotifications((items) =>
                              items.map((current) =>
                                current._id === notification._id ? notification : current,
                              ),
                            ),
                          )
                          .catch(() => {});
                      }}
                      type="button"
                    >
                      {t('notifications.markRead')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
