// Pure, testable Print Notification helpers (no DOM/Supabase imports)

import { formatINR } from './money.js';

export const DEVELOPER_CREDIT = 'Developed by Prathmesh Dafare';

export const NOTIFICATION_KIND_LABELS = {
  auto_morning: 'Auto 9:00 AM',
  auto_evening: 'Auto 6:00 PM',
  manual_single: 'Manual',
  manual_all: 'Broadcast',
};

export const NOTIFICATION_STATUS_LABELS = {
  sent: 'Sent',
  partial: 'Partial',
  in_app_only: 'In-App Only',
  failed: 'Failed',
};

/**
 * Filter ONLY active Friends whose pending print balance is strictly greater than ₹0.
 * Never includes Admin or zero-balance accounts.
 */
export function filterEligiblePendingFriends(summaries = []) {
  return summaries.filter(
    (s) =>
      (!s.role || s.role === 'friend') &&
      s.is_active !== false &&
      Number(s.pending_paise || 0) > 0
  );
}

/**
 * Compute deterministic IST schedule slot for duplicate prevention.
 */
export function buildIstScheduleSlot(date = new Date(), forcedSlot) {
  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const hourFmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    hour12: false,
  });
  const dateIst = dateFmt.format(date);
  const istHour = parseInt(hourFmt.format(date), 10);
  const isMorning = forcedSlot === 'morning' ? true : forcedSlot === 'evening' ? false : istHour < 14;
  return {
    slotKey: `${dateIst}_${isMorning ? '09:00' : '18:00'}_IST`,
    kind: isMorning ? 'auto_morning' : 'auto_evening',
    dateIst,
  };
}

/**
 * Replace `{pending_amount}` token inside custom messages with exact INR balance.
 */
export function interpolateNotificationMessage(template, pendingPaise) {
  const amountText = formatINR(pendingPaise);
  return String(template || '').replaceAll('{pending_amount}', amountText);
}

export function buildAutoReminderMessage(pendingPaise) {
  return `Your print account has an outstanding balance of ${formatINR(pendingPaise)}. Please clear your pending payment.`;
}

export function formatIstDateTime(isoString) {
  if (!isoString) return 'Never';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return String(isoString);
  return dt.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatIstDate(isoString) {
  if (!isoString) return '—';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return String(isoString);
  return dt.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatIstTime(isoString) {
  if (!isoString) return '—';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return String(isoString);
  return (
    dt.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }) + ' IST'
  );
}
