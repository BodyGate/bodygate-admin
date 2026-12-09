// Formattazione condivisa tra il PDF e la scheda che il cliente apre dal link.
// Solo sintassi TypeScript "cancellabile": i test lo importano direttamente con node.

import { LEVELS } from "./programModel.ts";

export const levelLabel = (value: string) => LEVELS.find((level) => level.value === value)?.label ?? value;

export const formatDate = (value: string) =>
  value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString("it-IT") : "";

export function restLabel(seconds: string) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return "—";
  return value >= 60 ? `${Math.floor(value / 60)}′${value % 60 ? ` ${value % 60}″` : ""}` : `${value}″`;
}

/** Le note generali sono una voce per riga nel formato "Etichetta: testo". */
export function parseNotes(description: string) {
  return description
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const match = /^([^:]{2,24}):\s*(.+)$/.exec(line);
      return match ? { label: match[1], text: match[2] } : { label: "", text: line };
    });
}
