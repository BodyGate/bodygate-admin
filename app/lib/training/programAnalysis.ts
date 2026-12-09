// Analisi di una scheda: volume settimanale per gruppo muscolare, serie e durata stimata di ogni seduta.
// Modulo puro (nessun React, nessuna rete): lo usa il builder per mostrare se la scheda è dentro le fasce del metodo.
// Solo sintassi TypeScript "cancellabile".

import { GROUP_LABELS, WARMUP_MINUTES, groupOfExercise, groupOfMuscle, minutesPerSet, type MuscleGroup } from "./draftGenerator.ts";
import type { BuilderDay, CatalogExercise, Level } from "./programModel.ts";

/** Serie settimanali per gruppo (dirette 1, indirette 0,5), fascia del livello. */
const WEEKLY_BAND: Record<Level, [number, number]> = { neofita: [6, 10], intermedio: [10, 14], esperto: [12, 20], professionista: [12, 20] };
const SMALL_GROUPS: MuscleGroup[] = ["biceps", "triceps", "calves", "core"];
const ORDER: MuscleGroup[] = ["chest", "back", "shoulders", "biceps", "triceps", "quads", "hams", "glutes", "calves", "core"];

export type GroupStatus = "sotto" | "ok" | "sopra" | "assente";

export type GroupVolume = { group: MuscleGroup; label: string; sets: number; low: number; high: number; status: GroupStatus };
export type DayAnalysis = { key: string; title: string; exercises: number; sets: number; minutes: number };
export type ProgramAnalysis = { groups: GroupVolume[]; days: DayAnalysis[]; level: Level | ""; warnings: string[] };

const asList = (value: string[] | string | null | undefined): string[] => (Array.isArray(value) ? value : value ? [value] : []);

/** "3" -> 3, "3-4" -> 3 (si conta il minimo: la fascia è un'indicazione, non un obbligo). */
export function parseSets(value: string): number {
  const match = /^\s*(\d{1,2})/.exec(value);
  return match ? Number(match[1]) : 0;
}

export function analyzeProgram(program: { level: Level | ""; days: BuilderDay[] }, catalog: CatalogExercise[]): ProgramAnalysis {
  const byId = new Map(catalog.map((exercise) => [exercise.id, exercise]));
  const totals = new Map<MuscleGroup, number>();
  const warnings: string[] = [];

  const days: DayAnalysis[] = program.days.map((day, index) => {
    let sets = 0;
    let minutes = day.exercises.length > 0 ? WARMUP_MINUTES : 0;
    for (const exercise of day.exercises) {
      const count = parseSets(exercise.sets);
      sets += count;
      const rest = exercise.rest_seconds.trim() === "" ? 90 : Number(exercise.rest_seconds);
      minutes += count * minutesPerSet(Number.isFinite(rest) ? rest : 90);
      const item = byId.get(exercise.exercise_id);
      if (!item) continue;
      // Il gruppo principale conta per intero, il coinvolgimento degli altri muscoli per metà.
      const main = groupOfExercise(item);
      if (main) totals.set(main, (totals.get(main) ?? 0) + count);
      for (const muscle of asList(item.muscle_group).slice(1)) {
        const group = groupOfMuscle(muscle);
        if (group && group !== main) totals.set(group, (totals.get(group) ?? 0) + count * 0.5);
      }
    }
    return { key: day.key, title: day.title.trim() || `Giorno ${index + 1}`, exercises: day.exercises.length, sets, minutes: Math.round(minutes) };
  });

  const level = program.level;
  const band = level ? WEEKLY_BAND[level] : null;
  const groups: GroupVolume[] = ORDER.map((group) => {
    const sets = Math.round((totals.get(group) ?? 0) * 10) / 10;
    const [low, high] = band ? (SMALL_GROUPS.includes(group) ? [Math.round(band[0] / 2), Math.round(band[1] / 2)] : band) : [0, 0];
    let status: GroupStatus = "ok";
    if (sets === 0) status = "assente";
    else if (band && sets < low) status = "sotto";
    else if (band && sets > high) status = "sopra";
    return { group, label: GROUP_LABELS[group], sets, low, high, status };
  });

  if (!band) warnings.push("Imposta il livello per confrontare il volume con le fasce del metodo.");
  days.forEach((day) => {
    if (day.minutes > 75) warnings.push(`${day.title}: circa ${day.minutes} minuti, oltre i 75 consigliati.`);
  });
  return { groups, days, level, warnings };
}
