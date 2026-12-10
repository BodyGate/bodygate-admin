import assert from "node:assert/strict";
import test from "node:test";

import { GOALS, RED_FLAGS, YELLOW_FLAGS, generateDraft, groupOfMuscle, maxDaysForLevel } from "../app/lib/training/draftGenerator.ts";
import { analyzeProgram } from "../app/lib/training/programAnalysis.ts";

let n = 0;
const ex = (name, primary, equipment, mechanics, difficulty = "beginner", extra = {}) => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
  name,
  muscle_group: [primary],
  equipment: [equipment],
  difficulty,
  category: "strength",
  mechanics,
  complex: null,
  ...extra,
});
const F = "compound";
const C = "isolation";

// Catalogo di prova con nomi reali della libreria di Atlas.
const CATALOG = [
  ex("Panca piana con bilanciere", "chest", "barbell", F, "intermediate"), ex("Panca inclinata con manubri", "chest", "dumbbell", F, "intermediate"),
  ex("Panca piana con manubri", "chest", "dumbbell", F), ex("Chest press alla macchina da seduti", "chest", "machine", F), ex("Chest press ai cavi in piedi", "chest", "cable", F),
  ex("Push-up", "chest", "bodyweight", F), ex("Pec deck alla macchina", "chest", "machine", C), ex("Croci con manubri su panca piana", "chest", "dumbbell", C),
  ex("Lat machine presa larga", "lats", "cable", F), ex("Trazioni alla sbarra", "lats", "bodyweight", F, "intermediate"), ex("Pulley basso ai cavi", "lats", "cable", F),
  ex("Rematore con bilanciere", "lats", "barbell", F, "intermediate"), ex("Rematore con manubri", "lats", "dumbbell", F), ex("Rematore alla macchina", "lats", "machine", F),
  ex("Rematore a un braccio con manubrio", "lats", "dumbbell", F), ex("Pullover con manubrio", "lats", "dumbbell", C), ex("Pulldown a braccia tese ai cavi", "lats", "cable", C),
  ex("Military press in piedi con bilanciere", "shoulders", "barbell", F, "intermediate"), ex("Lento avanti con manubri", "shoulders", "dumbbell", F), ex("Shoulder press alla macchina", "shoulders", "machine", F),
  ex("Arnold press con manubri", "shoulders", "dumbbell", F, "intermediate"), ex("Alzate laterali con manubri", "shoulders", "dumbbell", C), ex("Alzate laterali ai cavi", "shoulders", "cable", C),
  ex("Alzate posteriori su panca inclinata", "shoulders", "dumbbell", C), ex("Reverse fly alla macchina", "shoulders", "machine", C), ex("Face pull ai cavi", "shoulders", "cable", C),
  ex("Curl con bilanciere", "biceps", "barbell", C), ex("Curl con manubri", "biceps", "dumbbell", C), ex("Hammer curl con manubri", "biceps", "dumbbell", C), ex("Panca Scott alla macchina", "biceps", "machine", C),
  ex("Pushdown ai cavi con corda", "triceps", "cable", C), ex("French press con manubri", "triceps", "dumbbell", C), ex("Estensioni per tricipiti sopra la testa ai cavi", "triceps", "cable", C),
  ex("Kickback per tricipiti con manubrio", "triceps", "dumbbell", C), ex("Dip alle parallele", "triceps", "bodyweight", F, "intermediate"),
  ex("Squat con bilanciere", "quadriceps", "barbell", F, "intermediate"), ex("Goblet squat", "quadriceps", "dumbbell", F), ex("Hack squat alla macchina", "quadriceps", "machine", F), ex("Leg press", "quadriceps", "machine", F),
  ex("Squat al multipower", "quadriceps", "machine", F), ex("Squat bulgaro con manubri", "quadriceps", "dumbbell", F, "intermediate"), ex("Affondi camminati con manubri", "quadriceps", "dumbbell", F),
  ex("Front squat con bilanciere", "quadriceps", "barbell", F, "advanced"), ex("Leg extension", "quadriceps", "machine", C),
  ex("Stacco rumeno con bilanciere", "hamstrings", "barbell", F, "intermediate"), ex("Stacco rumeno con manubri", "hamstrings", "dumbbell", F, "intermediate"), ex("Leg curl seduto", "hamstrings", "machine", C), ex("Leg curl sdraiato", "hamstrings", "machine", C),
  ex("Stacco da terra con bilanciere", "lower_back", "barbell", F, "intermediate"),
  ex("Hip thrust con bilanciere", "glutes", "barbell", F, "intermediate"), ex("Hip thrust alla pressa", "glutes", "machine", F), ex("Abductor machine", "abductors", "machine", C), ex("Kickback ai cavi per glutei", "glutes", "cable", C), ex("Donkey kick", "glutes", "bodyweight", C),
  ex("Calf raise in piedi con bilanciere", "calves", "barbell", C), ex("Calf seduto", "calves", "machine", C),
  ex("Crunch", "abs", "bodyweight", C), ex("Crunch ai cavi", "abs", "cable", C), ex("Plank", "abs", "bodyweight", C), ex("Sollevamento gambe alla sbarra", "abs", "bodyweight", C), ex("Russian twist", "obliques", "bodyweight", C),
  // Complesso e fuori livello: non devono mai comparire.
  ex("Squat con military press in landmine", "quadriceps", "barbell", C, "intermediate", { complex: "true" }),
  ex("Pistol squat", "quadriceps", "bodyweight", C, "advanced", { complex: "true" }),
  // Altra categoria: mai in una scheda di forza.
  { id: "00000000-0000-4000-8000-999999999999", name: "Tapis roulant", muscle_group: ["quadriceps"], equipment: ["machine"], difficulty: "beginner", category: "cardio", mechanics: null },
];
const BY_ID = new Map(CATALOG.map((c) => [c.id, c]));

const base = { level: "intermedio", goal: "ipertrofia", days: 3, sessionMinutes: 75, focus: [], red: [], yellow: [], avoid: [] };
const draft = (patch = {}) => {
  const result = generateDraft(CATALOG, { ...base, ...patch });
  assert.equal(result.ok, true, JSON.stringify(result));
  return result;
};
const groupsOf = (day) => day.exercises.map((e) => groupOfMuscle(BY_ID.get(e.exercise_id).muscle_group[0]));
const sets = (day) => day.exercises.reduce((acc, e) => acc + Number(e.sets), 0);

test("il semaforo rosso blocca la programmazione", () => {
  const result = generateDraft(CATALOG, { ...base, red: ["chest_pain"] });
  assert.equal(result.ok, false);
  assert.equal(result.blocked, true);
  assert.match(result.reason, /via libera/);
  for (const flag of RED_FLAGS) assert.equal(generateDraft(CATALOG, { ...base, red: [flag.id] }).ok, false);
});

test("un professionista non riceve una bozza automatica", () => {
  const result = generateDraft(CATALOG, { ...base, level: "professionista" });
  assert.equal(result.ok, false);
  assert.equal(result.blocked, false);
});

test("giorni fuori range sono rifiutati", () => {
  assert.equal(generateDraft(CATALOG, { ...base, days: 0 }).ok, false);
  assert.equal(generateDraft(CATALOG, { ...base, days: 7 }).ok, false);
});

test("la suddivisione segue i giorni scelti (1-6)", () => {
  for (let days = 1; days <= 6; days += 1) {
    const result = draft({ days, level: "esperto" });
    assert.equal(result.days.length, days);
    result.days.forEach((day) => assert.ok(day.exercises.length >= 3, `${day.title}: troppo pochi esercizi`));
  }
  assert.deepEqual(draft({ days: 3 }).days.map((d) => d.title), ["Giorno 1 - Petto, spalle, tricipiti", "Giorno 2 - Gambe e glutei", "Giorno 3 - Dorso e bicipiti"]);
});

test("monofrequenza: nessun gruppo (tranne core e polpacci) è allenato direttamente in due giorni", () => {
  for (const days of [2, 3, 4, 5, 6]) {
    const result = draft({ days, level: "esperto" });
    const seen = new Map();
    result.days.forEach((day, index) => {
      for (const group of new Set(groupsOf(day))) {
        if (group === "core" || group === "calves") continue;
        assert.equal(seen.has(group), false, `${group} compare nei giorni ${seen.get(group) + 1} e ${index + 1} con ${days} giorni`);
        seen.set(group, index);
      }
    });
  }
});

test("i fondamentali vengono prima dei complementari e il core è in fondo", () => {
  for (const level of ["neofita", "intermedio", "esperto"]) {
    for (const day of draft({ level, days: 4 }).days) {
      const kinds = day.exercises.map((e, i) => (groupOfMuscle(BY_ID.get(e.exercise_id).muscle_group[0]) === "core" ? "core" : e.kind));
      const lastFond = kinds.lastIndexOf("fondamentale");
      const firstComp = kinds.indexOf("complementare");
      if (lastFond >= 0 && firstComp >= 0) assert.ok(lastFond < firstComp, `${day.title}: ${kinds.join(",")}`);
      const firstCore = kinds.indexOf("core");
      if (firstCore >= 0) assert.ok(kinds.slice(firstCore).every((k) => k === "core"), `${day.title}: core non in fondo`);
    }
  }
});

test("nessun esercizio complesso, fuori livello, di altra categoria o ripetuto", () => {
  for (const level of ["neofita", "intermedio", "esperto"]) {
    const result = draft({ level, days: 5 });
    const ids = result.days.flatMap((d) => d.exercises.map((e) => e.exercise_id));
    assert.equal(new Set(ids).size, ids.length, "esercizi ripetuti");
    for (const id of ids) {
      const item = BY_ID.get(id);
      assert.equal(item.category, "strength");
      assert.notEqual(item.complex, "true");
      if (level !== "esperto") assert.notEqual(item.difficulty, "advanced", `${item.name} è troppo difficile per ${level}`);
    }
  }
});

test("il livello decide il volume e rispetta i tetti per seduta", () => {
  const caps = { neofita: 8, intermedio: 12, esperto: 16 };
  const chestSets = (level) => {
    const day = draft({ level, days: 5, focus: [] }).days[0];
    return day.exercises.filter((e) => groupsOf(day)[day.exercises.indexOf(e)] === "chest").reduce((acc, e) => acc + Number(e.sets), 0);
  };
  const neofita = chestSets("neofita");
  const intermedio = chestSets("intermedio");
  assert.ok(neofita <= caps.neofita, `neofita ${neofita}`);
  assert.ok(intermedio <= caps.intermedio, `intermedio ${intermedio}`);
  assert.ok(intermedio >= neofita, "il livello più alto non deve avere meno volume");
});

test("la durata di ogni seduta resta entro il limite richiesto", () => {
  for (const sessionMinutes of [45, 60, 75]) {
    for (const goal of GOALS.map((g) => g.value)) {
      const result = draft({ goal, level: "intermedio", days: 3, sessionMinutes });
      const analysis = analyzeProgram({ level: result.level, days: result.days }, CATALOG);
      analysis.days.forEach((day) => assert.ok(day.minutes <= sessionMinutes + 1, `${goal} ${sessionMinutes}: ${day.title} ${day.minutes} min`));
    }
  }
});

test("l'obiettivo cambia ripetizioni e recuperi", () => {
  const first = (goal, level = "intermedio") => draft({ goal, level, days: 3 }).days[0].exercises[0];
  assert.equal(first("forza").reps, "3-6");
  assert.equal(Number(first("forza").rest_seconds) >= 180, true);
  assert.equal(first("forza", "neofita").reps, "6-8");
  assert.equal(first("forza", "neofita").rir, "3");
  assert.equal(first("dimagrimento").reps, "8-12");
  assert.equal(first("salute").rir, "3");
  const dim = draft({ goal: "dimagrimento", days: 3 }).days[0].exercises.filter((e) => e.kind === "complementare");
  dim.forEach((e) => assert.ok(Number(e.rest_seconds) <= 60));
});

test("il focus sposta il volume senza superare il tetto", () => {
  const without = draft({ days: 3, level: "intermedio", goal: "ricomposizione" });
  const withFocus = draft({ days: 3, level: "intermedio", goal: "ricomposizione", focus: ["chest"] });
  assert.ok(sets(withFocus.days[0]) >= sets(without.days[0]));
  const chest = withFocus.days[0].exercises.filter((e, i) => groupsOf(withFocus.days[0])[i] === "chest").reduce((a, e) => a + Number(e.sets), 0);
  assert.ok(chest <= 12);
});

test("superserie solo nel dimagrimento, tra bicipiti e tricipiti, con recupero a zero sul primo", () => {
  const withSuper = draft({ goal: "dimagrimento", days: 5, level: "intermedio" });
  withSuper.days.forEach((day) => day.exercises.forEach((e, i) => {
    if (e.superset_with_next) {
      assert.equal(e.rest_seconds, "0");
      assert.ok(i < day.exercises.length - 1, "superserie sull'ultimo esercizio");
    }
  }));
  const none = draft({ goal: "ipertrofia", days: 5 });
  assert.equal(none.days.flatMap((d) => d.exercises).some((e) => e.superset_with_next), false);
});

test("sicurezza gialla: mal di schiena esclude stacchi e carichi pesanti, ipertensione alza RIR e ripetizioni", () => {
  const back = draft({ yellow: ["back_pain"], days: 4 });
  const names = back.days.flatMap((d) => d.exercises.map((e) => e.name.toLowerCase()));
  for (const forbidden of ["stacco", "rematore con bilanciere", "squat con bilanciere", "military press con bilanciere", "front squat"]) {
    assert.equal(names.some((name) => name.includes(forbidden)), false, forbidden);
  }
  assert.match(back.notes, /Sicurezza:/);

  const hyper = draft({ yellow: ["hypertension"], goal: "forza" });
  hyper.days.flatMap((d) => d.exercises).forEach((e) => {
    assert.ok(Number(e.reps.split("-")[0]) >= 10, `${e.name}: ${e.reps}`);
    assert.ok(Number(e.rir.split("-")[0]) >= 2, `${e.name}: RIR ${e.rir}`);
  });
});

test("over 60: livello ridotto a intermedio, RIR almeno 2 e riscaldamento più lungo", () => {
  const result = draft({ level: "esperto", yellow: ["over60"] });
  assert.equal(result.level, "intermedio");
  assert.match(result.notes, /Riscaldamento: 10 minuti/);
  result.days.flatMap((d) => d.exercises).forEach((e) => assert.ok(Number(e.rir.split("-")[0]) >= 2));
  assert.ok(result.warnings.some((w) => /Over 60/.test(w)));
});

test("gravidanza e post-parto escludono posizioni e addominali a rischio", () => {
  const pregnant = draft({ yellow: ["pregnancy"], days: 4 }).days.flatMap((d) => d.exercises.map((e) => e.name.toLowerCase()));
  for (const forbidden of ["panca piana", "hip thrust", "bulgaro", "affondi"]) assert.equal(pregnant.some((n) => n.includes(forbidden)), false, forbidden);
  const postpartum = draft({ yellow: ["postpartum"], days: 4 });
  assert.equal(postpartum.days.flatMap((d) => groupsOf(d)).includes("core"), false);
});

test("una zona da evitare non viene allenata", () => {
  const result = draft({ avoid: ["shoulders"], days: 4 });
  assert.equal(result.days.flatMap((d) => groupsOf(d)).includes("shoulders"), false);
});

test("esercizi esclusi a mano non compaiono", () => {
  const first = draft({ days: 3 });
  const excludeIds = first.days.flatMap((d) => d.exercises.map((e) => e.exercise_id));
  const second = draft({ days: 3, excludeIds });
  const ids = second.days.flatMap((d) => d.exercises.map((e) => e.exercise_id));
  assert.equal(ids.some((id) => excludeIds.includes(id)), false);
});

test("la bozza è ripetibile: stessi dati, stessi esercizi", () => {
  const names = (r) => r.days.map((d) => d.exercises.map((e) => `${e.name}|${e.sets}|${e.reps}|${e.rir}|${e.rest_seconds}`));
  assert.deepEqual(names(draft({ days: 4 })), names(draft({ days: 4 })));
});

test("le note generali hanno il formato 'Etichetta: testo' e stanno nel limite", () => {
  const { notes } = draft({ yellow: ["over60", "hypertension", "back_pain"] });
  const lines = notes.split("\n");
  for (const label of ["Riscaldamento", "Progressione", "Ciclo", "Cardio", "Alimentazione", "Sicurezza"]) {
    assert.ok(lines.some((line) => line.startsWith(`${label}: `)), label);
  }
  assert.ok(notes.length <= 2000, `note troppo lunghe: ${notes.length}`);
  // Sulle condizioni di salute si scrivono solo i limiti, non il nome della condizione.
  assert.equal(/ipertensione|mal di schiena|diabete|gravidanza/i.test(notes), false);
});

test("se manca un gruppo nel catalogo la bozza lo segnala e non si rompe", () => {
  const withoutCalves = CATALOG.filter((c) => c.muscle_group?.[0] !== "calves");
  const result = generateDraft(withoutCalves, { ...base, days: 3 });
  assert.equal(result.ok, true);
  assert.ok(result.warnings.some((w) => /polpacci/.test(w)));
});

test("ogni giorno supera la validazione del builder", async () => {
  const { validateProgram, emptyProgram } = await import("../app/lib/training/programModel.ts");
  for (const goal of GOALS.map((g) => g.value)) {
    const result = draft({ goal, days: 4 });
    const program = { ...emptyProgram(), customer_id: "00000000-0000-4000-8000-0000000000aa", title: "Prova", days: result.days, description: result.notes };
    assert.deepEqual(validateProgram(program), [], goal);
  }
});

test("costanti pubbliche coerenti", () => {
  assert.equal(maxDaysForLevel("neofita"), 4);
  assert.equal(maxDaysForLevel("esperto"), 6);
  assert.equal(YELLOW_FLAGS.length, 8);
  assert.equal(RED_FLAGS.length, 8);
});

// ---------------------------------------------------------------------------------------------
// Catalogo reale (345 esercizi di forza distinti della libreria Atlas importata in BodyGate)
// ---------------------------------------------------------------------------------------------
import { readFileSync } from "node:fs";
const DIFF = { b: "beginner", i: "intermediate", a: "advanced" };
const REAL = readFileSync(new URL("./fixtures/real-catalog.txt", import.meta.url), "utf8")
  .trim().split("\n").map((line, index) => {
    const [name, muscle, equipment, difficulty, mechanics] = line.split("|");
    return { id: `real-${String(index).padStart(4, "0")}`, name, muscle_group: [muscle], equipment: [equipment], difficulty: DIFF[difficulty], category: "strength", mechanics: mechanics === "c" ? "compound" : "isolation", complex: null };
  });
const REAL_BY_ID = new Map(REAL.map((c) => [c.id, c]));
const realDraft = (patch = {}) => {
  const result = generateDraft(REAL, { ...base, ...patch });
  assert.equal(result.ok, true, JSON.stringify(result));
  return result;
};
const PROFILES = [
  { level: "neofita", goal: "dimagrimento", days: 3, sessionMinutes: 60 },
  { level: "neofita", goal: "salute", days: 2, sessionMinutes: 60, yellow: ["over60"] },
  { level: "intermedio", goal: "ipertrofia", days: 4, focus: ["glutes"] },
  { level: "intermedio", goal: "ricomposizione", days: 3, yellow: ["back_pain"] },
  { level: "esperto", goal: "forza", days: 5 },
  { level: "esperto", goal: "ipertrofia", days: 6, focus: ["chest", "back"] },
];

test("catalogo reale: nessun esercizio doppio, nemmeno come variante dello stesso movimento nella stessa seduta", () => {
  for (const profile of PROFILES) {
    const result = realDraft(profile);
    const names = result.days.flatMap((d) => d.exercises.map((e) => e.name));
    assert.equal(new Set(names).size, names.length, JSON.stringify(profile));
    for (const day of result.days) {
      const leg = day.exercises.filter((e) => /^leg extension/i.test(e.name));
      assert.ok(leg.length <= 1, `${day.title}: leg extension doppia`);
    }
  }
});

test("catalogo reale: niente esercizi esotici, attrezzi non standard o senza muscolo di riferimento", () => {
  const forbidden = /marcia|sissy|svend|chopper|landmine|jefferson|zercher|kettlebell|elastico|trx|palla|bosu|fitball/i;
  for (const profile of PROFILES) {
    for (const day of realDraft(profile).days) {
      for (const e of day.exercises) assert.equal(forbidden.test(e.name), false, `${e.name} (${JSON.stringify(profile)})`);
    }
  }
});

test("catalogo reale: ogni gruppo previsto dalla suddivisione ha almeno un esercizio e le sedute rispettano durata e numero di esercizi", () => {
  for (const profile of PROFILES) {
    const result = realDraft(profile);
    const analysis = analyzeProgram({ level: result.level, days: result.days }, REAL);
    analysis.days.forEach((d) => {
      assert.ok(d.minutes <= (profile.sessionMinutes ?? 75) + 1, `${d.title}: ${d.minutes} min (${JSON.stringify(profile)})`);
      assert.ok(d.exercises >= 3 && d.exercises <= 8, `${d.title}: ${d.exercises} esercizi`);
    });
    assert.equal(result.warnings.filter((w) => /non ci sono esercizi/.test(w)).length, 0, result.warnings.join(" | "));
  }
});

test("catalogo reale: il neofita usa solo esercizi facili e macchine guidate quando esistono", () => {
  for (const day of realDraft({ level: "neofita", goal: "dimagrimento", days: 3 }).days) {
    for (const e of day.exercises) assert.equal(REAL_BY_ID.get(e.exercise_id).difficulty, "beginner", `${e.name}`);
  }
});

test("catalogo reale: i muscoli etichettati male in libreria sono assegnati dal nome (leg curl e stacco rumeno sono femorali)", () => {
  const result = realDraft({ level: "intermedio", goal: "ipertrofia", days: 4, focus: ["glutes"] });
  const analysis = analyzeProgram({ level: result.level, days: result.days }, REAL);
  const hams = analysis.groups.find((g) => g.group === "hams");
  assert.ok(hams.sets >= 6, `femorali ${hams.sets}`);
  const quads = analysis.groups.find((g) => g.group === "quads");
  assert.ok(quads.sets <= 14, `quadricipiti ${quads.sets}`);
});

test("catalogo reale: la forza usa il bilanciere sui fondamentali (esperto) e il core resta entro 4 serie a seduta", () => {
  const result = realDraft({ level: "esperto", goal: "forza", days: 5 });
  assert.match(result.days[0].exercises[0].name, /bilanciere/i);
  for (const day of result.days) {
    const core = day.exercises.filter((e) => /crunch|plank|pallof|twist|sollevamento gambe/i.test(e.name)).reduce((a, e) => a + Number(e.sets), 0);
    assert.ok(core <= 4, `${day.title}: core ${core} serie`);
  }
});

test("catalogo reale: la scheda per mal di schiena non contiene stacchi, rematori con bilanciere né squat col bilanciere", () => {
  const names = realDraft({ level: "intermedio", goal: "ricomposizione", days: 3, yellow: ["back_pain"] }).days.flatMap((d) => d.exercises.map((e) => e.name.toLowerCase()));
  for (const bad of ["stacco", "rematore con bilanciere", "squat con bilanciere", "t-bar", "pendlay", "yates", "meadows", "good morning"]) {
    assert.equal(names.some((n) => n.includes(bad)), false, bad);
  }
});

test("sostituisci esercizio: alternative dello stesso muscolo e tipo, mai già presenti, con prescrizione invariata", async () => {
  const { alternativesFor } = await import("../app/lib/training/draftGenerator.ts");
  const { replaceExercise } = await import("../app/lib/training/programModel.ts");
  const result = realDraft({ level: "intermedio", goal: "ipertrofia", days: 3 });
  const used = new Set(result.days.flatMap((d) => d.exercises.map((e) => e.exercise_id)));
  const day = result.days[0];
  const first = day.exercises[0];
  const current = REAL_BY_ID.get(first.exercise_id);
  const alts = alternativesFor(REAL, current, "intermedio", used);
  assert.ok(alts.length >= 3, `solo ${alts.length} alternative`);
  for (const alt of alts) {
    assert.equal(alt.mechanics, current.mechanics);
    assert.equal(groupOfMuscle(alt.muscle_group[0]) !== null, true);
    assert.equal(used.has(alt.id), false);
    assert.notEqual(alt.id, current.id);
  }
  assert.equal(new Set(alts.map((a) => a.name)).size, alts.length);
  const program = { ...emptyProgramForTest(), days: result.days };
  const swapped = replaceExercise(program, day.key, first.key, alts[0]);
  const after = swapped.days[0].exercises[0];
  assert.equal(after.exercise_id, alts[0].id);
  assert.equal(after.name, alts[0].name);
  assert.equal(after.key, first.key);
  assert.equal(after.sets, first.sets);
  assert.equal(after.reps, first.reps);
  assert.equal(after.rir, first.rir);
  assert.equal(after.rest_seconds, first.rest_seconds);
  assert.equal(after.kind, first.kind);
  assert.equal(swapped.days[0].exercises.length, day.exercises.length);
  assert.equal(program.days[0].exercises[0].name, first.name, "l'originale non va modificato");
});

function emptyProgramForTest() {
  return { program_id: "", customer_id: "", customer_name: "", title: "", goal: "", level: "", description: "", coach_name: "", starts_at: "", ends_at: "", days: [] };
}

test("esercizi isometrici (wall sit, plank...) non entrano in una scheda a ripetizioni", () => {
  const catalog = [...CATALOG, ex("Wall sit", "quadriceps", "bodyweight", F), ex("Plank laterale", "abs", "bodyweight", C)];
  const names = new Map(catalog.map((e) => [e.id, e.name]));
  for (const days of [1, 2, 3, 4, 5]) {
    const result = generateDraft(catalog, { ...base, days });
    assert.equal(result.ok, true);
    for (const day of result.days) for (const e of day.exercises) assert.doesNotMatch(names.get(e.exercise_id), /wall sit|plank/i);
  }
});

test("catalogo reale: niente doppioni dello stesso movimento (fly petto, polpacci, pullover), niente shrug, femorali con leg curl", () => {
  const duplicates = [/^(pec deck|croci|chest fly|butterfly)/i, /^calf/i, /^(pullover|pulldown a braccia? tes)/i];
  for (const profile of [...PROFILES, { level: "intermedio", goal: "ricomposizione", days: 4, sessionMinutes: 60 }]) {
    const result = realDraft(profile);
    for (const day of result.days) {
      for (const re of duplicates) {
        const found = day.exercises.filter((e) => re.test(e.name));
        assert.ok(found.length <= 1, `${day.title}: ${found.map((e) => e.name).join(" + ")} (${JSON.stringify(profile)})`);
      }
      assert.ok(!day.exercises.some((e) => /shrug|scrollate/i.test(e.name)), `${day.title}: shrug`);
    }
  }
  const four = realDraft({ level: "intermedio", goal: "ricomposizione", days: 4, sessionMinutes: 60 });
  const legDay = four.days.find((d) => /femorali/i.test(d.title));
  assert.ok(legDay.exercises.some((e) => /^leg curl/i.test(e.name)), "il giorno dei femorali non ha il leg curl");
});
