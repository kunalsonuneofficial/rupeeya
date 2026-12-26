import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rupeesToPaise,
  paiseToInput,
  formatINR,
  calculateAvailableBalance,
  calculatePrintTotalPaise,
  computePrintStatus,
  computeMonthlyBudgetStats,
} from '../src/lib/money.js';
import { isValidDateString, shiftYearMonth } from '../src/lib/dates.js';

test('rupeesToPaise handles exact integer math without floating-point errors', () => {
  assert.equal(rupeesToPaise('100'), 10000);
  assert.equal(rupeesToPaise('19.99'), 1999);
  assert.equal(rupeesToPaise('₹1,250.5'), 125050);
  assert.equal(rupeesToPaise('0.10'), 10);
  assert.equal(rupeesToPaise('0'), 0);
  assert.equal(rupeesToPaise('-50'), null);
  assert.equal(rupeesToPaise('12.345'), null);
  assert.equal(rupeesToPaise('abc'), null);
  assert.equal(rupeesToPaise(''), null);
});

test('paiseToInput round-trips cleanly', () => {
  assert.equal(paiseToInput(12500), '125');
  assert.equal(paiseToInput(12550), '125.50');
  assert.equal(paiseToInput(5), '0.05');
});

test('formatINR formats Indian Rupee grouping properly', () => {
  assert.equal(formatINR(1250000), '₹12,500');
  assert.equal(formatINR(125050), '₹1,250.50');
});

test('available balance formula excludes monthly budget', () => {
  const balance = calculateAvailableBalance({
    openingBalancePaise: 500000,      // ₹5,000
    totalIncomePaise: 1000000,        // +₹10,000
    totalBudgetAdditionsPaise: 200000,// +₹2,000
    totalExpensesPaise: 350000,       // -₹3,500
  });
  assert.equal(balance, 1350000); // ₹13,500
});

test('monthly budget tracks independently with no carryover', () => {
  const jan = computeMonthlyBudgetStats(1000000, 800000);
  assert.equal(jan.remainingPaise, 200000);
  assert.equal(jan.utilizationPct, 80);
  assert.equal(jan.level, 'warn');

  const feb = computeMonthlyBudgetStats(1000000, 0);
  // ₹2,000 unused January budget is NOT added to February
  assert.equal(feb.remainingPaise, 1000000);
  assert.equal(feb.utilizationPct, 0);
  assert.equal(feb.level, 'good');

  const over = computeMonthlyBudgetStats(500000, 620000);
  assert.equal(over.remainingPaise, -120000);
  assert.equal(over.level, 'over');
});

test('print total and partial payment status math is exact', () => {
  assert.equal(calculatePrintTotalPaise(50, 1000), 50000); // 50 × ₹10 = ₹500
  assert.equal(calculatePrintTotalPaise(0, 200), null);
  assert.equal(calculatePrintTotalPaise(-3, 200), null);

  const partial = computePrintStatus(50000, 35000);
  assert.equal(partial.lifetimeChargesPaise, 50000);
  assert.equal(partial.totalPaidPaise, 35000);
  assert.equal(partial.pendingPaise, 15000);
  assert.equal(partial.status, 'partial');

  const paid = computePrintStatus(50000, 50000);
  assert.equal(paid.pendingPaise, 0);
  assert.equal(paid.status, 'paid');

  const pending = computePrintStatus(50000, 0);
  assert.equal(pending.pendingPaise, 50000);
  assert.equal(pending.status, 'pending');
});

test('date helpers validate and shift months correctly', () => {
  assert.equal(isValidDateString('2026-12-25'), true);
  assert.equal(isValidDateString('2026-02-30'), false);
  assert.equal(shiftYearMonth('2026-12', 1), '2027-01');
  assert.equal(shiftYearMonth('2026-01', -1), '2025-12');
});
