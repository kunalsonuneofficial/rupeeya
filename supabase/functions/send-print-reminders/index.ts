// Supabase Edge Function: send-print-reminders
// Purpose: Automatic daily Print Payment Reminders at 9:00 AM IST & 6:00 PM IST.
//
// Security:
//   - Requires header `x-cron-secret` matching server secret `CRON_SECRET`.
//   - Recalculates live pending balances immediately before sending.
//   - Never notifies Admin or Friends with ₹0 pending balance.
//   - Physically prevents duplicate sends per IST slot via DB unique index.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import {
  configureVapid,
  corsHeaders,
  deliverPrintNotification,
  formatINRFromPaise,
  getEligiblePendingFriends,
  getIstSlotInfo,
  jsonResponse,
  timingSafeEqual,
} from "../_shared/push.ts";

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse(405, { error: "Method not allowed." });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const cronSecret = Deno.env.get("CRON_SECRET");

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse(500, { error: "Server configuration missing." });
    }
    if (!cronSecret || cronSecret.trim().length < 12) {
      return jsonResponse(500, { error: "CRON_SECRET is not configured on the server." });
    }

    const providedSecret = (req.headers.get("x-cron-secret") ?? "").trim();
    if (!providedSecret || !timingSafeEqual(providedSecret, cronSecret.trim())) {
      return jsonResponse(401, { error: "Unauthorized scheduler request." });
    }

    const body = await req.json().catch(() => ({}));
    const forcedSlot =
      body?.slot === "morning" || body?.slot === "evening" ? body.slot : undefined;

    const slot = getIstSlotInfo(forcedSlot);
    const vapidReady = configureVapid();

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Live check: ONLY active Friends with pending balance > ₹0
    const eligible = await getEligiblePendingFriends(supabaseAdmin);

    const results = {
      slot: slot.slotKey,
      eligibleCount: eligible.length,
      sentPush: 0,
      partialPush: 0,
      inAppOnly: 0,
      failedPush: 0,
      skippedDuplicates: 0,
      vapidConfigured: vapidReady,
    };

    for (const friend of eligible) {
      const formattedAmount = formatINRFromPaise(friend.pendingPaise);
      const outcome = await deliverPrintNotification(supabaseAdmin, {
        recipientId: friend.friendId,
        title: "Print Payment Reminder",
        message: `Your print account has an outstanding balance of ${formattedAmount}. Please clear your pending payment.`,
        pendingAmountPaise: friend.pendingPaise,
        kind: slot.kind,
        scheduleSlot: slot.slotKey,
        sentBy: null,
        vapidReady,
      });

      if (outcome.skippedDuplicate) results.skippedDuplicates += 1;
      else if (outcome.status === "sent") results.sentPush += 1;
      else if (outcome.status === "partial") results.partialPush += 1;
      else if (outcome.status === "failed") results.failedPush += 1;
      else results.inAppOnly += 1;
    }

    return jsonResponse(200, { success: true, ...results });
  } catch (err) {
    console.error("send-print-reminders error:", err);
    return jsonResponse(500, { error: err instanceof Error ? err.message : "Unexpected error." });
  }
});
