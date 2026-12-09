import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { getCurrentAuthContext, withPermission } from "../../../lib/server/auth";
import { createStaffLogin, type LoginStore } from "../../../lib/server/createStaffLogin";

export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" } as const;

function getStore(): LoginStore {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Configurazione Supabase server mancante.");
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  return {
    async getStaff(staffUserId) {
      const { data, error } = await supabase
        .from("staff_users")
        .select("id, email, full_name, is_active, staff_roles ( role_key )")
        .eq("id", staffUserId)
        .maybeSingle();
      if (error) throw new Error("Lettura staff non riuscita.");
      if (!data) return null;
      const record = data as unknown as { id: string; email: string; full_name: string | null; is_active: boolean; staff_roles: { role_key: string } | { role_key: string }[] | null };
      const role = Array.isArray(record.staff_roles) ? record.staff_roles[0] : record.staff_roles;
      return { id: record.id, email: record.email, full_name: record.full_name, is_active: record.is_active, role_key: role?.role_key ?? null };
    },
    async findLogin(email) {
      const { data, error } = await supabase.from("app_users").select("id").ilike("email", email).limit(1);
      if (error) throw new Error("Controllo accessi esistenti non riuscito.");
      return data && data.length > 0 ? { id: data[0].id as string } : null;
    },
    async updateLogin({ id, passwordHash, role }) {
      const { error } = await supabase.from("app_users").update({ password: passwordHash, role, active: true }).eq("id", id);
      if (error) throw new Error("Aggiornamento accesso non riuscito.");
    },
    async insertLogin({ email, passwordHash, role }) {
      const { data, error } = await supabase.from("app_users").insert({ email, password: passwordHash, role, active: true }).select("id").single();
      if (error || !data) throw new Error("Creazione accesso non riuscita.");
      return { id: data.id as string };
    },
    async audit({ entityId, action, actorEmail, targetEmail, role }) {
      // Mai la password: solo chi ha creato l'accesso, per chi e con quale ruolo.
      const { error } = await supabase.from("audit_logs").insert({
        entity_type: "app_user",
        entity_id: entityId,
        action,
        new_value: { email: targetEmail, role },
        user_email: actorEmail,
      });
      if (error) throw new Error("Scrittura audit non riuscita.");
    },
  };
}

async function handlePOST(req: Request) {
  try {
    const context = await getCurrentAuthContext();
    const body = (await req.json().catch(() => null)) as { staff_user_id?: unknown } | null;

    const result = await createStaffLogin(
      { store: getStore(), hash: (plain) => bcrypt.hash(plain, 12), randomInt: (max) => randomInt(max) },
      {
        staffUserId: typeof body?.staff_user_id === "string" ? body.staff_user_id.trim() : "",
        actor: { email: context.user.email, isAdmin: context.isAdmin },
      },
    );

    if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status, headers: noStore });
    return NextResponse.json(
      { ok: true, created: result.created, email: result.email, full_name: result.fullName, role: result.role, temporary_password: result.temporaryPassword },
      { headers: noStore },
    );
  } catch (error) {
    // Nessun dettaglio della password o del database nel log.
    console.error("create-login fallito:", error instanceof Error ? error.message : "errore sconosciuto");
    return NextResponse.json({ ok: false, error: "Impossibile creare l'accesso. Riprova." }, { status: 500, headers: noStore });
  }
}

export const POST = withPermission("manage_staff", handlePOST);
