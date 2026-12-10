// Bozza automatica di una scheda, secondo il metodo di Giuseppe (livello, obiettivo, sicurezza, monofrequenza).
// Modulo puro: niente React, niente rete. Dato un catalogo di esercizi restituisce sempre la stessa bozza
// per gli stessi dati, così l'istruttore può rigenerarla e confrontarla. Solo sintassi TypeScript "cancellabile".
//
// Principio del metodo:
//  1. i GIORNI li decide la disponibilità del cliente (suddivisione in monofrequenza);
//  2. il LIVELLO decide volume, intensità e complessità;
//  3. l'OBIETTIVO decide come ci si allena, dentro le fasce del livello;
//  4. la SICUREZZA adatta tutto e, se è rossa, blocca la programmazione.

import { newKey, type BuilderDay, type BuilderExercise, type CatalogExercise, type ExerciseKind, type Level } from "./programModel.ts";

// ---------------------------------------------------------------------------------------------
// Tipi e costanti pubbliche
// ---------------------------------------------------------------------------------------------

export type Goal = "ipertrofia" | "ricomposizione" | "dimagrimento" | "forza" | "tonificazione" | "salute";
export type MuscleGroup = "chest" | "back" | "shoulders" | "biceps" | "triceps" | "quads" | "hams" | "glutes" | "calves" | "core";

export const GOALS: { value: Goal; label: string; hint: string }[] = [
  { value: "ipertrofia", label: "Ipertrofia", hint: "Massa muscolare, volume alto" },
  { value: "ricomposizione", label: "Ricomposizione", hint: "Meno grasso, stessa massa" },
  { value: "dimagrimento", label: "Dimagrimento", hint: "Pesi sì, deficit con l'alimentazione" },
  { value: "forza", label: "Forza", hint: "Carichi alti sui fondamentali" },
  { value: "tonificazione", label: "Tonificazione", hint: "Ipertrofia moderata più cardio" },
  { value: "salute", label: "Salute e postura", hint: "Volume basso, qualità del gesto" },
];

export const GROUP_LABELS: Record<MuscleGroup, string> = {
  chest: "Petto", back: "Dorso", shoulders: "Spalle", biceps: "Bicipiti", triceps: "Tricipiti",
  quads: "Quadricipiti", hams: "Femorali", glutes: "Glutei", calves: "Polpacci", core: "Core",
};

export const FOCUS_GROUPS: MuscleGroup[] = ["chest", "back", "shoulders", "biceps", "triceps", "quads", "hams", "glutes", "calves", "core"];

/** Semaforo rosso: non si programma, serve il via libera medico. */
export const RED_FLAGS = [
  { id: "chest_pain", label: "Dolore al petto sotto sforzo" },
  { id: "fainting", label: "Svenimenti o capogiri" },
  { id: "heart", label: "Malattie cardiache note" },
  { id: "blood_pressure", label: "Pressione non controllata" },
  { id: "diabetes_hypo", label: "Diabete con ipoglicemie" },
  { id: "surgery", label: "Intervento chirurgico negli ultimi 3 mesi" },
  { id: "pregnancy_no_ok", label: "Gravidanza senza via libera del medico" },
  { id: "acute_pain", label: "Dolore acuto o formicolii lungo gli arti" },
] as const;

/** Semaforo giallo: si programma con limiti, scritti in forma generica nelle note. */
export const YELLOW_FLAGS = [
  { id: "over60", label: "Over 60" },
  { id: "overweight", label: "Sovrappeso importante" },
  { id: "hypertension", label: "Ipertensione controllata" },
  { id: "diabetes", label: "Diabete con via libera" },
  { id: "back_pain", label: "Mal di schiena cronico" },
  { id: "injury_return", label: "Rientro da infortunio" },
  { id: "pregnancy", label: "Gravidanza con via libera" },
  { id: "postpartum", label: "Post-parto con via libera" },
] as const;

export type RedFlagId = (typeof RED_FLAGS)[number]["id"];
export type YellowFlagId = (typeof YELLOW_FLAGS)[number]["id"];

export type DraftInput = {
  level: Level;
  goal: Goal;
  /** Giorni di allenamento a settimana (1-6). */
  days: number;
  /** Durata massima di una seduta in minuti, riscaldamento compreso. */
  sessionMinutes: number;
  /** Gruppi su cui spostare il volume (+40%, senza superare il tetto per seduta). */
  focus: MuscleGroup[];
  red: RedFlagId[];
  yellow: YellowFlagId[];
  /** Gruppi da non allenare direttamente (zona dolorante o infortunata). */
  avoid: MuscleGroup[];
  /** Esercizi da non usare (id del catalogo). */
  excludeIds?: string[];
};

export type DraftResult =
  | { ok: false; blocked: true; reason: string; red: RedFlagId[] }
  | { ok: false; blocked: false; reason: string }
  | {
      ok: true;
      days: BuilderDay[];
      /** Note generali nel formato "Etichetta: testo", una per riga. */
      notes: string;
      /** Livello realmente applicato (può essere ridotto per sicurezza). */
      level: Level;
      warnings: string[];
    };

export const SESSION_MINUTES = [45, 60, 75] as const;

export const maxDaysForLevel = (level: Level) => (level === "neofita" ? 4 : level === "intermedio" ? 5 : 6);

// ---------------------------------------------------------------------------------------------
// Riconoscimento dei gruppi e degli esercizi
// ---------------------------------------------------------------------------------------------

const GROUP_OF_MUSCLE: Record<string, MuscleGroup> = {
  chest: "chest", upper_chest: "chest", lower_chest: "chest",
  lats: "back", rhomboids: "back", traps: "back", back: "back",
  shoulders: "shoulders", front_delt: "shoulders", side_delt: "shoulders", rear_delt: "shoulders",
  biceps: "biceps", triceps: "triceps",
  quadriceps: "quads", hamstrings: "hams", glutes: "glutes", abductors: "glutes",
  calves: "calves", abs: "core", obliques: "core",
};

export const groupOfMuscle = (muscle: string | undefined | null): MuscleGroup | null => (muscle ? GROUP_OF_MUSCLE[muscle] ?? null : null);

const asList = (value: string[] | string | null | undefined): string[] => (Array.isArray(value) ? value : value ? [value] : []);

const strip = (text: string) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

type Candidate = {
  exercise: CatalogExercise;
  group: MuscleGroup;
  kind: ExerciseKind;
  text: string;
  equipment: string[];
  difficulty: string;
  family: string;
};

const isComplex = (value: CatalogExercise["complex"]) => value === true || value === "true";

/** "Panca inclinata con manubri" -> "panca inclinata": serve a non scegliere due varianti dello stesso movimento. */
function familyOf(text: string) {
  return text
    .replace(/^scrollate/, "shrug")
    .replace(/^pressa\b/, "leg press")
    .replace(/^(pec deck|croci|chest fly|butterfly)\b.*$/, "fly petto")
    .replace(/^calf\b.*$/, "calf")
    .replace(/^(pullover|pulldown a (braccia tese|braccio teso))\b.*$/, "pullover")
    .replace(/^(hack squat|squat al multipower|squat alla macchina guidata)\b/, "squat guidato")
    .replace(/\b(con|alla|al|ai|a|in|da|su|per|di|del|dei)\b.*$/, "")
    .replace(/\(.*?\)/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .join(" ");
}

/** Attrezzi che in sala non si danno per scontati: la bozza non li propone (l'istruttore può aggiungerli a mano). */
const UNAVAILABLE_EQUIPMENT = new Set(["band", "trx", "med_ball", "bosu", "fitball", "battle_rope"]);

/** La libreria etichetta a volte il muscolo in modo impreciso (es. un leg curl come quadricipiti): il nome vince. */
const GROUP_BY_NAME: [RegExp, MuscleGroup][] = [
  [/^leg curl|^stacco rumeno|^stacco a gambe tese|^stacco a una gamba|^stacco b-stance|^hip hinge|^good morning/, "hams"],
  [/^hip thrust|^kas hip thrust|^ponte (per )?glutei|^glute drive|^kickback (ai cavi|a gamba|al cavo|con bilanciere)(?! per tricipiti)/, "glutes"],
  [/^face pull|^alzate posteriori|^reverse fly|^tirat[ae] al mento|^alzate (laterali|frontali)/, "shoulders"],
];

/** Gruppo principale di un esercizio (il nome vince sull'etichetta del muscolo, a volte imprecisa). */
export function groupOfExercise(exercise: Pick<CatalogExercise, "name" | "muscle_group">): MuscleGroup | null {
  const text = strip(exercise.name);
  return GROUP_BY_NAME.find(([re]) => re.test(text))?.[1] ?? groupOfMuscle(asList(exercise.muscle_group)[0]);
}

/** Esercizi troppo particolari o rischiosi per una bozza automatica: l'istruttore può sempre aggiungerli a mano. */
const EXOTIC = /marcia|sissy|svend|chopper|jefferson|zercher|gorilla|renegade|thruster|tergicristallo|ab roller|ab wheel|landmine|\bkas\b|dietro la nuca|wood ?chop|cable (lift|low)|negative|a contatto|salita sul box|passo indietro|kettlebell swing|swing con|pendulum|reverse hack|contrazione|frog pump|fire hydrant|iperestensioni inverse|ponte \(|tenuta|calcio|wall sit|plank|isometric|isometri|\bhold\b|statico|statica|shrug|scrollate/;

function toCandidate(exercise: CatalogExercise): Candidate | null {
  if (exercise.category && exercise.category !== "strength") return null;
  if (exercise.mechanics !== "compound" && exercise.mechanics !== "isolation") return null;
  const equipment = asList(exercise.equipment);
  // Senza attrezzo indicato (palla, BOSU...) o con soli attrezzi non standard: fuori.
  if (equipment.length === 0 || equipment.every((item) => UNAVAILABLE_EQUIPMENT.has(item))) return null;
  const text = strip(exercise.name);
  if (EXOTIC.test(text)) return null;
  const group = groupOfExercise(exercise);
  if (!group) return null;
  return {
    exercise,
    group,
    // I piegamenti sono una spinta come le panche, anche se la libreria li segna come isolamento.
    kind: exercise.mechanics === "compound" || /^(push-up|piegament|flession)/.test(text) ? "fondamentale" : "complementare",
    text,
    equipment,
    difficulty: exercise.difficulty ?? "intermediate",
    family: familyOf(text),
  };
}

// ---------------------------------------------------------------------------------------------
// Suddivisione in giorni (monofrequenza: ogni gruppo si allena direttamente un solo giorno)
// ---------------------------------------------------------------------------------------------

type Role = "main" | "secondary" | "small" | "dedicated" | "total";
type Slot = { group: MuscleGroup; role: Role };
type SessionPlan = { title: string; slots: Slot[] };

const S = (group: MuscleGroup, role: Role): Slot => ({ group, role });

function splitFor(days: number, focus: MuscleGroup[]): SessionPlan[] {
  switch (days) {
    case 1:
      return [{ title: "Total body", slots: [S("quads", "total"), S("hams", "total"), S("chest", "total"), S("back", "total"), S("shoulders", "total"), S("core", "small")] }];
    case 2:
      return [
        { title: "Parte alta", slots: [S("chest", "main"), S("back", "main"), S("shoulders", "secondary"), S("biceps", "small"), S("triceps", "small")] },
        { title: "Parte bassa e core", slots: [S("quads", "main"), S("hams", "secondary"), S("glutes", "secondary"), S("calves", "small"), S("core", "small")] },
      ];
    case 3:
      return [
        { title: "Petto, spalle, tricipiti", slots: [S("chest", "main"), S("shoulders", "secondary"), S("triceps", "small")] },
        { title: "Gambe e glutei", slots: [S("quads", "main"), S("hams", "secondary"), S("glutes", "secondary"), S("calves", "small")] },
        { title: "Dorso e bicipiti", slots: [S("back", "main"), S("biceps", "small"), S("core", "small")] },
      ];
    case 4:
      if (focus.includes("glutes")) {
        return [
          { title: "Quadricipiti", slots: [S("quads", "main"), S("calves", "small")] },
          { title: "Petto, spalle, tricipiti", slots: [S("chest", "main"), S("shoulders", "secondary"), S("triceps", "small")] },
          { title: "Glutei e femorali", slots: [S("glutes", "main"), S("hams", "main")] },
          { title: "Dorso e bicipiti", slots: [S("back", "main"), S("biceps", "small"), S("core", "small")] },
        ];
      }
      return [
        { title: "Petto e tricipiti", slots: [S("chest", "main"), S("triceps", "small")] },
        { title: "Quadricipiti e polpacci", slots: [S("quads", "main"), S("calves", "small"), S("core", "small")] },
        { title: "Dorso e bicipiti", slots: [S("back", "main"), S("biceps", "small")] },
        { title: "Spalle, glutei e femorali", slots: [S("shoulders", "main"), S("glutes", "secondary"), S("hams", "secondary")] },
      ];
    case 5:
      return [
        { title: "Petto", slots: [S("chest", "main"), S("core", "small")] },
        { title: "Dorso", slots: [S("back", "main")] },
        { title: "Gambe", slots: [S("quads", "main"), S("hams", "secondary"), S("glutes", "secondary"), S("calves", "small")] },
        { title: "Spalle", slots: [S("shoulders", "main"), S("core", "small")] },
        { title: "Braccia", slots: [S("biceps", "dedicated"), S("triceps", "dedicated")] },
      ];
    default:
      return [
        { title: "Petto", slots: [S("chest", "main")] },
        { title: "Dorso", slots: [S("back", "main")] },
        { title: "Quadricipiti e polpacci", slots: [S("quads", "main"), S("calves", "small")] },
        { title: "Spalle", slots: [S("shoulders", "main")] },
        { title: "Braccia e core", slots: [S("biceps", "dedicated"), S("triceps", "dedicated"), S("core", "small")] },
        { title: "Glutei e femorali", slots: [S("glutes", "main"), S("hams", "main")] },
      ];
  }
}

// ---------------------------------------------------------------------------------------------
// Volume, intensità e recuperi
// ---------------------------------------------------------------------------------------------

/** Serie dirette per seduta, per gruppo, dentro la fascia del livello (monofrequenza). */
const LARGE_BAND: Record<Level, [number, number]> = { neofita: [6, 8], intermedio: [9, 12], esperto: [12, 16], professionista: [12, 16] };
const SMALL_BAND: Record<Level, [number, number]> = { neofita: [3, 4], intermedio: [4, 6], esperto: [6, 8], professionista: [6, 8] };
/** Tetto per i muscoli secondari della seduta. */
const SECONDARY_CAP: Record<Level, number> = { neofita: 4, intermedio: 6, esperto: 8, professionista: 8 };
const MAIN_CAP: Record<Level, number> = { neofita: 8, intermedio: 12, esperto: 16, professionista: 16 };
const MAX_EXERCISES: Record<Level, number> = { neofita: 7, intermedio: 7, esperto: 8, professionista: 8 };
const MIN_EXERCISES = 4;

/** Posizione dentro la fascia: 1 = estremo alto, 0 = estremo basso. */
const GOAL_FACTOR: Record<Goal, number> = { ipertrofia: 1, ricomposizione: 0.6, dimagrimento: 0.4, forza: 0.5, tonificazione: 0.6, salute: 0.2 };

type Prescription = { reps: string; rir: string; rest: number; sets: number };

function prescription(level: Level, goal: Goal, kind: ExerciseKind): Prescription {
  const fond = kind === "fondamentale";
  // Base del livello.
  let p: Prescription =
    level === "neofita" ? (fond ? { sets: 3, reps: "10-12", rir: "3", rest: 90 } : { sets: 2, reps: "12-15", rir: "3", rest: 60 })
    : level === "intermedio" ? (fond ? { sets: 3, reps: "8-10", rir: "2", rest: 120 } : { sets: 3, reps: "10-15", rir: "1-2", rest: 75 })
    : (fond ? { sets: 4, reps: "6-10", rir: "2", rest: 150 } : { sets: 3, reps: "10-15", rir: "1", rest: 75 });

  // L'obiettivo decide come ci si allena, dentro le fasce del livello.
  switch (goal) {
    case "ipertrofia":
      if (level !== "neofita") p = { ...p, reps: fond ? (level === "intermedio" ? "8-10" : "6-10") : "10-15" };
      break;
    case "ricomposizione":
      p = { ...p, reps: fond ? "6-10" : "10-15" };
      break;
    case "dimagrimento":
      p = { ...p, reps: fond ? "8-12" : "12-15", rest: fond ? p.rest : 60 };
      break;
    case "forza":
      // Per il neofita la forza diventa progressione lineare con 6-8 ripetizioni e RIR 3.
      p = level === "neofita" ? { ...p, reps: fond ? "6-8" : p.reps, rir: "3" }
        : fond ? { sets: 4, reps: "3-6", rir: "2", rest: level === "intermedio" ? 180 : 210 }
        : { sets: 2, reps: "8-12", rir: "2", rest: 75 };
      break;
    case "tonificazione":
      p = { ...p, reps: fond ? "8-12" : "12-15", rest: Math.min(p.rest, 90) };
      break;
    case "salute":
      p = { ...p, reps: fond ? "10-15" : "12-15", rir: "3", rest: Math.min(p.rest, 90) };
      break;
  }
  return p;
}

/** Minuti per serie (lavoro ~45 s + recupero). */
export const minutesPerSet = (restSeconds: number) => (45 + restSeconds) / 60;
export const WARMUP_MINUTES = 7;

// ---------------------------------------------------------------------------------------------
// Sicurezza
// ---------------------------------------------------------------------------------------------

type Adjustments = {
  level: Level;
  minRir: number;
  minReps: number;
  extraRest: number;
  excludeText: RegExp[];
  preferMachines: boolean;
  dropCore: boolean;
  warmupMinutes: number;
  noteLines: string[];
  warnings: string[];
};

function adjustmentsFor(input: DraftInput): Adjustments {
  const yellow = new Set<YellowFlagId>(input.yellow);
  const a: Adjustments = {
    level: input.level, minRir: 0, minReps: 0, extraRest: 0, excludeText: [], preferMachines: false,
    dropCore: false, warmupMinutes: 7, noteLines: [], warnings: [],
  };
  if (yellow.has("over60")) {
    if (a.level === "esperto" || a.level === "professionista") {
      a.level = "intermedio";
      a.warnings.push("Over 60: livello ridotto a intermedio per il primo ciclo.");
    }
    a.minRir = Math.max(a.minRir, 2);
    a.extraRest += 30;
    a.warmupMinutes = 10;
    a.preferMachines = true;
    a.noteLines.push("Priorità a forza delle gambe, equilibrio e movimenti della vita quotidiana; recuperi più lunghi.");
  }
  if (yellow.has("overweight")) {
    a.preferMachines = true;
    a.noteLines.push("Niente salti né corsa all'inizio; cardio a basso impatto; prima si aumenta la durata, poi l'intensità.");
  }
  if (yellow.has("hypertension")) {
    a.minRir = Math.max(a.minRir, 2);
    a.minReps = Math.max(a.minReps, 10);
    a.excludeText.push(/pike|handstand|a testa in giu|declinat/);
    a.noteLines.push("Niente cedimento né apnea: espirare nello sforzo. Niente carichi massimali.");
  }
  if (yellow.has("diabetes")) {
    a.noteLines.push("Tenere zuccheri a portata di mano; cardio moderato; controllare la glicemia prima e dopo.");
  }
  if (yellow.has("back_pain")) {
    a.preferMachines = true;
    a.excludeText.push(/stacco|good morning|iperestension|estensioni lombari|rematore con bilanciere|rematore al t-bar|t-bar|pendlay|yates|meadows|military press con bilanciere|squat con bilanciere|front squat|zercher|jefferson|affondi con bilanciere|lento dietro/);
    a.noteLines.push("Prima controllo del core e hip hinge leggero; niente flessioni della colonna sotto carico né carichi pesanti sulle spalle nel primo ciclo; stop se il dolore aumenta.");
  }
  if (yellow.has("injury_return")) {
    a.noteLines.push("Carichi ridotti del 30-50% rispetto al normale; seguire le indicazioni del fisioterapista.");
  }
  if (yellow.has("pregnancy")) {
    a.minRir = Math.max(a.minRir, 3);
    a.excludeText.push(/panca (piana|declinata)|sdraiat|supin|hip thrust|ponte|salita|step|bulgaro|affond|slam|salto/);
    a.noteLines.push("Niente posizione supina dopo il primo trimestre, niente impatti né rischi di caduta, niente apnea; deve riuscire a parlare durante lo sforzo.");
  }
  if (yellow.has("postpartum")) {
    a.dropCore = true;
    a.excludeText.push(/salto|slam|impatt/);
    a.noteLines.push("Prima pavimento pelvico e core profondo; niente addominali classici né impatti senza ok specialistico.");
  }
  return a;
}

// ---------------------------------------------------------------------------------------------
// Scelta degli esercizi
// ---------------------------------------------------------------------------------------------

const EQUIPMENT_SCORE: Record<string, number> = {
  machine: 3, cable: 2.5, smith_machine: 2, multipower: 2, barbell: 2.5, dumbbell: 2, pull_up_bar: 1.5, dip_station: 1.5,
  chest_press: 3, shoulder_press: 3, lat_machine: 3, row_machine: 3, leg_press: 3, hack_squat: 3, hip_thrust_machine: 3, extension_machine: 3,
  curl_machine: 3, calf_machine: 3, pec_deck: 3, crossover: 2.5, pulley: 2.5, t_bar: 1.5, bench: 1, rack: 1,
  bodyweight: 0, kettlebell: -1, band: -2, trx: -2, med_ball: -3, box: -1,
};

const DIFFICULTY_RANK: Record<string, number> = { beginner: 0, intermediate: 1, advanced: 2, elite: 3 };

/** Esercizi riconosciuti come "classici" di un gruppo: a parità di condizioni vengono per primi. */
const CANONICAL = /^(squat con bilanciere|front squat|goblet squat|hack squat|leg press|pressa|squat al multipower|panca piana con bilanciere|panca inclinata con manubri|panca piana con manubri|chest press|lat machine|trazioni alla sbarra|rematore con bilanciere|rematore con manubri|rematore a un braccio|rematore alla macchina|pulley basso|shoulder press|military press|lento avanti con manubri|alzate laterali con manubri|stacco rumeno con bilanciere|stacco rumeno con manubri|hip thrust con bilanciere|hip thrust|leg extension|leg curl|calf|curl con bilanciere|curl con manubri|hammer curl|pushdown|french press|crunch|plank)/;

/** Cosa non può mancare in un gruppo: si scelgono prima gli esercizi che coprono questi movimenti. */
const NEEDS: Record<MuscleGroup, { fondamentale: RegExp[]; complementare: RegExp[] }> = {
  chest: { fondamentale: [/^(panca piana|chest press|push-up|piegament)/, /^(panca inclinata|chest press inclinata)/], complementare: [/croci|pec deck/] },
  back: { fondamentale: [/lat machine|trazioni|pulldown/, /^(rematore|pulley|t-bar)/], complementare: [/pullover|pulldown a brac/] },
  shoulders: { fondamentale: [/press|lento|military|arnold/], complementare: [/laterali/, /posteriori|reverse fly|face pull/] },
  biceps: { fondamentale: [], complementare: [/^curl con (bilanciere|barra)|^curl (con manubri|ai cavi)/, /hammer|martello|scott|concentra/] },
  triceps: { fondamentale: [], complementare: [/pushdown/, /french|sopra la testa|tate press/] },
  quads: { fondamentale: [/^(squat|hack|front)/, /^(leg press|pressa|affond|split|squat bulgaro)/], complementare: [/leg extension/] },
  hams: { fondamentale: [/^stacco (rumeno|a gambe tese|a una gamba)|^hip hinge/], complementare: [/leg curl/] },
  glutes: { fondamentale: [/^hip thrust|^glute drive|^ponte glutei.*bilanciere/], complementare: [/abduz|abductor|kickback|calcio|donkey/] },
  calves: { fondamentale: [], complementare: [/calf|polpacc/] },
  core: { fondamentale: [], complementare: [/crunch|sollevamento gambe|plank/, /russian|pallof|chop|obliqu/] },
};

function scoreCandidate(c: Candidate, level: Level, preferMachines: boolean, goal: Goal): number {
  let score = 0;
  const equipmentScores = c.equipment.map((item) => EQUIPMENT_SCORE[item] ?? 0);
  score += equipmentScores.length ? Math.max(...equipmentScores) : 0;
  if (level === "neofita" || preferMachines) {
    if (c.equipment.some((item) => item === "machine" || item.endsWith("_machine") || item === "cable" || item === "leg_press" || item === "hack_squat")) score += 2.5;
    if (c.equipment.includes("barbell")) score -= 1.5;
  }
  if (level === "esperto" || level === "professionista") {
    if (c.equipment.includes("barbell") || c.equipment.includes("dumbbell")) score += 1.5;
  }
  if (CANONICAL.test(c.text)) score += 2;
  // I nomi corti sono quasi sempre il movimento "pulito", senza varianti.
  score -= Math.min(c.text.length, 60) / 30;
  // Difficoltà: ammessi solo gli esercizi alla portata del livello (filtro altrove); qui si preferiscono quelli più semplici.
  score -= (DIFFICULTY_RANK[c.difficulty] ?? 1) * (level === "neofita" ? 4 : 0.4);
  if (goal === "forza" && c.kind === "fondamentale" && c.equipment.includes("barbell") && level !== "neofita") score += 3;
  return score;
}

function maxDifficulty(level: Level) {
  return level === "neofita" ? 1 : level === "intermedio" ? 1 : 3; // neofita/intermedio: fino a "intermediate"; esperto: tutto
}

function compare(a: { score: number; c: Candidate }, b: { score: number; c: Candidate }) {
  if (b.score !== a.score) return b.score - a.score;
  if (a.c.text !== b.c.text) return a.c.text < b.c.text ? -1 : 1;
  return a.c.exercise.id < b.c.exercise.id ? -1 : a.c.exercise.id > b.c.exercise.id ? 1 : 0;
}

type Picked = { candidate: Candidate; sets: number };

function pickExercises(pool: Candidate[], count: number, needs: RegExp[], level: Level, preferMachines: boolean, goal: Goal, taken: Set<string>): Candidate[] {
  const chosen: Candidate[] = [];
  const usedFamilies = new Set<string>();
  const usedEquipment = new Set<string>();
  const available = () => pool.filter((c) => !taken.has(c.exercise.id) && !chosen.includes(c));

  const best = (list: Candidate[]) => {
    const ranked = list
      .map((c) => {
        let score = scoreCandidate(c, level, preferMachines, goal);
        if (usedFamilies.has(c.family)) score -= 100;
        if (c.equipment.some((item) => usedEquipment.has(item))) score -= 1;
        return { score, c };
      })
      .sort(compare);
    // Una variante dello stesso movimento già scelto non si propone: meglio meno esercizi e più serie.
    return ranked[0] && ranked[0].score > -50 ? ranked[0].c : undefined;
  };

  const take = (candidate: Candidate | undefined) => {
    if (!candidate) return false;
    chosen.push(candidate);
    usedFamilies.add(candidate.family);
    candidate.equipment.forEach((item) => usedEquipment.add(item));
    return true;
  };

  for (const need of needs) {
    if (chosen.length >= count) break;
    take(best(available().filter((c) => need.test(c.text))));
  }
  while (chosen.length < count) {
    if (!take(best(available()))) break;
  }
  return chosen;
}

// ---------------------------------------------------------------------------------------------
// Generazione
// ---------------------------------------------------------------------------------------------

function interpolate([low, high]: [number, number], factor: number) {
  return Math.round(low + (high - low) * factor);
}

function targetSets(group: MuscleGroup, role: Role, level: Level, goal: Goal, focused: boolean, hasFocusChoice: boolean): number {
  const factor = GOAL_FACTOR[goal];
  const smallGroup = group === "biceps" || group === "triceps" || group === "calves" || group === "core";
  const band = smallGroup ? SMALL_BAND[level] : LARGE_BAND[level];
  let sets = interpolate(band, factor);
  // Esperto con focus: 12-20 sui gruppi di focus, 6-8 sugli altri.
  if (level === "esperto" && hasFocusChoice && !smallGroup) sets = focused ? band[1] : Math.min(8, band[0]);
  if (role === "secondary") sets = Math.max(3, Math.round(sets * 0.6));
  if (role === "dedicated") sets = Math.round(sets * (level === "neofita" ? 1 : 1.2));
  if (role === "total") sets = level === "neofita" ? 3 : 3;
  if (focused && role !== "total") sets = Math.round(sets * 1.4);
  const cap = role === "secondary" ? SECONDARY_CAP[level] : role === "total" ? 4 : MAIN_CAP[level];
  const smallCap = role === "dedicated" ? MAIN_CAP[level] : Math.max(SECONDARY_CAP[level], band[1]);
  return Math.max(2, Math.min(smallGroup ? smallCap : cap, sets));
}

type Line = { candidate: Candidate; sets: number; rx: Prescription; kind: ExerciseKind };

export function generateDraft(catalog: CatalogExercise[], input: DraftInput): DraftResult {
  if (input.red.length > 0) {
    return {
      ok: false, blocked: true, red: input.red,
      reason: "Semaforo rosso: non si programma. Serve il via libera del medico prima di iniziare.",
    };
  }
  const days = Math.round(input.days);
  if (!Number.isFinite(days) || days < 1 || days > 6) return { ok: false, blocked: false, reason: "I giorni di allenamento devono essere da 1 a 6." };
  if (input.level === "professionista") {
    return { ok: false, blocked: false, reason: "Per un professionista la scheda va costruita a mano, sui suoi dati e sulla sua fase di preparazione." };
  }

  const adj = adjustmentsFor(input);
  const level = adj.level;
  const warnings = [...adj.warnings];
  if (days > maxDaysForLevel(level)) warnings.push(`${days} giorni sono tanti per il livello ${level}: valuta di scendere a ${maxDaysForLevel(level)}.`);
  if (input.goal === "forza" && level === "neofita") warnings.push("Forza per un neofita: la scheda usa una progressione lineare con 6-8 ripetizioni e RIR 3.");

  const excluded = new Set(input.excludeIds ?? []);
  const avoid = new Set(input.avoid);
  const focus = new Set(input.focus);
  const complexAllowed = false;

  const seenNames = new Set<string>();
  const candidates = [...catalog]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map(toCandidate)
    .filter((c): c is Candidate => c !== null)
    // La libreria ha più righe con lo stesso nome: se ne tiene una sola.
    .filter((c) => (seenNames.has(c.text) ? false : (seenNames.add(c.text), true)))
    .filter((c) => !excluded.has(c.exercise.id))
    .filter((c) => complexAllowed || !isComplex(c.exercise.complex))
    .filter((c) => (DIFFICULTY_RANK[c.difficulty] ?? 1) <= maxDifficulty(level))
    .filter((c) => !adj.excludeText.some((re) => re.test(c.text)))
    .filter((c) => !avoid.has(c.group))
    // Il core "dritto" è fuori anche per chi ha una limitazione sulla zona addominale.
    .filter((c) => !(adj.dropCore && c.group === "core"));

  const plans = splitFor(days, input.focus);
  const sessions: BuilderDay[] = [];
  const taken = new Set<string>();

  plans.forEach((plan, planIndex) => {
    const lines: Line[] = [];
    for (const slot of plan.slots) {
      if (avoid.has(slot.group) || (adj.dropCore && slot.group === "core")) continue;
      const pool = candidates.filter((c) => c.group === slot.group);
      if (pool.length === 0) {
        warnings.push(`Nel catalogo non ci sono esercizi adatti per ${GROUP_LABELS[slot.group].toLowerCase()}.`);
        continue;
      }
      // Il core non si carica come un grande gruppo: al massimo 4 serie a seduta.
      const total = Math.min(slot.group === "core" ? 4 : 99, targetSets(slot.group, slot.role, level, input.goal, focus.has(slot.group), focus.size > 0));
      const small = slot.group === "biceps" || slot.group === "triceps" || slot.group === "calves" || slot.group === "core";
      // Il neofita impara il gesto: se ci sono abbastanza esercizi facili si usano solo quelli.
      const easyFirst = (list: Candidate[]) => {
        if (level !== "neofita") return list;
        const easy = list.filter((c) => c.difficulty === "beginner");
        return easy.length >= 2 ? easy : list;
      };
      const fondPool = easyFirst(pool.filter((c) => c.kind === "fondamentale"));
      const compPool = easyFirst(pool.filter((c) => c.kind === "complementare"));

      const rxF = prescription(level, input.goal, "fondamentale");
      const rxC = prescription(level, input.goal, "complementare");

      // Quanti fondamentali e complementari servono per le serie richieste.
      let nF = 0;
      if (!small && fondPool.length > 0) {
        if (slot.role === "total") nF = 1;
        else nF = Math.min(slot.role === "secondary" ? 1 : 2, Math.max(1, Math.ceil((total * 0.6) / rxF.sets)));
      }
      let remaining = total - nF * rxF.sets;
      if (nF > 0 && remaining < 0) remaining = 0;
      let nC = small ? Math.min(slot.group === "core" ? 2 : 3, Math.max(1, Math.round(total / rxC.sets))) : Math.round(Math.max(0, remaining) / rxC.sets);
      if (slot.role === "total") nC = 0;
      // Un grande gruppo non resta mai solo con i fondamentali: serve almeno un complementare (due per le spalle).
      if (!small && slot.role !== "total" && compPool.length > 0 && nC < (slot.group === "shoulders" ? 2 : 1)) {
        nC = Math.min(slot.group === "shoulders" ? 2 : 1, compPool.length);
        nF = Math.min(nF, Math.max(1, Math.floor((total - nC * 2) / rxF.sets)));
      }
      if (slot.group === "calves") nC = Math.min(nC, 2);
      if (nF === 0 && nC === 0) nC = 1;
      if (small && compPool.length === 0 && fondPool.length > 0) nF = Math.min(1, fondPool.length);

      const needs = NEEDS[slot.group];
      const chosenF = pickExercises(fondPool, nF, needs.fondamentale, level, adj.preferMachines, input.goal, taken);
      const chosenC = pickExercises(compPool, nC, needs.complementare, level, adj.preferMachines, input.goal, taken);
      [...chosenF, ...chosenC].forEach((c) => taken.add(c.exercise.id));

      // Distribuisce le serie del gruppo sugli esercizi scelti, senza superare il totale richiesto.
      const picked: Picked[] = [...chosenF, ...chosenC].map((candidate) => ({
        candidate,
        sets: candidate.kind === "fondamentale" ? rxF.sets : rxC.sets,
      }));
      let sum = picked.reduce((acc, item) => acc + item.sets, 0);
      // Se si supera il totale, si toglie dai complementari (mai sotto 2), poi dai fondamentali (mai sotto 2).
      for (const kind of ["complementare", "fondamentale"] as ExerciseKind[]) {
        for (const item of [...picked].reverse()) {
          if (sum <= total) break;
          if (item.candidate.kind === kind && item.sets > 2) { item.sets -= 1; sum -= 1; }
        }
      }
      // Se si è sotto il totale, si aggiunge ai fondamentali (fino a 5 serie).
      for (const item of picked) {
        if (sum >= total) break;
        if (item.candidate.kind === "fondamentale" && item.sets < 4) { item.sets += 1; sum += 1; }
      }
      for (const item of picked) {
        if (sum >= total) break;
        if (item.sets < 4) { item.sets += 1; sum += 1; }
      }
      for (const item of picked) {
        const rx = prescription(level, input.goal, item.candidate.kind);
        lines.push({ candidate: item.candidate, sets: item.sets, rx, kind: item.candidate.kind });
      }
    }

    // Prima i fondamentali (nell'ordine dei gruppi), poi i complementari; il core in fondo.
    const order = (line: Line) => (line.candidate.group === "core" ? 2 : line.kind === "fondamentale" ? 0 : 1);
    const ordered = lines
      .map((line, index) => ({ line, index }))
      .sort((a, b) => order(a.line) - order(b.line) || a.index - b.index)
      .map((item) => item.line);

    // Limiti della seduta: numero di esercizi e durata.
    const limit = Math.min(MAX_EXERCISES[level], 8);
    while (ordered.length > limit) removeLeastImportant(ordered);
    const minutes = () => adj.warmupMinutes + ordered.reduce((acc, l) => acc + l.sets * minutesPerSet(l.rx.rest + adj.extraRest), 0);
    let guard = 0;
    while (minutes() > input.sessionMinutes && guard++ < 60) {
      if (trimOneSet(ordered)) continue;
      if (ordered.length > MIN_EXERCISES) removeLeastImportant(ordered);
      else break;
    }
    if (minutes() > input.sessionMinutes + 1) {
      warnings.push(`${plan.title}: servono circa ${Math.round(minutes())} minuti, oltre i ${input.sessionMinutes} richiesti.`);
    }

    sessions.push({
      key: newKey("d"),
      title: `Giorno ${planIndex + 1} - ${plan.title}`.slice(0, 60),
      exercises: ordered.map((line, index) => toExercise(line, ordered[index + 1], input, adj)),
    });
  });

  return {
    ok: true,
    days: sessions,
    notes: buildNotes(input, level, adj),
    level,
    warnings: [...new Set(warnings)],
  };
}

/** Toglie una serie dal complementare più "in fondo" che ne ha più di 2 (poi dai fondamentali oltre le 3). */
function trimOneSet(lines: Line[]): boolean {
  for (const line of [...lines].reverse()) {
    if (line.kind === "complementare" && line.sets > 2) { line.sets -= 1; return true; }
  }
  for (const line of [...lines].reverse()) {
    if (line.kind === "fondamentale" && line.sets > 3) { line.sets -= 1; return true; }
  }
  // Ultima risorsa (sedute molto corte): anche i fondamentali scendono a 2 serie.
  for (const line of [...lines].reverse()) {
    if (line.sets > 2) { line.sets -= 1; return true; }
  }
  return false;
}

/** Toglie l'esercizio meno importante: l'ultimo complementare, tenendo almeno un esercizio per gruppo se possibile. */
function removeLeastImportant(lines: Line[]) {
  const countByGroup = new Map<MuscleGroup, number>();
  lines.forEach((l) => countByGroup.set(l.candidate.group, (countByGroup.get(l.candidate.group) ?? 0) + 1));
  // Si toglie dal gruppo che ne ha di più (a parità, l'ultimo): così il femorale o il polpaccio con un solo
  // complementare non perdono l'esercizio mentre le spalle ne hanno quattro.
  let victim = -1;
  let victimCount = 1;
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i];
    const count = countByGroup.get(line.candidate.group) ?? 0;
    if (line.kind === "complementare" && count > victimCount) { victim = i; victimCount = count; }
  }
  if (victim >= 0) { lines.splice(victim, 1); return; }
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (lines[i].kind === "complementare") { lines.splice(i, 1); return; }
  }
  lines.pop();
}

function toExercise(line: Line, next: Line | undefined, input: DraftInput, adj: Adjustments): BuilderExercise {
  const { rx } = line;
  let reps = rx.reps;
  if (adj.minReps > 0) {
    const [low, high] = reps.split("-").map(Number);
    if (low < adj.minReps) reps = `${adj.minReps}-${Math.max(adj.minReps + 5, high || adj.minReps)}`;
  }
  let rir = rx.rir;
  if (adj.minRir > 0) {
    const low = Number(rir.split("-")[0]);
    if (low < adj.minRir) rir = String(adj.minRir);
  }
  // Superserie solo nel dimagrimento e solo tra muscoli opposti (bicipiti con tricipiti), mai tra fondamentali.
  const opposite =
    input.goal === "dimagrimento" && next &&
    line.kind === "complementare" && next.kind === "complementare" &&
    ((line.candidate.group === "biceps" && next.candidate.group === "triceps") || (line.candidate.group === "triceps" && next.candidate.group === "biceps"));
  const muscles = asList(line.candidate.exercise.muscle_group);
  return {
    key: newKey("e"),
    exercise_id: line.candidate.exercise.id,
    name: line.candidate.exercise.name,
    muscle: GROUP_LABELS[line.candidate.group] ?? muscles[0] ?? "",
    kind: line.kind,
    sets: String(line.sets),
    reps,
    rir,
    rest_seconds: String(opposite ? 0 : rx.rest + adj.extraRest),
    target_load: "",
    notes: opposite ? "Subito dopo passa all'esercizio successivo, senza recupero" : "",
    superset_with_next: Boolean(opposite),
  };
}

// ---------------------------------------------------------------------------------------------
// Note generali ("Etichetta: testo", una per riga)
// ---------------------------------------------------------------------------------------------

function buildNotes(input: DraftInput, level: Level, adj: Adjustments): string {
  const lines: string[] = [];
  lines.push(`Riscaldamento: ${adj.warmupMinutes} minuti di attivazione (cyclette o tapis roulant leggero più mobilità) e 1-2 serie di avvicinamento sul primo fondamentale.`);

  const progression: Record<Goal, string> = {
    ipertrofia: "quando chiudi tutte le serie al massimo delle ripetizioni con il RIR indicato, aumenta il carico del 2-5%.",
    ricomposizione: "mantieni i carichi mentre il peso scende; aumenta solo quando le ripetizioni arrivano comode al massimo.",
    dimagrimento: "mantieni i carichi e aumenta la densità (recuperi più corti) prima di cercare più peso.",
    forza: "aumenta il carico sui fondamentali appena chiudi tutte le serie con tecnica pulita.",
    tonificazione: "aggiungi ripetizioni, poi carico, sempre con tecnica pulita.",
    salute: "cura la qualità del gesto; aumenta ripetizioni solo quando il movimento è controllato.",
  };
  const method: Record<Level, string> = {
    neofita: "progressione lineare: prima le ripetizioni, poi il carico.",
    intermedio: "doppia progressione: sali di ripetizioni dentro la fascia, poi aumenta il carico e riparti dal minimo.",
    esperto: "progressione ondulata: alterna settimane più pesanti e più leggere.",
    professionista: "da pianificare a mano.",
  };
  lines.push(`Progressione: ${method[level]} ${progression[input.goal][0].toUpperCase()}${progression[input.goal].slice(1)}`);

  const cycle: Record<Level, string> = {
    neofita: "6-8 settimane, poi rivalutazione. Scarico solo se ti fermi o sei affaticato.",
    intermedio: "5-6 settimane, poi rivalutazione. Scarico solo se ti fermi o sei affaticato.",
    esperto: "4-6 settimane, con scarico a fine ciclo (volume dimezzato per una settimana).",
    professionista: "da pianificare a mano.",
  };
  lines.push(`Ciclo: ${cycle[level]}`);

  const cardio: Record<Goal, string> = {
    ipertrofia: "facoltativo, 1-2 sedute a bassa intensità.",
    ricomposizione: "2-3 sedute da 20-30 minuti a bassa intensità; 8-10 mila passi al giorno.",
    dimagrimento: level === "neofita" ? "3-4 sedute a bassa intensità; 10 mila passi al giorno o più." : "3-4 sedute a bassa intensità più 1 intervallata; 10 mila passi al giorno o più.",
    forza: "minimo indispensabile.",
    tonificazione: "2 sedute; 8 mila passi al giorno o più.",
    salute: "2-3 camminate o cyclette; 7-8 mila passi al giorno.",
  };
  lines.push(`Cardio: ${cardio[input.goal]}`);
  lines.push("Alimentazione: indicazioni generali (proteine distribuite nei pasti, idratazione); per un piano alimentare rivolgiti a un nutrizionista.");
  if (adj.noteLines.length > 0) lines.push(`Sicurezza: ${adj.noteLines.join(" ")}`);
  return lines.join("\n");
}


// ---------------------------------------------------------------------------------------------
// Alternative per "Sostituisci esercizio"
// ---------------------------------------------------------------------------------------------

/**
 * Esercizi dello stesso gruppo e della stessa meccanica (fondamentale o complementare) che possono prendere il posto
 * di quello indicato, i più adatti al livello per primi. Non propone esercizi già presenti nella scheda.
 */
export function alternativesFor(catalog: CatalogExercise[], current: CatalogExercise, level: Level | "", usedIds: ReadonlySet<string>, limit = 8): CatalogExercise[] {
  const currentGroup = groupOfExercise(current);
  if (!currentGroup) return [];
  const usedNames = new Set(catalog.filter((c) => usedIds.has(c.id)).map((c) => strip(c.name)));
  const seen = new Set<string>();
  const ranked = [...catalog]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map(toCandidate)
    .filter((c): c is Candidate => c !== null)
    .filter((c) => c.group === currentGroup && c.exercise.id !== current.id && c.exercise.mechanics === current.mechanics)
    .filter((c) => !usedIds.has(c.exercise.id) && !usedNames.has(c.text) && !isComplex(c.exercise.complex))
    .filter((c) => (seen.has(c.text) ? false : (seen.add(c.text), true)))
    .map((c) => ({ c, score: scoreCandidate(c, level || "intermedio", false, "ipertrofia") }))
    .sort(compare);
  return ranked.slice(0, limit).map((item) => item.c.exercise);
}
