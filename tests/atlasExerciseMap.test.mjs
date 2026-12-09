import assert from "node:assert/strict";
import test from "node:test";

import {
  EQUIPMENT_IGNORED,
  MUSCLE_IGNORED,
  guessMechanics,
  mapAtlasExercise,
  mapEquipment,
  mapMuscles,
  mediaPath,
  slugify,
} from "../scripts/lib/atlasExerciseMap.mjs";

// Tutti i valori distinti presenti oggi nella libreria di Atlas (letti dal database il 09/12/2026).
const TARGETS = ["quadricipiti", "addominali", "glutei", "deltoidi", "dorsali", "femorali", "bicipiti", "pettorali", "tricipiti", "obliqui", "petto", "zona lombare", "cardio", "trapezi", "polpacci", "romboidi", "gambe", "avambracci", "adduttori", "sistema cardiovascolare", "spalle", "flessori dell'anca", "abduttori", "deltoidi laterali", "abduttori dell'anca", "adduttori dell'anca", "collo", "deltoidi posteriori", "schiena", "petto basso"];
const SECONDARY = ["glutei", "spalle", "femorali", "zona lombare", "addominali", "trapezi", "flessori dell'anca", "core", "tricipiti", "avambracci", "polpacci", "obliqui", "bicipiti", "romboidi", "quadricipiti", "gambe", "petto", "braccia", "parte bassa della gamba", "abduttori dell'anca", "dorsali", "adduttori", "pettorali", "parte alta della schiena", "deltoidi anteriori", "deltoidi posteriori", "soleo", "cuffia dei rotatori", "deltoidi", "adduttori dell'anca", "brachiale", "collo", "trapezio superiore", "interno coscia", "sovraspinato", "brachioradiale", "abduttori", "tensore della fascia lata", "grande rotondo", "stabilizzatori della caviglia", "trapezio medio", "petto alto"];
const EQUIPMENT = ["corpo libero", "manubri", "bilanciere", "macchina", "cavi", "elastico", "kettlebell", "palla medica", "macchina a leva", "palla svizzera", "bosu", "multipower", "TRX", "corde ondulatorie", "hex bar", "trap bar", "ViPR", "ruota addominali", "slitta", "assistito", "fune", "disco"];

test("ogni muscolo presente in Atlas è mappato oppure ignorato di proposito", () => {
  for (const value of [...TARGETS, ...SECONDARY]) {
    const { groups, unmapped } = mapMuscles(value);
    assert.deepEqual(unmapped, [], `muscolo senza mappatura: ${value}`);
    assert.ok(groups.length > 0 || MUSCLE_IGNORED.has(value), `${value} non produce nessun gruppo`);
  }
});

test("ogni attrezzo presente in Atlas è mappato oppure ignorato di proposito", () => {
  for (const value of EQUIPMENT) {
    const { items, unmapped } = mapEquipment(value);
    assert.deepEqual(unmapped, [], `attrezzo senza mappatura: ${value}`);
    assert.ok(items.length > 0 || EQUIPMENT_IGNORED.has(value.toLowerCase()), `${value} non produce nessun attrezzo`);
  }
});

test("il muscolo principale resta per primo e i duplicati vengono tolti", () => {
  const { groups } = mapMuscles("femorali", ["glutei", "zona lombare", "trapezi", "glutei"]);
  assert.deepEqual(groups, ["hamstrings", "glutes", "lower_back", "traps"]);
  assert.deepEqual(mapMuscles("braccia").groups, ["biceps", "triceps"]);
});

test("un valore sconosciuto viene segnalato, non perso in silenzio", () => {
  assert.deepEqual(mapMuscles("alluce").unmapped, ["alluce"]);
  assert.deepEqual(mapEquipment("catapulta").unmapped, ["catapulta"]);
});

test("la meccanica si stima solo per la forza", () => {
  assert.equal(guessMechanics("strength", ["quadriceps", "glutes", "hamstrings"]), "compound");
  assert.equal(guessMechanics("strength", ["biceps", "forearms"]), "isolation");
  assert.equal(guessMechanics("cardio", ["quadriceps", "glutes", "hamstrings"]), null);
  assert.equal(guessMechanics("strength", []), null);
});

const ROW = {
  ref: "f200-1467",
  pack: "f200",
  name_it: "Stacco a gambe tese con manubri",
  name_en: "dumbbell stiff deadlifts",
  target: "femorali",
  secondary: ["glutei", "zona lombare", "trapezi"],
  equipment: "manubri",
  category: "forza",
  difficulty: "intermedio",
  description_it: "Cerniera dell'anca.",
  instructions_it: ["Passo 1", "Passo 2"],
  anim_path: "f200/1467.mp4",
};
const BASE = "https://x.supabase.co/storage/v1/object/public/exercise-media";

test("una riga di Atlas diventa una riga valida di exercises", () => {
  const { record, unmapped } = mapAtlasExercise(ROW, { publicBase: BASE, index: 3 });
  assert.deepEqual(unmapped, []);
  assert.equal(record.name, "Stacco a gambe tese con manubri");
  assert.equal(record.slug, "dumbbell-stiff-deadlifts-f200-1467");
  assert.equal(record.category, "strength");
  assert.deepEqual(record.muscle_group, ["hamstrings", "glutes", "lower_back", "traps"]);
  assert.deepEqual(record.equipment, ["dumbbell"]);
  assert.equal(record.difficulty, "intermediate");
  assert.equal(record.mechanics, "compound");
  assert.equal(record.video_url, `${BASE}/atlas/f200/1467.mp4`);
  assert.equal(record.display_order, 1003);
  assert.equal(record.metadata.ref, "f200-1467");
  assert.equal(record.metadata.source, "atlas");
  assert.deepEqual(record.instructions, ["Passo 1", "Passo 2"]);
});

test("lo slug è deterministico, così ripetere l'importazione aggiorna e non duplica", () => {
  const a = mapAtlasExercise(ROW, { publicBase: BASE }).record.slug;
  const b = mapAtlasExercise({ ...ROW }, { publicBase: BASE }).record.slug;
  assert.equal(a, b);
});

test("una riga con valori sconosciuti non viene importata e dice il perché", () => {
  const { record, unmapped } = mapAtlasExercise({ ...ROW, category: "yoga", equipment: "catapulta" }, { publicBase: BASE });
  assert.equal(record, null);
  assert.deepEqual(unmapped, ["categoria: yoga", "attrezzo: catapulta"]);
});

test("il cardio senza muscolo si importa con muscle_group vuoto", () => {
  const { record } = mapAtlasExercise({ ...ROW, target: "cardio", secondary: [], category: "cardio", equipment: "corpo libero" }, { publicBase: BASE });
  assert.deepEqual(record.muscle_group, []);
  assert.equal(record.mechanics, null);
});

test("slug e percorso del video", () => {
  assert.equal(slugify("Crunch à la façon!"), "crunch-a-la-facon");
  assert.equal(mediaPath("m130/1517.mp4"), "atlas/m130/1517.mp4");
});
