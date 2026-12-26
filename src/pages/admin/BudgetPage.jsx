import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Info, Save } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { CategoryIcon } from '../../components/characters/CategoryIcon';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { DashboardSkeleton } from '../../components/ui/Skeleton';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatINR, paiseToInput, rupeesToPaise, computeMonthlyBudgetStats } from '../../lib/money';
import { formatMonthLabel, shiftYearMonth, toYearMonth } from '../../lib/dates';
import {
  fetchCategories,
  fetchCategoryBudgets,
  fetchMonthlyBudget,
  fetchTransactions,
  upsertCategoryBudget,
  upsertMonthlyBudget,
} from '../../lib/api';

export function BudgetPage() {
  const { profile, saveProfile } = useAuth();
  const toast = useToast();

  const [yearMonth, setYearMonth] = useState(toYearMonth());
  const [openingBalance, setOpeningBalance] = useState(paiseToInput(profile?.opening_balance_paise || 0));
  const [monthlyBudgetInput, setMonthlyBudgetInput] = useState('0');
  const [categories, setCategories] = useState([]);
  const [catBudgets, setCatBudgets] = useState({});
  const [catSpent, setCatSpent] = useState({});
  const [monthSpentPaise, setMonthSpentPaise] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const profileId = profile?.id ?? null;
  const profileOpeningPaise = profile?.opening_balance_paise ?? 0;
  const [refreshTick, setRefreshTick] = useState(0);
  const reload = useCallback(() => setRefreshTick((t) => t + 1), []);

  useEffect(() => {
    if (!profileId) return;
    let active = true;
    const [y, m] = yearMonth.split('-').map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    const dateFrom = `${yearMonth}-01`;
    const dateTo = `${yearMonth}-${String(lastDay).padStart(2, '0')}`;

    Promise.all([
      fetchMonthlyBudget(yearMonth, profileId),
      fetchCategories(),
      fetchCategoryBudgets(yearMonth, profileId),
      fetchTransactions({ userId: profileId, type: 'expense', dateFrom, dateTo, limit: 500 }),
    ])
      .then(([mBudget, cats, cBudgets, txRes]) => {
        if (!active) return;
        setOpeningBalance(paiseToInput(profileOpeningPaise));
        setMonthlyBudgetInput(paiseToInput(mBudget?.budget_paise || 0));
        setCategories(cats);

        const cbMap = {};
        cBudgets.forEach((cb) => {
          cbMap[cb.category_id] = paiseToInput(cb.budget_paise);
        });
        setCatBudgets(cbMap);

        const spMap = {};
        let totalSpent = 0;
        (txRes.rows || []).forEach((tx) => {
          totalSpent += Number(tx.amount_paise || 0);
          if (tx.category_id) {
            spMap[tx.category_id] = (spMap[tx.category_id] || 0) + Number(tx.amount_paise || 0);
          }
        });
        setMonthSpentPaise(totalSpent);
        setCatSpent(spMap);
      })
      .catch((err) => {
        if (active) toast.error(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [profileId, profileOpeningPaise, yearMonth, toast, refreshTick]);

  const handleSaveOpening = async () => {
    const paise = rupeesToPaise(openingBalance);
    if (paise === null) {
      toast.error('Enter a valid non-negative opening balance.');
      return;
    }
    setSaving(true);
    try {
      await saveProfile({ opening_balance_paise: paise });
      toast.success('Opening balance updated!');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMonthly = async () => {
    const paise = rupeesToPaise(monthlyBudgetInput);
    if (paise === null) {
      toast.error('Enter a valid monthly budget.');
      return;
    }
    setSaving(true);
    try {
      await upsertMonthlyBudget({ user_id: profileId, year_month: yearMonth, budget_paise: paise, updated_by: profileId });
      toast.success(`Budget for ${formatMonthLabel(yearMonth)} saved!`);
      reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCategoryBudget = async (categoryId) => {
    const paise = rupeesToPaise(catBudgets[categoryId] || '0');
    if (paise === null) {
      toast.error('Enter a valid amount.');
      return;
    }
    try {
      await upsertCategoryBudget({ user_id: profileId, year_month: yearMonth, category_id: categoryId, budget_paise: paise });
      toast.success('Category limit saved!');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const stats = computeMonthlyBudgetStats(rupeesToPaise(monthlyBudgetInput) || 0, monthSpentPaise);

  return (
    <AppShell title="Budgets & Balance" subtitle="Independent Monthly Targets" backTo="/details">
      {loading ? (
        <DashboardSkeleton />
      ) : (
        <div className="space-y-5">
          {/* Info banner */}
          <div className="flex gap-2.5 rounded-2xl border-2 border-sky-200 bg-sky-50 px-4 py-3 text-xs font-bold text-sky-800 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200">
            <Info className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              Monthly budgets reset fresh every month. Unused budget is never carried forward and never alters your actual Available Balance.
            </span>
          </div>

          {/* Opening balance */}
          <Card className="space-y-3">
            <h2 className="text-base font-black text-[var(--text-primary)]">Opening Balance</h2>
            <div className="flex items-end gap-2.5">
              <Input
                label="Starting Amount (₹)"
                prefix="₹"
                inputMode="decimal"
                value={openingBalance}
                onChange={(e) => setOpeningBalance(e.target.value)}
                className="flex-1"
              />
              <Button icon={Save} loading={saving} onClick={handleSaveOpening}>Save</Button>
            </div>
          </Card>

          {/* Month switcher + monthly budget */}
          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setYearMonth((ym) => shiftYearMonth(ym, -1))}
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-[var(--bg-subtle)]"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <h2 className="text-base font-black text-[var(--text-primary)]">{formatMonthLabel(yearMonth)}</h2>
              <button
                type="button"
                onClick={() => setYearMonth((ym) => shiftYearMonth(ym, 1))}
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-[var(--bg-subtle)]"
                aria-label="Next month"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>

            <div className="flex items-end gap-2.5">
              <Input
                label="Monthly Budget Limit (₹)"
                prefix="₹"
                inputMode="decimal"
                value={monthlyBudgetInput}
                onChange={(e) => setMonthlyBudgetInput(e.target.value)}
                className="flex-1"
              />
              <Button icon={Save} loading={saving} onClick={handleSaveMonthly}>Save</Button>
            </div>

            <div className="space-y-2 rounded-2xl bg-[var(--bg-subtle)] p-3.5">
              <div className="flex items-center justify-between text-xs font-extrabold">
                <span>Spent: {formatINR(monthSpentPaise)}</span>
                <span>{stats.utilizationPct}%</span>
              </div>
              <ProgressBar value={stats.utilizationPct} />
              <p className="text-xs font-bold text-[var(--text-muted)]">
                {stats.budgetPaise === 0
                  ? 'Set a budget above to track your monthly progress.'
                  : stats.remainingPaise >= 0
                    ? `${formatINR(stats.remainingPaise)} remaining this month.`
                    : `Over budget by ${formatINR(Math.abs(stats.remainingPaise))}.`}
              </p>
            </div>
          </Card>

          {/* Category-wise budgets */}
          <Card className="space-y-3">
            <h2 className="text-base font-black text-[var(--text-primary)]">Category Budgets</h2>
            <div className="space-y-3">
              {categories.map((cat) => {
                const limitPaise = rupeesToPaise(catBudgets[cat.id] || '0') || 0;
                const spent = catSpent[cat.id] || 0;
                const pct = limitPaise > 0 ? Math.round((spent / limitPaise) * 100) : 0;
                return (
                  <div key={cat.id} className="space-y-2 rounded-2xl border-2 border-[var(--border-card)] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <CategoryIcon iconKey={cat.icon_key} colorKey={cat.color_key} size="sm" />
                        <div>
                          <p className="text-sm font-extrabold text-[var(--text-primary)]">{cat.name}</p>
                          <p className="text-[11px] font-bold text-[var(--text-muted)]">Spent {formatINR(spent)}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="0"
                          value={catBudgets[cat.id] ?? ''}
                          onChange={(e) => setCatBudgets((prev) => ({ ...prev, [cat.id]: e.target.value }))}
                          className="w-24 rounded-xl border-2 border-[var(--border-card)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-right text-xs font-extrabold focus:border-emerald-500 focus:outline-none"
                        />
                        <Button size="sm" variant="ghost" onClick={() => handleSaveCategoryBudget(cat.id)}>
                          Set
                        </Button>
                      </div>
                    </div>
                    {limitPaise > 0 && <ProgressBar value={pct} height="h-2.5" striped={false} />}
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
