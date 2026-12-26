import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { DashboardSkeleton } from '../../components/ui/Skeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { useAuth } from '../../context/AuthContext';
import { formatINR } from '../../lib/money';
import { getLastNDays, getLastNMonths } from '../../lib/dates';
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

export function FriendStatsPage() {
  const { profile } = useAuth();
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
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [profileId, refreshTick]);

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
    <AppShell title="My Statistics" subtitle="Ank Printing Insights">
      {loading ? (
        <DashboardSkeleton />
      ) : error ? (
        <EmptyState mascot="ank" expression="warn" title="Could not load stats" description={error} actionLabel="Retry" onAction={reload} />
      ) : (
        <div className="space-y-5">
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
      )}
    </AppShell>
  );
}
