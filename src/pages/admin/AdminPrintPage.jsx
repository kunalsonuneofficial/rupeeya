import { useCallback, useEffect, useMemo, useState } from 'react';
import { Printer, Banknote, Search, Users, ChevronRight } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { AvatarBadge } from '../../components/characters/AvatarBadge';
import { Mascot } from '../../components/characters/Mascots';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { DashboardSkeleton } from '../../components/ui/Skeleton';
import { AddPrintModal, RecordPaymentModal } from '../../components/admin/PrintModals';
import { useToast } from '../../context/ToastContext';
import { useRouter } from '../../lib/router';
import { formatINR } from '../../lib/money';
import { fetchAdminSettings, fetchPrintSummaries } from '../../lib/api';

export function AdminPrintPage() {
  const { navigate } = useRouter();
  const toast = useToast();

  const [summaries, setSummaries] = useState([]);
  const [defaultRate, setDefaultRate] = useState(200);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'partial' | 'paid'
  const [printOpen, setPrintOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);

  const [refreshTick, setRefreshTick] = useState(0);
  const reload = useCallback(() => setRefreshTick((t) => t + 1), []);

  useEffect(() => {
    let active = true;
    Promise.all([fetchPrintSummaries(), fetchAdminSettings()])
      .then(([rows, settings]) => {
        if (!active) return;
        setSummaries(rows);
        setDefaultRate(settings?.default_price_per_page_paise ?? 200);
        setError('');
      })
      .catch((err) => {
        if (active) setError(err.message || 'Failed to load printing accounts.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const totals = useMemo(() => {
    return summaries.reduce(
      (acc, s) => {
        acc.charges += Number(s.lifetime_charges_paise || 0);
        acc.paid += Number(s.total_paid_paise || 0);
        acc.pending += Number(s.pending_paise || 0);
        acc.pages += Number(s.total_pages || 0);
        return acc;
      },
      { charges: 0, paid: 0, pending: 0, pages: 0 }
    );
  }, [summaries]);

  const filtered = useMemo(() => {
    return summaries.filter((s) => {
      if (statusFilter !== 'all' && s.payment_status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          s.display_name?.toLowerCase().includes(q) ||
          s.email?.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [summaries, statusFilter, search]);

  return (
    <AppShell title="Print Management" subtitle="Chaap Studio">
      {loading ? (
        <DashboardSkeleton />
      ) : error ? (
        <EmptyState
          mascot="chaap"
          expression="warn"
          title="Could not load printing data"
          description={error}
          actionLabel="Retry"
          onAction={reload}
        />
      ) : (
        <div className="space-y-5">
          {/* Hero summary banner */}
          <Card className="border-sky-300 bg-gradient-to-br from-sky-500 to-sky-600 text-white border-b-sky-700">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-sky-100">
                  Total Pending Payments
                </p>
                <p className="mt-1 text-3xl sm:text-4xl font-black">
                  {formatINR(totals.pending)}
                </p>
                <p className="mt-1 text-xs font-bold text-sky-100">
                  {totals.pages.toLocaleString('en-IN')} pages printed across {summaries.length} friend{summaries.length === 1 ? '' : 's'}
                </p>
              </div>
              <Mascot name="chaap" expression={totals.pending > 0 ? 'idle' : 'celebrate'} size={86} />
            </div>
          </Card>

          {/* Summary KPI tiles */}
          <div className="grid grid-cols-3 gap-2.5">
            <Card padded={false} className="p-3 text-center">
              <Users className="mx-auto h-4 w-4 text-sky-500 mb-1" />
              <p className="text-lg font-black text-[var(--text-primary)]">{summaries.length}</p>
              <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">Friends</p>
            </Card>
            <Card padded={false} className="p-3 text-center">
              <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">Total Billed</p>
              <p className="mt-1 text-base sm:text-lg font-black text-[var(--text-primary)]">{formatINR(totals.charges)}</p>
            </Card>
            <Card padded={false} className="p-3 text-center">
              <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">Collected</p>
              <p className="mt-1 text-base sm:text-lg font-black text-emerald-600 dark:text-emerald-400">{formatINR(totals.paid)}</p>
            </Card>
          </div>

          {/* Quick action buttons */}
          <div className="grid grid-cols-2 gap-3">
            <Button
              variant="secondary"
              size="lg"
              icon={Printer}
              disabled={summaries.length === 0}
              onClick={() => setPrintOpen(true)}
            >
              Add Print
            </Button>
            <Button
              variant="primary"
              size="lg"
              icon={Banknote}
              disabled={totals.pending <= 0}
              onClick={() => setPaymentOpen(true)}
            >
              Record Payment
            </Button>
          </div>

          {/* Search & Status filter chips */}
          {summaries.length > 0 && (
            <div className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[var(--text-muted)]" />
                <input
                  type="search"
                  placeholder="Search friends by name or email..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full rounded-2xl border-2 border-[var(--border-card)] bg-[var(--bg-card)] py-2.5 pl-10 pr-4 text-sm font-bold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-sky-500 focus:outline-none min-h-[44px]"
                />
              </div>

              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {[
                  { key: 'all', label: 'All' },
                  { key: 'pending', label: 'Pending' },
                  { key: 'partial', label: 'Partially Paid' },
                  { key: 'paid', label: 'Paid' },
                ].map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => setStatusFilter(chip.key)}
                    className={`cursor-pointer whitespace-nowrap rounded-full border-2 px-3.5 py-1.5 text-xs font-extrabold transition-colors ${
                      statusFilter === chip.key
                        ? 'border-sky-500 bg-sky-500 text-white'
                        : 'border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Friend cards */}
          {summaries.length === 0 ? (
            <EmptyState
              mascot="chaap"
              expression="wave"
              title="No printing friends yet"
              description="Share the Rupeeya signup link with your friends. Once they register, they’ll appear right here!"
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              mascot="chaap"
              expression="idle"
              title="No matching friends"
              description="Try clearing your search or changing the status filter."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {filtered.map((friend) => (
                <Card
                  key={friend.friend_id}
                  onClick={() => navigate(`/print/${friend.friend_id}`)}
                  className="flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <AvatarBadge
                        avatarKey={friend.avatar_key}
                        avatarColor={friend.avatar_color}
                        size={46}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-base font-black text-[var(--text-primary)]">
                          {friend.display_name}
                        </p>
                        <p className="truncate text-xs font-semibold text-[var(--text-muted)]">
                          {friend.total_pages} pages printed
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <StatusBadge status={friend.payment_status} />
                      <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[var(--bg-subtle)] p-2.5 text-center">
                    <div>
                      <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">Lifetime</p>
                      <p className="text-xs font-black text-[var(--text-primary)]">
                        {formatINR(friend.lifetime_charges_paise)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">Paid</p>
                      <p className="text-xs font-black text-emerald-600 dark:text-emerald-400">
                        {formatINR(friend.total_paid_paise)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">Pending</p>
                      <p className="text-xs font-black text-amber-600 dark:text-amber-400">
                        {formatINR(friend.pending_paise)}
                      </p>
                    </div>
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
        friends={summaries}
        defaultPricePerPagePaise={defaultRate}
        onSaved={() => {
          reload();
          toast.success('Print record saved!');
        }}
      />

      <RecordPaymentModal
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        friends={summaries}
        onSaved={(result, friend) => {
          reload();
          if (result?.duplicate) {
            toast.info('Payment was already recorded (duplicate prevented).');
          } else {
            toast.celebrate({
              title: 'Payment Recorded!',
              subtitle:
                result?.new_pending_paise === 0
                  ? `${friend?.display_name || 'Friend'} is now completely settled!`
                  : `Remaining balance: ${formatINR(result?.new_pending_paise || 0)}`,
              mascot: 'tara',
            });
          }
        }}
      />
    </AppShell>
  );
}
