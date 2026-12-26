import { useCallback, useEffect, useState } from 'react';
import { Bell, Send, Users, Clock, Smartphone, CheckCircle2, AlertCircle } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { AvatarBadge } from '../../components/characters/AvatarBadge';
import { Mascot } from '../../components/characters/Mascots';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input, Textarea } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { DashboardSkeleton } from '../../components/ui/Skeleton';
import { useToast } from '../../context/ToastContext';
import { formatINR } from '../../lib/money';
import {
  NOTIFICATION_KIND_LABELS,
  NOTIFICATION_STATUS_LABELS,
  formatIstDate,
  formatIstDateTime,
  formatIstTime,
} from '../../lib/notifications';
import {
  fetchAdminNotificationHistory,
  fetchAdminNotificationOverview,
  sendManualPrintNotification,
} from '../../lib/api';

const STATUS_BADGE_MAP = {
  sent: 'paid',
  partial: 'partial',
  in_app_only: 'budget_addition',
  failed: 'pending',
};

export function AdminNotificationsPage() {
  const toast = useToast();

  const [eligible, setEligible] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [composeOpen, setComposeOpen] = useState(false);
  const [sendMode, setSendMode] = useState('all'); // 'single' | 'all'
  const [targetFriend, setTargetFriend] = useState(null);
  const [title, setTitle] = useState('Print Payment Reminder');
  const [message, setMessage] = useState(
    'Your print account has an outstanding balance of {pending_amount}. Please clear your pending payment.'
  );
  const [sending, setSending] = useState(false);

  const [refreshTick, setRefreshTick] = useState(0);
  const reload = useCallback(() => setRefreshTick((t) => t + 1), []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchAdminNotificationOverview(),
      fetchAdminNotificationHistory(80),
    ])
      .then(([ov, hist]) => {
        if (!active) return;
        setEligible(ov || []);
        setHistory(hist || []);
        setError('');
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load notifications.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const openSingleCompose = (friend) => {
    setSendMode('single');
    setTargetFriend(friend);
    setTitle('Print Payment Reminder');
    setMessage(
      'Your print account has an outstanding balance of {pending_amount}. Please clear your pending payment.'
    );
    setComposeOpen(true);
  };

  const openAllCompose = () => {
    setSendMode('all');
    setTargetFriend(null);
    setTitle('Print Payment Reminder');
    setMessage(
      'Your print account has an outstanding balance of {pending_amount}. Please clear your pending payment.'
    );
    setComposeOpen(true);
  };

  const recipientCount = sendMode === 'single' ? (targetFriend ? 1 : 0) : eligible.length;

  const handleSend = async (e) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      toast.error('Please enter both a title and message.');
      return;
    }
    if (recipientCount === 0) {
      toast.error('No eligible Friends with pending balances.');
      return;
    }
    setSending(true);
    try {
      const res = await sendManualPrintNotification({
        mode: sendMode,
        recipientId: sendMode === 'single' ? targetFriend?.friend_id : undefined,
        title: title.trim(),
        message: message.trim(),
      });
      toast.celebrate({
        title: 'Notifications Sent!',
        subtitle: `Sent to ${res.recipientCount} friend${res.recipientCount === 1 ? '' : 's'} (${res.sentPush} push, ${res.inAppOnly} in-app).`,
        mascot: 'tara',
      });
      setComposeOpen(false);
      reload();
    } catch (err) {
      toast.error(err.message || 'Could not send notification.');
    } finally {
      setSending(false);
    }
  };

  const pushReadyCount = eligible.filter((f) => Number(f.active_push_devices || 0) > 0).length;

  return (
    <AppShell title="Notifications" subtitle="Print Payment Reminders">
      {loading ? (
        <DashboardSkeleton />
      ) : error ? (
        <EmptyState
          mascot="chaap"
          expression="warn"
          title="Could not load notifications"
          description={error}
          actionLabel="Retry"
          onAction={reload}
        />
      ) : (
        <div className="space-y-5">
          {/* Summary Banner */}
          <Card className="border-sky-300 bg-gradient-to-br from-sky-500 to-emerald-500 text-white border-b-emerald-700">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-white/85">
                  Daily Auto-Schedule
                </p>
                <p className="mt-1 text-xl font-black">9:00 AM & 6:00 PM IST</p>
                <p className="mt-1 text-xs font-bold text-white/90">
                  {eligible.length} friend{eligible.length === 1 ? '' : 's'} pending • {pushReadyCount} with Android push active
                </p>
              </div>
              <Mascot name="chaap" expression={eligible.length > 0 ? 'happy' : 'celebrate'} size={78} />
            </div>
          </Card>

          {/* Send to All Eligible Action */}
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider text-[var(--text-secondary)]">
                Pending Friends ({eligible.length})
              </h2>
              <p className="text-[11px] font-bold text-[var(--text-muted)]">
                Only Friends with balance &gt; ₹0 can receive notifications.
              </p>
            </div>
            <Button
              size="sm"
              icon={Send}
              disabled={eligible.length === 0}
              onClick={openAllCompose}
            >
              Notify All ({eligible.length})
            </Button>
          </div>

          {/* Pending Friends List */}
          {eligible.length === 0 ? (
            <EmptyState
              mascot="tara"
              expression="celebrate"
              title="All balances cleared!"
              description="No Friends currently have a pending print balance, so no reminders will be sent."
            />
          ) : (
            <div className="space-y-2.5">
              {eligible.map((f) => {
                const hasPush = Number(f.active_push_devices || 0) > 0;
                return (
                  <Card key={f.friend_id} padded={false} className="flex items-center gap-3 p-3.5">
                    <AvatarBadge avatarKey={f.avatar_key} avatarColor={f.avatar_color} size={44} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-black text-[var(--text-primary)]">{f.display_name}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[var(--text-muted)]">
                        <span className="text-amber-600 dark:text-amber-400 font-black">
                          {formatINR(f.pending_paise)} due
                        </span>
                        <span>•</span>
                        <span className={`inline-flex items-center gap-1 ${hasPush ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--text-muted)]'}`}>
                          <Smartphone className="h-3 w-3" />
                          {hasPush ? `Push Active (${f.active_push_devices})` : 'In-App Only'}
                        </span>
                      </div>
                      <p className="mt-0.5 flex items-center gap-1 text-[10px] font-bold text-[var(--text-muted)]">
                        <Clock className="h-3 w-3" />
                        Last sent: {formatIstDateTime(f.last_notification_at)}
                      </p>
                    </div>
                    <Button size="sm" variant="secondary" icon={Send} onClick={() => openSingleCompose(f)}>
                      Send
                    </Button>
                  </Card>
                );
              })}
            </div>
          )}

          {/* Notification History */}
          <div>
            <h2 className="mb-2.5 flex items-center gap-2 text-sm font-black uppercase tracking-wider text-[var(--text-secondary)]">
              <Bell className="h-4 w-4 text-sky-500" />
              Notification History ({history.length})
            </h2>

            {history.length === 0 ? (
              <EmptyState
                mascot="munshi"
                title="No notifications sent yet"
                description="Automatic 9 AM / 6 PM IST reminders and manual notifications will appear here."
              />
            ) : (
              <div className="space-y-2.5">
                {history.map((item) => (
                  <Card key={item.id} padded={false} className="space-y-1.5 p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-black text-[var(--text-primary)]">
                          {item.recipient_name} • {item.title}
                        </p>
                        <p className="mt-0.5 text-xs font-semibold text-[var(--text-secondary)]">
                          {item.message}
                        </p>
                      </div>
                      <StatusBadge
                        status={STATUS_BADGE_MAP[item.delivery_status] || 'pending'}
                        label={NOTIFICATION_STATUS_LABELS[item.delivery_status] || item.delivery_status}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-bold text-[var(--text-muted)]">
                      <span className="text-amber-600 dark:text-amber-400">
                        {formatINR(item.pending_amount_paise)}
                      </span>
                      <span>{NOTIFICATION_KIND_LABELS[item.kind] || item.kind}</span>
                      <span>{formatIstDate(item.created_at)}</span>
                      <span>{formatIstTime(item.created_at)}</span>
                      {item.is_read && (
                        <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" /> Read
                        </span>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Custom Notification Composer Modal */}
      <Modal
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        title={sendMode === 'single' ? `Notify ${targetFriend?.display_name || 'Friend'}` : 'Notify All Pending Friends'}
        subtitle="Balances are re-checked on the server immediately before sending."
      >
        <form onSubmit={handleSend} className="space-y-4">
          {/* Recipient Count Preview */}
          <div className="flex items-center justify-between rounded-2xl border-2 border-sky-200 bg-sky-50 px-4 py-3 dark:border-sky-800 dark:bg-sky-950/40">
            <span className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-sky-700 dark:text-sky-300">
              <Users className="h-4 w-4" />
              Recipients Preview
            </span>
            <span className="text-sm font-black text-sky-700 dark:text-sky-300">
              {recipientCount} friend{recipientCount === 1 ? '' : 's'}
            </span>
          </div>

          <Input
            label="Notification Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            required
          />

          <Textarea
            label="Message"
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={600}
            required
          />

          <div className="flex gap-2 rounded-2xl bg-[var(--bg-subtle)] p-3 text-[11px] font-bold text-[var(--text-secondary)]">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-500 mt-0.5" />
            <span>
              Tip: Keep <code className="rounded bg-[var(--bg-card)] px-1 font-mono">{'{pending_amount}'}</code> in the message so each Friend automatically receives their own exact pending balance.
            </span>
          </div>

          <div className="flex gap-2.5 pt-1">
            <Button type="button" variant="ghost" onClick={() => setComposeOpen(false)} className="flex-1">
              Cancel
            </Button>
            <Button type="submit" loading={sending} icon={Send} className="flex-1">
              Send ({recipientCount})
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
