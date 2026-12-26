// Local-timezone safe date helpers (avoids UTC off-by-one bugs in IST / other timezones)

export function toLocalDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toYearMonth(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatShortDate(dateStr) {
  if (!dateStr) return '—';
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return String(dateStr);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDayMonth(dateStr) {
  if (!dateStr) return '—';
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return String(dateStr);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function formatMonthLabel(yearMonth) {
  if (!yearMonth || !/^\d{4}-\d{2}$/.test(yearMonth)) return String(yearMonth || '');
  const [y, m] = yearMonth.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

export function formatMonthShort(yearMonth) {
  if (!yearMonth || !/^\d{4}-\d{2}$/.test(yearMonth)) return String(yearMonth || '');
  const [y, m] = yearMonth.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short' });
}

export function shiftYearMonth(yearMonth, deltaMonths) {
  const [y, m] = yearMonth.split('-').map(Number);
  const dt = new Date(y, m - 1 + deltaMonths, 1);
  return toYearMonth(dt);
}

export function getGreeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function getLastNDays(n = 7, fromDate = new Date()) {
  const list = [];
  for (let i = n - 1; i >= 0; i--) {
    const dt = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate() - i);
    list.push({
      date: toLocalDateString(dt),
      label: dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
      weekday: dt.toLocaleDateString('en-IN', { weekday: 'short' }),
    });
  }
  return list;
}

export function getLastNMonths(n = 6, fromDate = new Date()) {
  const list = [];
  for (let i = n - 1; i >= 0; i--) {
    const dt = new Date(fromDate.getFullYear(), fromDate.getMonth() - i, 1);
    const ym = toYearMonth(dt);
    list.push({
      yearMonth: ym,
      label: formatMonthShort(ym),
      fullLabel: formatMonthLabel(ym),
    });
  }
  return list;
}

export function isValidDateString(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}
