-- ============================================================================
-- RUPEEYA — Scheduled Automatic Print Payment Reminders (pg_cron + pg_net)
-- ============================================================================
-- Schedule:
--   - Daily 9:00 AM IST  = 03:30 UTC  -> cron: '30 3 * * *'
--   - Daily 6:00 PM IST  = 12:30 UTC  -> cron: '30 12 * * *'
--   (India Standard Time is permanently UTC+05:30 — no Daylight Saving Time.)
--
-- BEFORE RUNNING THIS IN SUPABASE SQL EDITOR:
--   1. Enable extensions in Dashboard -> Database -> Extensions:
--        - pg_cron
--        - pg_net
--        - supabase_vault (if not already enabled)
--   2. Store your project URL and CRON_SECRET in Supabase Vault:
--        SELECT vault.create_secret('https://YOUR_PROJECT_REF.supabase.co', 'rupeeya_project_url');
--        SELECT vault.create_secret('YOUR_LONG_RANDOM_CRON_SECRET', 'rupeeya_cron_secret');
--      (Use the exact same value as the CRON_SECRET Edge Function secret!)
--   3. Deploy Edge Function `send-print-reminders` with VAPID + CRON_SECRET secrets.
-- ============================================================================

-- Remove prior copies safely so this script is idempotent
SELECT cron.unschedule('rupeeya-print-reminder-9am-ist')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'rupeeya-print-reminder-9am-ist');

SELECT cron.unschedule('rupeeya-print-reminder-6pm-ist')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'rupeeya-print-reminder-6pm-ist');

-- 9:00 AM IST (03:30 UTC) every day
SELECT cron.schedule(
  'rupeeya-print-reminder-9am-ist',
  '30 3 * * *',
  $$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'rupeeya_project_url')
           || '/functions/v1/send-print-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'rupeeya_cron_secret')
    ),
    body := jsonb_build_object('slot', 'morning')
  );
  $$
);

-- 6:00 PM IST (12:30 UTC) every day
SELECT cron.schedule(
  'rupeeya-print-reminder-6pm-ist',
  '30 12 * * *',
  $$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'rupeeya_project_url')
           || '/functions/v1/send-print-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'rupeeya_cron_secret')
    ),
    body := jsonb_build_object('slot', 'evening')
  );
  $$
);

-- Verify scheduled jobs
SELECT jobid, jobname, schedule, active FROM cron.job WHERE jobname LIKE 'rupeeya-%';
