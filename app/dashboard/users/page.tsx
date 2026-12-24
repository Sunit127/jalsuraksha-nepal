import type { Metadata } from "next";
import { AccessDenied } from "@/components/shared/access-denied";
import { UsersTable } from "@/components/dashboard/users-table";
import { authorize } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Users & roles" };

/** Emails live in Supabase Auth, not in profiles. Admin page only. */
async function loadEmails(): Promise<Map<string, string>> {
  try {
    const { data, error } = await createSupabaseAdminClient().auth.admin.listUsers({ perPage: 1000 });
    if (error) throw error;
    return new Map(data.users.flatMap((u) => (u.email ? [[u.id, u.email] as const] : [])));
  } catch (error) {
    console.error("[admin] could not load emails", error);
    return new Map();
  }
}

export default async function UsersPage() {
  const auth = await authorize("admin");
  if (!auth.ok) return <AccessDenied area="user management" role={auth.session.role} />;

  const supabase = await createSupabaseServerClient();
  const [{ data: profiles }, { data: teams }, emails] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, phone, role, rescue_team_id, district, created_at")
      .order("created_at", { ascending: false })
      .limit(500),
    supabase.from("rescue_teams").select("id, call_sign, name").order("call_sign"),
    loadEmails(),
  ]);

  return (
    <div className="grid grid-cols-1 gap-4 p-4 lg:p-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Users & roles</h1>
        <p className="text-sm text-muted-foreground">
          Roles are stored server-side and enforced by row-level security. Anonymous guest SOS sessions are listed as citizens without a name. To approve a rescuer, ask them to sign in once with Google, then set their role to Rescue Team and choose their team.
        </p>
      </div>
      <UsersTable users={(profiles ?? []).map((p) => ({ ...p, email: emails.get(p.id) ?? null }))} teams={teams ?? []} currentUserId={auth.session.userId} />
    </div>
  );
}
