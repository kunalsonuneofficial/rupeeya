import { useState } from 'react';
import { Printer, Banknote } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input, Select, Textarea } from '../ui/Input';
import {
  rupeesToPaise,
  paiseToInput,
  formatINR,
  calculatePrintTotalPaise,
  createIdempotencyKey,
} from '../../lib/money';
import { toLocalDateString, isValidDateString } from '../../lib/dates';
import { addPrintRecord, recordPrintPayment } from '../../lib/api';

function AddPrintForm({ friends, defaultFriendId, defaultPricePerPagePaise, onSaved, onClose }) {
  const [friendId, setFriendId] = useState(defaultFriendId || friends[0]?.friend_id || '');
  const [pages, setPages] = useState('1');
  const [pricingMode, setPricingMode] = useState('rate');
  const [pricePerPage, setPricePerPage] = useState(paiseToInput(defaultPricePerPagePaise || 200));
  const [totalAmount, setTotalAmount] = useState('');
  const [description, setDescription] = useState('');
  const [printDate, setPrintDate] = useState(toLocalDateString());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const parsedPages = parseInt(pages, 10);
  const ratePaise = rupeesToPaise(pricePerPage);
  const computedTotalPaise =
    pricingMode === 'rate'
      ? Number.isInteger(parsedPages) && parsedPages > 0 && ratePaise !== null
        ? calculatePrintTotalPaise(parsedPages, ratePaise)
        : 0
      : rupeesToPaise(totalAmount) || 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!friendId) {
      setError('Please select a friend.');
      return;
    }
    if (!Number.isInteger(parsedPages) || parsedPages <= 0 || parsedPages > 100000) {
      setError('Enter a valid number of pages (1 – 100,000).');
      return;
    }
    if (!computedTotalPaise || computedTotalPaise <= 0) {
      setError('Total charge must be greater than ₹0.');
      return;
    }
    if (!isValidDateString(printDate)) {
      setError('Please choose a valid date.');
      return;
    }

    setSaving(true);
    try {
      const record = await addPrintRecord({
        friendId,
        pages: parsedPages,
        pricePerPagePaise: pricingMode === 'rate' ? ratePaise : null,
        totalPaise: pricingMode === 'total' ? computedTotalPaise : null,
        description: description.trim() || 'Print job',
        printDate,
      });
      onSaved?.(record);
      onClose?.();
    } catch (err) {
      setError(err.message || 'Could not add print record.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Select label="Friend" value={friendId} onChange={(e) => setFriendId(e.target.value)} required>
        <option value="">Select friend...</option>
        {friends.map((f) => (
          <option key={f.friend_id} value={f.friend_id}>
            {f.display_name} ({f.pending_paise > 0 ? `${formatINR(f.pending_paise)} due` : 'Paid'})
          </option>
        ))}
      </Select>

      <Input
        label="Number of Pages"
        type="number"
        min="1"
        max="100000"
        step="1"
        inputMode="numeric"
        value={pages}
        onChange={(e) => setPages(e.target.value)}
        required
      />

      <div>
        <p className="mb-1.5 text-xs font-extrabold uppercase tracking-wide text-[var(--text-secondary)]">
          Pricing Method
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setPricingMode('rate')}
            className={`cursor-pointer rounded-2xl border-2 px-3 py-2.5 text-xs font-extrabold ${
              pricingMode === 'rate'
                ? 'border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                : 'border-[var(--border-card)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
            }`}
          >
            Price per Page
          </button>
          <button
            type="button"
            onClick={() => setPricingMode('total')}
            className={`cursor-pointer rounded-2xl border-2 px-3 py-2.5 text-xs font-extrabold ${
              pricingMode === 'total'
                ? 'border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                : 'border-[var(--border-card)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
            }`}
          >
            Total Amount
          </button>
        </div>
      </div>

      {pricingMode === 'rate' ? (
        <Input
          label="Price Per Page (₹)"
          prefix="₹"
          type="text"
          inputMode="decimal"
          placeholder="2.00"
          value={pricePerPage}
          onChange={(e) => setPricePerPage(e.target.value)}
          required
        />
      ) : (
        <Input
          label="Total Amount (₹)"
          prefix="₹"
          type="text"
          inputMode="decimal"
          placeholder="0.00"
          value={totalAmount}
          onChange={(e) => setTotalAmount(e.target.value)}
          required
        />
      )}

      <div className="flex items-center justify-between rounded-2xl border-2 border-sky-200 bg-sky-50 px-4 py-3 dark:border-sky-800 dark:bg-sky-950/40">
        <span className="text-xs font-extrabold uppercase tracking-wide text-sky-700 dark:text-sky-300">
          Total Charge
        </span>
        <span className="text-xl font-black text-sky-700 dark:text-sky-300">
          {formatINR(computedTotalPaise)}
        </span>
      </div>

      <Input
        label="Description"
        placeholder="e.g. DSA notes, lab manual, assignment"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        maxLength={200}
      />

      <Input label="Date" type="date" value={printDate} onChange={(e) => setPrintDate(e.target.value)} required />

      {error && (
        <div className="rounded-2xl border-2 border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="flex gap-2.5 pt-1">
        <Button type="button" variant="ghost" onClick={onClose} className="flex-1">
          Cancel
        </Button>
        <Button type="submit" variant="secondary" loading={saving} icon={Printer} className="flex-1">
          Save Print
        </Button>
      </div>
    </form>
  );
}

export function AddPrintModal({ open, onClose, friends = [], defaultFriendId = '', defaultPricePerPagePaise = 200, onSaved }) {
  return (
    <Modal open={open} onClose={onClose} title="Add Print Record" subtitle="Charge is added to the friend’s balance immediately.">
      {open && (
        <AddPrintForm
          key={`print_${defaultFriendId}`}
          friends={friends}
          defaultFriendId={defaultFriendId}
          defaultPricePerPagePaise={defaultPricePerPagePaise}
          onSaved={onSaved}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}

function RecordPaymentForm({ friends, defaultFriendId, onSaved, onClose }) {
  const initial = defaultFriendId || friends.find((f) => f.pending_paise > 0)?.friend_id || friends[0]?.friend_id || '';
  const [friendId, setFriendId] = useState(initial);
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(toLocalDateString());
  const [note, setNote] = useState('');
  const [idemKey] = useState(() => createIdempotencyKey('pay'));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const selectedFriend = friends.find((f) => f.friend_id === friendId);
  const pendingPaise = Number(selectedFriend?.pending_paise || 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!friendId) {
      setError('Please select a friend.');
      return;
    }
    const paise = rupeesToPaise(amount);
    if (!paise || paise <= 0) {
      setError('Enter a valid payment amount greater than ₹0.');
      return;
    }
    if (paise > pendingPaise) {
      setError(`Payment cannot exceed the pending balance of ${formatINR(pendingPaise)}.`);
      return;
    }
    if (!isValidDateString(paymentDate)) {
      setError('Please choose a valid date.');
      return;
    }

    setSaving(true);
    try {
      const result = await recordPrintPayment({
        friendId,
        amountPaise: paise,
        paymentDate,
        note,
        idempotencyKey: idemKey,
      });
      onSaved?.(result, selectedFriend);
      onClose?.();
    } catch (err) {
      setError(err.message || 'Could not record payment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Select
        label="Friend"
        value={friendId}
        onChange={(e) => {
          setFriendId(e.target.value);
          setAmount('');
          setError('');
        }}
        required
      >
        <option value="">Select friend...</option>
        {friends.map((f) => (
          <option key={f.friend_id} value={f.friend_id}>
            {f.display_name} — {formatINR(f.pending_paise)} pending
          </option>
        ))}
      </Select>

      {selectedFriend && (
        <div className="flex items-center justify-between rounded-2xl border-2 border-[var(--border-card)] bg-[var(--bg-subtle)] px-4 py-3">
          <div>
            <p className="text-[11px] font-extrabold uppercase text-[var(--text-muted)]">Current Pending Balance</p>
            <p className="text-xl font-black text-amber-600 dark:text-amber-400">{formatINR(pendingPaise)}</p>
          </div>
          {pendingPaise > 0 && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setAmount(paiseToInput(pendingPaise))}>
              Pay Full
            </Button>
          )}
        </div>
      )}

      <Input
        label="Amount Received (₹)"
        prefix="₹"
        type="text"
        inputMode="decimal"
        placeholder="0.00"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        disabled={pendingPaise <= 0}
        required
      />

      <Input label="Payment Date" type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} required />

      <Textarea
        label="Note (optional)"
        placeholder="e.g. Paid in cash after class"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={500}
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
        <Button type="submit" loading={saving} disabled={pendingPaise <= 0} icon={Banknote} className="flex-1">
          Confirm Payment
        </Button>
      </div>
    </form>
  );
}

export function RecordPaymentModal({ open, onClose, friends = [], defaultFriendId = '', onSaved }) {
  return (
    <Modal open={open} onClose={onClose} title="Record Cash Payment" subtitle="Supports partial payments. Print history is never erased.">
      {open && (
        <RecordPaymentForm
          key={`pay_${defaultFriendId}`}
          friends={friends}
          defaultFriendId={defaultFriendId}
          onSaved={onSaved}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}
