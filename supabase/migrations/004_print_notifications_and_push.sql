-- ============================================================================
-- RUPEEYA — Migration 004: Print-Only Push Subscriptions & Notification History
-- ============================================================================
-- Strictly additive. Preserves ALL existing users, personal finance records,
-- print records, payment history, authentication, and existing RLS policies.
--
-- Security guarantees:
--   1. Friends can manage ONLY their own `push_subscriptions` rows.
--   2. Admin CANNOT read Friends' raw Web Push endpoint/encryption keys;
--      Admin sees only device counts via `get_admin_notification_overview()`.
--   3. Friends can READ ONLY their own `print_notifications` rows and mark
--      them as read (`is_read`, `read_at`) — a trigger blocks tampering with
--      any other column.
--   4. Clients CANNOT insert or delete `print_notifications`; only protected
--      server-side Edge Functions (`service_role`) create notifications.
--   5. Unique partial index on `(recipient_id, schedule_slot)` physically
--      prevents duplicate automatic reminders for the same IST slot.
-- ============================================================================

-- 1. Web Push Subscriptions (per user device)
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE CHECK (char_length(endpoint) BETWEEN 10 AND 2048),
  p256dh TEXT NOT NULL CHECK (char_length(p256dh) >= 16),
  auth TEXT NOT NULL CHECK (char_length(auth) >= 8),
  user_agent TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user
  ON public.push_subscriptions (user_id)
  WHERE is_active = TRUE;

DROP TRIGGER IF EXISTS trg_push_subscriptions_updated_at ON public.push_subscriptions;
CREATE TRIGGER trg_push_subscriptions_updated_at
  BEFORE UPDATE ON public.push_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Print Notification History (both automatic IST reminders & manual admin alerts)
CREATE TABLE IF NOT EXISTS public.print_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 120),
  message TEXT NOT NULL CHECK (char_length(trim(message)) BETWEEN 1 AND 600),
  pending_amount_paise BIGINT NOT NULL CHECK (pending_amount_paise > 0),
  kind TEXT NOT NULL CHECK (kind IN ('auto_morning', 'auto_evening', 'manual_single', 'manual_all')),
  schedule_slot TEXT, -- e.g. '2026-12-26_09:00_IST' or '2026-12-26_18:00_IST'
  delivery_status TEXT NOT NULL DEFAULT 'in_app_only'
    CHECK (delivery_status IN ('sent', 'partial', 'in_app_only', 'failed')),
  push_attempted INTEGER NOT NULL DEFAULT 0 CHECK (push_attempted >= 0),
  push_succeeded INTEGER NOT NULL DEFAULT 0 CHECK (push_succeeded >= 0),
  push_failed INTEGER NOT NULL DEFAULT 0 CHECK (push_failed >= 0),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  sent_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent duplicate automatic reminders for the same recipient + scheduled IST time slot
CREATE UNIQUE INDEX IF NOT EXISTS idx_print_notif_unique_slot
  ON public.print_notifications (recipient_id, schedule_slot)
  WHERE schedule_slot IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_print_notif_recipient_created
  ON public.print_notifications (recipient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_print_notif_unread
  ON public.print_notifications (recipient_id)
  WHERE is_read = FALSE;

CREATE INDEX IF NOT EXISTS idx_print_notif_created
  ON public.print_notifications (created_at DESC);

-- 3. Prevent Friends from modifying anything except `is_read` and `read_at`
CREATE OR REPLACE FUNCTION public.protect_print_notification_content()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_jwt_role TEXT := COALESCE(auth.jwt()->>'role', auth.role(), '');
BEGIN
  IF v_jwt_role = 'service_role' OR current_user IN ('postgres', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.recipient_id IS DISTINCT FROM OLD.recipient_id
     OR NEW.title IS DISTINCT FROM OLD.title
     OR NEW.message IS DISTINCT FROM OLD.message
     OR NEW.pending_amount_paise IS DISTINCT FROM OLD.pending_amount_paise
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW.schedule_slot IS DISTINCT FROM OLD.schedule_slot
     OR NEW.delivery_status IS DISTINCT FROM OLD.delivery_status
     OR NEW.push_attempted IS DISTINCT FROM OLD.push_attempted
     OR NEW.push_succeeded IS DISTINCT FROM OLD.push_succeeded
     OR NEW.push_failed IS DISTINCT FROM OLD.push_failed
     OR NEW.sent_by IS DISTINCT FROM OLD.sent_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Unauthorized: only read status can be updated on notifications.';
  END IF;

  IF NEW.is_read = TRUE AND OLD.is_read = FALSE AND NEW.read_at IS NULL THEN
    NEW.read_at := NOW();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_print_notification ON public.print_notifications;
CREATE TRIGGER trg_protect_print_notification
  BEFORE UPDATE ON public.print_notifications
  FOR EACH ROW EXECUTE FUNCTION public.protect_print_notification_content();

-- 4. Enable Row Level Security (RLS)
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.print_notifications ENABLE ROW LEVEL SECURITY;

-- PUSH SUBSCRIPTIONS: strictly own device rows only (even Admin cannot read raw push keys)
DROP POLICY IF EXISTS "push_subs_self_all" ON public.push_subscriptions;
CREATE POLICY "push_subs_self_all"
  ON public.push_subscriptions FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- PRINT NOTIFICATIONS:
--   - SELECT: recipient reads own; Admin reads all print notification history
--   - UPDATE: recipient marks ONLY own notifications as read
--   - INSERT/DELETE: no client policies (server Edge Functions only via service_role)
DROP POLICY IF EXISTS "print_notif_select_own_or_admin" ON public.print_notifications;
CREATE POLICY "print_notif_select_own_or_admin"
  ON public.print_notifications FOR SELECT
  USING (recipient_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "print_notif_update_own_read" ON public.print_notifications;
CREATE POLICY "print_notif_update_own_read"
  ON public.print_notifications FOR UPDATE
  USING (recipient_id = auth.uid())
  WITH CHECK (recipient_id = auth.uid());

-- 5. Admin-only overview RPC (returns ONLY active Friends with pending_paise > 0)
--    Never exposes raw push subscription endpoint URLs or encryption keys.
CREATE OR REPLACE FUNCTION public.get_admin_notification_overview()
RETURNS TABLE (
  friend_id UUID,
  display_name TEXT,
  avatar_key TEXT,
  avatar_color TEXT,
  pending_paise BIGINT,
  active_push_devices BIGINT,
  last_notification_at TIMESTAMPTZ,
  last_notification_status TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: admin access required.';
  END IF;

  RETURN QUERY
  WITH charges AS (
    SELECT pr.friend_id, COALESCE(SUM(pr.total_paise), 0)::BIGINT AS total_charges
    FROM public.print_records pr
    WHERE pr.deleted_at IS NULL
    GROUP BY pr.friend_id
  ),
  payments AS (
    SELECT pp.friend_id, COALESCE(SUM(pp.amount_paise), 0)::BIGINT AS total_paid
    FROM public.print_payments pp
    WHERE pp.status = 'confirmed'
    GROUP BY pp.friend_id
  ),
  subs AS (
    SELECT ps.user_id, COUNT(*)::BIGINT AS active_devices
    FROM public.push_subscriptions ps
    WHERE ps.is_active = TRUE
    GROUP BY ps.user_id
  ),
  last_notif AS (
    SELECT DISTINCT ON (pn.recipient_id)
      pn.recipient_id,
      pn.created_at,
      pn.delivery_status
    FROM public.print_notifications pn
    ORDER BY pn.recipient_id, pn.created_at DESC
  )
  SELECT
    p.id AS friend_id,
    p.display_name,
    p.avatar_key,
    p.avatar_color,
    (COALESCE(c.total_charges, 0) - COALESCE(pay.total_paid, 0))::BIGINT AS pending_paise,
    COALESCE(s.active_devices, 0)::BIGINT AS active_push_devices,
    ln.created_at AS last_notification_at,
    ln.delivery_status AS last_notification_status
  FROM public.profiles p
  LEFT JOIN charges c ON c.friend_id = p.id
  LEFT JOIN payments pay ON pay.friend_id = p.id
  LEFT JOIN subs s ON s.user_id = p.id
  LEFT JOIN last_notif ln ON ln.recipient_id = p.id
  WHERE p.role = 'friend'
    AND p.is_active = TRUE
    AND (COALESCE(c.total_charges, 0) - COALESCE(pay.total_paid, 0)) > 0
  ORDER BY pending_paise DESC, p.display_name ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_notification_overview() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_notification_overview() TO authenticated;

-- 6. Admin notification history helper with friend display names (never touches personal finance)
CREATE OR REPLACE FUNCTION public.get_admin_notification_history(p_limit INTEGER DEFAULT 60)
RETURNS TABLE (
  id UUID,
  recipient_id UUID,
  recipient_name TEXT,
  title TEXT,
  message TEXT,
  pending_amount_paise BIGINT,
  kind TEXT,
  schedule_slot TEXT,
  delivery_status TEXT,
  push_attempted INTEGER,
  push_succeeded INTEGER,
  push_failed INTEGER,
  is_read BOOLEAN,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: admin access required.';
  END IF;

  RETURN QUERY
  SELECT
    pn.id,
    pn.recipient_id,
    p.display_name AS recipient_name,
    pn.title,
    pn.message,
    pn.pending_amount_paise,
    pn.kind,
    pn.schedule_slot,
    pn.delivery_status,
    pn.push_attempted,
    pn.push_succeeded,
    pn.push_failed,
    pn.is_read,
    pn.created_at
  FROM public.print_notifications pn
  JOIN public.profiles p ON p.id = pn.recipient_id
  ORDER BY pn.created_at DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 60), 200));
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_notification_history(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_notification_history(INTEGER) TO authenticated;
