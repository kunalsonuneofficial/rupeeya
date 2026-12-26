import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileText, CheckCircle2, Printer } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { AppShell } from '../../components/layout/AppShell';
import { Mascot } from '../../components/characters/Mascots';
import { Card } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { EmptyState } from '../../components/ui/EmptyState';
import { DashboardSkeleton } from '../../components/ui/Skeleton';
import { useAuth } from '../../context/AuthContext';
import { formatINR } from '../../lib/money';
import { formatShortDate, getLastNDays, getLastNMonths, toYearMonth } from '../../lib/dates';
import { fetchPrintPayments, fetchPrintRecords, fetchPrintSummaries } from '../../lib/api';

function RupeeTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-2xl border-2 border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2 text-xs font-bold shadow-lg">
      <p className="text-[var(--text-muted)] mb-1">{label}</p>
      {payload.map((entry, idx) => (
        <p key={idx} style={{ color: entry.color }} className="font-black">
          {entry.name}: {entry.name === 'Pages' ? `${entry.value} pages` : formatINR(Math.round(entry.value * 100))}
        </p>
      ))}
    </div>
  );
}

/**
 * Friend Print Page — strictly read-only, strictly scoped to the signed-in friend.
 * Consolidates the existing Friend Home print dashboard, Print/Payment history tabs,
 * and existing Print graphs & statistics from FriendStatsPage into one dedicated page.
 */
export function FriendPrintPage() {
  const { profile } = useAuth();
  const [tab, setTab] = useState('prints');
  const [summary, setSummary] = useState(null);
  const [prints, setPrints] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const profileId = profile?.id ?? null;
  const [refreshTick, setRefreshTick] = useState(0);
  const reload = useCallback(() => setRefreshTick((t) => t + 1), []);

  useEffect(() => {
    if (!profileId) return;
    let active = true;
    Promise.all([
      fetchPrintSummaries(profileId),
      fetchPrintRecords({ friendId: profileId, limit: 400 }),
      fetchPrintPayments({ friendId: profileId, limit: 400 }),
    ])
      .then(([sums, prRes, payRes]) => {
        if (!active) return;
        setSummary(sums?.[0] || null);
        setPrints(prRes.rows || []);
        setPayments(payRes.rows || []);
        setError('');
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load your printing dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [profileId, refreshTick]);

  const monthTotalPaise = useMemo(() => {
    const ym = toYearMonth();
    return prints
      .filter((r) => String(r.print_date || '').startsWith(ym))
      .reduce((acc, r) => acc + Number(r.total_paise || 0), 0);
  }, [prints]);

  const paidPct =
    summary && Number(summary.lifetime_charges_paise) > 0
      ? Math.round((Number(summary.total_paid_paise) / Number(summary.lifetime_charges_paise)) * 100)
      : 100;

  const monthlyData = useMemo(() => {
    const months = getLastNMonths(6);
    const map = Object.fromEntries(months.map((m) => [m.yearMonth, { charges: 0, paid: 0 }]));
    prints.forEach((p) => {
      const ym = String(p.print_date || '').slice(0, 7);
      if (map[ym]) map[ym].charges += Number(p.total_paise || 0);
    });
    payments.forEach((p) => {
      const ym = String(p.payment_date || '').slice(0, 7);
      if (map[ym] && p.status === 'confirmed') map[ym].paid += Number(p.amount_paise || 0);
    });
    return months.map((m) => ({
      month: m.label,
      Charges: +(map[m.yearMonth].charges / 100).toFixed(2),
      Payments: +(map[m.yearMonth].paid / 100).toFixed(2),
    }));
  }, [prints, payments]);

  const dailyPages = useMemo(() => {
    const days = getLastNDays(14);
    const map = Object.fromEntries(days.map((d) => [d.date, 0]));
    prints.forEach((p) => {
      if (p.print_date in map) map[p.print_date] += Number(p.pages || 0);
    });
    return days.map((d) => ({
      label: d.label.split(' ')[0],
      Pages: map[d.date],
    }));
  }, [prints]);

  return (
    <AppShell title="My Print Dashboard" subtitle="Chaap Print Summary & History">
      {loading ? (
        <DashboardSkeleton />
      ) : error ? (
        <EmptyState
          mascot="chaap"
          expression="warn"
          title="Could not load print dashboard"
          description={error}
          actionLabel="Retry"
          onAction={reload}
        />
      ) : (
        <div className="space-y-5">
          {/* Hero Pending Payment Card (moved from Friend Home) */}
          <Card
            className={`text-white ${
              (summary?.pending_paise || 0) > 0
                ? 'border-amber-400 bg-gradient-to-br from-amber-500 to-orange-500 border-b-orange-700'
                : 'border-emerald-400 bg-gradient-to-br from-emerald-500 to-emerald-600 border-b-emerald-700'
            }`}
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-white/85">
                  Current Pending Balance
                </p>
                <p className="mt-1 text-3xl sm:text-4xl font-black">
                  {formatINR(summary?.pending_paise || 0)}
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <span className="rounded-full bg-white/25 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide">
                    {summary?.payment_status === 'partial'
                      ? 'Partially Paid'
                      : summary?.payment_status === 'pending'
                        ? 'Payment Pending'
                        : 'All Paid Up'}
                  </span>
                </div>
              </div>
              <Mascot
                name={profile?.avatar_key || 'chaap'}
                expression={(summary?.pending_paise || 0) > 0 ? 'idle' : 'celebrate'}
                size={88}
              />
            </div>
          </Card>

          {/* Paid Progress Bar (moved from Friend Home) */}
          {(summary?.lifetime_charges_paise || 0) > 0 && (
            <Card className="space-y-2">
              <div className="flex items-center justify-between text-xs font-extrabold">
                <span className="text-[var(--text-secondary)]">Paid Progress</span>
                <span className="text-emerald-600 dark:text-emerald-400">{paidPct}%</span>
              </div>
              <ProgressBar value={paidPct} tone={paidPct === 100 ? 'emerald' : 'sky'} />
              <p className="text-[11px] font-bold text-[var(--text-muted)]">
                {formatINR(summary?.total_paid_paise || 0)} paid of {formatINR(summary?.lifetime_charges_paise || 0)} total print charges
              </p>
            </Card>
          )}

          {/* Print Summary KPI Cards (moved from Friend Home) */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Card padded={false} className="p-3.5">
              <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">Total Print Charges</p>
              <p className="mt-1 text-lg font-black text-[var(--text-primary)]">{formatINR(summary?.lifetime_charges_paise || 0)}</p>
            </Card>
            <Card padded={false} className="p-3.5">
              <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">Total Payments</p>
              <p className="mt-1 text-lg font-black text-emerald-600 dark:text-emerald-400">{formatINR(summary?.total_paid_paise || 0)}</p>
            </Card>
            <Card padded={false} className="p-3.5">
              <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">This Month</p>
              <p className="mt-1 text-lg font-black text-purple-600 dark:text-purple-400">{formatINR(monthTotalPaise)}</p>
            </Card>
            <Card padded={false} className="p-3.5">
              <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">Total Pages</p>
              <p className="mt-1 text-lg font-black text-sky-600 dark:text-sky-400">{summary?.total_pages || 0}</p>
            </Card>
          </div>

          {/* Print History & Payment History Tabs */}
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 rounded-2xl bg-[var(--bg-subtle)] p-1.5">
              <button
                type="button"
                onClick={() => setTab('prints')}
                className={`cursor-pointer rounded-xl py-2.5 text-xs font-extrabold uppercase tracking-wide ${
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
                className={`cursor-pointer rounded-xl py-2.5 text-xs font-extrabold uppercase tracking-wide ${
                  tab === 'payments'
                    ? 'bg-[var(--bg-card)] text-emerald-600 shadow-sm dark:text-emerald-400'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                Payment History ({payments.length})
              </button>
            </div>

            {tab === 'prints' ? (
              prints.length === 0 ? (
                <EmptyState
                  mascot="chaap"
                  expression="wave"
                  title="No prints recorded yet"
                  description="Whenever the admin logs a print job for you, it will appear right here automatically."
                />
              ) : (
                <div className="space-y-2.5">
                  {prints.map((rec) => (
                    <Card key={rec.id} padded={false} className="flex items-center gap-3 p-3.5">
                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-600 dark:bg-sky-900/40 dark:text-sky-300">
                        <FileText className="h-5 w-5" strokeWidth={2.4} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-extrabold text-[var(--text-primary)]">{rec.description}</p>
                        <p className="text-xs font-bold text-[var(--text-muted)]">
                          {formatShortDate(rec.print_date)} • {rec.pages} {rec.pages === 1 ? 'page' : 'pages'}
                        </p>
                      </div>
                      <p className="text-sm font-black text-[var(--text-primary)]">{formatINR(rec.total_paise)}</p>
                    </Card>
                  ))}
                </div>
              )
            ) : payments.length === 0 ? (
              <EmptyState mascot="tara" title="No payments yet" description="Cash payments confirmed by the admin appear here." />
            ) : (
              <div className="space-y-2.5">
                {payments.map((pay) => (
                  <Card key={pay.id} padded={false} className="flex items-center gap-3 p-3.5">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-300">
                      <CheckCircle2 className="h-5 w-5" strokeWidth={2.4} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-extrabold text-[var(--text-primary)]">Cash Payment</p>
                      <p className="truncate text-xs font-bold text-[var(--text-muted)]">
                        {formatShortDate(pay.payment_date)}{pay.note ? ` • ${pay.note}` : ''}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-black text-emerald-600 dark:text-emerald-400">{formatINR(pay.amount_paise)}</p>
                      <StatusBadge status={pay.status} />
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>

          {/* Print Graphs & Statistics (reused from FriendStatsPage) */}
          <div className="space-y-4">
            <Card className="border-purple-300 bg-gradient-to-br from-purple-500 to-purple-600 text-white border-b-purple-700">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-wider text-purple-100">
                    Lifetime Printing Total
                  </p>
                  <p className="mt-1 text-3xl font-black">{formatINR(summary?.lifetime_charges_paise || 0)}</p>
                  <p className="mt-1 text-xs font-bold text-purple-100">
                    {summary?.total_pages || 0} pages printed across {summary?.print_count || 0} jobs
                  </p>
                </div>
                <Mascot name="ank" expression="happy" size={82} />
              </div>
            </Card>

            <Card>
              <h3 className="mb-3 text-sm font-black text-[var(--text-primary)]">Monthly Charges vs Payments</h3>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyData}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fontWeight: 700 }} />
                    <YAxis tick={{ fontSize: 11, fontWeight: 700 }} width={44} />
                    <Tooltip content={<RupeeTip />} />
                    <Bar dataKey="Charges" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="Payments" fill="#10b981" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card>
              <h3 className="mb-3 text-sm font-black text-[var(--text-primary)]">Daily Pages Printed (Last 14 Days)</h3>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={dailyPages}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fontWeight: 700 }} />
                    <YAxis tick={{ fontSize: 11, fontWeight: 700 }} width={34} allowDecimals={false} />
                    <Tooltip content={<RupeeTip />} />
                    <Line type="monotone" dataKey="Pages" stroke="#8b5cf6" strokeWidth={3} dot={{ r: 3.5 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <p className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-[var(--text-muted)]">
            <Printer className="h-3.5 w-3.5" />
            Records are managed by the admin for accuracy.
          </p>
        </div>
      )}
    </AppShell>
  );
}
