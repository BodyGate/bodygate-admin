"use client";

import { useState } from "react";

import { BGButton, BGCard, BGInput, BGSelect, BGTextarea } from "@/components/bodygate-ui";
import {
  CATEGORY_OPTIONS,
  DIFFICULTY_OPTIONS,
  EQUIPMENT_OPTIONS,
  LIMITS,
  MECHANICS_OPTIONS,
  MUSCLE_SECTIONS,
  checkExercise,
  parseSteps,
  suggestMechanics,
} from "../../lib/training/exerciseModel";
import { formatEquipment } from "../../lib/training/programModel";
import { invalidateCatalog, trainingPost } from "../../lib/training/trainingApi";

import styles from "./training-ui.module.css";

/** Un esercizio come lo restituisce l'API (dettaglio completo). */
export type ExerciseRecord = {
  id: string;
  name: string;
  category?: string | null;
  mechanics?: string | null;
  muscle_group?: string[] | null;
  equipment?: string[] | null;
  difficulty?: string | null;
  thumbnail_url?: string | null;
  video_url?: string | null;
  instructions?: string[] | string | null;
  machine_brand?: string | null;
  machine_name?: string | null;
  machine_code?: string | null;
  is_active?: boolean | null;
  source?: string | null;
};

const toggle = (list: string[], value: string) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);

/** Crea un nuovo esercizio oppure modifica quello passato in `exercise`. Il resto della libreria non cambia: stesso video, stessa foto. */
export default function ExerciseForm({
  exercise,
  onSaved,
  onCancel,
}: {
  exercise?: ExerciseRecord;
  onSaved: (saved: ExerciseRecord) => void;
  onCancel: () => void;
}) {
  const editing = Boolean(exercise);
  const [name, setName] = useState(exercise?.name ?? "");
  const [category, setCategory] = useState(exercise?.category ?? "strength");
  // Finche' chi scrive non sceglie, "fondamentale / complementare" segue il nome (come nell'importazione di Atlas).
  const [chosenMechanics, setChosenMechanics] = useState<string | null>(exercise?.mechanics ?? null);
  const strength = category === "strength";
  const mechanics = chosenMechanics ?? suggestMechanics(name, category);
  const [difficulty, setDifficulty] = useState(exercise?.difficulty ?? "intermediate");
  const [muscles, setMuscles] = useState<string[]>(exercise?.muscle_group ?? []);
  // Il form propone solo gli attrezzi del catalogo: gli altri gia' presenti sull'esercizio li conserva l'API.
  const [equipment, setEquipment] = useState<string[]>((exercise?.equipment ?? []).filter((item) => (EQUIPMENT_OPTIONS as readonly string[]).includes(item)));
  const [steps, setSteps] = useState(Array.isArray(exercise?.instructions) ? exercise.instructions.join("\n") : (exercise?.instructions ?? ""));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    const checked = checkExercise({ name, category, mechanics, difficulty, muscle_group: muscles, equipment, instructions: parseSteps(steps) });
    if (!checked.ok) { setError(checked.error); return; }
    setSaving(true);
    setError(null);
    try {
      const result = await trainingPost<{ exercise: ExerciseRecord }>(
        editing ? { action: "update-exercise", id: exercise?.id, exercise: checked.value } : { action: "create-exercise", exercise: checked.value },
      );
      invalidateCatalog();
      onSaved(result.exercise);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossibile salvare l'esercizio. Riprova.");
      setSaving(false);
    }
  }

  return (
    <BGCard variant="soft">
      <form className={styles.ptForm} onSubmit={submit} noValidate aria-label={editing ? "Modifica esercizio" : "Nuovo esercizio"}>
        <h3 className={styles.exFormTitle}>{editing ? "Modifica esercizio" : "Nuovo esercizio"}</h3>
        {editing ? <p className={styles.ptFormHint}>Cambia nome, muscoli e istruzioni: il video e la foto restano quelli di prima. La modifica vale per tutte le schede future.</p> : <p className={styles.ptFormHint}>Compare subito nel catalogo da cui componi le schede. Foto e video non sono previsti per ora.</p>}

        <label className={styles.ptFormField}>
          <span className={styles.fieldLabel}>Nome</span>
          <BGInput value={name} onChange={(e) => setName(e.target.value)} maxLength={LIMITS.nameMax} autoComplete="off" autoFocus placeholder="Es. Panca piana con manubri" />
        </label>

        <div className={styles.exFormRow}>
          <label className={styles.ptFormField}>
            <span className={styles.fieldLabel}>Tipo</span>
            <BGSelect value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORY_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </BGSelect>
          </label>
          {strength ? (
            <label className={styles.ptFormField}>
              <span className={styles.fieldLabel}>Ruolo nella scheda</span>
              <BGSelect value={mechanics} onChange={(e) => setChosenMechanics(e.target.value)}>
                {MECHANICS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </BGSelect>
            </label>
          ) : null}
          <label className={styles.ptFormField}>
            <span className={styles.fieldLabel}>Difficoltà</span>
            <BGSelect value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              {DIFFICULTY_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </BGSelect>
          </label>
        </div>
        {strength ? <p className={styles.ptFormHint}>{MECHANICS_OPTIONS.find((option) => option.value === mechanics)?.label}: {MECHANICS_OPTIONS.find((option) => option.value === mechanics)?.hint}. La bozza automatica parte dai fondamentali.</p> : null}

        <div className={styles.ptFormField} role="group" aria-label="Attrezzo">
          <span className={styles.fieldLabel}>Attrezzo</span>
          <div className={styles.chips}>
            {EQUIPMENT_OPTIONS.map((value) => (
              <button key={value} type="button" className={`${styles.chip} ${equipment.includes(value) ? styles.chipActive : ""}`.trim()} aria-pressed={equipment.includes(value)} onClick={() => setEquipment(toggle(equipment, value))}>
                {formatEquipment([value], 1)}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.ptFormField} role="group" aria-label="Muscoli">
          <span className={styles.fieldLabel}>Muscoli (il primo che scegli è il principale)</span>
          {MUSCLE_SECTIONS.map((section) => (
            <div key={section.value} className={styles.exMuscleRow}>
              <span className={styles.exMuscleLabel}>{section.label}</span>
              <div className={styles.chips}>
                {section.muscles.map((muscle) => {
                  const active = muscles.includes(muscle.value);
                  return (
                    <button key={muscle.value} type="button" className={`${styles.chip} ${active ? styles.chipActive : ""}`.trim()} aria-pressed={active} onClick={() => setMuscles(toggle(muscles, muscle.value))}>
                      {muscle.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <label className={styles.ptFormField}>
          <span className={styles.fieldLabel}>Come si esegue (facoltativo, un passaggio per riga)</span>
          <BGTextarea rows={5} value={steps} onChange={(e) => setSteps(e.target.value)} placeholder={"Sdraiati sulla panca con i piedi a terra\nScendi lentamente fino al petto\nSpingi verso l'alto"} />
        </label>

        {error ? <p className={styles.shareError} role="alert">{error}</p> : null}
        <div className={styles.shareActions}>
          <BGButton type="submit" disabled={saving}>{saving ? "Salvataggio…" : editing ? "Salva modifiche" : "Aggiungi alla libreria"}</BGButton>
          <BGButton variant="secondary" onClick={onCancel} disabled={saving}>Annulla</BGButton>
        </div>
      </form>
    </BGCard>
  );
}
