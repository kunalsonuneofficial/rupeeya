import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { AppShell } from '../../components/layout/AppShell';
import { Mascot } from '../../components/characters/Mascots';
import { Card } from '../../components/ui/Card';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { DashboardSkeleton } from '../../components/ui/Skeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { CATEGORY_COLOR_MAP } from '../../components/characters/CategoryIcon';
import { useAuth } from '../../context/AuthContext';
import { formatINR, computeMonthlyBudgetStats } from '../../lib/money';
import { getLastNDays, getLastNMonths, toLocalDateString, toYearMonth } from '../../lib/dates';
import {
  fetchAllTransactionsSince,
  fetchPersonalFinanceSummary,
  fetchPrintRecords,
  fetchPrintSummaries,
} from '../../lib/api';

const CHART_COLORS = ['#10b981', '#0ea5e9', '#8b5cf6', '#f59e0b', '#f43f5e', '#ec4899', '#64748b'];

function RupeeTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-2xl border-2 border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2 shadow-lg text-xs font-bold">
      <p className="text-[var(--text-muted)] mb-1">{label}</p>
      {payload.map((entry, idx) => (
        <p key={idx} style={{ color: entry.color }} className="font-black">
          {entry.name}: {formatINR(Math.round(Number(entry.value) * 100))}
        </p>
      ))}
    </div>
  );
}

export function AdminStatsPage({ showPrintTab = true }) {
  const { profile } = useAuth();
  const profileId = profile?.id ?? null;

  const [section, setSection] = useState('finance'); // 'finance' | 'print'
  const [summary, setSummary] = useState(null);
  const [txRows, setTxRows] = useState([]);
  const [printSummaries, setPrintSummaries] = useState([]);
  const [printRows, setPrintRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [refreshTick, setRefreshTick] = useState(0);
  const reload = useCallback(() => setRefreshTick((t) => t + 1), []);

  useEffect(() => {
    if (!profileId) return;
    let active = true;
    const sixMonthsAgo = getLastNMonths(6)[0].yearMonth + '-01';
    const tasks = [
      fetchPersonalFinanceSummary(toLocalDateString(), toYearMonth()),
      fetchAllTransactionsSince(sixMonthsAgo, profileId),
    ];
    if (showPrintTab) {
      tasks.push(fetchPrintSummaries(), fetchPrintRecords({ limit: 500 }));
    }
    Promise.all(tasks)
      .then(([sum, txs, pSums = [], pRecs = { rows: [] }]) => {
        if (!active) return;
        setSummary(sum);
        setTxRows(txs);
        setPrintSummaries(pSums);
        setPrintRows(pRecs.rows || []);
        setError('');
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load statistics.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [profileId, showPrintTab, refreshTick]);

  // Daily spending trend (last 14 days)
  const dailyData = useMemo(() => {
    const days = getLastNDays(14);
    const map = Object.fromEntries(days.map((d) => [d.date, 0]));
    txRows.forEach((tx) => {
      if (tx.type === 'expense' && tx.transaction_date in map) {
        map[tx.transaction_date] += Number(tx.amount_paise || 0);
      }
    });
    return days.map((d) => ({
      label: d.label.split(' ')[0],
      fullDate: d.label,
      Spent: +(map[d.date] / 100).toFixed(2),
    }));
  }, [txRows]);

  // Monthly spending & income trend (last 6 months)
  const monthlyFinanceData = useMemo(() => {
    const months = getLastNMonths(6);
    const map = Object.fromEntries(months.map((m) => [m.yearMonth, { income: 0, expense: 0 }]));
    txRows.forEach((tx) => {
      const ym = String(tx.transaction_date || '').slice(0, 7);
      if (!map[ym]) return;
      if (tx.type === 'expense') map[ym].expense += Number(tx.amount_paise || 0);
      else map[ym].income += Number(tx.amount_paise || 0);
    });
    return months.map((m) => ({
      month: m.label,
      Income: +(map[m.yearMonth].income / 100).toFixed(2),
      Expenses: +(map[m.yearMonth].expense / 100).toFixed(2),
    }));
  }, [txRows]);

  // Category-wise spending (current month)
  const categoryData = useMemo(() => {
    const curYm = toYearMonth();
    const map = {};
    txRows.forEach((tx) => {
      if (tx.type !== 'expense') return;
      if (!String(tx.transaction_date || '').startsWith(curYm)) return;
      const name = tx.category?.name || 'Uncategorized';
      const colorKey = tx.category?.color_key || 'slate';
      if (!map[name]) {
        map[name] = {
          name,
          paise: 0,
          color: CATEGORY_COLOR_MAP[colorKey]?.hex || '#64748b',
        };
      }
      map[name].paise += Number(tx.amount_paise || 0);
    });
    return Object.values(map)
      .sort((a, b) => b.paise - a.paise)
      .map((item, i) => ({ ...item, value: +(item.paise / 100).toFixed(2), fill: item.color || CHART_COLORS[i % CHART_COLORS.length] }));
  }, [txRows]);

  // Printing analytics
  const printTotals = useMemo(() => {
    return printSummaries.reduce(
      (acc, s) => {
        acc.charges += Number(s.lifetime_charges_paise || 0);
        acc.paid += Number(s.total_paid_paise || 0);
        acc.pending += Number(s.pending_paise || 0);
        return acc;
      },
      { charges: 0, paid: 0, pending: 0 }
    );
  }, [printSummaries]);

  const monthlyPrintData = useMemo(() => {
    const months = getLastNMonths(6);
    const map = Object.fromEntries(months.map((m) => [m.yearMonth, 0]));
    printRows.forEach((rec) => {
      const ym = String(rec.print_date || '').slice(0, 7);
      if (ym in map) map[ym] += Number(rec.total_paise || 0);
    });
    return months.map((m) => ({
      month: m.label,
      Charges: +(map[m.yearMonth] / 100).toFixed(2),
    }));
  }, [printRows]);

  const friendChartData = useMemo(() => {
    return printSummaries.slice(0, 8).map((s) => ({
      name: s.display_name.split(' ')[0],
      Billed: +(Number(s.lifetime_charges_paise || 0) / 100).toFixed(2),
      Paid: +(Number(s.total_paid_paise || 0) / 100).toFixed(2),
    }));
  }, [printSummaries]);

  const budgetStats = computeMonthlyBudgetStats(
    summary?.monthly_budget_paise || 0,
    summary?.month_expenses_paise || 0
  );

  return (
    <AppShell title="Statistics" subtitle="Ank Analytics">
      {loading ? (
        <DashboardSkeleton />
      ) : error ? (
        <EmptyState mascot="ank" expression="warn" title="Could not load stats" description={error} actionLabel="Retry" onAction={reload} />
      ) : (
        <div className="space-y-5">
          {/* Header Banner */}
          <Card className="border-purple-300 bg-gradient-to-br from-purple-500 to-purple-600 text-white border-b-purple-700">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-purple-100">
                  Insights & Trends
                </p>
                <p className="mt-1 text-2xl font-black">
                  {section === 'finance'
                    ? `${formatINR(summary?.month_expenses_paise || 0)} spent this month`
                    : `${formatINR(printTotals.pending)} pending prints`}
                </p>
                <p className="mt-1 text-xs font-bold text-purple-100">
                  Real-time charts built straight from your database.
                </p>
              </div>
              <Mascot name="ank" expression="happy" size={82} />
            </div>
          </Card>

          {/* Toggle Finance vs Printing (Admin only) */}
          {showPrintTab && (
            <div className="grid grid-cols-2 gap-2 rounded-2xl bg-[var(--bg-subtle)] p-1.5">
              <button
                type="button"
                onClick={() => setSection('finance')}
                className={`cursor-pointer rounded-xl py-2.5 text-xs font-extrabold uppercase tracking-wide ${
                  section === 'finance'
                    ? 'bg-[var(--bg-card)] text-purple-600 shadow-sm dark:text-purple-400'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                Personal Finance
              </button>
              <button
                type="button"
                onClick={() => setSection('print')}
                className={`cursor-pointer rounded-xl py-2.5 text-xs font-extrabold uppercase tracking-wide ${
                  section === 'print'
                    ? 'bg-[var(--bg-card)] text-sky-600 shadow-sm dark:text-sky-400'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                Printing Analytics
              </button>
            </div>
          )}

          {section === 'finance' || !showPrintTab ? (
            <div className="space-y-5">
              {/* Period KPI Grid */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[
                  { label: 'Today', val: summary?.today_expenses_paise || 0 },
                  { label: 'This Week', val: summary?.week_expenses_paise || 0 },
                  { label: 'This Month', val: summary?.month_expenses_paise || 0 },
                  { label: 'This Year', val: summary?.year_expenses_paise || 0 },
                  { label: 'Lifetime', val: summary?.lifetime_expenses_paise || 0 },
                ].map((k) => (
                  <Card key={k.label} padded={false} className="p-3.5 text-center">
                    <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">{k.label}</p>
                    <p className="mt-1 text-base font-black text-rose-600 dark:text-rose-400">{formatINR(k.val)}</p>
                  </Card>
                ))}
              </div>

              {/* Income vs Budget Adds vs Balance */}
              <div className="grid grid-cols-3 gap-3">
                <Card padded={false} className="p-3.5 text-center">
                  <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">Income</p>
                  <p className="mt-1 text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400">
                    {formatINR(summary?.total_income_paise || 0)}
                  </p>
                </Card>
                <Card padded={false} className="p-3.5 text-center">
                  <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">Budget Adds</p>
                  <p className="mt-1 text-sm sm:text-base font-black text-sky-600 dark:text-sky-400">
                    {formatINR(summary?.total_budget_additions_paise || 0)}
                  </p>
                </Card>
                <Card padded={false} className="p-3.5 text-center">
                  <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">Available</p>
                  <p className="mt-1 text-sm sm:text-base font-black text-[var(--text-primary)]">
                    {formatINR(summary?.available_balance_paise || 0)}
                  </p>
                </Card>
              </div>

              {/* Budget utilization */}
              {budgetStats.budgetPaise > 0 && (
                <Card className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-black text-[var(--text-primary)]">Monthly Budget Utilization</h3>
                    <span className="text-sm font-black text-purple-600 dark:text-purple-400">{budgetStats.utilizationPct}%</span>
                  </div>
                  <ProgressBar value={budgetStats.utilizationPct} />
                  <p className="text-xs font-bold text-[var(--text-muted)]">
                    {formatINR(budgetStats.spentPaise)} of {formatINR(budgetStats.budgetPaise)} used this month.
                  </p>
                </Card>
              )}

              {/* Daily Spending Trend */}
              <Card>
                <h3 className="mb-3 text-sm font-black text-[var(--text-primary)]">Daily Spending (Last 14 Days)</h3>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={dailyData}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fontWeight: 700 }} />
                      <YAxis tick={{ fontSize: 11, fontWeight: 700 }} width={42} />
                      <Tooltip content={<RupeeTooltip />} />
                      <Line type="monotone" dataKey="Spent" stroke="#f43f5e" strokeWidth={3} dot={{ r: 3.5 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              {/* Monthly Income vs Expenses */}
              <Card>
                <h3 className="mb-3 text-sm font-black text-[var(--text-primary)]">Monthly Income vs Expenses</h3>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthlyFinanceData}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                      <XAxis dataKey="month" tick={{ fontSize: 11, fontWeight: 700 }} />
                      <YAxis tick={{ fontSize: 11, fontWeight: 700 }} width={44} />
                      <Tooltip content={<RupeeTooltip />} />
                      <Bar dataKey="Income" fill="#10b981" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="Expenses" fill="#f43f5e" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              {/* Category-wise Breakdown */}
              <Card>
                <h3 className="mb-3 text-sm font-black text-[var(--text-primary)]">Category Spending (This Month)</h3>
                {categoryData.length === 0 ? (
                  <p className="py-8 text-center text-sm font-bold text-[var(--text-muted)]">
                    No expenses recorded this month yet.
                  </p>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 sm:items-center">
                    <div className="h-52 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={categoryData}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={48}
                            outerRadius={80}
                            paddingAngle={3}
                          >
                            {categoryData.map((entry, idx) => (
                              <Cell key={idx} fill={entry.fill} />
                            ))}
                          </Pie>
                          <Tooltip content={<RupeeTooltip />} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="space-y-2">
                      {categoryData.map((c) => (
                        <div key={c.name} className="flex items-center justify-between text-sm">
                          <span className="flex items-center gap-2 font-bold text-[var(--text-primary)]">
                            <span className="h-3 w-3 rounded-full" style={{ backgroundColor: c.fill }} />
                            {c.name}
                          </span>
                          <span className="font-black text-[var(--text-secondary)]">{formatINR(c.paise)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </Card>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Printing totals */}
              <div className="grid grid-cols-3 gap-3">
                <Card padded={false} className="p-3.5 text-center">
                  <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">Charges</p>
                  <p className="mt-1 text-base font-black text-[var(--text-primary)]">{formatINR(printTotals.charges)}</p>
                </Card>
                <Card padded={false} className="p-3.5 text-center">
                  <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">Received</p>
                  <p className="mt-1 text-base font-black text-emerald-600 dark:text-emerald-400">{formatINR(printTotals.paid)}</p>
                </Card>
                <Card padded={false} className="p-3.5 text-center">
                  <p className="text-[10px] font-extrabold uppercase text-[var(--text-muted)]">Pending</p>
                  <p className="mt-1 text-base font-black text-amber-600 dark:text-amber-400">{formatINR(printTotals.pending)}</p>
                </Card>
              </div>

              <Card>
                <h3 className="mb-3 text-sm font-black text-[var(--text-primary)]">Monthly Printing Trend</h3>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthlyPrintData}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                      <XAxis dataKey="month" tick={{ fontSize: 11, fontWeight: 700 }} />
                      <YAxis tick={{ fontSize: 11, fontWeight: 700 }} width={44} />
                      <Tooltip content={<RupeeTooltip />} />
                      <Bar dataKey="Charges" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card>
                <h3 className="mb-3 text-sm font-black text-[var(--text-primary)]">Friend-wise Billed vs Paid</h3>
                {friendChartData.length === 0 ? (
                  <p className="py-8 text-center text-sm font-bold text-[var(--text-muted)]">
                    No printing accounts yet.
                  </p>
                ) : (
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={friendChartData}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                        <XAxis dataKey="name" tick={{ fontSize: 11, fontWeight: 700 }} />
                        <YAxis tick={{ fontSize: 11, fontWeight: 700 }} width={44} />
                        <Tooltip content={<RupeeTooltip />} />
                        <Bar dataKey="Billed" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="Paid" fill="#10b981" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
