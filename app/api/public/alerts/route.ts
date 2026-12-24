import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { alertFeedItem, shouldPushAlert } from "@/lib/services/push";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/supabase/env";
import type { Database } from "@/types/database.types";

/**
 * Active alerts for the iPhone app's background flood watch
 * (ios/App/App/FloodWatch.swift), which asks every 20 seconds. Same alerts and
 * texts as the push notifications. Reads as an anonymous visitor (RLS applies).
 *
 * A failure must be an error status, never an empty list: the phone would take
 * "no alerts" at face value and later ring again for ones it already knows.
 */
export async function GET() {
  const unavailable = () =>
    NextResponse.json({ error: "Alerts are temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  if (!isSupabaseConfigured()) return unavailable();
  try {
    const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const [alerts, mode] = await Promise.all([
      supabase
        .from("alerts")
        .select("id, title, description, severity, source_type, is_active, expires_at")
        .eq("is_active", true)
        .order("created_at", { ascending: false })
        .limit(50),
      supabase.from("app_settings").select("value").eq("key", "data_mode").maybeSingle(),
    ]);
    if (alerts.error || mode.error) {
      console.error("[api/public/alerts] read failed", (alerts.error ?? mode.error)?.message);
      return unavailable();
    }
    const dataMode = mode.data?.value === "simulation" ? "simulation" : "live";
    return NextResponse.json(
      { alerts: alerts.data.filter((a) => shouldPushAlert(a, dataMode)).map(alertFeedItem) },
      // One database read serves every phone asking within these seconds.
      { headers: { "Cache-Control": "public, max-age=0, s-maxage=10" } },
    );
  } catch (error) {
    console.error("[api/public/alerts] read failed", error);
    return unavailable();
  }
}
