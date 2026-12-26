-- ============================================================================
-- RUPEEYA — Complete RLS, Privacy & Financial Integrity Test Suite
-- ============================================================================
-- Compatible with:
--   - 001_initial_schema.sql
--   - 002_google_only_admin_auth.sql
--   - 003_per_user_personal_finance_rls.sql
--
-- SAFETY:
--   - Runs ENTIRELY inside `BEGIN; ... ROLLBACK;` so ZERO test data persists.
--   - Uses fresh random UUIDs (`gen_random_uuid()`) — does not assume any
--     specific test users or IDs exist.
--   - Handles an already-existing live Admin account safely inside the
--     rolled-back transaction so `one_admin_only` never blocks the test run.
--   - Does NOT modify production migrations, app code, or weaken RLS.
--
-- RUN: Paste the entire file into Supabase SQL Editor and click Run.
-- EXPECTED: Notice "ALL RUPEEYA RLS, PRIVACY & INTEGRITY TESTS PASSED!"
--           followed by ROLLBACK.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  -- Pre-existing real admin (if any — restored automatically by ROLLBACK)
  v_preexisting_admin_id UUID;

  -- Synthetic isolated test users (random UUIDs; zero collisions)
  v_admin_id      UUID := gen_random_uuid();
  v_friend1_id    UUID := gen_random_uuid();
  v_friend2_id    UUID := gen_random_uuid();
  v_dup_admin_id  UUID := gen_random_uuid();

  -- Synthetic test record IDs
  v_default_cat_id   UUID;
  v_admin_cat_id     UUID;
  v_friend1_cat_id   UUID;
  v_friend1_tx_id    UUID;
  v_friend1_mb_id    UUID;
  v_friend1_cb_id    UUID;
  v_print_row        public.print_records;

  -- Verification scratch variables
  v_ym         TEXT := to_char(CURRENT_DATE, 'YYYY-MM');
  v_next_ym    TEXT := to_char((date_trunc('month', CURRENT_DATE) + INTERVAL '1 month')::DATE, 'YYYY-MM');
  v_count      INT;
  v_row_count  INT;
  v_summary    JSONB;
  v_summary2   JSONB;
  v_payment    JSONB;
  v_err_caught BOOLEAN;
BEGIN
  -- ==========================================================================
  -- 0. SETUP (runs as postgres / SQL Editor owner before impersonating roles)
  -- ==========================================================================

  -- Pick one existing seeded default category (guaranteed by 001 migration)
  SELECT id INTO v_default_cat_id
  FROM public.expense_categories
  WHERE is_default = TRUE
  ORDER BY name ASC
  LIMIT 1;
  ASSERT v_default_cat_id IS NOT NULL, 'SETUP FAIL: No seeded default expense_categories found.';

  -- Temporarily move any existing live admin aside INSIDE THIS TRANSACTION ONLY
  -- (strictly rolled back at the end — zero real data changes persist)
  SELECT id INTO v_preexisting_admin_id
  FROM public.profiles
  WHERE role = 'admin'
  LIMIT 1;

  IF v_preexisting_admin_id IS NOT NULL THEN
    UPDATE public.profiles SET role = 'friend' WHERE id = v_preexisting_admin_id;
  END IF;

  -- Create isolated synthetic auth users (fires handle_new_user() trigger)
  INSERT INTO auth.users (id, email, raw_user_meta_data, aud, role, email_confirmed_at)
  VALUES
    (v_admin_id,     'test-admin-'   || v_admin_id     || '@rupeeya.invalid', '{"full_name":"Test Admin"}',   'authenticated', 'authenticated', NOW()),
    (v_friend1_id,   'test-friend1-' || v_friend1_id   || '@rupeeya.invalid', '{"full_name":"Test Friend 1"}','authenticated', 'authenticated', NOW()),
    (v_friend2_id,   'test-friend2-' || v_friend2_id   || '@rupeeya.invalid', '{"full_name":"Test Friend 2"}','authenticated', 'authenticated', NOW()),
    (v_dup_admin_id, 'test-admin2-'  || v_dup_admin_id || '@rupeeya.invalid', '{"full_name":"Test Dup Admin"}','authenticated', 'authenticated', NOW());

  -- Verify handle_new_user() ALWAYS defaults everyone to 'friend'
  SELECT COUNT(*) INTO v_count
  FROM public.profiles
  WHERE id IN (v_admin_id, v_friend1_id, v_friend2_id, v_dup_admin_id)
    AND role = 'friend';
  ASSERT v_count = 4, 'FAIL [Auth]: handle_new_user() must default all new users to friend role.';

  -- Promote synthetic test admin (simulates server-side Edge Function using service_role)
  UPDATE public.profiles SET role = 'admin' WHERE id = v_admin_id;

  -- Verify `one_admin_only` partial unique index rejects a second admin
  v_err_caught := FALSE;
  BEGIN
    UPDATE public.profiles SET role = 'admin' WHERE id = v_dup_admin_id;
  EXCEPTION WHEN unique_violation THEN
    v_err_caught := TRUE;
  END;
  ASSERT v_err_caught, 'FAIL [Auth]: one_admin_only unique index must reject a second admin.';

  -- Switch to `authenticated` role so ALL RLS policies are strictly enforced!
  SET LOCAL ROLE authenticated;

  -- ==========================================================================
  -- 1. SEED PERSONAL FINANCE AS EACH USER (genuine auth.uid() & audit logs!)
  -- ==========================================================================

  -- --- As ADMIN ---
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin_id, 'role', 'authenticated')::TEXT, TRUE);

  UPDATE public.profiles SET opening_balance_paise = 500000 WHERE id = v_admin_id; -- ₹5,000

  INSERT INTO public.expense_categories (name, icon_key, color_key, is_default, created_by)
  VALUES ('AdminPrivateCat_' || left(v_admin_id::TEXT, 8), 'tag', 'emerald', FALSE, v_admin_id)
  RETURNING id INTO v_admin_cat_id;

  INSERT INTO public.personal_transactions (type, amount_paise, category_id, description, transaction_date, created_by)
  VALUES
    ('income',          1000000, NULL,             'Admin salary',      CURRENT_DATE, v_admin_id), -- +₹10,000
    ('budget_addition',  200000, NULL,             'Admin extra add',   CURRENT_DATE, v_admin_id), -- +₹2,000
    ('expense',          350000, v_default_cat_id, 'Admin groceries',   CURRENT_DATE, v_admin_id); -- -₹3,500

  INSERT INTO public.monthly_budgets (user_id, year_month, budget_paise)
  VALUES (v_admin_id, v_ym, 1000000); -- ₹10,000

  INSERT INTO public.category_budgets (user_id, year_month, category_id, budget_paise)
  VALUES (v_admin_id, v_ym, v_default_cat_id, 400000); -- ₹4,000

  -- --- As FRIEND 1 (populates audit_logs with actor_id = v_friend1_id!) ---
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_friend1_id, 'role', 'authenticated')::TEXT, TRUE);

  UPDATE public.profiles SET opening_balance_paise = 100000 WHERE id = v_friend1_id; -- ₹1,000

  INSERT INTO public.expense_categories (name, icon_key, color_key, is_default, created_by)
  VALUES ('Friend1PrivateCat_' || left(v_friend1_id::TEXT, 8), 'coffee', 'amber', FALSE, v_friend1_id)
  RETURNING id INTO v_friend1_cat_id;

  INSERT INTO public.personal_transactions (type, amount_paise, category_id, description, transaction_date, created_by)
  VALUES
    ('income',  500000, NULL,             'Friend1 pocket money', CURRENT_DATE, v_friend1_id) -- +₹5,000
  RETURNING id INTO v_friend1_tx_id;

  INSERT INTO public.personal_transactions (type, amount_paise, category_id, description, transaction_date, created_by)
  VALUES
    ('expense', 120000, v_friend1_cat_id, 'Friend1 coffee',       CURRENT_DATE, v_friend1_id); -- -₹1,200

  INSERT INTO public.monthly_budgets (user_id, year_month, budget_paise)
  VALUES (v_friend1_id, v_ym, 300000) -- ₹3,000
  RETURNING id INTO v_friend1_mb_id;

  INSERT INTO public.category_budgets (user_id, year_month, category_id, budget_paise)
  VALUES (v_friend1_id, v_ym, v_friend1_cat_id, 150000) -- ₹1,500
  RETURNING id INTO v_friend1_cb_id;

  -- Verify Friend 1's own personal finance summary math: 1000 + 5000 - 1200 = ₹4,800 (480000 paise)
  SELECT public.personal_finance_summary(CURRENT_DATE, v_ym) INTO v_summary;
  ASSERT (v_summary->>'available_balance_paise')::BIGINT = 480000,
    FORMAT('FAIL [Calc]: Friend 1 expected balance 480000, got %s', v_summary->>'available_balance_paise');
  ASSERT (v_summary->>'remaining_budget_paise')::BIGINT = 180000,
    FORMAT('FAIL [Calc]: Friend 1 expected remaining budget 180000, got %s', v_summary->>'remaining_budget_paise');

  -- Verify monthly budget independence (next month does NOT carry over unused ₹1,800)
  SELECT public.personal_finance_summary((date_trunc('month', CURRENT_DATE) + INTERVAL '1 month')::DATE, v_next_ym)
    INTO v_summary2;
  ASSERT (v_summary2->>'monthly_budget_paise')::BIGINT = 0,
    'FAIL [Budget]: Next month budget should start at 0 with no auto-carryover.';
  ASSERT (v_summary2->>'available_balance_paise')::BIGINT = 480000,
    'FAIL [Budget]: Available balance must remain independent of monthly budget resets.';

  -- ==========================================================================
  -- 2. TEST: ADMIN CANNOT ACCESS FRIEND 1's PERSONAL FINANCE OR AUDIT LOGS
  -- ==========================================================================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin_id, 'role', 'authenticated')::TEXT, TRUE);

  -- Admin's personal_finance_summary & admin_finance_summary MUST equal ONLY Admin's data:
  -- 5000 + 10000 + 2000 - 3500 = ₹13,500 (1350000 paise); budget 10000 - 3500 = ₹6,500 (650000 paise)
  SELECT public.personal_finance_summary(CURRENT_DATE, v_ym) INTO v_summary;
  ASSERT (v_summary->>'available_balance_paise')::BIGINT = 1350000,
    FORMAT('FAIL [Privacy]: Admin personal_finance_summary leaked other data! Got %s', v_summary->>'available_balance_paise');
  ASSERT (v_summary->>'remaining_budget_paise')::BIGINT = 650000,
    FORMAT('FAIL [Privacy]: Admin remaining_budget_paise leaked other data! Got %s', v_summary->>'remaining_budget_paise');

  SELECT public.admin_finance_summary(CURRENT_DATE, v_ym) INTO v_summary2;
  ASSERT (v_summary2->>'available_balance_paise')::BIGINT = 1350000,
    'FAIL [Privacy]: Legacy admin_finance_summary() must delegate strictly to caller-scoped summary.';

  -- Requirement 1: Admin cannot SELECT, UPDATE, or DELETE Friend 1's personal transactions
  SELECT COUNT(*) INTO v_count FROM public.personal_transactions WHERE created_by = v_friend1_id;
  ASSERT v_count = 0, 'FAIL [RLS-1]: Admin must NOT read Friend 1 personal_transactions.';

  UPDATE public.personal_transactions SET description = 'Admin tampered' WHERE id = v_friend1_tx_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  ASSERT v_row_count = 0, 'FAIL [RLS-1]: Admin must NOT update Friend 1 personal_transactions.';

  DELETE FROM public.personal_transactions WHERE id = v_friend1_tx_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  ASSERT v_row_count = 0, 'FAIL [RLS-1]: Admin must NOT delete Friend 1 personal_transactions.';

  -- Requirement 2: Admin cannot access Friend 1's monthly budgets, category budgets, or custom categories
  SELECT COUNT(*) INTO v_count FROM public.monthly_budgets WHERE user_id = v_friend1_id;
  ASSERT v_count = 0, 'FAIL [RLS-2]: Admin must NOT read Friend 1 monthly_budgets.';

  UPDATE public.monthly_budgets SET budget_paise = 99999 WHERE id = v_friend1_mb_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  ASSERT v_row_count = 0, 'FAIL [RLS-2]: Admin must NOT update Friend 1 monthly_budgets.';

  SELECT COUNT(*) INTO v_count FROM public.category_budgets WHERE user_id = v_friend1_id;
  ASSERT v_count = 0, 'FAIL [RLS-2]: Admin must NOT read Friend 1 category_budgets.';

  UPDATE public.category_budgets SET budget_paise = 99999 WHERE id = v_friend1_cb_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  ASSERT v_row_count = 0, 'FAIL [RLS-2]: Admin must NOT update Friend 1 category_budgets.';

  SELECT COUNT(*) INTO v_count FROM public.expense_categories WHERE id = v_friend1_cat_id;
  ASSERT v_count = 0, 'FAIL [RLS-2]: Admin must NOT read Friend 1 custom expense_categories.';

  -- Admin cannot insert a category_budget referencing Friend 1's private custom category
  v_err_caught := FALSE;
  BEGIN
    INSERT INTO public.category_budgets (user_id, year_month, category_id, budget_paise)
    VALUES (v_admin_id, v_ym, v_friend1_cat_id, 50000);
  EXCEPTION WHEN insufficient_privilege THEN
    v_err_caught := TRUE;
  END;
  ASSERT v_err_caught, 'FAIL [RLS-2]: Admin must NOT attach a budget to Friend 1 private category.';

  -- Requirement 3: Admin cannot read Friend 1's personal finance audit logs
  SELECT COUNT(*) INTO v_count
  FROM public.audit_logs
  WHERE actor_id = v_friend1_id
    AND entity_type IN ('personal_transactions', 'monthly_budgets');
  ASSERT v_count = 0, 'FAIL [RLS-3]: Admin must NOT read Friend 1 personal finance audit_logs.';

  -- ==========================================================================
  -- 3. TEST: PRINT MANAGEMENT SECURITY & MATH REMAIN UNCHANGED (Admin)
  -- ==========================================================================
  -- Admin adds a print record for Friend 1: 50 pages × ₹10.00 = ₹500.00 (50000 paise)
  SELECT * INTO v_print_row
  FROM public.add_print_record(v_friend1_id, 50, 1000, NULL, 'Lab notes PDF', CURRENT_DATE);
  ASSERT v_print_row.total_paise = 50000, 'FAIL [Print]: Print total should be 50000 paise (₹500).';

  -- Admin records partial payment: ₹350.00 → pending ₹150.00, lifetime stays ₹500.00
  SELECT public.record_print_payment(v_friend1_id, 35000, CURRENT_DATE, 'Partial cash', 'idem-' || v_friend1_id)
    INTO v_payment;
  ASSERT (v_payment->>'new_pending_paise')::BIGINT = 15000, 'FAIL [Print]: Pending should be 15000 paise (₹150).';
  ASSERT (v_payment->>'lifetime_charges_paise')::BIGINT = 50000, 'FAIL [Print]: Lifetime charges must stay 50000 paise.';

  -- Duplicate idempotency key MUST NOT double-count payment
  SELECT public.record_print_payment(v_friend1_id, 35000, CURRENT_DATE, 'Duplicate click', 'idem-' || v_friend1_id)
    INTO v_payment;
  ASSERT (v_payment->>'duplicate')::BOOLEAN = TRUE, 'FAIL [Print]: Duplicate idempotency key must return duplicate=true.';

  -- Overpayment (> ₹150 pending) MUST be rejected
  v_err_caught := FALSE;
  BEGIN
    PERFORM public.record_print_payment(v_friend1_id, 20000, CURRENT_DATE, 'Too much', 'idem-over-' || v_friend1_id);
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := TRUE;
  END;
  ASSERT v_err_caught, 'FAIL [Print]: Overpayment exceeding pending balance must be rejected.';

  -- Admin CAN still view print_records / print_payments audit logs
  SELECT COUNT(*) INTO v_count
  FROM public.audit_logs
  WHERE entity_type = 'print_records' AND entity_id = v_print_row.id;
  ASSERT v_count >= 1, 'FAIL [Print]: Admin must still be able to read print_records audit logs.';

  -- ==========================================================================
  -- 4. TEST: FRIEND 1 CANNOT ALTER PRINT DATA, OTHER FINANCES, OR ROLE
  -- ==========================================================================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_friend1_id, 'role', 'authenticated')::TEXT, TRUE);

  -- Friend 1 CAN read their own print record & summary
  SELECT COUNT(*) INTO v_count FROM public.print_records WHERE id = v_print_row.id;
  ASSERT v_count = 1, 'FAIL [Print]: Friend 1 should read their own print record.';

  SELECT COUNT(*) INTO v_count FROM public.get_print_summaries(v_friend1_id);
  ASSERT v_count = 1, 'FAIL [Print]: Friend 1 should read their own print summary.';

  -- Friend 1 CANNOT read Admin's custom category or personal transactions
  SELECT COUNT(*) INTO v_count FROM public.expense_categories WHERE id = v_admin_cat_id;
  ASSERT v_count = 0, 'FAIL [RLS-4]: Friend 1 must NOT read Admin custom category.';

  SELECT COUNT(*) INTO v_count FROM public.personal_transactions WHERE created_by = v_admin_id;
  ASSERT v_count = 0, 'FAIL [RLS-4]: Friend 1 must NOT read Admin personal transactions.';

  -- Friend 1 CANNOT read Friend 1's own print_records write ops (must fail INSERT/UPDATE/DELETE)
  v_err_caught := FALSE;
  BEGIN
    INSERT INTO public.print_records (friend_id, pages, total_paise, description)
    VALUES (v_friend1_id, 5, 1000, 'Unauthorized self print');
  EXCEPTION WHEN insufficient_privilege THEN
    v_err_caught := TRUE;
  END;
  ASSERT v_err_caught, 'FAIL [Print]: Friend must NOT insert directly into print_records.';

  UPDATE public.print_records SET total_paise = 100 WHERE id = v_print_row.id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  ASSERT v_row_count = 0, 'FAIL [Print]: Friend must NOT modify print_records.';

  v_err_caught := FALSE;
  BEGIN
    PERFORM public.record_print_payment(v_friend1_id, 1000, CURRENT_DATE, 'Fake pay', 'fake-' || v_friend1_id);
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := TRUE;
  END;
  ASSERT v_err_caught, 'FAIL [Print]: Friend must NOT execute record_print_payment().';

  -- Friend 1's own personal finance audit logs SHOULD be visible to Friend 1
  SELECT COUNT(*) INTO v_count
  FROM public.audit_logs
  WHERE actor_id = v_friend1_id AND entity_type = 'personal_transactions';
  ASSERT v_count >= 1, 'FAIL [Audit]: Friend 1 should be able to see their own personal finance audit entries.';

  -- ==========================================================================
  -- 5. TEST: FRIEND 2 ISOLATION (Personal Finance, Printing & Role Escalation)
  -- ==========================================================================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_friend2_id, 'role', 'authenticated')::TEXT, TRUE);

  -- Requirement 4: Friend 2 cannot read Admin's or Friend 1's personal finance records
  SELECT COUNT(*) INTO v_count FROM public.personal_transactions;
  ASSERT v_count = 0, 'FAIL [RLS-4]: Friend 2 must see 0 personal_transactions.';

  SELECT COUNT(*) INTO v_count FROM public.monthly_budgets;
  ASSERT v_count = 0, 'FAIL [RLS-4]: Friend 2 must see 0 monthly_budgets.';

  SELECT COUNT(*) INTO v_count FROM public.category_budgets;
  ASSERT v_count = 0, 'FAIL [RLS-4]: Friend 2 must see 0 category_budgets.';

  SELECT COUNT(*) INTO v_count FROM public.expense_categories WHERE id IN (v_admin_cat_id, v_friend1_cat_id);
  ASSERT v_count = 0, 'FAIL [RLS-4]: Friend 2 must see 0 custom categories owned by others.';

  SELECT COUNT(*) INTO v_count FROM public.audit_logs;
  ASSERT v_count = 0, 'FAIL [RLS-4]: Friend 2 must see 0 audit logs belonging to others.';

  -- Friend 2 cannot insert a category_budget using Friend 1's private custom category
  v_err_caught := FALSE;
  BEGIN
    INSERT INTO public.category_budgets (user_id, year_month, category_id, budget_paise)
    VALUES (v_friend2_id, v_ym, v_friend1_cat_id, 50000);
  EXCEPTION WHEN insufficient_privilege THEN
    v_err_caught := TRUE;
  END;
  ASSERT v_err_caught, 'FAIL [RLS-4]: Friend 2 must NOT reference Friend 1 private category.';

  -- Friend 2 cannot view Friend 1's print records, payments, or summary
  SELECT COUNT(*) INTO v_count FROM public.print_records WHERE friend_id = v_friend1_id;
  ASSERT v_count = 0, 'FAIL [Print]: Friend 2 must NOT read Friend 1 print_records.';

  SELECT COUNT(*) INTO v_count FROM public.print_payments WHERE friend_id = v_friend1_id;
  ASSERT v_count = 0, 'FAIL [Print]: Friend 2 must NOT read Friend 1 print_payments.';

  v_err_caught := FALSE;
  BEGIN
    PERFORM public.get_print_summaries(v_friend1_id);
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := TRUE;
  END;
  ASSERT v_err_caught, 'FAIL [Print]: Friend 2 must NOT call get_print_summaries(friend1_id).';

  -- Friend 2 cannot promote themselves to admin or run admin print RPCs
  v_err_caught := FALSE;
  BEGIN
    UPDATE public.profiles SET role = 'admin' WHERE id = v_friend2_id;
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := TRUE;
  END;
  ASSERT v_err_caught, 'FAIL [Auth]: Friend 2 must NOT promote themselves to admin.';

  v_err_caught := FALSE;
  BEGIN
    PERFORM public.add_print_record(v_friend2_id, 10, 200, NULL, 'Hacked', CURRENT_DATE);
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := TRUE;
  END;
  ASSERT v_err_caught, 'FAIL [Print]: Friend 2 must NOT execute add_print_record().';

  RAISE NOTICE 'ALL RUPEEYA RLS, PRIVACY & INTEGRITY TESTS PASSED!';
END $$;

ROLLBACK;
