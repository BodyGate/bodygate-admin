#!/usr/bin/env node
// Importa la libreria esercizi di Atlas (progetto client-base-app) in BodyGate:
//  - righe: Atlas `exercise_library` -> BodyGate `exercises` (upsert su slug, quindi si può rilanciare)
//  - video: bucket privato Atlas `animazioni` -> bucket pubblico BodyGate `exercise-media`
// Non cancella e non modifica gli esercizi già presenti in BodyGate.
//
// Uso (dalla cartella del progetto, le chiavi restano sul tuo computer):
//   node --env-file=.env.local scripts/import-atlas-exercises.mjs            # prova: non scrive nulla
//   node --env-file=.env.local scripts/import-atlas-exercises.mjs --apply    # importa davvero
//
// Variabili:
//   NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   progetto BodyGate (già in .env.local)
//   ATLAS_SUPABASE_URL, ATLAS_SERVICE_ROLE_KEY            progetto Atlas (client-base-app), da Supabase > Project settings > API

import { createClient } from "@supabase/supabase-js";
import { MEDIA_BUCKET, mapAtlasExercise, mediaPath } from "./lib/atlasExerciseMap.mjs";

const apply = process.argv.includes("--apply");
const CONCURRENCY = 5;

function need(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`Manca la variabile ${name}.`);
    process.exit(1);
  }
  return value;
}

const bodygateUrl = need("NEXT_PUBLIC_SUPABASE_URL");
const atlasUrl = need("ATLAS_SUPABASE_URL");
if (bodygateUrl === atlasUrl) {
  console.error("ATLAS_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_URL sono uguali: controlla di non aver scambiato i progetti.");
  process.exit(1);
}
const atlas = createClient(atlasUrl, need("ATLAS_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const bodygate = createClient(bodygateUrl, need("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const publicBase = `${bodygateUrl.replace(/\/$/, "")}/storage/v1/object/public/${MEDIA_BUCKET}`;

console.log(`Origine : ${new URL(atlasUrl).host}  (Atlas)`);
console.log(`Destino : ${new URL(bodygateUrl).host}  (BodyGate)`);
console.log(apply ? "Modalità: IMPORTAZIONE" : "Modalità: prova (nessuna scrittura). Aggiungi --apply per importare.");

async function readAll(client, table, columns) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await client.from(table).select(columns).order("ref", { ascending: true }).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

async function pool(items, worker) {
  let next = 0;
  const failures = [];
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < items.length) {
      const item = items[next++];
      try { await worker(item); } catch (error) { failures.push({ item, message: error.message }); }
    }
  }));
  return failures;
}

const source = await readAll(atlas, "exercise_library", "ref, pack, name_it, name_en, target, secondary, body_part, equipment, category, difficulty, description_it, instructions_it, anim_path, published");
const published = source.filter((row) => row.published !== false);
console.log(`\nAtlas: ${source.length} esercizi, ${published.length} pubblicati.`);

const records = [];
const skipped = [];
published.forEach((row, index) => {
  const { record, unmapped } = mapAtlasExercise(row, { publicBase, index });
  if (record) records.push({ record, animPath: row.anim_path });
  else skipped.push({ ref: row.ref, name: row.name_it, unmapped });
});

const count = (items, pick) => items.reduce((acc, item) => { const key = pick(item) ?? "—"; acc[key] = (acc[key] ?? 0) + 1; return acc; }, {});
console.log(`Importabili: ${records.length}. Non importabili: ${skipped.length}.`);
console.log("Per categoria :", count(records, (r) => r.record.category));
console.log("Per meccanica :", count(records, (r) => r.record.mechanics), "(stima, da rivedere)");
console.log("Senza muscolo :", records.filter((r) => r.record.muscle_group.length === 0).length);
console.log("Senza video   :", records.filter((r) => !r.animPath).length);
for (const item of skipped.slice(0, 20)) console.log(`  salto ${item.ref} "${item.name}": ${item.unmapped.join("; ")}`);
if (skipped.length) {
  console.error(`\n${skipped.length} esercizi hanno valori che la mappatura non conosce. Aggiorna scripts/lib/atlasExerciseMap.mjs e rilancia.`);
  process.exit(1);
}

const slugs = records.map((r) => r.record.slug);
if (new Set(slugs).size !== slugs.length) {
  console.error("Ci sono slug duplicati nell'origine: importazione interrotta.");
  process.exit(1);
}
// Un blocco alla volta: con centinaia di slug l'indirizzo della richiesta sarebbe troppo lungo.
const existing = [];
for (let i = 0; i < slugs.length; i += 100) {
  const { data, error } = await bodygate.from("exercises").select("slug").in("slug", slugs.slice(i, i + 100));
  if (error) { console.error(`BodyGate: ${error.message}`); process.exit(1); }
  existing.push(...data);
}
console.log(`Già presenti in BodyGate (verranno aggiornati): ${existing.length}. Nuovi: ${records.length - existing.length}.`);

if (!apply) {
  console.log("\nProva completata, non è stato scritto nulla.");
  process.exit(0);
}

// 1) video
const { data: bucket } = await bodygate.storage.getBucket(MEDIA_BUCKET);
if (!bucket) { console.error(`Il bucket "${MEDIA_BUCKET}" non esiste in BodyGate: applica prima la migrazione.`); process.exit(1); }
const withVideo = records.filter((r) => r.animPath);
let copied = 0;
let already = 0;
const mediaFailures = await pool(withVideo, async ({ animPath }) => {
  const target = mediaPath(animPath);
  const folder = target.split("/").slice(0, -1).join("/");
  const file = target.split("/").pop();
  const { data: listed } = await bodygate.storage.from(MEDIA_BUCKET).list(folder, { search: file, limit: 1 });
  if (listed?.some((entry) => entry.name === file)) { already += 1; return; }
  const { data: blob, error: downloadError } = await atlas.storage.from("animazioni").download(animPath);
  if (downloadError) throw new Error(`download ${animPath}: ${downloadError.message}`);
  const { error: uploadError } = await bodygate.storage.from(MEDIA_BUCKET).upload(target, blob, { contentType: "video/mp4", upsert: false });
  if (uploadError) throw new Error(`upload ${target}: ${uploadError.message}`);
  copied += 1;
  if (copied % 50 === 0) console.log(`  video copiati: ${copied}`);
});
console.log(`Video: ${copied} copiati, ${already} già presenti, ${mediaFailures.length} errori.`);
for (const failure of mediaFailures.slice(0, 10)) console.error(`  ${failure.message}`);
if (mediaFailures.length) { console.error("Alcuni video non sono stati copiati: nessuna riga è stata scritta. Rilancia lo script."); process.exit(1); }

// 2) righe
let written = 0;
for (let i = 0; i < records.length; i += 100) {
  const batch = records.slice(i, i + 100).map((r) => r.record);
  const { error } = await bodygate.from("exercises").upsert(batch, { onConflict: "slug" });
  if (error) { console.error(`Scrittura righe ${i}-${i + batch.length}: ${error.message}`); process.exit(1); }
  written += batch.length;
}
console.log(`Righe scritte: ${written}.`);

const { count: total } = await bodygate.from("exercises").select("id", { count: "exact", head: true }).eq("metadata->>source", "atlas");
console.log(`Verifica: in BodyGate ci sono ${total} esercizi con origine Atlas. Fatto.`);
