import { useState } from 'react';
import { Wallet, TrendingDown, PiggyBank } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input, Select, Textarea } from '../ui/Input';
import { rupeesToPaise, paiseToInput } from '../../lib/money';
import { toLocalDateString, isValidDateString } from '../../lib/dates';
import { createTransaction, updateTransaction } from '../../lib/api';

function TransactionForm({ mode, categories, editing, adminId, onSaved, onClose }) {
  const initialType = editing ? editing.type : mode === 'money' ? 'income' : 'expense';
  const [txType, setTxType] = useState(initialType);
  const [amount, setAmount] = useState(editing ? paiseToInput(editing.amount_paise) : '');
  const [categoryId, setCategoryId] = useState(
    editing ? editing.category_id || '' : mode === 'money' ? '' : categories[0]?.id || ''
  );
  const [description, setDescription] = useState(editing ? editing.description || '' : '');
  const [notes, setNotes] = useState(editing ? editing.notes || '' : '');
  const [date, setDate] = useState(editing ? editing.transaction_date || toLocalDateString() : toLocalDateString());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const paise = rupeesToPaise(amount);
    if (!paise || paise <= 0) {
      setError('Enter a valid amount greater than ₹0.');
      return;
    }
    if (!description.trim()) {
      setError('Please add a short description.');
      return;
    }
    if (!isValidDateString(date)) {
      setError('Please select a valid date.');
      return;
    }
    if (txType === 'expense' && categories.length > 0 && !categoryId) {
      setError('Please select an expense category.');
      return;
    }

    setSaving(true);
    try {
      let saved;
      if (editing) {
        saved = await updateTransaction(editing.id, {
          type: txType,
          amount_paise: paise,
          category_id: categoryId || null,
          description: description.trim(),
          notes: notes.trim(),
          transaction_date: date,
        });
      } else {
        saved = await createTransaction({
          type: txType,
          amount_paise: paise,
          category_id: categoryId || null,
          description: description.trim(),
          notes: notes.trim(),
          transaction_date: date,
          created_by: adminId,
        });
      }
      onSaved?.(saved, txType, Boolean(editing));
      onClose?.();
    } catch (err) {
      setError(err.message || 'Could not save transaction.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {(mode === 'money' || (editing && editing.type !== 'expense')) && (
        <div>
          <p className="mb-1.5 text-xs font-extrabold uppercase tracking-wide text-[var(--text-secondary)]">
            Transaction Type
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setTxType('income')}
              className={`flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 px-3 py-3 text-sm font-extrabold transition-all ${
                txType === 'income'
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'border-[var(--border-card)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              <Wallet className="h-4 w-4" strokeWidth={2.5} />
              Income
            </button>
            <button
              type="button"
              onClick={() => setTxType('budget_addition')}
              className={`flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 px-3 py-3 text-sm font-extrabold transition-all ${
                txType === 'budget_addition'
                  ? 'border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                  : 'border-[var(--border-card)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              <PiggyBank className="h-4 w-4" strokeWidth={2.5} />
              Budget Add
            </button>
          </div>
        </div>
      )}

      <Input
        label="Amount (₹)"
        prefix="₹"
        type="text"
        inputMode="decimal"
        placeholder="0.00"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        required
      />

      {txType === 'expense' && (
        <Select
          label="Category"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          required
        >
          <option value="">Select category...</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </Select>
      )}

      <Input
        label="Description"
        placeholder={
          txType === 'income'
            ? 'e.g. Monthly salary, gift money'
            : txType === 'budget_addition'
              ? 'e.g. Extra personal savings added'
              : 'e.g. Lunch with friends, bus pass'
        }
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        maxLength={200}
        required
      />

      <Input
        label="Date"
        type="date"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        required
      />

      <Textarea
        label="Notes (optional)"
        placeholder="Any extra context..."
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        maxLength={1000}
      />

      {error && (
        <div className="rounded-2xl border-2 border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="flex gap-2.5 pt-1">
        <Button type="button" variant="ghost" onClick={onClose} className="flex-1">
          Cancel
        </Button>
        <Button
          type="submit"
          loading={saving}
          variant={txType === 'expense' ? 'danger' : txType === 'budget_addition' ? 'secondary' : 'primary'}
          icon={txType === 'expense' ? TrendingDown : Wallet}
          className="flex-1"
        >
          {editing ? 'Save Changes' : txType === 'expense' ? 'Save Expense' : 'Add Money'}
        </Button>
      </div>
    </form>
  );
}

export function TransactionModal({
  open,
  onClose,
  mode = 'expense',
  categories = [],
  editing = null,
  adminId,
  onSaved,
}) {
  const title = editing ? 'Edit Transaction' : mode === 'money' ? 'Add Money' : 'Add Expense';
  const isExp = editing ? editing.type === 'expense' : mode !== 'money';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle={
        isExp
          ? 'Decreases your available balance and counts toward this month’s budget.'
          : 'Increases your actual available balance right away.'
      }
    >
      {open && (
        <TransactionForm
          key={editing ? editing.id : mode}
          mode={mode}
          categories={categories}
          editing={editing}
          adminId={adminId}
          onSaved={onSaved}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}
