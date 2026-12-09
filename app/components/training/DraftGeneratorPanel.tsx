"use client";

import { useState, type ReactNode } from "react";
import { BGButton, BGCard, BGSection, BGSelect, BGStatusBadge } from "@/components/bodygate-ui";
import {
  FOCUS_GROUPS,
  GOALS,
  GROUP_LABELS,
  RED_FLAGS,
  SESSION_MINUTES,
  YELLOW_FLAGS,
  generateDraft,
  maxDaysForLevel,
  type DraftInput,
  type DraftResult,
  type Goal,
  type MuscleGroup,
  type RedFlagId,
  type YellowFlagId,
} from "../../lib/training/draftGenerator";
import { LEVELS, type BuilderDay, type CatalogExercise, type Level } from "../../lib/training/programModel";
import styles from "./training-ui.module.css";

type Props = {
  catalog: CatalogExercise[];
  level: Level | "";
  hasExercises: boolean;
  onLevelChange: (level: Level) => void;
  onApply: (draft: { days: BuilderDay[]; notes: string; level: Level; goalLabel: string }) => void;
};

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

function ChipGroup<T extends string>({ label, options, selected, onToggle, tone }: { label: string; options: { value: T; label: string }[]; selected: T[]; onToggle: (value: T) => void; tone?: "danger" }) {
  return (
    <div className={styles.draftField}>
      <span className={styles.draftLabel}>{label}</span>
      <div className={styles.segment} role="group" aria-label={label}>
        {options.map((option) => {
          const active = selected.includes(option.value);
          return (
            <button key={option.value} type="button" aria-pressed={active} onClick={() => onToggle(option.value)} className={`${styles.chip} ${active ? (tone === "danger" ? styles.chipDanger : styles.chipActive) : ""}`.trim()}>
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className={styles.draftField}>
      <span className={styles.draftLabel}>{label}</span>
      {children}
    </label>
  );
}

export default function DraftGeneratorPanel({ catalog, level, hasExercises, onLevelChange, onApply }: Props) {
  const [open, setOpen] = useState(false);
  const [goal, setGoal] = useState<Goal>("ipertrofia");
  const [days, setDays] = useState(3);
  const [minutes, setMinutes] = useState<number>(75);
  const [focus, setFocus] = useState<MuscleGroup[]>([]);
  const [avoid, setAvoid] = useState<MuscleGroup[]>([]);
  const [red, setRed] = useState<RedFlagId[]>([]);
  const [yellow, setYellow] = useState<YellowFlagId[]>([]);
  const [result, setResult] = useState<DraftResult | null>(null);

  const groupOptions = FOCUS_GROUPS.map((group) => ({ value: group, label: GROUP_LABELS[group] }));
  const effectiveDays = level ? Math.min(days, 6) : days;

  function run() {
    if (!level) return;
    const input: DraftInput = { level, goal, days: effectiveDays, sessionMinutes: minutes, focus, red, yellow, avoid };
    const next = generateDraft(catalog, input);
    setResult(next);
    if (!next.ok) return;
    if (hasExercises && !window.confirm("La scheda ha già degli esercizi: la bozza li sostituisce con quelli proposti. Continuare?")) return;
    onApply({ days: next.days, notes: next.notes, level: next.level, goalLabel: GOALS.find((item) => item.value === goal)?.label ?? "" });
  }

  return (
    <BGSection
      title="Bozza automatica"
      description="Costruisce giorni, esercizi, serie e recuperi con il metodo Client Base. Poi ritocchi tutto a mano."
      actions={<BGButton variant="secondary" onClick={() => setOpen((value) => !value)} aria-expanded={open}>{open ? "Chiudi" : "Imposta e genera"}</BGButton>}
    >
      {open ? (
        <div className={styles.draftGrid}>
          <div className={styles.draftField}>
            <span className={styles.draftLabel}>Livello</span>
            <div className={styles.segment} role="group" aria-label="Livello del cliente">
              {LEVELS.filter((item) => item.value !== "professionista").map((item) => (
                <button key={item.value} type="button" aria-pressed={level === item.value} onClick={() => onLevelChange(item.value)} className={`${styles.chip} ${level === item.value ? styles.chipActive : ""}`.trim()}>{item.label}</button>
              ))}
            </div>
            {!level ? <span className={styles.draftHint}>Scegli il livello: decide volume e intensità.</span> : null}
          </div>

          <Labeled label="Obiettivo">
            <BGSelect value={goal} onChange={(e) => setGoal(e.target.value as Goal)}>
              {GOALS.map((item) => <option key={item.value} value={item.value}>{item.label} — {item.hint}</option>)}
            </BGSelect>
          </Labeled>

          <div className={styles.draftField}>
            <span className={styles.draftLabel}>Giorni a settimana</span>
            <div className={styles.segment} role="group" aria-label="Giorni a settimana">
              {[1, 2, 3, 4, 5, 6].map((value) => (
                <button key={value} type="button" aria-pressed={days === value} onClick={() => setDays(value)} className={`${styles.chip} ${days === value ? styles.chipActive : ""}`.trim()}>{value}</button>
              ))}
            </div>
            {level && days > maxDaysForLevel(level) ? <span className={styles.draftHint}>Con il livello scelto sono consigliati al massimo {maxDaysForLevel(level)} giorni.</span> : null}
          </div>

          <div className={styles.draftField}>
            <span className={styles.draftLabel}>Durata massima della seduta</span>
            <div className={styles.segment} role="group" aria-label="Durata della seduta">
              {SESSION_MINUTES.map((value) => (
                <button key={value} type="button" aria-pressed={minutes === value} onClick={() => setMinutes(value)} className={`${styles.chip} ${minutes === value ? styles.chipActive : ""}`.trim()}>{value} min</button>
              ))}
            </div>
          </div>

          <ChipGroup label="Focus (più volume)" options={groupOptions} selected={focus} onToggle={(value) => setFocus((list) => toggle(list, value))} />
          <ChipGroup label="Zone da non allenare (dolore o infortunio)" options={groupOptions} selected={avoid} onToggle={(value) => setAvoid((list) => toggle(list, value))} />
          <ChipGroup label="Semaforo giallo: si programma con limiti" options={YELLOW_FLAGS.map((f) => ({ value: f.id, label: f.label }))} selected={yellow} onToggle={(value) => setYellow((list) => toggle(list, value))} />
          <ChipGroup label="Semaforo rosso: serve il via libera del medico" options={RED_FLAGS.map((f) => ({ value: f.id, label: f.label }))} selected={red} onToggle={(value) => setRed((list) => toggle(list, value))} tone="danger" />

          <div className={styles.draftActions}>
            <BGButton onClick={run} disabled={!level || catalog.length === 0}>Genera bozza</BGButton>
            {catalog.length === 0 ? <span className={styles.draftHint}>Il catalogo è vuoto: importa prima gli esercizi da Atlas.</span> : null}
          </div>

          {result && !result.ok ? <BGCard variant="danger" role="alert">{result.reason}</BGCard> : null}
          {result && result.ok ? (
            <BGCard variant="success" role="status">
              <strong>Bozza applicata alla scheda.</strong> Controlla gli esercizi, le serie e l&apos;analisi del volume, poi salva.
              {result.warnings.length > 0 ? <ul className={styles.issues}>{result.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul> : null}
              <div><BGStatusBadge tone="info">Livello applicato: {LEVELS.find((item) => item.value === result.level)?.label ?? result.level}</BGStatusBadge></div>
            </BGCard>
          ) : null}
        </div>
      ) : null}
    </BGSection>
  );
}
