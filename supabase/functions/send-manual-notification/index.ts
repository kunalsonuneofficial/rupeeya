// Supabase Edge Function: send-manual-notification
// Purpose: Admin-only custom print payment notifications (one Friend or all pending Friends).
//
// Security:
//   - Verifies caller JWT via `auth.getUser(token)`.
//   - Verifies `profiles.role = 'admin' AND is_active = TRUE` server-side.
//   - Rejects Friends with 403 Forbidden.
//   - Recalculates live pending balances immediately before sending.
//   - Refuses to notify Admin or any Friend with ₹0 pending balance.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import {
  configureVapid,
  corsHeaders,
  deliverPrintNotification,
  formatINRFromPaise,
  getEligiblePendingFriends,
  jsonResponse,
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

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse(500, { error: "Server configuration missing." });
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!token) {
      return jsonResponse(401, { error: "Missing authentication token." });
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // 1. Verify authenticated user & Admin role server-side
    const { data: userData, error: authError } = await supabaseAdmin.auth.getUser(token);
    if (authError || !userData?.user) {
      return jsonResponse(401, { error: "Invalid or expired session." });
    }

    const { data: callerProfile, error: profErr } = await supabaseAdmin
      .from("profiles")
      .select("id, role, is_active")
      .eq("id", userData.user.id)
      .single();

    if (profErr || !callerProfile || callerProfile.role !== "admin" || !callerProfile.is_active) {
      return jsonResponse(403, { error: "Forbidden: only the Admin can send notifications." });
    }

    // 2. Validate payload
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return jsonResponse(400, { error: "Invalid request body." });
    }

    const mode = body.mode === "single" ? "single" : body.mode === "all" ? "all" : null;
    const recipientId = typeof body.recipientId === "string" ? body.recipientId.trim() : "";
    const title = String(body.title ?? "").trim();
    const rawMessage = String(body.message ?? "").trim();

    if (!mode) {
      return jsonResponse(400, { error: "Invalid send mode. Use 'single' or 'all'." });
    }
    if (mode === "single" && !recipientId) {
      return jsonResponse(400, { error: "Please select a Friend to notify." });
    }
    if (title.length < 1 || title.length > 120) {
      return jsonResponse(400, { error: "Title must be between 1 and 120 characters." });
    }
    if (rawMessage.length < 1 || rawMessage.length > 600) {
      return jsonResponse(400, { error: "Message must be between 1 and 600 characters." });
    }

    // 3. Recalculate live eligible Friends (ONLY role='friend', active, pending > ₹0)
    const eligible = await getEligiblePendingFriends(
      supabaseAdmin,
      mode === "single" ? recipientId : undefined
    );

    if (eligible.length === 0) {
      return jsonResponse(400, {
        error:
          mode === "single"
            ? "Selected Friend has no pending print balance (or is not eligible)."
            : "No Friends currently have a pending print balance.",
      });
    }

    const vapidReady = configureVapid();
    const kind = mode === "single" ? "manual_single" : "manual_all";

    let sentPush = 0;
    let partialPush = 0;
    let inAppOnly = 0;
    let failedPush = 0;

    for (const friend of eligible) {
      const formattedAmount = formatINRFromPaise(friend.pendingPaise);
      // Dynamic balance substitution if the admin uses `{pending_amount}`
      const finalMessage = rawMessage.includes("{pending_amount}")
        ? rawMessage.replaceAll("{pending_amount}", formattedAmount)
        : rawMessage;

      const outcome = await deliverPrintNotification(supabaseAdmin, {
        recipientId: friend.friendId,
        title,
        message: finalMessage.slice(0, 600),
        pendingAmountPaise: friend.pendingPaise,
        kind,
        scheduleSlot: null,
        sentBy: callerProfile.id,
        vapidReady,
      });

      if (outcome.status === "sent") sentPush += 1;
      else if (outcome.status === "partial") partialPush += 1;
      else if (outcome.status === "failed") failedPush += 1;
      else inAppOnly += 1;
    }

    return jsonResponse(200, {
      success: true,
      recipientCount: eligible.length,
      sentPush,
      partialPush,
      inAppOnly,
      failedPush,
      vapidConfigured: vapidReady,
    });
  } catch (err) {
    console.error("send-manual-notification error:", err);
    return jsonResponse(500, { error: err instanceof Error ? err.message : "Unexpected error." });
  }
});
