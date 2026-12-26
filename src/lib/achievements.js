// Achievement definitions evaluated directly from real database records

export const ADMIN_ACHIEVEMENTS = [
  {
    key: 'first_rupee',
    title: 'First Entry',
    description: 'Record your first income or budget addition',
    mascot: 'sikka',
    color: 'emerald',
    check: (ctx) => ctx.incomeCount > 0,
  },
  {
    key: 'expense_tracker',
    title: 'Sharp Eye',
    description: 'Track 5 or more personal expenses',
    mascot: 'ank',
    color: 'sky',
    check: (ctx) => ctx.expenseCount >= 5,
  },
  {
    key: 'budget_setter',
    title: 'Planner Pro',
    description: 'Configure a monthly budget target',
    mascot: 'munshi',
    color: 'amber',
    check: (ctx) => (ctx.monthlyBudgetPaise || 0) > 0,
  },
  {
    key: 'under_budget',
    title: 'Steady Saver',
    description: 'Stay under 80% of your monthly budget with spending logged',
    mascot: 'tara',
    color: 'purple',
    check: (ctx) =>
      (ctx.monthlyBudgetPaise || 0) > 0 &&
      (ctx.monthExpensesPaise || 0) > 0 &&
      (ctx.monthExpensesPaise || 0) < ctx.monthlyBudgetPaise * 0.8,
  },
  {
    key: 'print_helper',
    title: 'Print Studio',
    description: 'Manage printing for at least 1 registered friend',
    mascot: 'chaap',
    color: 'rose',
    check: (ctx) => (ctx.friendCount || 0) >= 1,
  },
  {
    key: 'first_collection',
    title: 'All Settled',
    description: 'Record your first cash print payment',
    mascot: 'tara',
    color: 'emerald',
    check: (ctx) => (ctx.totalPaymentsCount || 0) >= 1,
  },
];

export const FRIEND_ACHIEVEMENTS = [
  {
    key: 'friend_welcome',
    title: 'Joined Rupeeya',
    description: 'Created your personal printing account',
    mascot: 'sikka',
    color: 'emerald',
    check: () => true,
  },
  {
    key: 'first_print',
    title: 'First Print',
    description: 'Logged your first print job',
    mascot: 'chaap',
    color: 'sky',
    check: (ctx) => (ctx.totalPages || 0) >= 1,
  },
  {
    key: 'page_century',
    title: '100 Pages Club',
    description: 'Printed 100 or more lifetime pages',
    mascot: 'ank',
    color: 'purple',
    check: (ctx) => (ctx.totalPages || 0) >= 100,
  },
  {
    key: 'zero_dues',
    title: 'Clean Slate',
    description: 'Zero pending balance after printing',
    mascot: 'tara',
    color: 'emerald',
    check: (ctx) => (ctx.lifetimeChargesPaise || 0) > 0 && (ctx.pendingPaise || 0) === 0,
  },
  {
    key: 'first_payment',
    title: 'Prompt Payer',
    description: 'Completed at least one cash payment',
    mascot: 'munshi',
    color: 'amber',
    check: (ctx) => (ctx.paymentCount || 0) >= 1,
  },
];
