import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { withPermission } from "../../../lib/server/auth";
import { THUMB_BUCKET, checkThumbnailPayload } from "../../../lib/training/thumbnailUpload";

// Anteprime degli esercizi: gli esercizi importati da Atlas hanno solo il video. Il browser estrae un
// fotogramma, lo manda qui, e il server lo salva come JPEG pubblico e lo collega all'esercizio.
// Si puo' ripetere: ripartono solo gli esercizi ancora senza anteprima.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function fail(message: string, status = 500) {
  return NextResponse.json({ ok: false, error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

function serverSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Configurazione Supabase server mancante");
  return { supabase: createClient(url, key, { auth: { persistSession: false } }), publicBase: `${url.replace(/\/$/, "")}/storage/v1/object/public/${THUMB_BUCKET}` };
}

async function ensureBucket(supabase: ReturnType<typeof serverSupabase>["supabase"]) {
  const { data } = await supabase.storage.getBucket(THUMB_BUCKET);
  if (data) return;
  const { error } = await supabase.storage.createBucket(THUMB_BUCKET, { public: true, fileSizeLimit: 150 * 1024, allowedMimeTypes: ["image/jpeg"] });
  // Se due richieste lo creano insieme, la seconda trova gia' il bucket: non e' un errore.
  if (error && !/already exists|duplicate/i.test(error.message)) throw new Error(`Bucket anteprime: ${error.message}`);
}

async function handleGET() {
  try {
    const { supabase } = serverSupabase();
    const missing: { id: string; name: string; video_url: string }[] = [];
    let total = 0;
    for (let from = 0; from < 10000; from += 1000) {
      const { data, error } = await supabase
        .from("exercises")
        .select("id, name, thumbnail_url, video_url")
        .eq("is_active", true)
        .not("video_url", "is", null)
        .order("id", { ascending: true })
        .range(from, from + 999);
      if (error) return fail(error.message);
      for (const row of data ?? []) {
        total += 1;
        if (!row.thumbnail_url) missing.push({ id: row.id as string, name: row.name as string, video_url: row.video_url as string });
      }
      if (!data || data.length < 1000) break;
    }
    return NextResponse.json({ ok: true, total, missing }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Errore di lettura anteprime");
  }
}

async function handlePOST(request: NextRequest) {
  try {
    const checked = checkThumbnailPayload(await request.json().catch(() => null));
    if (!checked.ok) return fail(checked.error, 400);
    const { supabase, publicBase } = serverSupabase();

    const { data: exercise, error: readError } = await supabase.from("exercises").select("id").eq("id", checked.id).maybeSingle();
    if (readError) return fail(readError.message);
    if (!exercise) return fail("Esercizio non trovato", 404);

    await ensureBucket(supabase);
    const path = `${checked.id}.jpg`;
    const { error: uploadError } = await supabase.storage.from(THUMB_BUCKET).upload(path, checked.bytes, { contentType: "image/jpeg", upsert: true, cacheControl: "31536000" });
    if (uploadError) return fail(`Caricamento anteprima: ${uploadError.message}`);

    const url = `${publicBase}/${path}?v=${Date.now().toString(36)}`;
    const { error: updateError } = await supabase.from("exercises").update({ thumbnail_url: url }).eq("id", checked.id);
    if (updateError) return fail(updateError.message);
    return NextResponse.json({ ok: true, thumbnail_url: url }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Errore di salvataggio anteprima");
  }
}

export const GET = withPermission("manage_training", handleGET);
export const POST = withPermission("manage_training", handlePOST);
