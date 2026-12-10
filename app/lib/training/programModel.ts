// Modello puro (senza React, senza accesso al database) di una scheda di
// allenamento. Lo usano sia il builder lato browser sia la route server, così
// le regole di validazione sono identiche in entrambi i punti.
// Solo sintassi TypeScript "cancellabile": i test lo importano direttamente con node.

export const LEVELS = [
  { value: "neofita", label: "Neofita" },
  { value: "intermedio", label: "Intermedio" },
  { value: "esperto", label: "Esperto" },
  { value: "professionista", label: "Professionista" },
] as const;

export const EXERCISE_KINDS = [
  { value: "fondamentale", label: "Fondamentale" },
  { value: "complementare", label: "Complementare" },
] as const;

export type Level = (typeof LEVELS)[number]["value"];
export type ExerciseKind = (typeof EXERCISE_KINDS)[number]["value"];

export const LIMITS = {
  maxDays: 14,
  maxExercisesPerDay: 30,
  maxTitle: 120,
  maxGoal: 120,
  maxDescription: 2000,
  maxDayTitle: 60,
  maxNotes: 500,
  maxReps: 20,
  maxRir: 10,
  maxLoad: 40,
  maxRestSeconds: 1800,
} as const;

export type BuilderExercise = {
  key: string;
  exercise_id: string;
  name: string;
  muscle: string;
  /** Immagine e video dell'esercizio, per mostrarli nella scheda e nel PDF (non vengono salvati con la scheda). */
  thumbnail_url?: string | null;
  video_url?: string | null;
  kind: ExerciseKind | "";
  sets: string;
  reps: string;
  rir: string;
  rest_seconds: string;
  target_load: string;
  notes: string;
  superset_with_next: boolean;
};

export type BuilderDay = {
  key: string;
  title: string;
  exercises: BuilderExercise[];
};

export type BuilderProgram = {
  program_id: string;
  /** La scheda e' di un iscritto (customer_id) oppure di un cliente PT non iscritto (pt_client_id): mai entrambi. */
  customer_id: string;
  pt_client_id: string;
  customer_name: string;
  title: string;
  goal: string;
  level: Level | "";
  description: string;
  coach_name: string;
  starts_at: string;
  ends_at: string;
  days: BuilderDay[];
};

export type CatalogExercise = {
  id: string;
  name: string;
  muscle_group?: string[] | string | null;
  equipment?: string[] | string | null;
  difficulty?: string | null;
  thumbnail_url?: string | null;
  video_url?: string | null;
  /** Dati usati dalla bozza automatica (arrivano dal catalogo del server). */
  category?: string | null;
  mechanics?: string | null;
  complex?: boolean | string | null;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SETS_RE = /^\d{1,2}(-\d{1,2})?$/;

export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID_RE.test(value);

let keyCounter = 0;
export function newKey(prefix = "k") {
  keyCounter += 1;
  return `${prefix}${keyCounter}`;
}

const MUSCLE_LABELS: Record<string, string> = {
  chest: "Petto", upper_chest: "Petto alto", lower_chest: "Petto basso", back: "Schiena", lats: "Dorsali",
  traps: "Trapezi", rhomboids: "Romboidi", lower_back: "Lombari", shoulders: "Spalle", front_delt: "Deltoide anteriore",
  side_delt: "Deltoide laterale", rear_delt: "Deltoide posteriore", biceps: "Bicipiti", triceps: "Tricipiti",
  forearms: "Avambracci", quadriceps: "Quadricipiti", hamstrings: "Femorali", glutes: "Glutei", calves: "Polpacci",
  tibialis: "Tibiali", abs: "Addominali", obliques: "Obliqui", hip_flexors: "Flessori dell'anca",
  adductors: "Adduttori", abductors: "Abduttori",
};

const EQUIPMENT_LABELS: Record<string, string> = {
  barbell: "Bilanciere", dumbbell: "Manubri", kettlebell: "Kettlebell", machine: "Macchina", cable: "Cavi",
  bodyweight: "Corpo libero", band: "Elastico", trx: "TRX", med_ball: "Palla medica", box: "Box", rack: "Rack",
  bench: "Panca", pull_up_bar: "Sbarra", dip_station: "Parallele", smith_machine: "Multipower", leg_press: "Leg press",
  hack_squat: "Hack squat", chest_press: "Chest press", shoulder_press: "Shoulder press", lat_machine: "Lat machine",
  row_machine: "Row", curl_machine: "Curl machine", extension_machine: "Leg extension", curl_bench: "Panca curl",
  hyperextension_bench: "Panca lombare", calf_machine: "Calf machine", hip_thrust_machine: "Hip thrust",
  sissy_squat: "Sissy squat", multipower: "Multipower", crossover: "Crossover", pec_deck: "Pec deck", t_bar: "T-bar",
  ercolina: "Ercolina", pulley: "Pulley",
};

function labelList(value: string[] | string | null | undefined, labels: Record<string, string>) {
  const list = Array.isArray(value) ? value : value ? [value] : [];
  return list.map((item) => labels[item] ?? item.replace(/_/g, " "));
}

/** Gruppi muscolari leggibili. `muscle_group` nel database è un array di enum inglesi. */
export function formatMuscles(value: string[] | string | null | undefined, max = 3) {
  return labelList(value, MUSCLE_LABELS).slice(0, max).join(", ");
}

export function formatEquipment(value: string[] | string | null | undefined, max = 2) {
  return labelList(value, EQUIPMENT_LABELS).slice(0, max).join(", ");
}

export function emptyExercise(exercise: CatalogExercise): BuilderExercise {
  return {
    key: newKey("e"),
    exercise_id: exercise.id,
    name: exercise.name,
    muscle: formatMuscles(exercise.muscle_group),
    thumbnail_url: exercise.thumbnail_url ?? null,
    video_url: exercise.video_url ?? null,
    kind: "",
    sets: "3",
    reps: "10",
    rir: "",
    rest_seconds: "90",
    target_load: "",
    notes: "",
    superset_with_next: false,
  };
}

export function emptyProgram(): BuilderProgram {
  return {
    program_id: "",
    customer_id: "",
    pt_client_id: "",
    customer_name: "",
    title: "",
    goal: "",
    level: "",
    description: "",
    coach_name: "",
    starts_at: "",
    ends_at: "",
    days: [{ key: newKey("d"), title: "Giorno 1", exercises: [] }],
  };
}

// ---- Operazioni immutabili sui giorni e sugli esercizi --------------------

export function addDay(program: BuilderProgram): BuilderProgram {
  if (program.days.length >= LIMITS.maxDays) return program;
  return { ...program, days: [...program.days, { key: newKey("d"), title: `Giorno ${program.days.length + 1}`, exercises: [] }] };
}

export function removeDay(program: BuilderProgram, dayKey: string): BuilderProgram {
  return { ...program, days: program.days.filter((day) => day.key !== dayKey) };
}

export function renameDay(program: BuilderProgram, dayKey: string, title: string): BuilderProgram {
  return { ...program, days: program.days.map((day) => (day.key === dayKey ? { ...day, title } : day)) };
}

export function duplicateDay(program: BuilderProgram, dayKey: string): BuilderProgram {
  if (program.days.length >= LIMITS.maxDays) return program;
  const index = program.days.findIndex((day) => day.key === dayKey);
  if (index < 0) return program;
  const source = program.days[index];
  const copy: BuilderDay = {
    key: newKey("d"),
    title: `${source.title} (copia)`.slice(0, LIMITS.maxDayTitle),
    exercises: source.exercises.map((exercise) => ({ ...exercise, key: newKey("e") })),
  };
  const days = [...program.days];
  days.splice(index + 1, 0, copy);
  return { ...program, days };
}

function move<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function moveDay(program: BuilderProgram, dayKey: string, direction: -1 | 1): BuilderProgram {
  const from = program.days.findIndex((day) => day.key === dayKey);
  return { ...program, days: move(program.days, from, from + direction) };
}

export function addExercise(program: BuilderProgram, dayKey: string, exercise: CatalogExercise): BuilderProgram {
  return {
    ...program,
    days: program.days.map((day) =>
      day.key === dayKey && day.exercises.length < LIMITS.maxExercisesPerDay
        ? { ...day, exercises: [...day.exercises, emptyExercise(exercise)] }
        : day,
    ),
  };
}

export function removeExercise(program: BuilderProgram, dayKey: string, exerciseKey: string): BuilderProgram {
  return {
    ...program,
    days: program.days.map((day) => (day.key === dayKey ? { ...day, exercises: day.exercises.filter((e) => e.key !== exerciseKey) } : day)),
  };
}

export function moveExercise(program: BuilderProgram, dayKey: string, exerciseKey: string, direction: -1 | 1): BuilderProgram {
  return {
    ...program,
    days: program.days.map((day) => {
      if (day.key !== dayKey) return day;
      const from = day.exercises.findIndex((e) => e.key === exerciseKey);
      return { ...day, exercises: move(day.exercises, from, from + direction) };
    }),
  };
}

/** Sostituisce un esercizio con un altro del catalogo mantenendo serie, ripetizioni, RIR, recupero, carico e tipo. */
export function replaceExercise(program: BuilderProgram, dayKey: string, exerciseKey: string, exercise: CatalogExercise): BuilderProgram {
  return {
    ...program,
    days: program.days.map((day) =>
      day.key === dayKey
        ? {
            ...day,
            exercises: day.exercises.map((e) =>
              e.key === exerciseKey
                ? { ...e, exercise_id: exercise.id, name: exercise.name, muscle: formatMuscles(exercise.muscle_group), thumbnail_url: exercise.thumbnail_url ?? null, video_url: exercise.video_url ?? null, notes: e.superset_with_next ? e.notes : "" }
                : e,
            ),
          }
        : day,
    ),
  };
}

export function updateExercise(
  program: BuilderProgram,
  dayKey: string,
  exerciseKey: string,
  patch: Partial<Omit<BuilderExercise, "key" | "exercise_id" | "name">>,
): BuilderProgram {
  return {
    ...program,
    days: program.days.map((day) =>
      day.key === dayKey ? { ...day, exercises: day.exercises.map((e) => (e.key === exerciseKey ? { ...e, ...patch } : e)) } : day,
    ),
  };
}

// ---- Validazione -----------------------------------------------------------

export type ValidationIssue = { path: string; message: string };

export function validateProgram(program: BuilderProgram): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });

  if (program.customer_id && program.pt_client_id) add("customer", "La scheda puo' essere di un solo cliente.");
  else if (!isUuid(program.customer_id) && !isUuid(program.pt_client_id)) add("customer", "Scegli il cliente a cui assegnare la scheda.");
  const title = program.title.trim();
  if (!title) add("title", "Inserisci il titolo della scheda.");
  else if (title.length > LIMITS.maxTitle) add("title", `Il titolo può avere al massimo ${LIMITS.maxTitle} caratteri.`);
  if (program.goal.trim().length > LIMITS.maxGoal) add("goal", `L'obiettivo può avere al massimo ${LIMITS.maxGoal} caratteri.`);
  if (program.description.trim().length > LIMITS.maxDescription) add("description", "La descrizione è troppo lunga.");
  if (program.level && !LEVELS.some((level) => level.value === program.level)) add("level", "Livello non valido.");

  const starts = program.starts_at.trim();
  const ends = program.ends_at.trim();
  if (starts && !DATE_RE.test(starts)) add("starts_at", "Data di inizio non valida.");
  if (ends && !DATE_RE.test(ends)) add("ends_at", "Data di fine non valida.");
  if (DATE_RE.test(starts) && DATE_RE.test(ends) && ends < starts) add("ends_at", "La fine non può essere prima dell'inizio.");

  if (program.days.length === 0) add("days", "Aggiungi almeno un giorno di allenamento.");
  if (program.days.length > LIMITS.maxDays) add("days", `Puoi inserire al massimo ${LIMITS.maxDays} giorni.`);

  program.days.forEach((day, dayIndex) => {
    const label = day.title.trim() || `Giorno ${dayIndex + 1}`;
    if (day.title.trim().length > LIMITS.maxDayTitle) add(`day:${day.key}`, `${label}: il nome è troppo lungo.`);
    if (day.exercises.length === 0) add(`day:${day.key}`, `${label}: aggiungi almeno un esercizio.`);
    if (day.exercises.length > LIMITS.maxExercisesPerDay) add(`day:${day.key}`, `${label}: massimo ${LIMITS.maxExercisesPerDay} esercizi.`);

    day.exercises.forEach((exercise) => {
      const where = `${label} · ${exercise.name || "esercizio"}`;
      const path = `exercise:${exercise.key}`;
      if (!isUuid(exercise.exercise_id)) add(path, `${where}: esercizio non valido.`);
      if (!SETS_RE.test(exercise.sets.trim())) add(path, `${where}: le serie devono essere un numero (es. 3 oppure 3-4).`);
      const reps = exercise.reps.trim();
      if (!reps) add(path, `${where}: inserisci le ripetizioni.`);
      else if (reps.length > LIMITS.maxReps) add(path, `${where}: ripetizioni troppo lunghe.`);
      if (exercise.rir.trim().length > LIMITS.maxRir) add(path, `${where}: RIR troppo lungo.`);
      if (exercise.target_load.trim().length > LIMITS.maxLoad) add(path, `${where}: carico troppo lungo.`);
      if (exercise.notes.trim().length > LIMITS.maxNotes) add(path, `${where}: le note sono troppo lunghe.`);
      const rest = exercise.rest_seconds.trim();
      if (rest) {
        const seconds = Number(rest);
        if (!Number.isInteger(seconds) || seconds < 0 || seconds > LIMITS.maxRestSeconds) {
          add(path, `${where}: il recupero deve essere tra 0 e ${LIMITS.maxRestSeconds} secondi.`);
        }
      }
      if (exercise.kind && !EXERCISE_KINDS.some((kind) => kind.value === exercise.kind)) add(path, `${where}: tipo non valido.`);
    });
  });

  return issues;
}

// ---- Conversione da/verso il formato del database --------------------------

export type SavePayload = {
  program_id?: string;
  customer_id: string;
  pt_client_id: string;
  title: string;
  goal: string;
  level: string;
  description: string;
  coach_name: string;
  starts_at: string;
  ends_at: string;
  days: {
    title: string;
    exercises: {
      exercise_id: string;
      sets: string;
      reps: string;
      rir: string;
      rest_seconds: string;
      target_load: string;
      notes: string;
      exercise_kind: string;
      superset_with_next: boolean;
    }[];
  }[];
};

/** Payload per `save_training_program_atomic`. L'ultimo esercizio di un giorno non può avere il superset col successivo. */
export function toPayload(program: BuilderProgram): SavePayload {
  return {
    ...(program.program_id ? { program_id: program.program_id } : {}),
    customer_id: program.customer_id,
    pt_client_id: program.pt_client_id,
    title: program.title.trim(),
    goal: program.goal.trim(),
    level: program.level,
    description: program.description.trim(),
    coach_name: program.coach_name.trim(),
    starts_at: program.starts_at.trim(),
    ends_at: program.ends_at.trim(),
    days: program.days.map((day, dayIndex) => ({
      title: day.title.trim() || `Giorno ${dayIndex + 1}`,
      exercises: day.exercises.map((exercise, index, all) => ({
        exercise_id: exercise.exercise_id,
        sets: exercise.sets.trim(),
        reps: exercise.reps.trim(),
        rir: exercise.rir.trim(),
        rest_seconds: exercise.rest_seconds.trim(),
        target_load: exercise.target_load.trim(),
        notes: exercise.notes.trim(),
        exercise_kind: exercise.kind,
        superset_with_next: exercise.superset_with_next && index < all.length - 1,
      })),
    })),
  };
}

type ServerExercise = {
  exercise_id: string;
  sort_order: number | null;
  sets: string | null;
  reps: string | null;
  rir: string | null;
  rest_seconds: number | null;
  target_load: string | null;
  notes: string | null;
  exercise_kind: string | null;
  superset_with_next: boolean | null;
  exercises?: { name?: string | null; muscle_group?: string[] | string | null; thumbnail_url?: string | null; video_url?: string | null } | null;
};

export type ServerProgram = {
  id: string;
  customer_id: string | null;
  pt_client_id?: string | null;
  title: string;
  description: string | null;
  coach_name: string | null;
  goal: string | null;
  level: string | null;
  starts_at: string | null;
  ends_at: string | null;
  customers?: { first_name?: string | null; last_name?: string | null } | null;
  pt_clients?: { first_name?: string | null; last_name?: string | null } | null;
  training_program_days?: {
    day_name: string | null;
    sort_order: number | null;
    training_day_exercises?: ServerExercise[] | null;
  }[] | null;
};

/** Nome da mostrare: i segnaposto dell'anagrafica ("-", ".") non fanno parte del nome. */
const cleanNamePart = (value: string | null | undefined) => {
  const text = (value ?? "").trim();
  return /^[-–—._\s]*$/.test(text) ? "" : text;
};
export const personName = (person: { first_name?: string | null; last_name?: string | null } | null | undefined) =>
  `${cleanNamePart(person?.first_name)} ${cleanNamePart(person?.last_name)}`.trim();

const bySort = <T extends { sort_order: number | null }>(a: T, b: T) => (a.sort_order ?? 0) - (b.sort_order ?? 0);

export function fromServerProgram(row: ServerProgram): BuilderProgram {
  const person = row.customers ?? row.pt_clients;
  const customerName = personName(person);
  const level = LEVELS.find((item) => item.value === row.level)?.value ?? "";
  const days = [...(row.training_program_days ?? [])].sort(bySort).map((day, dayIndex) => ({
    key: newKey("d"),
    title: day.day_name?.trim() || `Giorno ${dayIndex + 1}`,
    exercises: [...(day.training_day_exercises ?? [])].sort(bySort).map((exercise) => ({
      key: newKey("e"),
      exercise_id: exercise.exercise_id,
      name: exercise.exercises?.name ?? "Esercizio",
      muscle: formatMuscles(exercise.exercises?.muscle_group),
      thumbnail_url: exercise.exercises?.thumbnail_url ?? null,
      video_url: exercise.exercises?.video_url ?? null,
      kind: (EXERCISE_KINDS.find((kind) => kind.value === exercise.exercise_kind)?.value ?? "") as ExerciseKind | "",
      sets: exercise.sets ?? "",
      reps: exercise.reps ?? "",
      rir: exercise.rir ?? "",
      rest_seconds: exercise.rest_seconds == null ? "" : String(exercise.rest_seconds),
      target_load: exercise.target_load ?? "",
      notes: exercise.notes ?? "",
      superset_with_next: Boolean(exercise.superset_with_next),
    })),
  }));

  return {
    program_id: row.id,
    customer_id: row.customer_id ?? "",
    pt_client_id: row.pt_client_id ?? "",
    customer_name: customerName,
    title: row.title,
    goal: row.goal ?? "",
    level,
    description: row.description ?? "",
    coach_name: row.coach_name ?? "",
    starts_at: row.starts_at ?? "",
    ends_at: row.ends_at ?? "",
    days: days.length ? days : [{ key: newKey("d"), title: "Giorno 1", exercises: [] }],
  };
}

/** Riepilogo per l'intestazione del builder: numero di giorni ed esercizi. */
export function summarize(program: BuilderProgram) {
  const exercises = program.days.reduce((total, day) => total + day.exercises.length, 0);
  return { days: program.days.length, exercises };
}

// ---- Ricerca nel catalogo esercizi ----------------------------------------

export const MUSCLE_FILTERS = [
  { value: "chest", label: "Petto", groups: ["chest", "upper_chest", "lower_chest"] },
  { value: "back", label: "Schiena", groups: ["back", "lats", "traps", "rhomboids", "lower_back"] },
  { value: "shoulders", label: "Spalle", groups: ["shoulders", "front_delt", "side_delt", "rear_delt"] },
  { value: "arms", label: "Braccia", groups: ["biceps", "triceps", "forearms"] },
  { value: "legs", label: "Gambe", groups: ["quadriceps", "hamstrings", "glutes", "calves", "tibialis", "adductors", "abductors", "hip_flexors"] },
  { value: "core", label: "Core", groups: ["abs", "obliques"] },
] as const;

const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Filtra il catalogo per gruppo muscolare (opzionale) e per testo libero su nome, muscoli e attrezzo. */
const NON_STANDARD_EQUIPMENT = new Set(["band", "trx", "med_ball", "bosu", "fitball", "battle_rope"]);

/** Esercizio di forza con attrezzi che la sala ha: il selettore mostra questi, il resto solo su richiesta. */
export function isStandardExercise(exercise: Pick<CatalogExercise, "category" | "equipment">): boolean {
  if (exercise.category && exercise.category !== "strength") return false;
  const equipment = Array.isArray(exercise.equipment) ? exercise.equipment : exercise.equipment ? [exercise.equipment] : [];
  return !(equipment.length > 0 && equipment.every((item) => NON_STANDARD_EQUIPMENT.has(item)));
}

export function filterCatalog(catalog: CatalogExercise[], query: string, muscleFilter: string): CatalogExercise[] {
  const filter = MUSCLE_FILTERS.find((item) => item.value === muscleFilter);
  const words = normalize(query).split(/\s+/).filter(Boolean);
  return catalog.filter((exercise) => {
    if (filter) {
      const groups = Array.isArray(exercise.muscle_group) ? exercise.muscle_group : exercise.muscle_group ? [exercise.muscle_group] : [];
      if (!groups.some((group) => (filter.groups as readonly string[]).includes(group))) return false;
    }
    if (!words.length) return true;
    const haystack = normalize(`${exercise.name} ${formatMuscles(exercise.muscle_group, 10)} ${formatEquipment(exercise.equipment, 10)}`);
    return words.every((word) => haystack.includes(word));
  });
}

/** Colonne lette per una scheda completa (builder, PDF e pagina del cliente). */
export const PROGRAM_SELECT =
  "id, customer_id, pt_client_id, title, description, coach_name, goal, level, starts_at, ends_at, customers(first_name,last_name), pt_clients(first_name,last_name), " +
  "training_program_days(day_name, sort_order, training_day_exercises(exercise_id, sort_order, sets, reps, rir, rest_seconds, target_load, notes, exercise_kind, superset_with_next, exercises(name, muscle_group, thumbnail_url, video_url)))";

// ---- Clienti PT (non iscritti in palestra) ---------------------------------

export type PtClientInput = { first_name: string; last_name: string; phone: string; email: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Controlla e pulisce i dati di un nuovo cliente PT. Servono solo il nome e, se presenti, telefono o email validi. */
export function checkPtClient(input: Partial<PtClientInput>): { ok: true; value: PtClientInput } | { ok: false; error: string } {
  const clean = (value: unknown, max: number) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "");
  const value: PtClientInput = {
    first_name: clean(input.first_name, 60),
    last_name: clean(input.last_name, 60),
    phone: clean(input.phone, 30),
    email: clean(input.email, 120).toLowerCase(),
  };
  if (!value.first_name) return { ok: false, error: "Scrivi almeno il nome del cliente." };
  if (value.phone && !/^[0-9+()\-.\s]{6,30}$/.test(value.phone)) return { ok: false, error: "Il telefono contiene caratteri non validi." };
  if (value.email && !EMAIL_RE.test(value.email)) return { ok: false, error: "L'email non sembra valida." };
  return { ok: true, value };
}
