import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";

import { fromServerProgram, type ServerProgram } from "../../lib/training/programModel";
import { formatDate, levelLabel, parseNotes, restLabel } from "../../lib/training/sheetFormat";
import { hashShareToken, isShareLinkUsable, isWellFormedToken } from "../../lib/training/shareLink";

import styles from "./client-sheet.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "La tua scheda · Body Energy",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const PROGRAM_SELECT =
  "id, customer_id, title, description, coach_name, goal, level, starts_at, ends_at, customers(first_name,last_name), " +
  "training_program_days(day_name, sort_order, training_day_exercises(exercise_id, sort_order, sets, reps, rir, rest_seconds, target_load, notes, exercise_kind, superset_with_next, exercises(name, muscle_group, thumbnail_url, video_url)))";

function Unavailable() {
  return (
    <main className={styles.page}>
      <div className={styles.message}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.logo} src="/brand/logo-body-energy.png" alt="Body Energy" />
        <h1>Scheda non disponibile</h1>
        <p>Il link non è valido o è scaduto. Chiedi al tuo istruttore di mandartene uno nuovo.</p>
      </div>
    </main>
  );
}

async function loadSharedProgram(token: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || !isWellFormedToken(token)) return null;
  const db = createClient(url, key, { auth: { persistSession: false } });

  const { data: link } = await db
    .from("training_program_share_links")
    .select("program_id, expires_at, revoked_at")
    .eq("token_hash", hashShareToken(token))
    .maybeSingle();
  if (!link || !isShareLinkUsable(link, new Date())) return null;

  const { data } = await db.from("training_programs").select(PROGRAM_SELECT).eq("id", link.program_id).maybeSingle();
  return data ? fromServerProgram(data as unknown as ServerProgram) : null;
}

export default async function ClientSheetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const program = await loadSharedProgram(token);
  if (!program) return <Unavailable />;

  const notes = parseNotes(program.description);
  const meta = [
    program.goal ? ["Obiettivo", program.goal] : null,
    program.level ? ["Livello", levelLabel(program.level)] : null,
    program.coach_name ? ["Istruttore", program.coach_name] : null,
    program.starts_at || program.ends_at ? ["Periodo", [formatDate(program.starts_at), formatDate(program.ends_at)].filter(Boolean).join(" → ")] : null,
  ].filter((item): item is string[] => item !== null);

  return (
    <main className={styles.page}>
      <article className={styles.sheet}>
        <header className={styles.head}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={styles.logo} src="/brand/logo-body-energy.png" alt="Body Energy" />
          <div>
            <h1 className={styles.title}>{program.title}</h1>
            {program.customer_name ? <p className={styles.for}>{program.customer_name}</p> : null}
          </div>
        </header>

        {meta.length > 0 ? (
          <dl className={styles.meta}>
            {meta.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        ) : null}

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
            <ol className={styles.list}>
              {day.exercises.map((exercise, index) => (
                <li key={exercise.key} className={styles.exercise}>
                  {exercise.thumbnail_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img className={styles.pic} src={exercise.thumbnail_url} alt="" loading="lazy" />
                  ) : (
                    <span className={styles.picEmpty} aria-hidden="true">{exercise.name.charAt(0).toUpperCase()}</span>
                  )}
                  <div className={styles.body}>
                    <div className={styles.name}><span className={styles.index}>{index + 1}</span>{exercise.name}</div>
                    <div className={styles.facts}>
                      <span><b>{exercise.sets || "—"}</b> serie</span>
                      <span><b>{exercise.reps || "—"}</b> rip.</span>
                      <span>RIR <b>{exercise.rir || "—"}</b></span>
                      <span>rec. <b>{restLabel(exercise.rest_seconds)}</b></span>
                      {exercise.target_load ? <span>carico <b>{exercise.target_load}</b></span> : null}
                    </div>
                    {exercise.superset_with_next ? <div className={styles.tag}>Superserie con il successivo</div> : null}
                    {exercise.notes ? <div className={styles.note}>{exercise.notes}</div> : null}
                    {exercise.video_url ? (
                      <a className={styles.video} href={exercise.video_url} target="_blank" rel="noopener noreferrer">Guarda come si esegue</a>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ))}

        <footer className={styles.foot}>RIR = ripetizioni che ti restano in riserva a fine serie. Rec. = recupero tra le serie.</footer>
      </article>
    </main>
  );
}
