import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { withPermission } from "../../../lib/server/auth";
import { withoutStaffEdited } from "../../../lib/training/exerciseModel";
import { MEDIA_BUCKET, mapAtlasExercise, mediaPath } from "../../../../scripts/lib/atlasExerciseMap.mjs";

// Importa la libreria esercizi di Atlas (progetto client-base-app) in BodyGate, a blocchi,
// così ogni chiamata resta ben dentro i limiti di tempo di Vercel. Si può ripetere senza creare doppioni.
// Variabili su Vercel: ATLAS_SUPABASE_URL, ATLAS_SERVICE_ROLE_KEY (oltre a quelle di BodyGate, già presenti).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BATCH = 20;
const ATLAS_COLUMNS =
  "ref, pack, name_it, name_en, target, secondary, body_part, equipment, category, difficulty, description_it, instructions_it, anim_path, published";

function fail(message: string, status = 500) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

function clients() {
  const bodygateUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const bodygateKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const atlasUrl = process.env.ATLAS_SUPABASE_URL;
  const atlasKey = process.env.ATLAS_SERVICE_ROLE_KEY;
  if (!bodygateUrl || !bodygateKey) throw new Error("Configurazione Supabase di BodyGate mancante");
  if (!atlasUrl || !atlasKey) {
    return { configured: false as const };
  }
  if (atlasUrl.replace(/\/$/, "") === bodygateUrl.replace(/\/$/, "")) {
    throw new Error("ATLAS_SUPABASE_URL è uguale all'URL di BodyGate: controlla le variabili su Vercel");
  }
  return {
    configured: true as const,
    bodygate: createClient(bodygateUrl, bodygateKey, { auth: { persistSession: false } }),
    atlas: createClient(atlasUrl, atlasKey, { auth: { persistSession: false } }),
    publicBase: `${bodygateUrl.replace(/\/$/, "")}/storage/v1/object/public/${MEDIA_BUCKET}`,
  };
}

async function handleGET() {
  try {
    const c = clients();
    if (!c.configured) return NextResponse.json({ ok: true, configured: false });
    const [{ count: total, error: totalError }, { count: imported, error: importedError }] = await Promise.all([
      c.atlas.from("exercise_library").select("ref", { count: "exact", head: true }).neq("published", false),
      c.bodygate.from("exercises").select("id", { count: "exact", head: true }).eq("metadata->>source", "atlas"),
    ]);
    if (totalError) return fail(`Atlas: ${totalError.message}`);
    if (importedError) return fail(`BodyGate: ${importedError.message}`);
    return NextResponse.json({ ok: true, configured: true, total: total ?? 0, imported: imported ?? 0, batch: BATCH });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Errore di controllo importazione");
  }
}

async function handlePOST(request: NextRequest) {
  try {
    const c = clients();
    if (!c.configured) return fail("Variabili Atlas mancanti su Vercel", 400);
    const body = (await request.json().catch(() => ({}))) as { offset?: unknown };
    const offset = Math.max(0, Math.floor(Number(body.offset) || 0));

    const { data: rows, error } = await c.atlas
      .from("exercise_library")
      .select(ATLAS_COLUMNS)
      .neq("published", false)
      .order("ref", { ascending: true })
      .range(offset, offset + BATCH - 1);
    if (error) return fail(`Atlas: ${error.message}`);
    if (!rows.length) return NextResponse.json({ ok: true, done: true, next: offset, copied: 0, already: 0, written: 0, problems: [] });

    const problems: string[] = [];
    const items: { record: Record<string, unknown>; animPath: string | null }[] = [];
    rows.forEach((row: Record<string, unknown>, index: number) => {
      const { record, unmapped } = mapAtlasExercise(row, { publicBase: c.publicBase, index: offset + index });
      if (record) items.push({ record, animPath: (row.anim_path as string | null) ?? null });
      else problems.push(`${row.ref}: ${unmapped.join("; ")}`);
    });

    let copied = 0;
    let already = 0;
    const withVideo = items.filter((item) => item.animPath);
    const results = await Promise.all(
      withVideo.map(async ({ animPath }) => {
        const target = mediaPath(animPath as string);
        const folder = target.split("/").slice(0, -1).join("/");
        const file = target.split("/").pop() as string;
        const { data: listed } = await c.bodygate.storage.from(MEDIA_BUCKET).list(folder, { search: file, limit: 1 });
        if (listed?.some((entry) => entry.name === file)) return "already" as const;
        const { data: blob, error: downloadError } = await c.atlas.storage.from("animazioni").download(animPath as string);
        if (downloadError) return `download ${animPath}: ${downloadError.message}`;
        const { error: uploadError } = await c.bodygate.storage
          .from(MEDIA_BUCKET)
          .upload(target, blob, { contentType: "video/mp4", upsert: false });
        if (uploadError) return `upload ${target}: ${uploadError.message}`;
        return "copied" as const;
      }),
    );
    for (const result of results) {
      if (result === "copied") copied += 1;
      else if (result === "already") already += 1;
      else problems.push(result);
    }
    if (problems.length) {
      // Nessuna riga viene scritta se un video del blocco non è arrivato: si rilancia lo stesso blocco.
      return NextResponse.json({ ok: false, error: "Alcuni elementi non sono stati importati", problems }, { status: 502 });
    }

    // Gli esercizi che lo staff ha rinominato o corretto dalla libreria restano come sono.
    const slugs = items.map((item) => item.record.slug as string);
    const { data: edited, error: editedError } = await c.bodygate
      .from("exercises")
      .select("slug")
      .in("slug", slugs)
      .eq("metadata->>staff_edited", "true");
    if (editedError) return fail(`Lettura esercizi modificati: ${editedError.message}`);
    const records = withoutStaffEdited(
      items.map((item) => item.record as { slug: string }),
      (edited ?? []).map((row) => row.slug as string),
    );

    const { error: writeError } = records.length ? await c.bodygate.from("exercises").upsert(records, { onConflict: "slug" }) : { error: null };
    if (writeError) return fail(`Scrittura esercizi: ${writeError.message}`);

    return NextResponse.json({
      ok: true,
      done: rows.length < BATCH,
      next: offset + rows.length,
      copied,
      already,
      written: records.length,
      problems,
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Errore di importazione");
  }
}

export const GET = withPermission("manage_training", handleGET, { adminOnly: true });
export const POST = withPermission("manage_training", handlePOST, { adminOnly: true });
