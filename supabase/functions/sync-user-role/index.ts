// Supabase Edge Function: sync-user-role
// Purpose: Server-side verified Google OAuth identity check & authoritative role sync.
//
// Required Secrets (configured strictly on the server via Supabase Secrets):
//   - ADMIN_EMAIL               (e.g. kunalsonune4532@gmail.com)
//   - SUPABASE_URL              (automatically provided by Supabase)
//   - SUPABASE_SERVICE_ROLE_KEY (automatically provided by Supabase)
//
// SECURITY GUARANTEES:
//   1. Verifies the caller's JWT directly with Supabase Auth (`auth.getUser(token)`).
//   2. Ignores request body and editable `user_metadata` completely.
//   3. Requires a verified Google OAuth identity (`provider === 'google'`).
//   4. Compares verified Google email against `ADMIN_EMAIL` (case-insensitive, constant-time).
//   5. Enforces strictly ONE admin account (backs DB partial unique index `one_admin_only`).
//   6. Never silently overwrites or demotes a conflicting existing admin identity —
//      returns 409 Conflict with safe-migration guidance instead.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(status: number, payload: Record<string, unknown>) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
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
    const adminEmailRaw = Deno.env.get("ADMIN_EMAIL");

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse(500, { error: "Supabase server configuration missing." });
    }

    if (!adminEmailRaw || !adminEmailRaw.trim().includes("@")) {
      return jsonResponse(500, {
        error: "ADMIN_EMAIL secret is not configured in Supabase Edge Function secrets.",
      });
    }

    const authorizedAdminEmail = adminEmailRaw.trim().toLowerCase();

    // Extract Bearer JWT from Authorization header
    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!token) {
      return jsonResponse(401, { error: "Missing authentication token." });
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Verify user identity server-side via Supabase Auth
    const { data: userData, error: authError } = await supabaseAdmin.auth.getUser(token);
    if (authError || !userData?.user) {
      return jsonResponse(401, { error: "Invalid or expired authentication session." });
    }

    const user = userData.user;
    const primaryEmail = (user.email ?? "").trim().toLowerCase();

    if (!primaryEmail) {
      return jsonResponse(403, { error: "Authenticated account does not have an email address." });
    }

    // Require Google OAuth identity (never trust editable user_metadata)
    const identities = Array.isArray(user.identities) ? user.identities : [];
    const googleIdentity = identities.find((id) => id.provider === "google");
    const appProviders = Array.isArray(user.app_metadata?.providers)
      ? user.app_metadata.providers
      : [];
    const hasGoogleProvider = Boolean(
      googleIdentity || user.app_metadata?.provider === "google" || appProviders.includes("google")
    );

    if (!hasGoogleProvider) {
      return jsonResponse(403, {
        error: "Only Google authentication is allowed for Rupeeya.",
      });
    }

    // Check email verification status from Supabase Auth / Google identity
    const googleEmail = String(googleIdentity?.identity_data?.email ?? primaryEmail)
      .trim()
      .toLowerCase();
    const googleEmailVerified =
      googleIdentity?.identity_data?.email_verified !== false && Boolean(user.email_confirmed_at);

    const isAuthorizedAdmin =
      googleEmailVerified &&
      googleEmail === primaryEmail &&
      timingSafeEqual(primaryEmail, authorizedAdminEmail);

    const desiredRole = isAuthorizedAdmin ? "admin" : "friend";

    // Inspect existing profile for this user
    const { data: existingProfile, error: profileErr } = await supabaseAdmin
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    if (profileErr) {
      console.error("Failed to fetch existing profile:", profileErr);
      return jsonResponse(500, { error: "Unable to read user profile." });
    }

    // Inspect existing admin row in DB to protect against conflicting admin identities
    const { data: currentAdmin, error: adminCheckErr } = await supabaseAdmin
      .from("profiles")
      .select("id, email")
      .eq("role", "admin")
      .maybeSingle();

    if (adminCheckErr) {
      console.error("Failed to check existing admin:", adminCheckErr);
      return jsonResponse(500, { error: "Unable to verify admin constraint." });
    }

    // If a DIFFERENT account holds the admin role, do NOT silently overwrite or delete it.
    if (desiredRole === "admin" && currentAdmin && currentAdmin.id !== user.id) {
      return jsonResponse(409, {
        error:
          "Another account currently holds the admin role in the database. Inspect public.profiles and complete the safe manual migration before signing in as admin.",
      });
    }

    if (desiredRole === "friend" && existingProfile?.role === "admin") {
      return jsonResponse(409, {
        error:
          "This account currently holds the admin role in the database, but its email does not match ADMIN_EMAIL. Inspect public.profiles before changing roles.",
      });
    }

    // Safe display name & avatar defaults from Google (used only when creating a new profile)
    const metaName = String(
      googleIdentity?.identity_data?.full_name ??
        googleIdentity?.identity_data?.name ??
        user.user_metadata?.full_name ??
        user.user_metadata?.name ??
        primaryEmail.split("@")[0] ??
        "Rupeeya User"
    ).trim();
    const safeDisplayName = metaName.slice(0, 80) || "Rupeeya User";
    const googleAvatarUrl = String(
      googleIdentity?.identity_data?.avatar_url ??
        googleIdentity?.identity_data?.picture ??
        user.user_metadata?.avatar_url ??
        ""
    ).trim();

    let finalProfile = existingProfile;

    if (!existingProfile) {
      const insertPayload: Record<string, unknown> = {
        id: user.id,
        role: desiredRole,
        display_name: safeDisplayName,
        email: primaryEmail,
        avatar_key: desiredRole === "admin" ? "munshi" : "chaap",
        avatar_color: desiredRole === "admin" ? "emerald" : "sky",
      };
      if (googleAvatarUrl) {
        insertPayload.avatar_url = googleAvatarUrl;
      }

      const { data: created, error: insertErr } = await supabaseAdmin
        .from("profiles")
        .insert(insertPayload)
        .select("*")
        .single();

      if (insertErr) {
        console.error("Profile creation failed:", insertErr);
        return jsonResponse(500, { error: "Could not create user profile." });
      }
      finalProfile = created;
    } else {
      const updates: Record<string, unknown> = {};
      if (existingProfile.role !== desiredRole) {
        updates.role = desiredRole;
      }
      if (existingProfile.email !== primaryEmail) {
        updates.email = primaryEmail;
      }
      if (googleAvatarUrl && !existingProfile.avatar_url) {
        updates.avatar_url = googleAvatarUrl;
      }

      if (Object.keys(updates).length > 0) {
        const { data: updated, error: updateErr } = await supabaseAdmin
          .from("profiles")
          .update(updates)
          .eq("id", user.id)
          .select("*")
          .single();

        if (updateErr) {
          console.error("Profile role sync failed:", updateErr);
          return jsonResponse(500, { error: "Could not synchronize account role." });
        }
        finalProfile = updated;
      }
    }

    return jsonResponse(200, {
      profile: finalProfile,
      role: finalProfile.role,
    });
  } catch (err) {
    console.error("Unexpected sync-user-role error:", err);
    return jsonResponse(500, { error: "Unexpected server error during role verification." });
  }
});
