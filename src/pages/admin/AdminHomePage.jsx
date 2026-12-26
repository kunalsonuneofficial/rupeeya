import { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  Minus,
  Wallet,
  TrendingUp,
  TrendingDown,
  Calendar,
  ChevronRight,
  AlertTriangle,
  PiggyBank,
} from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { Mascot } from '../../components/characters/Mascots';
import { CategoryIcon } from '../../components/characters/CategoryIcon';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { DashboardSkeleton } from '../../components/ui/Skeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { TransactionModal } from '../../components/admin/TransactionModal';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useRouter } from '../../lib/router';
import { formatINR, computeMonthlyBudgetStats } from '../../lib/money';
import { formatDayMonth, formatMonthLabel, toLocalDateString, toYearMonth } from '../../lib/dates';
import { fetchCategories, fetchPersonalFinanceSummary, fetchTransactions } from '../../lib/api';

export function AdminHomePage() {
  const { profile } = useAuth();
  const { navigate } = useRouter();
  const toast = useToast();

  const [summary, setSummary] = useState(null);
  const [recentTx, setRecentTx] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [txModalMode, setTxModalMode] = useState(null); // 'money' | 'expense' | null

  const currentYm = toYearMonth();
  const profileId = profile?.id ?? null;

  const [refreshTick, setRefreshTick] = useState(0);
  const reload = useCallback(() => setRefreshTick((t) => t + 1), []);

  useEffect(() => {
    if (!profileId) return;
    let active = true;
    Promise.all([
      fetchPersonalFinanceSummary(toLocalDateString(), currentYm),
      fetchTransactions({ userId: profileId, limit: 8 }),
      fetchCategories(),
    ])
      .then(([sum, txRes, cats]) => {
        if (!active) return;
        setSummary(sum);
        setRecentTx(txRes.rows || []);
        setCategories(cats);
        setError('');
      })
      .catch((err) => {
        if (active) setError(err.message || 'Failed to load dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [profileId, currentYm, refreshTick]);

  const budgetStats = computeMonthlyBudgetStats(
    summary?.monthly_budget_paise || 0,
    summary?.month_expenses_paise || 0
  );

  const mascotExpr =
    budgetStats.level === 'over'
      ? 'sad'
      : budgetStats.level === 'warn'
        ? 'warn'
        : (summary?.available_balance_paise || 0) > 0
          ? 'happy'
          : 'idle';

  const handleSaved = (_saved, txType) => {
    reload();
    if (txType === 'income' || txType === 'budget_addition') {
      toast.celebrate({
        title: txType === 'income' ? 'Money Added!' : 'Budget Addition Logged!',
        subtitle: 'Your available balance just grew.',
        mascot: 'sikka',
      });
    } else {
      toast.success('Expense recorded.');
    }
  };

  return (
    <AppShell title="Home Dashboard">
      {loading ? (
        <DashboardSkeleton />
      ) : error ? (
        <EmptyState
          mascot="munshi"
          expression="warn"
          title="Could not load dashboard"
          description={error}
          actionLabel="Try Again"
          onAction={reload}
        />
      ) : (
        <div className="space-y-5">
          {/* Hero Available Balance Card */}
          <Card className="relative overflow-hidden border-emerald-300 bg-gradient-to-br from-emerald-500 to-emerald-600 text-white border-b-emerald-700">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-100">
                  Current Available Balance
                </p>
                <p className="mt-1 text-3xl sm:text-4xl font-black tracking-tight truncate">
                  {formatINR(summary?.available_balance_paise || 0)}
                </p>
                <div className="mt-3 flex flex-wrap gap-2 text-xs font-extrabold">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1">
                    <TrendingUp className="h-3.5 w-3.5" />
                    Income {formatINR(summary?.total_income_paise || 0)}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1">
                    <PiggyBank className="h-3.5 w-3.5" />
                    Budget Add {formatINR(summary?.total_budget_additions_paise || 0)}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1">
                    <TrendingDown className="h-3.5 w-3.5" />
                    Expenses {formatINR(summary?.lifetime_expenses_paise || 0)}
                  </span>
                </div>
              </div>
              <div className="shrink-0">
                <Mascot name="sikka" expression={mascotExpr} size={92} />
              </div>
            </div>
          </Card>

          {/* Two Prominent Quick Actions */}
          <div className="grid grid-cols-2 gap-3">
            <Button
              size="lg"
              variant="primary"
              icon={Plus}
              onClick={() => setTxModalMode('money')}
              className="w-full"
            >
              Add Money
            </Button>
            <Button
              size="lg"
              variant="danger"
              icon={Minus}
              onClick={() => setTxModalMode('expense')}
              className="w-full"
            >
              Add Expense
            </Button>
          </div>

          {/* Monthly Budget Summary Card */}
          <Card onClick={() => navigate('/details/budgets')}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-100 text-amber-600 dark:bg-amber-900/40 dark:text-amber-300">
                  <PiggyBank className="h-5 w-5" strokeWidth={2.5} />
                </span>
                <div>
                  <h2 className="text-base font-black text-[var(--text-primary)]">
                    {formatMonthLabel(currentYm)} Budget
                  </h2>
                  <p className="text-xs font-bold text-[var(--text-muted)]">
                    Resets monthly • separate from balance
                  </p>
                </div>
              </div>
              <ChevronRight className="h-5 w-5 text-[var(--text-muted)]" />
            </div>

            {budgetStats.budgetPaise === 0 ? (
              <p className="mt-3 rounded-2xl bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs font-bold text-[var(--text-secondary)]">
                No monthly budget configured yet. Tap here to set your target for {formatMonthLabel(currentYm)}.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-extrabold text-[var(--text-primary)]">
                    {formatINR(budgetStats.spentPaise)}{' '}
                    <span className="font-bold text-[var(--text-muted)]">
                      / {formatINR(budgetStats.budgetPaise)}
                    </span>
                  </span>
                  <span
                    className={`font-black ${
                      budgetStats.level === 'over'
                        ? 'text-red-500'
                        : budgetStats.level === 'warn'
                          ? 'text-amber-500'
                          : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {budgetStats.utilizationPct}%
                  </span>
                </div>
                <ProgressBar value={budgetStats.utilizationPct} />
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-[var(--text-secondary)]">
                    {budgetStats.remainingPaise >= 0
                      ? `${formatINR(budgetStats.remainingPaise)} remaining`
                      : `Over budget by ${formatINR(Math.abs(budgetStats.remainingPaise))}`}
                  </span>
                  {budgetStats.level !== 'good' && (
                    <span
                      className={`inline-flex items-center gap-1 ${
                        budgetStats.level === 'over' ? 'text-red-500' : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {budgetStats.level === 'over' ? 'Limit exceeded' : 'Nearing limit'}
                    </span>
                  )}
                </div>
              </div>
            )}
          </Card>

          {/* Financial Summary Grid — Clickable Cards */}
          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="text-sm font-black uppercase tracking-wider text-[var(--text-secondary)]">
                Personal Finance Summary
              </h2>
              <button
                type="button"
                onClick={() => navigate('/statistics')}
                className="cursor-pointer text-xs font-extrabold text-purple-600 hover:underline dark:text-purple-400"
              >
                Statistics
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: 'Today', value: summary?.today_expenses_paise || 0, sub: 'Expenses', to: '/details/transactions?type=expense', tone: 'text-rose-500' },
                { label: 'This Week', value: summary?.week_expenses_paise || 0, sub: 'Expenses', to: '/details/transactions?type=expense', tone: 'text-amber-600 dark:text-amber-400' },
                { label: 'This Month', value: summary?.month_expenses_paise || 0, sub: 'Expenses', to: '/statistics', tone: 'text-purple-600 dark:text-purple-400' },
                { label: 'This Year', value: summary?.year_expenses_paise || 0, sub: 'Expenses', to: '/statistics', tone: 'text-sky-600 dark:text-sky-400' },
              ].map((stat) => (
                <Card key={stat.label} onClick={() => navigate(stat.to)} padded={false} className="p-3.5">
                  <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-muted)]">
                    <span>{stat.label}</span>
                    <Calendar className="h-3.5 w-3.5" />
                  </div>
                  <p className={`mt-1.5 text-xl font-black truncate ${stat.tone}`}>{formatINR(stat.value)}</p>
                  <p className="text-[11px] font-bold text-[var(--text-muted)]">{stat.sub}</p>
                </Card>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Card onClick={() => navigate('/details/transactions?type=income')} padded={false} className="p-3.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-muted)]">
                  Opening Balance
                </p>
                <p className="mt-1 text-lg font-black text-[var(--text-primary)]">
                  {formatINR(summary?.opening_balance_paise || 0)}
                </p>
              </Card>
              <Card onClick={() => navigate('/details/transactions')} padded={false} className="p-3.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-muted)]">
                  Lifetime Expenses
                </p>
                <p className="mt-1 text-lg font-black text-rose-600 dark:text-rose-400">
                  {formatINR(summary?.lifetime_expenses_paise || 0)}
                </p>
              </Card>
            </div>
          </div>

          {/* Expense Categories Quick Strip */}
          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="text-sm font-black uppercase tracking-wider text-[var(--text-secondary)]">
                Expense Categories
              </h2>
              <button
                type="button"
                onClick={() => navigate('/details/categories')}
                className="cursor-pointer text-xs font-extrabold text-emerald-600 hover:underline dark:text-emerald-400"
              >
                Manage
              </button>
            </div>
            <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => navigate('/details/categories')}
                  className="card-tactile flex shrink-0 cursor-pointer items-center gap-2 px-3 py-2 text-xs font-extrabold text-[var(--text-primary)] hover:border-emerald-400"
                >
                  <CategoryIcon iconKey={cat.icon_key} colorKey={cat.color_key} size="sm" />
                  <span>{cat.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Recent Activity */}
          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="text-sm font-black uppercase tracking-wider text-[var(--text-secondary)]">
                Recent Activity
              </h2>
              <button
                type="button"
                onClick={() => navigate('/details/transactions')}
                className="cursor-pointer text-xs font-extrabold text-emerald-600 hover:underline dark:text-emerald-400"
              >
                View All
              </button>
            </div>

            {recentTx.length === 0 ? (
              <EmptyState
                mascot="sikka"
                expression="wave"
                title="No transactions yet"
                description="Tap Add Money or Add Expense above to record your first real entry."
                actionLabel="Add Money"
                onAction={() => setTxModalMode('money')}
              />
            ) : (
              <div className="space-y-2.5">
                {recentTx.map((tx) => {
                  const isExpense = tx.type === 'expense';
                  return (
                    <Card
                      key={tx.id}
                      padded={false}
                      onClick={() => navigate('/details/transactions')}
                      className="flex items-center gap-3 p-3.5"
                    >
                      {isExpense ? (
                        <CategoryIcon
                          iconKey={tx.category?.icon_key || 'tag'}
                          colorKey={tx.category?.color_key || 'rose'}
                        />
                      ) : (
                        <span
                          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                            tx.type === 'budget_addition'
                              ? 'bg-sky-100 text-sky-600 dark:bg-sky-900/40 dark:text-sky-300'
                              : 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-300'
                          }`}
                        >
                          <Wallet className="h-5 w-5" strokeWidth={2.4} />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-extrabold text-[var(--text-primary)]">
                          {tx.description}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[var(--text-muted)]">
                          <span>{formatDayMonth(tx.transaction_date)}</span>
                          <span>•</span>
                          <StatusBadge
                            status={tx.type}
                            label={isExpense ? tx.category?.name || 'Expense' : undefined}
                          />
                        </div>
                      </div>
                      <p
                        className={`shrink-0 text-sm font-black ${
                          isExpense
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {isExpense ? '−' : '+'}
                        {formatINR(tx.amount_paise)}
                      </p>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <TransactionModal
        open={Boolean(txModalMode)}
        mode={txModalMode || 'expense'}
        categories={categories}
        adminId={profile?.id}
        onClose={() => setTxModalMode(null)}
        onSaved={handleSaved}
      />
    </AppShell>
  );
}
