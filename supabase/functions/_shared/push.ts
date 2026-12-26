// Shared server-side Web Push & Print eligibility helpers (Deno Edge Functions)
// NEVER import this from frontend code.

import webpush from "npm:web-push@3.6.7";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function jsonResponse(status: number, payload: Record<string, unknown>) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function timingSafeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const bufA = encoder.encode(a);
  const bufB = encoder.encode(b);
  const maxLen = Math.max(bufA.length, bufB.length);
  let mismatch = bufA.length ^ bufB.length;
  for (let i = 0; i < maxLen; i++) {
    mismatch |= (bufA[i] ?? 0) ^ (bufB[i] ?? 0);
  }
  return mismatch === 0;
}

export function formatINRFromPaise(paise: number): string {
  const value = Math.max(0, Math.trunc(Number(paise) || 0)) / 100;
  const hasFraction = Math.abs(Math.trunc(Number(paise) || 0)) % 100 !== 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * Returns the deterministic IST schedule slot for duplicate prevention.
 * Example: '2026-12-26_09:00_IST' or '2026-12-26_18:00_IST'
 */
export function getIstSlotInfo(forcedSlot?: string): {
  slotKey: string;
  kind: "auto_morning" | "auto_evening";
  dateIst: string;
  label: string;
} {
  const now = new Date();
  const dateFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const hourFmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hour12: false,
  });

  const dateIst = dateFmt.format(now); // YYYY-MM-DD in Asia/Kolkata
  const istHour = parseInt(hourFmt.format(now), 10);
  const isMorning = forcedSlot === "morning" ? true : forcedSlot === "evening" ? false : istHour < 14;

  return {
    slotKey: `${dateIst}_${isMorning ? "09:00" : "18:00"}_IST`,
    kind: isMorning ? "auto_morning" : "auto_evening",
    dateIst,
    label: isMorning ? "9:00 AM IST" : "6:00 PM IST",
  };
}

export interface EligibleFriend {
  friendId: string;
  displayName: string;
  pendingPaise: number;
}

/**
 * Recalculates exact pending print balances directly from `print_records`
 * and `print_payments` immediately before sending notifications.
 * Strictly returns ONLY active `role = 'friend'` users with `pendingPaise > 0`.
 * NEVER returns Admin or zero-balance users.
 */
export async function getEligiblePendingFriends(
  supabaseAdmin: SupabaseClient,
  targetFriendId?: string
): Promise<EligibleFriend[]> {
  let profileQuery = supabaseAdmin
    .from("profiles")
    .select("id, display_name")
    .eq("role", "friend")
    .eq("is_active", true);

  if (targetFriendId) {
    profileQuery = profileQuery.eq("id", targetFriendId);
  }

  const { data: friends, error: friendsErr } = await profileQuery;
  if (friendsErr) throw new Error(`Failed to query friends: ${friendsErr.message}`);
  if (!friends || friends.length === 0) return [];

  const ids = friends.map((f) => f.id);

  const [recordsRes, paymentsRes] = await Promise.all([
    supabaseAdmin
      .from("print_records")
      .select("friend_id, total_paise")
      .in("friend_id", ids)
      .is("deleted_at", null),
    supabaseAdmin
      .from("print_payments")
      .select("friend_id, amount_paise")
      .in("friend_id", ids)
      .eq("status", "confirmed"),
  ]);

  if (recordsRes.error) throw new Error(`Failed to query print_records: ${recordsRes.error.message}`);
  if (paymentsRes.error) throw new Error(`Failed to query print_payments: ${paymentsRes.error.message}`);

  const chargesMap = new Map<string, number>();
  for (const r of recordsRes.data ?? []) {
    chargesMap.set(r.friend_id, (chargesMap.get(r.friend_id) ?? 0) + Number(r.total_paise || 0));
  }

  const paidMap = new Map<string, number>();
  for (const p of paymentsRes.data ?? []) {
    paidMap.set(p.friend_id, (paidMap.get(p.friend_id) ?? 0) + Number(p.amount_paise || 0));
  }

  const eligible: EligibleFriend[] = [];
  for (const f of friends) {
    const pendingPaise = (chargesMap.get(f.id) ?? 0) - (paidMap.get(f.id) ?? 0);
    if (pendingPaise > 0) {
      eligible.push({
        friendId: f.id,
        displayName: f.display_name || "Friend",
        pendingPaise,
      });
    }
  }

  return eligible;
}

export function configureVapid(): boolean {
  const pub = Deno.env.get("VAPID_PUBLIC_KEY");
  const priv = Deno.env.get("VAPID_PRIVATE_KEY");
  const subject = Deno.env.get("VAPID_SUBJECT") || "mailto:kunalsonune4532@gmail.com";

  if (!pub || !priv) {
    return false;
  }

  webpush.setVapidDetails(subject, pub.trim(), priv.trim());
  return true;
}

/**
 * Persists the notification row first (so duplicate unique index stops double-sends
 * and in-app history ALWAYS works even if push permission is denied), then
 * delivers Web Push to all active devices and removes expired 404/410 subscriptions.
 */
export async function deliverPrintNotification(
  supabaseAdmin: SupabaseClient,
  opts: {
    recipientId: string;
    title: string;
    message: string;
    pendingAmountPaise: number;
    kind: "auto_morning" | "auto_evening" | "manual_single" | "manual_all";
    scheduleSlot?: string | null;
    sentBy?: string | null;
    vapidReady: boolean;
  }
): Promise<{ skippedDuplicate: boolean; status: string; notificationId?: string }> {
  // 1. Insert notification record first (enforces DB duplicate-slot protection)
  const { data: notifRow, error: insertErr } = await supabaseAdmin
    .from("print_notifications")
    .insert({
      recipient_id: opts.recipientId,
      title: opts.title.trim(),
      message: opts.message.trim(),
      pending_amount_paise: opts.pendingAmountPaise,
      kind: opts.kind,
      schedule_slot: opts.scheduleSlot ?? null,
      delivery_status: "in_app_only",
      sent_by: opts.sentBy ?? null,
    })
    .select("id")
    .single();

  if (insertErr) {
    // 23505 = unique_violation on (recipient_id, schedule_slot)
    if (insertErr.code === "23505") {
      return { skippedDuplicate: true, status: "duplicate_skipped" };
    }
    throw new Error(`Failed to record notification: ${insertErr.message}`);
  }

  const notificationId = notifRow.id;

  // 2. Fetch active push subscriptions for this recipient
  const { data: subs } = await supabaseAdmin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", opts.recipientId)
    .eq("is_active", true);

  if (!subs || subs.length === 0 || !opts.vapidReady) {
    return { skippedDuplicate: false, status: "in_app_only", notificationId };
  }

  const payload = JSON.stringify({
    title: opts.title.trim(),
    body: opts.message.trim(),
    url: "/print",
    tag: opts.scheduleSlot ? `rupeeya-${opts.scheduleSlot}` : `rupeeya-print-${notificationId}`,
    notificationId,
  });

  let attempted = 0;
  let succeeded = 0;
  let failed = 0;

  for (const sub of subs) {
    attempted += 1;
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        payload,
        { TTL: 60 * 60 * 6 } // 6-hour TTL
      );
      succeeded += 1;
    } catch (err: unknown) {
      failed += 1;
      const statusCode = (err as { statusCode?: number })?.statusCode;
      const errMsg = err instanceof Error ? err.message : String(err);

      if (statusCode === 404 || statusCode === 410) {
        // Subscription expired or revoked — remove safely
        await supabaseAdmin.from("push_subscriptions").delete().eq("id", sub.id);
      } else {
        await supabaseAdmin
          .from("push_subscriptions")
          .update({ last_error: errMsg.slice(0, 300) })
          .eq("id", sub.id);
      }
    }
  }

  const finalStatus =
    succeeded === attempted
      ? "sent"
      : succeeded > 0
        ? "partial"
        : "failed";

  await supabaseAdmin
    .from("print_notifications")
    .update({
      delivery_status: finalStatus,
      push_attempted: attempted,
      push_succeeded: succeeded,
      push_failed: failed,
    })
    .eq("id", notificationId);

  return { skippedDuplicate: false, status: finalStatus, notificationId };
}
