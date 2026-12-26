import { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff, BellRing, CheckCheck, ChevronRight } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { DashboardSkeleton } from '../../components/ui/Skeleton';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useRouter } from '../../lib/router';
import { formatINR } from '../../lib/money';
import {
  NOTIFICATION_KIND_LABELS,
  formatIstDate,
  formatIstTime,
} from '../../lib/notifications';
import {
  getActivePushSubscription,
  getNotificationPermission,
  isPushSupported,
  isVapidConfigured,
  subscribeToPushNotifications,
  unsubscribeFromPushNotifications,
} from '../../lib/pwa';
import {
  fetchMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  removePushSubscription,
  savePushSubscription,
} from '../../lib/api';

export function FriendNotificationsPage() {
  const { profile } = useAuth();
  const { navigate } = useRouter();
  const toast = useToast();

  const profileId = profile?.id ?? null;

  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [pushSupported] = useState(() => isPushSupported());
  const [vapidReady] = useState(() => isVapidConfigured());
  const [permission, setPermission] = useState(() => getNotificationPermission());
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [busyPush, setBusyPush] = useState(false);

  const [refreshTick, setRefreshTick] = useState(0);
  const reload = useCallback(() => setRefreshTick((t) => t + 1), []);

  useEffect(() => {
    if (!profileId) return;
    let active = true;
    fetchMyNotifications(profileId, 80)
      .then((rows) => {
        if (!active) return;
        setNotifications(rows || []);
        setError('');
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load notifications.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    if (pushSupported) {
      getActivePushSubscription()
        .then((sub) => {
          if (active) setIsSubscribed(Boolean(sub));
        })
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, [profileId, pushSupported, refreshTick]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const handleEnablePush = async () => {
    if (!profileId) return;
    setBusyPush(true);
    try {
      const result = await subscribeToPushNotifications();
      setPermission(result.permission);
      if (!result.granted) {
        toast.info('Push permission was not granted. Reminders will still appear right here in-app.');
        return;
      }
      await savePushSubscription({ userId: profileId, subscription: result.subscription });
      setIsSubscribed(true);
      toast.success('Android push reminders enabled!');
    } catch (err) {
      toast.error(err.message || 'Could not enable push notifications.');
    } finally {
      setBusyPush(false);
    }
  };

  const handleDisablePush = async () => {
    setBusyPush(true);
    try {
      const endpoint = await unsubscribeFromPushNotifications();
      if (endpoint) {
        await removePushSubscription(endpoint);
      }
      setIsSubscribed(false);
      toast.info('Push alerts turned off for this device.');
    } catch (err) {
      toast.error(err.message || 'Could not turn off push notifications.');
    } finally {
      setBusyPush(false);
    }
  };

  const handleOpenNotification = async (item) => {
    if (!item.is_read) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true, read_at: new Date().toISOString() } : n))
      );
      try {
        await markNotificationRead(item.id, profileId);
      } catch {
        // non-blocking; still navigate to Print page
      }
    }
    navigate('/print');
  };

  const handleMarkAllRead = async () => {
    if (!profileId || unreadCount === 0) return;
    try {
      await markAllNotificationsRead(profileId);
      setNotifications((prev) =>
        prev.map((n) => ({ ...n, is_read: true, read_at: n.read_at || new Date().toISOString() }))
      );
      toast.success('All notifications marked as read.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <AppShell title="Notifications" subtitle="Print Payment Reminders">
      <div className="space-y-5">
        {/* Explicit opt-in Push Notifications Card (never auto-requests permission!) */}
        <Card className="space-y-3">
          <div className="flex items-start gap-3">
            <span
              className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                isSubscribed
                  ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : permission === 'denied'
                    ? 'bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'bg-sky-100 text-sky-600 dark:bg-sky-950/60 dark:text-sky-300'
              }`}
            >
              {isSubscribed ? (
                <BellRing className="h-5 w-5" strokeWidth={2.5} />
              ) : permission === 'denied' ? (
                <BellOff className="h-5 w-5" strokeWidth={2.5} />
              ) : (
                <Bell className="h-5 w-5" strokeWidth={2.5} />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-black text-[var(--text-primary)]">
                {isSubscribed
                  ? 'Push Alerts Active'
                  : permission === 'denied'
                    ? 'Push Permission Blocked'
                    : 'Enable Android Push Alerts'}
              </h2>
              <p className="mt-0.5 text-xs font-semibold text-[var(--text-muted)]">
                {isSubscribed
                  ? 'You will receive automatic 9:00 AM & 6:00 PM IST reminders only while your print balance is above ₹0.'
                  : permission === 'denied'
                    ? 'Notifications are blocked in your browser settings. All print reminders are still saved safely right here in-app.'
                    : !pushSupported
                      ? 'Your browser does not support Web Push. Reminders are still saved here in-app.'
                      : !vapidReady
                        ? 'Web Push keys are not configured on the server yet. Reminders are still saved here in-app.'
                        : 'Get gentle 9:00 AM & 6:00 PM IST reminders on your phone only when you have a pending print balance.'}
              </p>
            </div>
          </div>

          {pushSupported && vapidReady && permission !== 'denied' && (
            <div>
              {isSubscribed ? (
                <Button size="sm" variant="ghost" loading={busyPush} onClick={handleDisablePush}>
                  Turn Off on This Device
                </Button>
              ) : (
                <Button size="sm" variant="secondary" icon={Bell} loading={busyPush} onClick={handleEnablePush}>
                  Enable Push Alerts
                </Button>
              )}
            </div>
          )}
        </Card>

        {/* Header + Mark All Read */}
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-black uppercase tracking-wider text-[var(--text-secondary)]">
            History {unreadCount > 0 ? `(${unreadCount} unread)` : ''}
          </h2>
          {unreadCount > 0 && (
            <Button size="sm" variant="ghost" icon={CheckCheck} onClick={handleMarkAllRead}>
              Mark all read
            </Button>
          )}
        </div>

        {loading ? (
          <DashboardSkeleton />
        ) : error ? (
          <EmptyState mascot="chaap" expression="warn" title="Could not load notifications" description={error} actionLabel="Retry" onAction={reload} />
        ) : notifications.length === 0 ? (
          <EmptyState
            mascot="tara"
            expression="happy"
            title="No notifications yet"
            description="Print payment reminders appear here automatically whenever you have a pending print balance."
          />
        ) : (
          <div className="space-y-2.5">
            {notifications.map((item) => (
              <Card
                key={item.id}
                padded={false}
                onClick={() => handleOpenNotification(item)}
                className={`flex items-start gap-3 p-3.5 ${
                  item.is_read
                    ? 'opacity-85'
                    : 'border-sky-400 bg-sky-50/50 dark:border-sky-600 dark:bg-sky-950/30'
                }`}
              >
                <span
                  className={`mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    item.is_read
                      ? 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                      : 'bg-sky-500 text-white'
                  }`}
                >
                  <Bell className="h-5 w-5" strokeWidth={2.5} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-black text-[var(--text-primary)]">{item.title}</p>
                    {!item.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-sky-500" aria-label="Unread" />}
                  </div>
                  <p className="mt-0.5 text-xs font-semibold text-[var(--text-secondary)]">{item.message}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] font-bold text-[var(--text-muted)]">
                    <StatusBadge status="partial" label={formatINR(item.pending_amount_paise)} />
                    <span>{NOTIFICATION_KIND_LABELS[item.kind] || item.kind}</span>
                    <span>•</span>
                    <span>{formatIstDate(item.created_at)}</span>
                    <span>{formatIstTime(item.created_at)}</span>
                  </div>
                </div>
                <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-[var(--text-muted)]" />
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
