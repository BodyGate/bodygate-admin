import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { withPermission } from "../../../lib/server/auth";
import { isUuid } from "../../../lib/training/programModel";
import { generateShareToken, hashShareToken, isShareLinkUsable, shareExpiry } from "../../../lib/training/shareLink";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" } as const;

function supabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Configurazione Supabase server mancante.");
  return createClient(url, key, { auth: { persistSession: false } });
}

function fail(message: string, status = 500) {
  return NextResponse.json({ ok: false, error: message }, { status, headers: noStore });
}

async function activeLink(db: ReturnType<typeof supabase>, programId: string) {
  const { data, error } = await db
    .from("training_program_share_links")
    .select("id, expires_at, revoked_at, created_at")
    .eq("program_id", programId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false })
    .limit(5);
  if (error) throw new Error("Lettura link non riuscita.");
  const now = new Date();
  return (data ?? []).find((link) => isShareLinkUsable(link, now)) ?? null;
}

// Il token non e' recuperabile (nel database c'e' solo l'hash): per rivedere il link se ne crea uno nuovo.
async function handleGET(request: NextRequest) {
  try {
    const programId = request.nextUrl.searchParams.get("program") ?? "";
    if (!isUuid(programId)) return fail("Scheda non valida.", 400);
    const link = await activeLink(supabase(), programId);
    return NextResponse.json({ ok: true, active: Boolean(link), expires_at: link?.expires_at ?? null }, { headers: noStore });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Errore lettura link.");
  }
}

async function handlePOST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as { program_id?: unknown } | null;
    const programId = typeof body?.program_id === "string" ? body.program_id : "";
    if (!isUuid(programId)) return fail("Scheda non valida.", 400);

    const db = supabase();
    const { data: program, error: programError } = await db.from("training_programs").select("id").eq("id", programId).maybeSingle();
    if (programError) return fail("Lettura scheda non riuscita.");
    if (!program) return fail("Scheda non trovata.", 404);

    const now = new Date();
    // Un solo link attivo per scheda: il nuovo sostituisce il precedente.
    const { error: revokeError } = await db
      .from("training_program_share_links")
      .update({ revoked_at: now.toISOString() })
      .eq("program_id", programId)
      .is("revoked_at", null);
    if (revokeError) return fail("Impossibile sostituire il link precedente.");

    const token = generateShareToken((size) => randomBytes(size));
    const expires = shareExpiry(now);
    const { error: insertError } = await db
      .from("training_program_share_links")
      .insert({ program_id: programId, token_hash: hashShareToken(token), expires_at: expires.toISOString() });
    if (insertError) return fail("Creazione del link non riuscita.");

    return NextResponse.json(
      { ok: true, url: `${request.nextUrl.origin}/scheda/${token}`, expires_at: expires.toISOString() },
      { headers: noStore },
    );
  } catch (error) {
    console.error("share link fallito:", error instanceof Error ? error.message : "errore sconosciuto");
    return fail("Impossibile creare il link. Riprova.");
  }
}

async function handleDELETE(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as { program_id?: unknown } | null;
    const programId = typeof body?.program_id === "string" ? body.program_id : "";
    if (!isUuid(programId)) return fail("Scheda non valida.", 400);
    const { error } = await supabase()
      .from("training_program_share_links")
      .update({ revoked_at: new Date().toISOString() })
      .eq("program_id", programId)
      .is("revoked_at", null);
    if (error) return fail("Impossibile disattivare il link.");
    return NextResponse.json({ ok: true }, { headers: noStore });
  } catch {
    return fail("Impossibile disattivare il link.");
  }
}

export const GET = withPermission("manage_training", handleGET);
export const POST = withPermission("manage_training", handlePOST);
export const DELETE = withPermission("manage_training", handleDELETE);
