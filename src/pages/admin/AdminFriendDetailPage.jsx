import { useCallback, useEffect, useState } from 'react';
import { Printer, Banknote, Trash2, FileText, CheckCircle2 } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { AvatarBadge } from '../../components/characters/AvatarBadge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { DashboardSkeleton } from '../../components/ui/Skeleton';
import { AddPrintModal, RecordPaymentModal } from '../../components/admin/PrintModals';
import { useToast } from '../../context/ToastContext';
import { formatINR } from '../../lib/money';
import { formatShortDate } from '../../lib/dates';
import {
  fetchAdminSettings,
  fetchPrintPayments,
  fetchPrintRecords,
  fetchPrintSummaries,
  softDeletePrintRecord,
} from '../../lib/api';

export function AdminFriendDetailPage({ friendId }) {
  const toast = useToast();
  const [summary, setSummary] = useState(null);
  const [prints, setPrints] = useState([]);
  const [payments, setPayments] = useState([]);
  const [defaultRate, setDefaultRate] = useState(200);
  const [tab, setTab] = useState('prints');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [printOpen, setPrintOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);

  const [refreshTick, setRefreshTick] = useState(0);
  const reload = useCallback(() => setRefreshTick((t) => t + 1), []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchPrintSummaries(friendId),
      fetchPrintRecords({ friendId, limit: 200 }),
      fetchPrintPayments({ friendId, limit: 200 }),
      fetchAdminSettings(),
    ])
      .then(([sums, prRes, payRes, settings]) => {
        if (!active) return;
        if (!sums || sums.length === 0) {
          setError('Friend account not found.');
          setSummary(null);
        } else {
          setError('');
          setSummary(sums[0]);
        }
        setPrints(prRes.rows || []);
        setPayments(payRes.rows || []);
        setDefaultRate(settings?.default_price_per_page_paise ?? 200);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Failed to load friend account.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [friendId, refreshTick]);

  const handleDeletePrint = async (rec) => {
    if (!window.confirm(`Remove print record "${rec.description}" (${formatINR(rec.total_paise)})? Audit history will be preserved.`)) {
      return;
    }
    try {
      await softDeletePrintRecord(rec.id);
      toast.success('Print record removed.');
      reload();
    } catch (err) {
      toast.error(err.message || 'Could not remove record.');
    }
  };

  return (
    <AppShell
      title={summary?.display_name || 'Friend Account'}
      subtitle="Printing Account Details"
      backTo="/print"
    >
      {loading ? (
        <DashboardSkeleton />
      ) : error || !summary ? (
        <EmptyState
          mascot="chaap"
          expression="warn"
          title="Account unavailable"
          description={error || 'Friend not found.'}
        />
      ) : (
        <div className="space-y-5">
          {/* Friend profile header card */}
          <Card className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <AvatarBadge
                  avatarKey={summary.avatar_key}
                  avatarColor={summary.avatar_color}
                  size={58}
                  expression={summary.pending_paise === 0 ? 'happy' : 'idle'}
                />
                <div className="min-w-0">
                  <h2 className="truncate text-xl font-black text-[var(--text-primary)]">
                    {summary.display_name}
                  </h2>
                  <p className="truncate text-xs font-bold text-[var(--text-muted)]">{summary.email}</p>
                </div>
              </div>
              <StatusBadge status={summary.payment_status} />
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-2xl bg-[var(--bg-subtle)] p-3 text-center">
                <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">Pending</p>
                <p className="mt-0.5 text-lg font-black text-amber-600 dark:text-amber-400">
                  {formatINR(summary.pending_paise)}
                </p>
              </div>
              <div className="rounded-2xl bg-[var(--bg-subtle)] p-3 text-center">
                <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">Lifetime Billed</p>
                <p className="mt-0.5 text-lg font-black text-[var(--text-primary)]">
                  {formatINR(summary.lifetime_charges_paise)}
                </p>
              </div>
              <div className="rounded-2xl bg-[var(--bg-subtle)] p-3 text-center">
                <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">Total Paid</p>
                <p className="mt-0.5 text-lg font-black text-emerald-600 dark:text-emerald-400">
                  {formatINR(summary.total_paid_paise)}
                </p>
              </div>
              <div className="rounded-2xl bg-[var(--bg-subtle)] p-3 text-center">
                <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">Pages</p>
                <p className="mt-0.5 text-lg font-black text-sky-600 dark:text-sky-400">
                  {summary.total_pages}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Button variant="secondary" icon={Printer} onClick={() => setPrintOpen(true)}>
                Add Print
              </Button>
              <Button
                variant="primary"
                icon={Banknote}
                disabled={summary.pending_paise <= 0}
                onClick={() => setPaymentOpen(true)}
              >
                Record Payment
              </Button>
            </div>
          </Card>

          {/* Tabs: Print History / Payment History */}
          <div className="grid grid-cols-2 gap-2 rounded-2xl bg-[var(--bg-subtle)] p-1.5">
            <button
              type="button"
              onClick={() => setTab('prints')}
              className={`cursor-pointer rounded-xl py-2.5 text-xs font-extrabold uppercase tracking-wide transition-colors ${
                tab === 'prints'
                  ? 'bg-[var(--bg-card)] text-sky-600 shadow-sm dark:text-sky-400'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              Print History ({prints.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('payments')}
              className={`cursor-pointer rounded-xl py-2.5 text-xs font-extrabold uppercase tracking-wide transition-colors ${
                tab === 'payments'
                  ? 'bg-[var(--bg-card)] text-emerald-600 shadow-sm dark:text-emerald-400'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              Payments ({payments.length})
            </button>
          </div>

          {tab === 'prints' ? (
            prints.length === 0 ? (
              <EmptyState
                mascot="chaap"
                title="No print jobs yet"
                description="Add a print charge for this friend whenever they print pages."
                actionLabel="Add Print"
                onAction={() => setPrintOpen(true)}
              />
            ) : (
              <div className="space-y-2.5">
                {prints.map((rec) => (
                  <Card key={rec.id} padded={false} className="flex items-center gap-3 p-3.5">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-600 dark:bg-sky-900/40 dark:text-sky-300">
                      <FileText className="h-5 w-5" strokeWidth={2.4} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-extrabold text-[var(--text-primary)]">
                        {rec.description}
                      </p>
                      <p className="text-xs font-bold text-[var(--text-muted)]">
                        {formatShortDate(rec.print_date)} • {rec.pages} {rec.pages === 1 ? 'page' : 'pages'}
                        {rec.price_per_page_paise !== null ? ` × ${formatINR(rec.price_per_page_paise)}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-black text-[var(--text-primary)]">
                        {formatINR(rec.total_paise)}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleDeletePrint(rec)}
                        className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/40"
                        aria-label="Remove print record"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </Card>
                ))}
              </div>
            )
          ) : payments.length === 0 ? (
            <EmptyState
              mascot="tara"
              title="No payments recorded"
              description="Record cash payments here when this friend pays you."
            />
          ) : (
            <div className="space-y-2.5">
              {payments.map((pay) => (
                <Card key={pay.id} padded={false} className="flex items-center gap-3 p-3.5">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-300">
                    <CheckCircle2 className="h-5 w-5" strokeWidth={2.4} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-extrabold text-[var(--text-primary)]">
                      Cash Payment
                    </p>
                    <p className="truncate text-xs font-bold text-[var(--text-muted)]">
                      {formatShortDate(pay.payment_date)}
                      {pay.note ? ` • ${pay.note}` : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                      {formatINR(pay.amount_paise)}
                    </p>
                    <StatusBadge status={pay.status} />
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      <AddPrintModal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        friends={summary ? [summary] : []}
        defaultFriendId={friendId}
        defaultPricePerPagePaise={defaultRate}
        onSaved={() => {
          reload();
          toast.success('Print record added!');
        }}
      />
      <RecordPaymentModal
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        friends={summary ? [summary] : []}
        defaultFriendId={friendId}
        onSaved={(result) => {
          reload();
          toast.celebrate({
            title: 'Payment Confirmed!',
            subtitle:
              result?.new_pending_paise === 0
                ? 'Balance is completely paid!'
                : `Remaining: ${formatINR(result?.new_pending_paise || 0)}`,
            mascot: 'tara',
          });
        }}
      />
    </AppShell>
  );
}
