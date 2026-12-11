import assert from "node:assert/strict";
import test from "node:test";

import {
  DIFFICULTY_LABELS,
  EQUIPMENT_OPTIONS,
  LIMITS,
  MUSCLE_SECTIONS,
  checkExercise,
  findDuplicate,
  mergeEquipment,
  nameKey,
  sameIdentity,
  parseSteps,
  suggestMechanics,
  withoutStaffEdited,
} from "../app/lib/training/exerciseModel.ts";

const valid = {
  name: "  panca   piana con manubri ",
  category: "strength",
  mechanics: "compound",
  difficulty: "intermediate",
  muscle_group: ["chest", "triceps", "chest"],
  equipment: ["dumbbell"],
  instructions: ["  Scendi lentamente ", "", "Spingi"],
};

test("checkExercise pulisce nome, doppioni e passaggi vuoti", () => {
  const result = checkExercise(valid);
  assert.equal(result.ok, true);
  assert.equal(result.value.name, "Panca piana con manubri");
  assert.deepEqual(result.value.muscle_group, ["chest", "triceps"]);
  assert.deepEqual(result.value.instructions, ["Scendi lentamente", "Spingi"]);
});

test("checkExercise rifiuta i dati incompleti con un messaggio in italiano", () => {
  const cases = [
    [{ ...valid, name: " " }, /nome/i],
    [{ ...valid, name: "x".repeat(LIMITS.nameMax + 1) }, /troppo lungo/],
    [{ ...valid, category: "boh" }, /tipo/i],
    [{ ...valid, mechanics: "" }, /fondamentale/],
    [{ ...valid, difficulty: "facile" }, /difficoltà/],
    [{ ...valid, muscle_group: [] }, /muscolo/],
    [{ ...valid, muscle_group: ["chest", "ali"] }, /Muscolo non valido/],
    [{ ...valid, muscle_group: ["chest", "triceps", "biceps", "abs", "calves", "glutes", "lats"] }, /al massimo/],
    [{ ...valid, equipment: [] }, /attrezzo/i],
    [{ ...valid, equipment: ["jetpack"] }, /Attrezzo non valido/],
    [{ ...valid, instructions: Array.from({ length: LIMITS.steps + 1 }, (_, i) => `passo ${i}`) }, /Massimo/],
    [{ ...valid, instructions: ["x".repeat(LIMITS.stepMax + 1)] }, /caratteri/],
  ];
  for (const [input, message] of cases) {
    const result = checkExercise(input);
    assert.equal(result.ok, false, JSON.stringify(input).slice(0, 80));
    assert.match(result.error, message);
  }
});

test("le opzioni del form coincidono con i valori ammessi dal database", () => {
  // Valori dell'enum Postgres equipment_type / muscle_group: un valore fuori elenco farebbe fallire il salvataggio.
  const equipmentEnum = ["barbell", "dumbbell", "kettlebell", "machine", "cable", "bodyweight", "band", "trx", "med_ball", "multipower"];
  assert.deepEqual([...EQUIPMENT_OPTIONS].sort(), equipmentEnum.sort());
  const muscleEnum = new Set("chest,upper_chest,lower_chest,back,lats,traps,rhomboids,lower_back,shoulders,front_delt,side_delt,rear_delt,biceps,triceps,forearms,quadriceps,hamstrings,glutes,calves,tibialis,abs,obliques,hip_flexors,adductors,abductors".split(","));
  const offered = MUSCLE_SECTIONS.flatMap((section) => section.muscles.map((muscle) => muscle.value));
  assert.ok(offered.length > 0);
  for (const value of offered) assert.ok(muscleEnum.has(value), value);
  assert.equal(DIFFICULTY_LABELS.elite, "Élite");
});

test("parseSteps: una riga per passaggio, senza righe vuote", () => {
  assert.deepEqual(parseSteps("Uno\r\n\r\n  Due   passi \nTre"), ["Uno", "Due passi", "Tre"]);
  assert.deepEqual(parseSteps("   \n "), []);
});

test("mergeEquipment conserva gli attrezzi che il form non propone", () => {
  assert.deepEqual(mergeEquipment(["dumbbell"], ["barbell", "bench"]), ["dumbbell", "bench"]);
  assert.deepEqual(mergeEquipment(["machine"], null), ["machine"]);
  assert.deepEqual(mergeEquipment(["cable"], ["cable"]), ["cable"]);
});

test("findDuplicate: stesso nome e stessi attrezzi, ignorando accenti, maiuscole e l'esercizio stesso", () => {
  const list = [
    { id: "a", name: "Squat bulgaro", equipment: ["dumbbell"] },
    { id: "b", name: "Squat bulgaro", equipment: ["barbell"] },
  ];
  assert.equal(findDuplicate(list, "squat  BULGARO", ["dumbbell"])?.id, "a");
  assert.equal(findDuplicate(list, "Squat bulgaro", ["kettlebell"]), null);
  assert.equal(findDuplicate(list, "Squat bulgaro", ["dumbbell"], "a"), null);
  assert.equal(nameKey("  Crunch   Inverso "), nameKey("crunch inverso"));
  assert.equal(nameKey("Mobilità"), nameKey("mobilita"));
});

test("suggestMechanics legge il ruolo dal nome come l'importazione di Atlas", () => {
  assert.equal(suggestMechanics("Squat con bilanciere", "strength"), "compound");
  assert.equal(suggestMechanics("Curl con manubri", "strength"), "isolation");
  assert.equal(suggestMechanics("Corsa leggera", "cardio"), "isolation");
});

test("la reimportazione di Atlas salta le righe modificate dallo staff", () => {
  const records = [{ slug: "a", name: "A" }, { slug: "b", name: "B" }, { slug: "c", name: "C" }];
  assert.deepEqual(withoutStaffEdited(records, ["b"]).map((r) => r.slug), ["a", "c"]);
  assert.deepEqual(withoutStaffEdited(records, []).map((r) => r.slug), ["a", "b", "c"]);
});

test("cardio, mobilita' e pliometrici non hanno un ruolo: resta vuoto come nell'importazione di Atlas", () => {
  const cardio = checkExercise({ ...valid, name: "Corsa leggera", category: "cardio", mechanics: "isolation", equipment: ["bodyweight"] });
  assert.equal(cardio.ok, true);
  assert.equal(cardio.value.mechanics, null);
  const noRole = checkExercise({ ...valid, category: "mobility", mechanics: undefined, equipment: ["bodyweight"] });
  assert.equal(noRole.ok, true);
  assert.equal(noRole.value.mechanics, null);
  // Per la forza il ruolo resta obbligatorio.
  assert.equal(checkExercise({ ...valid, mechanics: undefined }).ok, false);
  assert.equal(checkExercise({ ...valid, mechanics: "isolation" }).value.mechanics, "isolation");
});

test("sameIdentity: modificare le istruzioni di un omonimo gia' presente non e' un doppione", () => {
  const current = { name: "Squat bulgaro", equipment: ["dumbbell"] };
  assert.equal(sameIdentity("Squat bulgaro", ["dumbbell"], current), true);
  assert.equal(sameIdentity("squat  BULGARO", ["dumbbell"], current), true);
  assert.equal(sameIdentity("Squat bulgaro con rialzo", ["dumbbell"], current), false);
  assert.equal(sameIdentity("Squat bulgaro", ["barbell"], current), false);
  assert.equal(sameIdentity("Squat bulgaro", ["dumbbell"], { name: "Squat bulgaro", equipment: null }), false);
});
