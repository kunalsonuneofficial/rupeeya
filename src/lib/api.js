import { supabase } from './supabase';
import { toLocalDateString, toYearMonth } from './dates';

function requireClient() {
  if (!supabase) {
    throw new Error('Supabase is not configured. Please add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to your .env file.');
  }
  return supabase;
}

function handleError(error, fallback = 'Something went wrong.') {
  if (!error) return;
  const msg = error.message || error.details || fallback;
  throw new Error(msg);
}

// ---------------------------------------------------------------------------
// AUTH & PROFILES (Google-Only + Server-Side Role Verification)
// ---------------------------------------------------------------------------

/**
 * Verifies the authenticated Google OAuth user on the server via the
 * `sync-user-role` Supabase Edge Function and returns the authoritative
 * profile row (with server-assigned `role`: 'admin' | 'friend').
 * Never trusts frontend role checks or editable user_metadata.
 */
export async function syncUserRole() {
  const client = requireClient();
  const { data, error } = await client.functions.invoke('sync-user-role', {
    method: 'POST',
  });
  if (error) {
    let message = error.message || 'Failed to verify account role on the server.';
    try {
      if (error.context && typeof error.context.json === 'function') {
        const body = await error.context.json();
        if (body?.error) message = body.error;
      }
    } catch {
      // keep fallback message
    }
    throw new Error(message);
  }
  if (!data?.profile) {
    throw new Error('Server did not return a verified profile.');
  }
  return data.profile;
}

export async function fetchMyProfile(userId) {
  const client = requireClient();
  const { data, error } = await client
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();
  handleError(error, 'Failed to load profile.');
  return data;
}

export async function updateMyProfile(userId, updates) {
  const client = requireClient();
  // Explicitly whitelist safe editable fields; NEVER include `role`
  const safeUpdates = {};
  if (typeof updates.display_name === 'string') safeUpdates.display_name = updates.display_name.trim();
  if (typeof updates.avatar_key === 'string') safeUpdates.avatar_key = updates.avatar_key;
  if (typeof updates.avatar_color === 'string') safeUpdates.avatar_color = updates.avatar_color;
  if (typeof updates.phone === 'string') safeUpdates.phone = updates.phone.trim() || null;
  if (typeof updates.opening_balance_paise === 'number' && updates.opening_balance_paise >= 0) {
    safeUpdates.opening_balance_paise = Math.trunc(updates.opening_balance_paise);
  }

  const { data, error } = await client
    .from('profiles')
    .update(safeUpdates)
    .eq('id', userId)
    .select()
    .single();
  handleError(error, 'Failed to update profile.');
  return data;
}

export async function adminUpdateFriend(friendId, updates) {
  const client = requireClient();
  const safeUpdates = {};
  if (typeof updates.display_name === 'string') safeUpdates.display_name = updates.display_name.trim();
  if (typeof updates.is_active === 'boolean') safeUpdates.is_active = updates.is_active;
  if (typeof updates.phone === 'string') safeUpdates.phone = updates.phone.trim() || null;
  const { data, error } = await client
    .from('profiles')
    .update(safeUpdates)
    .eq('id', friendId)
    .eq('role', 'friend')
    .select()
    .single();
  handleError(error, 'Failed to update friend account.');
  return data;
}

// ---------------------------------------------------------------------------
// ADMIN SETTINGS
// ---------------------------------------------------------------------------

export async function fetchAdminSettings() {
  const client = requireClient();
  const { data, error } = await client
    .from('admin_settings')
    .select('*')
    .eq('id', 1)
    .single();
  handleError(error, 'Failed to load settings.');
  return data;
}

export async function updateAdminSettings(updates, adminId) {
  const client = requireClient();
  const payload = {
    updated_by: adminId,
  };
  if (updates.opening_balance_paise !== undefined) payload.opening_balance_paise = updates.opening_balance_paise;
  if (updates.default_price_per_page_paise !== undefined) payload.default_price_per_page_paise = updates.default_price_per_page_paise;
  if (updates.app_name !== undefined) payload.app_name = updates.app_name;

  const { data, error } = await client
    .from('admin_settings')
    .update(payload)
    .eq('id', 1)
    .select()
    .single();
  handleError(error, 'Failed to save settings.');
  return data;
}

// ---------------------------------------------------------------------------
// EXPENSE CATEGORIES
// ---------------------------------------------------------------------------

export async function fetchCategories({ includeArchived = false } = {}) {
  const client = requireClient();
  let query = client
    .from('expense_categories')
    .select('*')
    .order('is_default', { ascending: false })
    .order('name', { ascending: true });
  if (!includeArchived) query = query.eq('is_archived', false);
  const { data, error } = await query;
  handleError(error, 'Failed to load categories.');
  return data || [];
}

export async function createCategory({ name, icon_key = 'tag', color_key = 'emerald', created_by }) {
  const client = requireClient();
  const { data, error } = await client
    .from('expense_categories')
    .insert({ name: name.trim(), icon_key, color_key, is_default: false, created_by })
    .select()
    .single();
  handleError(error, 'Failed to create category.');
  return data;
}

export async function updateCategory(id, updates) {
  const client = requireClient();
  const { data, error } = await client
    .from('expense_categories')
    .update(updates)
    .eq('id', id)
    .select()
    .single();
  handleError(error, 'Failed to update category.');
  return data;
}

// ---------------------------------------------------------------------------
// PERSONAL FINANCE & SUMMARY (Strictly per-user; enforced by DB RLS + auth.uid())
// ---------------------------------------------------------------------------

export async function fetchPersonalFinanceSummary(today = toLocalDateString(), yearMonth = toYearMonth()) {
  const client = requireClient();
  const { data, error } = await client.rpc('personal_finance_summary', {
    p_today: today,
    p_year_month: yearMonth,
  });
  handleError(error, 'Failed to load finance summary.');
  return data;
}

export async function fetchAdminFinanceSummary(today = toLocalDateString(), yearMonth = toYearMonth()) {
  return fetchPersonalFinanceSummary(today, yearMonth);
}

export async function fetchTransactions({
  userId = null,
  type = 'all',
  categoryId = 'all',
  search = '',
  dateFrom = '',
  dateTo = '',
  sort = 'date_desc',
  limit = 100,
  offset = 0,
} = {}) {
  const client = requireClient();
  let query = client
    .from('personal_transactions')
    .select('*, category:expense_categories(id, name, icon_key, color_key)', { count: 'exact' })
    .is('deleted_at', null);

  if (userId) query = query.eq('created_by', userId);
  if (type && type !== 'all') query = query.eq('type', type);
  if (categoryId && categoryId !== 'all') query = query.eq('category_id', categoryId);
  if (dateFrom) query = query.gte('transaction_date', dateFrom);
  if (dateTo) query = query.lte('transaction_date', dateTo);
  if (search && search.trim()) {
    query = query.or(`description.ilike.%${search.trim()}%,notes.ilike.%${search.trim()}%`);
  }

  if (sort === 'date_asc') query = query.order('transaction_date', { ascending: true }).order('created_at', { ascending: true });
  else if (sort === 'amount_desc') query = query.order('amount_paise', { ascending: false });
  else if (sort === 'amount_asc') query = query.order('amount_paise', { ascending: true });
  else query = query.order('transaction_date', { ascending: false }).order('created_at', { ascending: false });

  query = query.range(offset, offset + limit - 1);

  const { data, error, count } = await query;
  handleError(error, 'Failed to load transactions.');
  return { rows: data || [], count: count || 0 };
}

export async function fetchAllTransactionsSince(dateFrom, userId = null) {
  const client = requireClient();
  let query = client
    .from('personal_transactions')
    .select('id, type, amount_paise, category_id, description, transaction_date, category:expense_categories(id, name, icon_key, color_key)')
    .is('deleted_at', null)
    .order('transaction_date', { ascending: true });
  if (userId) query = query.eq('created_by', userId);
  if (dateFrom) query = query.gte('transaction_date', dateFrom);
  const { data, error } = await query;
  handleError(error, 'Failed to load transaction analytics.');
  return data || [];
}

export async function createTransaction({ type, amount_paise, category_id, description, notes, transaction_date, created_by }) {
  const client = requireClient();
  const { data, error } = await client
    .from('personal_transactions')
    .insert({
      type,
      amount_paise,
      category_id: category_id || null,
      description: description.trim(),
      notes: notes?.trim() || null,
      transaction_date: transaction_date || toLocalDateString(),
      created_by,
    })
    .select('*, category:expense_categories(id, name, icon_key, color_key)')
    .single();
  handleError(error, 'Failed to save transaction.');
  return data;
}

export async function updateTransaction(id, updates) {
  const client = requireClient();
  const payload = {};
  if (updates.amount_paise !== undefined) payload.amount_paise = updates.amount_paise;
  if (updates.category_id !== undefined) payload.category_id = updates.category_id || null;
  if (updates.description !== undefined) payload.description = updates.description.trim();
  if (updates.notes !== undefined) payload.notes = updates.notes?.trim() || null;
  if (updates.transaction_date !== undefined) payload.transaction_date = updates.transaction_date;
  if (updates.type !== undefined) payload.type = updates.type;

  const { data, error } = await client
    .from('personal_transactions')
    .update(payload)
    .eq('id', id)
    .select('*, category:expense_categories(id, name, icon_key, color_key)')
    .single();
  handleError(error, 'Failed to update transaction.');
  return data;
}

export async function softDeleteTransaction(id) {
  const client = requireClient();
  const { error } = await client
    .from('personal_transactions')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id);
  handleError(error, 'Failed to delete transaction.');
}

// ---------------------------------------------------------------------------
// BUDGETS (Per-user Monthly & Category-wise, independent per month)
// ---------------------------------------------------------------------------

export async function fetchMonthlyBudget(yearMonth = toYearMonth(), userId = null) {
  const client = requireClient();
  let query = client
    .from('monthly_budgets')
    .select('*')
    .eq('year_month', yearMonth);
  if (userId) query = query.eq('user_id', userId);
  const { data, error } = await query.maybeSingle();
  handleError(error, 'Failed to load monthly budget.');
  return data;
}

export async function upsertMonthlyBudget({ user_id, year_month, budget_paise, notes, updated_by }) {
  const client = requireClient();
  const ownerId = user_id || updated_by;
  const { data, error } = await client
    .from('monthly_budgets')
    .upsert(
      { user_id: ownerId, year_month, budget_paise, notes: notes?.trim() || null, updated_by: ownerId },
      { onConflict: 'user_id,year_month' }
    )
    .select()
    .single();
  handleError(error, 'Failed to save monthly budget.');
  return data;
}

export async function fetchCategoryBudgets(yearMonth = toYearMonth(), userId = null) {
  const client = requireClient();
  let query = client
    .from('category_budgets')
    .select('*')
    .eq('year_month', yearMonth);
  if (userId) query = query.eq('user_id', userId);
  const { data, error } = await query;
  handleError(error, 'Failed to load category budgets.');
  return data || [];
}

export async function upsertCategoryBudget({ user_id, year_month, category_id, budget_paise }) {
  const client = requireClient();
  const { data, error } = await client
    .from('category_budgets')
    .upsert(
      { user_id, year_month, category_id, budget_paise },
      { onConflict: 'user_id,year_month,category_id' }
    )
    .select()
    .single();
  handleError(error, 'Failed to save category budget.');
  return data;
}

// ---------------------------------------------------------------------------
// PRINT MANAGEMENT
// ---------------------------------------------------------------------------

export async function fetchPrintSummaries(friendId = null) {
  const client = requireClient();
  const { data, error } = await client.rpc('get_print_summaries', {
    p_friend_id: friendId || null,
  });
  handleError(error, 'Failed to load printing summaries.');
  return data || [];
}

export async function fetchPrintRecords({ friendId = null, limit = 100, offset = 0 } = {}) {
  const client = requireClient();
  let query = client
    .from('print_records')
    .select('*', { count: 'exact' })
    .is('deleted_at', null)
    .order('print_date', { ascending: false })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (friendId) query = query.eq('friend_id', friendId);
  const { data, error, count } = await query;
  handleError(error, 'Failed to load print records.');
  return { rows: data || [], count: count || 0 };
}

export async function fetchPrintPayments({ friendId = null, limit = 100, offset = 0 } = {}) {
  const client = requireClient();
  let query = client
    .from('print_payments')
    .select('*', { count: 'exact' })
    .order('payment_date', { ascending: false })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (friendId) query = query.eq('friend_id', friendId);
  const { data, error, count } = await query;
  handleError(error, 'Failed to load payment history.');
  return { rows: data || [], count: count || 0 };
}

export async function addPrintRecord({
  friendId,
  pages,
  pricePerPagePaise = null,
  totalPaise = null,
  description = 'Print job',
  printDate = toLocalDateString(),
}) {
  const client = requireClient();
  const { data, error } = await client.rpc('add_print_record', {
    p_friend_id: friendId,
    p_pages: pages,
    p_price_per_page_paise: pricePerPagePaise,
    p_total_paise: totalPaise,
    p_description: description,
    p_print_date: printDate,
  });
  handleError(error, 'Failed to add print record.');
  return data;
}

export async function recordPrintPayment({
  friendId,
  amountPaise,
  paymentDate = toLocalDateString(),
  note = '',
  idempotencyKey,
}) {
  const client = requireClient();
  const { data, error } = await client.rpc('record_print_payment', {
    p_friend_id: friendId,
    p_amount_paise: amountPaise,
    p_payment_date: paymentDate,
    p_note: note || null,
    p_idempotency_key: idempotencyKey || null,
  });
  handleError(error, 'Failed to record payment.');
  return data;
}

export async function softDeletePrintRecord(id) {
  const client = requireClient();
  const { error } = await client
    .from('print_records')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id);
  handleError(error, 'Failed to remove print record.');
}

// ---------------------------------------------------------------------------
// AUDIT LOGS (Admin read-only)
// ---------------------------------------------------------------------------

export async function fetchAuditLogs(limit = 40) {
  const client = requireClient();
  const { data, error } = await client
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  handleError(error, 'Failed to load audit logs.');
  return data || [];
}

// ---------------------------------------------------------------------------
// PRINT-ONLY NOTIFICATIONS & WEB PUSH SUBSCRIPTIONS
// ---------------------------------------------------------------------------

export async function fetchAdminNotificationOverview() {
  const client = requireClient();
  const { data, error } = await client.rpc('get_admin_notification_overview');
  handleError(error, 'Failed to load pending notification overview.');
  return data || [];
}

export async function fetchAdminNotificationHistory(limit = 60) {
  const client = requireClient();
  const { data, error } = await client.rpc('get_admin_notification_history', {
    p_limit: limit,
  });
  handleError(error, 'Failed to load notification history.');
  return data || [];
}

export async function sendManualPrintNotification({ mode, recipientId, title, message }) {
  const client = requireClient();
  const { data, error } = await client.functions.invoke('send-manual-notification', {
    method: 'POST',
    body: { mode, recipientId: recipientId || undefined, title, message },
  });
  if (error) {
    let msg = error.message || 'Failed to send notification.';
    try {
      if (error.context && typeof error.context.json === 'function') {
        const body = await error.context.json();
        if (body?.error) msg = body.error;
      }
    } catch {
      // keep fallback message
    }
    throw new Error(msg);
  }
  return data;
}

export async function fetchMyNotifications(recipientId, limit = 60) {
  const client = requireClient();
  let query = client
    .from('print_notifications')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (recipientId) query = query.eq('recipient_id', recipientId);
  const { data, error } = await query;
  handleError(error, 'Failed to load notifications.');
  return data || [];
}

export async function fetchUnreadNotificationCount(recipientId) {
  const client = requireClient();
  let query = client
    .from('print_notifications')
    .select('id', { count: 'exact', head: true })
    .eq('is_read', false);
  if (recipientId) query = query.eq('recipient_id', recipientId);
  const { count, error } = await query;
  if (error) return 0;
  return count || 0;
}

export async function markNotificationRead(id, recipientId) {
  const client = requireClient();
  let query = client
    .from('print_notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('id', id);
  if (recipientId) query = query.eq('recipient_id', recipientId);
  const { error } = await query;
  handleError(error, 'Failed to mark notification as read.');
}

export async function markAllNotificationsRead(recipientId) {
  const client = requireClient();
  const { error } = await client
    .from('print_notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('recipient_id', recipientId)
    .eq('is_read', false);
  handleError(error, 'Failed to mark notifications as read.');
}

export async function savePushSubscription({ userId, subscription }) {
  const client = requireClient();
  const { data, error } = await client
    .from('push_subscriptions')
    .upsert(
      {
        user_id: userId,
        endpoint: subscription.endpoint,
        p256dh: subscription.p256dh,
        auth: subscription.auth,
        user_agent: subscription.userAgent || null,
        is_active: true,
        last_error: null,
      },
      { onConflict: 'endpoint' }
    )
    .select('id, endpoint, is_active')
    .single();
  handleError(error, 'Failed to save push subscription.');
  return data;
}

export async function removePushSubscription(endpoint) {
  const client = requireClient();
  const { error } = await client
    .from('push_subscriptions')
    .delete()
    .eq('endpoint', endpoint);
  handleError(error, 'Failed to remove push subscription.');
}
