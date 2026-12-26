import { useCallback, useEffect, useState } from 'react';
import { Search, Plus, Minus, Pencil, Trash2, Wallet } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { CategoryIcon } from '../../components/characters/CategoryIcon';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Select, Input } from '../../components/ui/Input';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { DashboardSkeleton } from '../../components/ui/Skeleton';
import { TransactionModal } from '../../components/admin/TransactionModal';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useRouter } from '../../lib/router';
import { formatINR } from '../../lib/money';
import { formatShortDate } from '../../lib/dates';
import { fetchCategories, fetchTransactions, softDeleteTransaction } from '../../lib/api';

export function TransactionsPage() {
  const { profile } = useAuth();
  const { searchParams } = useRouter();
  const toast = useToast();

  const [rows, setRows] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  const [typeFilter, setTypeFilter] = useState(searchParams.get('type') || 'all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState('date_desc');

  const [modalMode, setModalMode] = useState(null); // 'money' | 'expense' | 'edit' | null
  const [editing, setEditing] = useState(null);

  const profileId = profile?.id ?? null;
  const [refreshTick, setRefreshTick] = useState(0);
  const reload = useCallback(() => setRefreshTick((t) => t + 1), []);

  useEffect(() => {
    if (!profileId) return;
    let active = true;
    Promise.all([
      fetchTransactions({ userId: profileId, type: typeFilter, categoryId: categoryFilter, search, dateFrom, dateTo, sort, limit: 150 }),
      fetchCategories({ includeArchived: true }),
    ])
      .then(([res, cats]) => {
        if (!active) return;
        setRows(res.rows);
        setTotalCount(res.count);
        setCategories(cats);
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
  }, [profileId, typeFilter, categoryFilter, search, dateFrom, dateTo, sort, toast, refreshTick]);

  const handleDelete = async (tx) => {
    if (!window.confirm(`Delete "${tx.description}" (${formatINR(tx.amount_paise)})? Audit history will be preserved.`)) {
      return;
    }
    try {
      await softDeleteTransaction(tx.id);
      toast.success('Transaction deleted.');
      reload();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <AppShell title="Transaction History" subtitle={`${totalCount} Records`} backTo="/details">
      <div className="space-y-4">
        {/* Quick Add */}
        <div className="grid grid-cols-2 gap-3">
          <Button icon={Plus} onClick={() => { setEditing(null); setModalMode('money'); }}>Add Money</Button>
          <Button variant="danger" icon={Minus} onClick={() => { setEditing(null); setModalMode('expense'); }}>Add Expense</Button>
        </div>

        {/* Filters */}
        <Card className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[var(--text-muted)]" />
            <input
              type="search"
              placeholder="Search description or notes..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-2xl border-2 border-[var(--border-card)] bg-[var(--bg-subtle)] py-2.5 pl-10 pr-4 text-sm font-bold focus:border-emerald-500 focus:outline-none min-h-[44px]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <Select label="Type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              <option value="all">All Types</option>
              <option value="income">Income</option>
              <option value="budget_addition">Budget Addition</option>
              <option value="expense">Expense</option>
            </Select>
            <Select label="Category" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
            <Input label="From" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            <Input label="To" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </div>

          <div className="flex items-center justify-between gap-2">
            <Select value={sort} onChange={(e) => setSort(e.target.value)} className="w-48">
              <option value="date_desc">Newest First</option>
              <option value="date_asc">Oldest First</option>
              <option value="amount_desc">Highest Amount</option>
              <option value="amount_asc">Lowest Amount</option>
            </Select>
            {(typeFilter !== 'all' || categoryFilter !== 'all' || search || dateFrom || dateTo) && (
              <button
                type="button"
                onClick={() => {
                  setTypeFilter('all');
                  setCategoryFilter('all');
                  setSearch('');
                  setDateFrom('');
                  setDateTo('');
                }}
                className="cursor-pointer text-xs font-extrabold text-emerald-600 underline"
              >
                Reset
              </button>
            )}
          </div>
        </Card>

        {/* Results */}
        {loading ? (
          <DashboardSkeleton />
        ) : rows.length === 0 ? (
          <EmptyState mascot="sikka" title="No matching transactions" description="Try adjusting your filters or record a new transaction." />
        ) : (
          <div className="space-y-2.5">
            {rows.map((tx) => {
              const isExpense = tx.type === 'expense';
              return (
                <Card key={tx.id} padded={false} className="flex items-center gap-3 p-3.5">
                  {isExpense ? (
                    <CategoryIcon iconKey={tx.category?.icon_key || 'tag'} colorKey={tx.category?.color_key || 'rose'} />
                  ) : (
                    <span className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tx.type === 'budget_addition' ? 'bg-sky-100 text-sky-600 dark:bg-sky-900/40 dark:text-sky-300' : 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-300'}`}>
                      <Wallet className="h-5 w-5" strokeWidth={2.4} />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-extrabold text-[var(--text-primary)]">{tx.description}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[var(--text-muted)]">
                      <span>{formatShortDate(tx.transaction_date)}</span>
                      <StatusBadge status={tx.type} label={isExpense ? tx.category?.name || 'Expense' : undefined} />
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <p className={`text-sm font-black ${isExpense ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {isExpense ? '−' : '+'}{formatINR(tx.amount_paise)}
                    </p>
                    <button
                      type="button"
                      onClick={() => { setEditing(tx); setModalMode('edit'); }}
                      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-sky-500"
                      aria-label="Edit transaction"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(tx)}
                      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-red-50 hover:text-red-500"
                      aria-label="Delete transaction"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <TransactionModal
        open={Boolean(modalMode)}
        mode={modalMode === 'edit' ? 'expense' : modalMode || 'expense'}
        editing={editing}
        categories={categories.filter((c) => !c.is_archived)}
        adminId={profile?.id}
        onClose={() => { setModalMode(null); setEditing(null); }}
        onSaved={() => {
          toast.success(editing ? 'Transaction updated!' : 'Transaction added!');
          reload();
        }}
      />
    </AppShell>
  );
}
