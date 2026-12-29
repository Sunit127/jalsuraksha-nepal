import { NextResponse, type NextRequest } from "next/server";
import { cronAuthorized } from "@/lib/auth/cron";
import { authorize } from "@/lib/auth/session";
import { autoDispatch } from "@/lib/services/dispatch";

/**
 * Runs automatic dispatch now: open dashboards ask every 30 s, and a scheduler
 * may too with CRON_SECRET. Does nothing while an operator has it switched off.
 */
export const maxDuration = 60;

async function handle(request: NextRequest) {
  if (!cronAuthorized(request) && !(await authorize("dashboard")).ok) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  return NextResponse.json({ dispatched: await autoDispatch() }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = handle;
export const POST = handle;
