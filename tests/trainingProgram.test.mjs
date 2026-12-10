import assert from "node:assert/strict";
import test from "node:test";

import {
  LIMITS,
  addDay,
  PROGRAM_SELECT,
  addExercise,
  checkPtClient,
  duplicateDay,
  emptyExercise,
  replaceExercise,
  emptyProgram,
  formatMuscles,
  fromServerProgram,
  moveDay,
  moveExercise,
  removeDay,
  removeExercise,
  toPayload,
  updateExercise,
  validateProgram,
} from "../app/lib/training/programModel.ts";

const CUSTOMER = "11111111-1111-4111-8111-111111111111";
const SQUAT = { id: "22222222-2222-4222-8222-222222222222", name: "Squat", muscle_group: ["quadriceps", "glutes"] };
const PRESS = { id: "33333333-3333-4333-8333-333333333333", name: "Panca piana", muscle_group: ["chest"] };

function valid() {
  let program = { ...emptyProgram(), customer_id: CUSTOMER, title: "Dicembre", level: "intermedio" };
  program = addExercise(program, program.days[0].key, SQUAT);
  return program;
}

test("un programma completo non ha errori", () => {
  assert.deepEqual(validateProgram(valid()), []);
});

test("richiede cliente, titolo, un giorno e almeno un esercizio per giorno", () => {
  const issues = validateProgram(emptyProgram());
  const paths = issues.map((issue) => issue.path);
  assert.ok(paths.includes("customer"));
  assert.ok(paths.includes("title"));
  assert.ok(paths.some((path) => path.startsWith("day:")));
  assert.equal(validateProgram({ ...valid(), days: [] }).some((issue) => issue.path === "days"), true);
});

test("serie, ripetizioni e recupero vengono controllati", () => {
  const base = valid();
  const day = base.days[0].key;
  const key = base.days[0].exercises[0].key;
  assert.equal(validateProgram(updateExercise(base, day, key, { sets: "abc" })).length, 1);
  assert.equal(validateProgram(updateExercise(base, day, key, { sets: "3-4" })).length, 0);
  assert.equal(validateProgram(updateExercise(base, day, key, { reps: "" })).length, 1);
  assert.equal(validateProgram(updateExercise(base, day, key, { rest_seconds: "-5" })).length, 1);
  assert.equal(validateProgram(updateExercise(base, day, key, { rest_seconds: "9999" })).length, 1);
  assert.equal(validateProgram(updateExercise(base, day, key, { rest_seconds: "1.5" })).length, 1);
  assert.equal(validateProgram(updateExercise(base, day, key, { rest_seconds: "" })).length, 0);
});

test("la fine non può precedere l'inizio", () => {
  const issues = validateProgram({ ...valid(), starts_at: "2026-12-10", ends_at: "2026-12-01" });
  assert.deepEqual(issues.map((issue) => issue.path), ["ends_at"]);
});

test("rispetta i limiti di giorni ed esercizi", () => {
  let program = valid();
  for (let i = 0; i < LIMITS.maxDays + 3; i += 1) program = addDay(program);
  assert.equal(program.days.length, LIMITS.maxDays);

  let day = valid();
  const key = day.days[0].key;
  for (let i = 0; i < LIMITS.maxExercisesPerDay + 5; i += 1) day = addExercise(day, key, PRESS);
  assert.equal(day.days[0].exercises.length, LIMITS.maxExercisesPerDay);
});

test("sposta ed elimina giorni ed esercizi senza modificare l'originale", () => {
  const original = valid();
  const day = original.days[0].key;
  const withTwo = addExercise(original, day, PRESS);
  assert.equal(original.days[0].exercises.length, 1);

  const [first, second] = withTwo.days[0].exercises;
  const moved = moveExercise(withTwo, day, second.key, -1);
  assert.deepEqual(moved.days[0].exercises.map((e) => e.name), [second.name, first.name]);
  const unchanged = moveExercise(withTwo, day, first.key, -1);
  assert.deepEqual(unchanged.days[0].exercises.map((e) => e.key), [first.key, second.key]);

  assert.equal(removeExercise(withTwo, day, first.key).days[0].exercises.length, 1);

  const twoDays = addDay(withTwo);
  const swapped = moveDay(twoDays, twoDays.days[1].key, -1);
  assert.equal(swapped.days[0].key, twoDays.days[1].key);
  assert.equal(removeDay(twoDays, twoDays.days[0].key).days.length, 1);
});

test("duplicare un giorno crea nuove chiavi e inserisce la copia dopo l'originale", () => {
  const program = addDay(valid());
  const first = program.days[0];
  const copy = duplicateDay(program, first.key);
  assert.equal(copy.days.length, 3);
  assert.equal(copy.days[1].title, "Giorno 1 (copia)");
  assert.notEqual(copy.days[1].key, first.key);
  assert.notEqual(copy.days[1].exercises[0].key, first.exercises[0].key);
  assert.equal(copy.days[1].exercises[0].exercise_id, first.exercises[0].exercise_id);
});

test("il payload non lascia il superset sull'ultimo esercizio del giorno", () => {
  let program = valid();
  const day = program.days[0].key;
  program = addExercise(program, day, PRESS);
  const [a, b] = program.days[0].exercises;
  program = updateExercise(program, day, a.key, { superset_with_next: true });
  program = updateExercise(program, day, b.key, { superset_with_next: true });
  const payload = toPayload(program);
  assert.deepEqual(payload.days[0].exercises.map((e) => e.superset_with_next), [true, false]);
});

test("il payload include program_id solo in modifica e toglie gli spazi", () => {
  const program = { ...valid(), title: "  Forza  " };
  assert.equal("program_id" in toPayload(program), false);
  assert.equal(toPayload(program).title, "Forza");
  assert.equal(toPayload({ ...program, program_id: "abc" }).program_id, "abc");
});

test("converte una scheda dal database e ordina giorni ed esercizi", () => {
  const program = fromServerProgram({
    id: "p1",
    customer_id: CUSTOMER,
    title: "Prova",
    description: null,
    coach_name: "Coach",
    goal: "Ricondizionamento",
    level: "intermedio",
    starts_at: null,
    ends_at: null,
    customers: { first_name: "Mario", last_name: "Rossi" },
    training_program_days: [
      { day_name: "B", sort_order: 2, training_day_exercises: [] },
      {
        day_name: "A",
        sort_order: 1,
        training_day_exercises: [
          { exercise_id: PRESS.id, sort_order: 2, sets: "3", reps: "8", rir: null, rest_seconds: 120, target_load: null, notes: null, exercise_kind: "complementare", superset_with_next: false, exercises: { name: "Panca piana", muscle_group: ["chest"] } },
          { exercise_id: SQUAT.id, sort_order: 1, sets: "4", reps: "6", rir: "2", rest_seconds: null, target_load: null, notes: null, exercise_kind: "xyz", superset_with_next: true, exercises: { name: "Squat", muscle_group: ["quadriceps"] } },
        ],
      },
    ],
  });
  assert.equal(program.customer_name, "Mario Rossi");
  assert.deepEqual(program.days.map((d) => d.title), ["A", "B"]);
  assert.deepEqual(program.days[0].exercises.map((e) => e.name), ["Squat", "Panca piana"]);
  assert.equal(program.days[0].exercises[0].kind, "");
  assert.equal(program.days[0].exercises[0].rest_seconds, "");
  assert.equal(program.days[0].exercises[1].rest_seconds, "120");
});

test("i gruppi muscolari dell'enum vengono tradotti", () => {
  assert.equal(formatMuscles(["quadriceps", "glutes"]), "Quadricipiti, Glutei");
  assert.equal(formatMuscles(null), "");
  assert.equal(formatMuscles("chest"), "Petto");
  assert.equal(formatMuscles(["chest", "back", "lats", "traps"], 2), "Petto, Schiena");
});

import { filterCatalog } from "../app/lib/training/programModel.ts";

const CATALOG = [
  { id: "a", name: "Panca piana", muscle_group: ["chest", "triceps"], equipment: ["barbell", "bench"] },
  { id: "b", name: "Lat machine", muscle_group: ["lats"], equipment: ["lat_machine"] },
  { id: "c", name: "Affondi", muscle_group: ["quadriceps", "glutes"], equipment: ["dumbbell"] },
];

test("il catalogo si filtra per testo, accenti e gruppo muscolare", () => {
  assert.deepEqual(filterCatalog(CATALOG, "", "").map((e) => e.id), ["a", "b", "c"]);
  assert.deepEqual(filterCatalog(CATALOG, "PANCA", "").map((e) => e.id), ["a"]);
  assert.deepEqual(filterCatalog(CATALOG, "glutei", "").map((e) => e.id), ["c"]);
  assert.deepEqual(filterCatalog(CATALOG, "manubri", "").map((e) => e.id), ["c"]);
  assert.deepEqual(filterCatalog(CATALOG, "", "back").map((e) => e.id), ["b"]);
  assert.deepEqual(filterCatalog(CATALOG, "panca", "legs").map((e) => e.id), []);
});

test("immagine e video dell'esercizio arrivano nella scheda salvata, nell'aggiunta e nella sostituzione", () => {
  const thumb = "https://x.test/t.jpg";
  const video = "https://x.test/v.mp4";
  const loaded = fromServerProgram({
    id: "11111111-1111-4111-8111-111111111111",
    customer_id: null, title: "T", description: null, coach_name: null, goal: null, level: null, starts_at: null, ends_at: null,
    training_program_days: [{ day_name: "G1", sort_order: 1, training_day_exercises: [{
      exercise_id: "22222222-2222-4222-8222-222222222222", sort_order: 1, sets: "3", reps: "10", rir: null, rest_seconds: 90, target_load: null,
      notes: null, exercise_kind: null, superset_with_next: false, exercises: { name: "Squat", muscle_group: ["quadriceps"], thumbnail_url: thumb, video_url: video },
    }] }],
  });
  assert.equal(loaded.days[0].exercises[0].thumbnail_url, thumb);
  assert.equal(loaded.days[0].exercises[0].video_url, video);

  const added = emptyExercise({ id: "33333333-3333-4333-8333-333333333333", name: "Leg press", thumbnail_url: thumb, video_url: null });
  assert.equal(added.thumbnail_url, thumb);

  const replaced = replaceExercise(loaded, loaded.days[0].key, loaded.days[0].exercises[0].key, { id: "33333333-3333-4333-8333-333333333333", name: "Leg press", thumbnail_url: "https://x.test/n.jpg", video_url: null });
  assert.equal(replaced.days[0].exercises[0].thumbnail_url, "https://x.test/n.jpg");
  assert.equal(replaced.days[0].exercises[0].video_url, null);
});

const PT = "44444444-4444-4444-8444-444444444444";

test("una scheda puo' essere di un cliente PT senza iscrizione", () => {
  const program = { ...valid(), customer_id: "", pt_client_id: PT };
  assert.deepEqual(validateProgram(program), []);
  const payload = toPayload(program);
  assert.equal(payload.pt_client_id, PT);
  assert.equal(payload.customer_id, "");
});

test("serve un cliente, e uno solo", () => {
  assert.ok(validateProgram({ ...valid(), customer_id: "", pt_client_id: "" }).some((i) => i.path === "customer"));
  assert.ok(validateProgram({ ...valid(), customer_id: CUSTOMER, pt_client_id: PT }).some((i) => i.path === "customer"));
});

test("riaprendo la scheda di un cliente PT si vede il suo nome", () => {
  const program = fromServerProgram({
    id: "55555555-5555-4555-8555-555555555555", customer_id: null, pt_client_id: PT,
    title: "T", description: null, coach_name: null, goal: null, level: null, starts_at: null, ends_at: null,
    pt_clients: { first_name: "Anna", last_name: "Bianchi" }, training_program_days: [],
  });
  assert.equal(program.customer_name, "Anna Bianchi");
  assert.equal(program.pt_client_id, PT);
  assert.equal(program.customer_id, "");
});

test("la lettura della scheda include anche i clienti PT", () => {
  assert.match(PROGRAM_SELECT, /pt_clients\(first_name,last_name\)/);
});

test("nuovo cliente PT: nome obbligatorio, contatti facoltativi ma validi", () => {
  assert.equal(checkPtClient({ first_name: "  " }).ok, false);
  assert.equal(checkPtClient({ first_name: "Anna", phone: "abc" }).ok, false);
  assert.equal(checkPtClient({ first_name: "Anna", email: "anna@" }).ok, false);
  const ok = checkPtClient({ first_name: "  Anna  ", last_name: "Bianchi", phone: "+39 333 123 4567", email: "Anna@Example.it" });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.value, { first_name: "Anna", last_name: "Bianchi", phone: "+39 333 123 4567", email: "anna@example.it" });
  assert.equal(checkPtClient({ first_name: "Anna" }).ok, true);
});

import { personName } from "../app/lib/training/programModel.ts";
test("personName ignora i segnaposto dell'anagrafica", () => {
  assert.equal(personName({ first_name: "Russottoemanuela", last_name: "-" }), "Russottoemanuela");
  assert.equal(personName({ first_name: "Mario", last_name: "Rossi" }), "Mario Rossi");
  assert.equal(personName({ first_name: "-", last_name: " . " }), "");
  assert.equal(personName(null), "");
});

import { isStandardExercise } from "../app/lib/training/programModel.ts";
test("il selettore mostra solo forza con attrezzi della sala", () => {
  assert.equal(isStandardExercise({ category: "strength", equipment: ["machine"] }), true);
  assert.equal(isStandardExercise({ category: "stretching", equipment: ["bodyweight"] }), false);
  assert.equal(isStandardExercise({ category: "strength", equipment: ["band"] }), false);
  assert.equal(isStandardExercise({ category: "strength", equipment: ["band", "dumbbell"] }), true);
  assert.equal(isStandardExercise({ equipment: null }), true);
});
