// Exact integer-paise currency helpers (₹1.00 = 100 paise)
// Avoids floating-point rounding bugs in financial calculations.

export const MAX_PAISE = 99999999999; // ₹99,99,99,999.99

/**
 * Convert a rupee string or number entered by a user into exact integer paise.
 * Returns null if invalid.
 */
export function rupeesToPaise(input) {
  if (input === null || input === undefined) return null;
  const raw = String(input).trim().replace(/[₹,\s]/g, '');
  if (!raw || !/^\d+(\.\d{0,2})?$/.test(raw)) return null;
  const [whole, frac = ''] = raw.split('.');
  const paddedFrac = (frac + '00').slice(0, 2);
  const paise = Number(whole) * 100 + Number(paddedFrac);
  if (!Number.isSafeInteger(paise) || paise < 0 || paise > MAX_PAISE) return null;
  return paise;
}

/**
 * Convert integer paise back to a plain editable decimal string ("125.50" or "125").
 */
export function paiseToInput(paise) {
  if (paise === null || paise === undefined || Number.isNaN(Number(paise))) return '';
  const n = Math.trunc(Number(paise));
  const abs = Math.abs(n);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const sign = n < 0 ? '-' : '';
  return frac === 0 ? `${sign}${whole}` : `${sign}${whole}.${String(frac).padStart(2, '0')}`;
}

/**
 * Format integer paise as Indian Rupees (e.g. ₹12,500 or ₹125.50).
 */
export function formatINR(paise, { showPaise = 'auto', compact = false } = {}) {
  const value = (Number(paise) || 0) / 100;
  if (compact && Math.abs(value) >= 100000) {
    return `₹${(value / 100000).toFixed(value % 100000 === 0 ? 0 : 1)}L`;
  }
  if (compact && Math.abs(value) >= 10000) {
    return `₹${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 1)}K`;
  }
  const hasFraction = Math.abs(Math.trunc(Number(paise) || 0)) % 100 !== 0;
  const minFrac = showPaise === true ? 2 : showPaise === false ? 0 : hasFraction ? 2 : 0;
  const maxFrac = showPaise === false ? 0 : 2;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: minFrac,
    maximumFractionDigits: maxFrac,
  }).format(value);
}

/**
 * Calculate Available Balance = Opening + Income + Budget Additions - Expenses.
 * Monthly budget is strictly NOT part of available balance.
 */
export function calculateAvailableBalance({
  openingBalancePaise = 0,
  totalIncomePaise = 0,
  totalBudgetAdditionsPaise = 0,
  totalExpensesPaise = 0,
}) {
  return (
    Math.trunc(openingBalancePaise) +
    Math.trunc(totalIncomePaise) +
    Math.trunc(totalBudgetAdditionsPaise) -
    Math.trunc(totalExpensesPaise)
  );
}

/**
 * Calculate print total from pages × price per page (exact integer math).
 */
export function calculatePrintTotalPaise(pages, pricePerPagePaise) {
  const p = Number(pages);
  const rate = Number(pricePerPagePaise);
  if (!Number.isInteger(p) || p <= 0 || p > 100000) return null;
  if (!Number.isInteger(rate) || rate < 0) return null;
  return p * rate;
}

/**
 * Compute pending balance and payment status for a print account.
 */
export function computePrintStatus(lifetimeChargesPaise, totalPaidPaise) {
  const charges = Math.max(0, Math.trunc(Number(lifetimeChargesPaise) || 0));
  const paid = Math.max(0, Math.trunc(Number(totalPaidPaise) || 0));
  const pending = Math.max(0, charges - paid);
  let status;
  if (charges === 0) status = 'paid';
  else if (paid >= charges) status = 'paid';
  else if (paid > 0) status = 'partial';
  else status = 'pending';
  return { lifetimeChargesPaise: charges, totalPaidPaise: paid, pendingPaise: pending, status };
}

/**
 * Compute independent monthly budget summary (no carryover from prior months).
 */
export function computeMonthlyBudgetStats(monthlyBudgetPaise, monthSpentPaise) {
  const budget = Math.max(0, Math.trunc(Number(monthlyBudgetPaise) || 0));
  const spent = Math.max(0, Math.trunc(Number(monthSpentPaise) || 0));
  const remaining = budget - spent;
  const utilizationPct = budget > 0 ? Math.round((spent / budget) * 1000) / 10 : 0;
  const level =
    budget === 0 ? 'unset' : utilizationPct >= 100 ? 'over' : utilizationPct >= 80 ? 'warn' : 'good';
  return { budgetPaise: budget, spentPaise: spent, remainingPaise: remaining, utilizationPct, level };
}

/**
 * Generate a safe unique idempotency key for payment submission protection.
 */
export function createIdempotencyKey(prefix = 'pay') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}
