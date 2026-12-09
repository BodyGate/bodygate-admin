"use client";

import { useEffect, useState } from "react";

import { BGButton, BGCard } from "@/components/bodygate-ui";
import { LEVELS, type BuilderExercise, type BuilderProgram } from "../../lib/training/programModel";

import styles from "./program-print.module.css";

const levelLabel = (value: string) => LEVELS.find((level) => level.value === value)?.label ?? value;
const formatDate = (value: string) => (value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString("it-IT") : "");

function restLabel(seconds: string) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return "—";
  return value >= 60 ? `${Math.floor(value / 60)}′${value % 60 ? ` ${value % 60}″` : ""}` : `${value}″`;
}

/** Le note generali sono una voce per riga nel formato "Etichetta: testo". */
function parseNotes(description: string) {
  return description
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const match = /^([^:]{2,24}):\s*(.+)$/.exec(line);
      return match ? { label: match[1], text: match[2] } : { label: "", text: line };
    });
}

function ExerciseRow({ exercise, index }: { exercise: BuilderExercise; index: number }) {
  return (
    <tr>
      <td className={styles.num}>{index + 1}</td>
      <td className={styles.pic}>
        {exercise.thumbnail_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={styles.exImg} src={exercise.thumbnail_url} alt="" />
        ) : (
          <span className={styles.exImgEmpty} aria-hidden="true">{exercise.name.charAt(0).toUpperCase()}</span>
        )}
      </td>
      <td>
        <strong>{exercise.name}</strong>
        {exercise.kind ? <span className={styles.kind}>{exercise.kind === "fondamentale" ? "Fondamentale" : "Complementare"}</span> : null}
        {exercise.superset_with_next ? <span className={styles.kind}>Superserie con il successivo</span> : null}
        {exercise.notes ? <div className={styles.note}>{exercise.notes}</div> : null}
      </td>
      <td className={styles.cell}>{exercise.sets || "—"}</td>
      <td className={styles.cell}>{exercise.reps || "—"}</td>
      <td className={styles.cell}>{exercise.rir || "—"}</td>
      <td className={styles.cell}>{restLabel(exercise.rest_seconds)}</td>
      <td className={`${styles.cell} ${styles.load}`}>{exercise.target_load || ""}</td>
    </tr>
  );
}

export default function ProgramPrintView({ programId }: { programId: string }) {
  const [program, setProgram] = useState<BuilderProgram | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(`/api/training?program=${encodeURIComponent(programId)}`, { cache: "no-store" });
        const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string; program?: BuilderProgram } | null;
        if (!result?.ok || !result.program) throw new Error(result?.error || "Scheda non trovata");
        if (!cancelled) setProgram(result.program);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Impossibile caricare la scheda");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [programId]);

  const notes = program ? parseNotes(program.description) : [];

  return (
    <div className={styles.root}>
      <div className={styles.toolbar}>
        <BGButton href={`/training/programs/${programId}`} variant="secondary">← Torna alla scheda</BGButton>
        <BGButton onClick={() => window.print()} disabled={!program}>Salva PDF / Stampa</BGButton>
        <span className={styles.hint}>Nella finestra che si apre scegli «Salva come PDF» come stampante.</span>
      </div>

      {error ? <BGCard variant="danger" role="alert">{error}</BGCard> : null}
      {!program && !error ? <p className={styles.hint}>Caricamento scheda…</p> : null}

      {program ? (
        <article className={styles.sheet}>
          <header className={styles.head}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className={styles.logo} src="/brand/logo-body-energy.png" alt="Body Energy" />
            <div>
              <h1 className={styles.title}>{program.title}</h1>
              <div className={styles.meta}>
                {program.customer_name ? <span>Cliente: <strong>{program.customer_name}</strong></span> : null}
                {program.goal ? <span>Obiettivo: <strong>{program.goal}</strong></span> : null}
                {program.level ? <span>Livello: <strong>{levelLabel(program.level)}</strong></span> : null}
                {program.coach_name ? <span>Istruttore: <strong>{program.coach_name}</strong></span> : null}
                {program.starts_at || program.ends_at ? <span>Periodo: <strong>{[formatDate(program.starts_at), formatDate(program.ends_at)].filter(Boolean).join(" → ")}</strong></span> : null}
              </div>
            </div>
          </header>

          {notes.length > 0 ? (
            <section className={styles.notes}>
              <h2>Prima di iniziare</h2>
              <ul>
                {notes.map((note, i) => (
                  <li key={i}>{note.label ? <strong>{note.label}: </strong> : null}{note.text}</li>
                ))}
              </ul>
            </section>
          ) : null}

          {program.days.map((day, dayIndex) => (
            <section key={day.key} className={styles.day}>
              <h2>{day.title.trim() || `Giorno ${dayIndex + 1}`}</h2>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th className={styles.num}>#</th>
                    <th className={styles.pic} aria-hidden="true"></th>
                    <th>Esercizio</th>
                    <th className={styles.cell}>Serie</th>
                    <th className={styles.cell}>Rip.</th>
                    <th className={styles.cell}>RIR</th>
                    <th className={styles.cell}>Rec.</th>
                    <th className={styles.cell}>Carico</th>
                  </tr>
                </thead>
                <tbody>
                  {day.exercises.map((exercise, index) => <ExerciseRow key={exercise.key} exercise={exercise} index={index} />)}
                </tbody>
              </table>
            </section>
          ))}

          <footer className={styles.foot}>RIR = ripetizioni che ti restano in riserva a fine serie. Rec. = recupero tra le serie. Annota il carico usato nella colonna Carico.</footer>
          <div className={styles.runningFoot}>Body Energy · {program.title}{program.customer_name ? ` · ${program.customer_name}` : ""}</div>
        </article>
      ) : null}
    </div>
  );
}
