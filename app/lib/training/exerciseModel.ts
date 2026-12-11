import { classifyMechanics } from "../../../scripts/lib/exerciseClassifier.mjs";
import { MUSCLE_FILTERS, formatMuscles } from "./programModel.ts";

// Regole condivise tra il form degli esercizi (browser) e l'API (server): stessi limiti, stessi messaggi.

export type ExerciseInput = {
  name: string;
  category: string;
  /** Solo per la forza: cardio, mobilita' e pliometrici non hanno un ruolo (come nell'importazione di Atlas). */
  mechanics: string | null;
  difficulty: string;
  muscle_group: string[];
  equipment: string[];
  instructions: string[];
};

export const CATEGORY_OPTIONS = [
  { value: "strength", label: "Forza" },
  { value: "cardio", label: "Cardio" },
  { value: "mobility", label: "Mobilità" },
  { value: "plyometric", label: "Pliometrico" },
  { value: "calisthenics", label: "Corpo libero" },
] as const;

export const MECHANICS_OPTIONS = [
  { value: "compound", label: "Fondamentale", hint: "movimento multiarticolare che regge la seduta (squat, panca, rematore)" },
  { value: "isolation", label: "Complementare", hint: "lavoro mirato su un muscolo (curl, alzate, core, polpacci)" },
] as const;

export const DIFFICULTY_OPTIONS = [
  { value: "beginner", label: "Principiante" },
  { value: "intermediate", label: "Intermedio" },
  { value: "advanced", label: "Avanzato" },
  { value: "elite", label: "Élite" },
] as const;

export const DIFFICULTY_LABELS: Record<string, string> = Object.fromEntries(DIFFICULTY_OPTIONS.map((option) => [option.value, option.label]));

/** Proposta iniziale per "fondamentale / complementare", letta dal nome con le stesse regole dell'importazione di Atlas. */
export function suggestMechanics(name: string, category: string): "compound" | "isolation" {
  const { mechanics } = classifyMechanics({ name, category });
  return mechanics === "compound" ? "compound" : "isolation";
}

/** Attrezzi proponibili nel form: quelli che il catalogo usa davvero. Gli altri valori già presenti su un esercizio vengono conservati. */
export const EQUIPMENT_OPTIONS = ["bodyweight", "dumbbell", "barbell", "machine", "cable", "band", "kettlebell", "med_ball", "multipower", "trx"] as const;

/** I muscoli, raggruppati come nei filtri del catalogo (petto, schiena, spalle, braccia, gambe, core). */
export const MUSCLE_SECTIONS = MUSCLE_FILTERS.map((section) => ({
  value: section.value,
  label: section.label,
  muscles: section.groups.map((value) => ({ value: value as string, label: formatMuscles([value], 1) })),
}));

const MUSCLE_VALUES = new Set(MUSCLE_SECTIONS.flatMap((section) => section.muscles.map((muscle) => muscle.value)));
const EQUIPMENT_VALUES = new Set<string>(EQUIPMENT_OPTIONS);

export const LIMITS = { nameMin: 2, nameMax: 120, steps: 12, stepMax: 300, muscles: 6 } as const;

const oneOf = <T extends { value: string }>(options: readonly T[], value: unknown) => options.some((option) => option.value === value);

/** Una riga per passaggio: toglie righe vuote e spazi doppi. */
export function parseSteps(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/\s+/g, " "))
    .filter(Boolean);
}

/** Nome confrontabile: senza accenti, maiuscole e spazi doppi (per riconoscere un doppione). */
export const nameKey = (name: string) => name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Controlla e pulisce i dati di un esercizio. Ritorna il primo errore in italiano, da mostrare così com'è.
 * `equipment` accetta solo gli attrezzi del form: l'API aggiunge poi quelli già presenti che il form non propone.
 */
export function checkExercise(input: Partial<Record<keyof ExerciseInput, unknown>>): { ok: true; value: ExerciseInput } | { ok: false; error: string } {
  const rawName = typeof input.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "";
  if (rawName.length < LIMITS.nameMin) return { ok: false, error: "Scrivi il nome dell'esercizio." };
  if (rawName.length > LIMITS.nameMax) return { ok: false, error: `Il nome è troppo lungo (massimo ${LIMITS.nameMax} caratteri).` };
  const name = rawName.charAt(0).toUpperCase() + rawName.slice(1);

  if (!oneOf(CATEGORY_OPTIONS, input.category)) return { ok: false, error: "Scegli il tipo di esercizio." };
  const strength = input.category === "strength";
  if (strength && !oneOf(MECHANICS_OPTIONS, input.mechanics)) return { ok: false, error: "Scegli se è un esercizio fondamentale o complementare." };
  if (!oneOf(DIFFICULTY_OPTIONS, input.difficulty)) return { ok: false, error: "Scegli la difficoltà." };

  const muscles = Array.isArray(input.muscle_group) ? input.muscle_group.filter((item): item is string => typeof item === "string") : [];
  const muscle_group = [...new Set(muscles)];
  if (muscle_group.length === 0) return { ok: false, error: "Scegli almeno un muscolo." };
  if (muscle_group.length > LIMITS.muscles) return { ok: false, error: `Scegli al massimo ${LIMITS.muscles} muscoli.` };
  if (muscle_group.some((item) => !MUSCLE_VALUES.has(item))) return { ok: false, error: "Muscolo non valido." };

  const items = Array.isArray(input.equipment) ? input.equipment.filter((item): item is string => typeof item === "string") : [];
  const equipment = [...new Set(items)];
  if (equipment.length === 0) return { ok: false, error: "Scegli l'attrezzo (o «Corpo libero»)." };
  if (equipment.some((item) => !EQUIPMENT_VALUES.has(item))) return { ok: false, error: "Attrezzo non valido." };

  const steps = Array.isArray(input.instructions) ? input.instructions.filter((item): item is string => typeof item === "string").map((item) => item.trim()) : [];
  const instructions = steps.filter(Boolean);
  if (instructions.length > LIMITS.steps) return { ok: false, error: `Massimo ${LIMITS.steps} passaggi.` };
  if (instructions.some((step) => step.length > LIMITS.stepMax)) return { ok: false, error: `Ogni passaggio può avere al massimo ${LIMITS.stepMax} caratteri.` };

  return {
    ok: true,
    value: { name, category: input.category as string, mechanics: strength ? (input.mechanics as string) : null, difficulty: input.difficulty as string, muscle_group, equipment, instructions },
  };
}

/** Attrezzi finali di un esercizio modificato: quelli scelti nel form + quelli già presenti che il form non propone. */
export function mergeEquipment(selected: string[], existing: string[] | null | undefined): string[] {
  const kept = (existing ?? []).filter((item) => !EQUIPMENT_VALUES.has(item));
  return [...new Set([...selected, ...kept])];
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|");

/**
 * Vero se nome e attrezzi sono rimasti gli stessi. Il catalogo ha gia' esercizi con lo stesso nome e gli stessi
 * attrezzi ma video diversi: modificarne uno senza cambiarne l'identita' (per esempio le istruzioni) non va bloccato.
 */
export function sameIdentity(name: string, equipment: string[], current: { name: string; equipment?: string[] | null }) {
  return nameKey(name) === nameKey(current.name) && sameSet(equipment, current.equipment ?? []);
}

/** Vero se tra gli esercizi indicati ce n'è già uno con lo stesso nome e gli stessi attrezzi (escluso `ignoreId`). */
export function findDuplicate(
  candidates: { id: string; name: string; equipment?: string[] | null }[],
  name: string,
  equipment: string[],
  ignoreId?: string,
) {
  const key = nameKey(name);
  return candidates.find((item) => item.id !== ignoreId && nameKey(item.name) === key && sameSet(item.equipment ?? [], equipment)) ?? null;
}

/**
 * Importazione di Atlas: le righe che lo staff ha modificato a mano (`metadata.staff_edited`) non vanno riscritte,
 * altrimenti una nuova importazione cancellerebbe nomi e dati corretti dagli istruttori.
 */
export function withoutStaffEdited<T extends { slug: string }>(records: T[], editedSlugs: Iterable<string>): T[] {
  const edited = new Set(editedSlugs);
  return records.filter((record) => !edited.has(record.slug));
}
