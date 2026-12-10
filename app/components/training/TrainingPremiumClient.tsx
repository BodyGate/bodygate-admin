"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BGButton,
  BGCard,
  BGEmptyState,
  BGInput,
  BGListRow,
  BGPageHeader,
  BGSection,
  BGStatCard,
  BGStatGrid,
  BGStatusBadge,
} from "@/components/bodygate-ui";
import { LEVELS, MUSCLE_FILTERS, filterCatalog, formatEquipment, formatMuscles, personName, type CatalogExercise } from "../../lib/training/programModel";
import ProgramBuilder from "./ProgramBuilder";
import AtlasImport from "./AtlasImport";
import ThumbnailGenerator from "./ThumbnailGenerator";
import ExerciseThumb from "./ExerciseThumb";
import PtClientsSection from "./PtClientsSection";
import TrainingNav from "./TrainingNav";
import styles from "./training-ui.module.css";

type Customer = { id: string; first_name: string | null; last_name: string | null; email?: string | null; phone?: string | null; is_active?: boolean | null };
type Program = {
  id: string;
  customer_id: string | null;
  pt_client_id?: string | null;
  title: string;
  goal: string | null;
  level: string | null;
  coach_name: string | null;
  is_active: boolean | null;
  created_at: string;
  customers?: { first_name: string | null; last_name: string | null } | null;
  pt_clients?: { first_name: string | null; last_name: string | null } | null;
};
type Exercise = CatalogExercise & {
  instructions?: string[] | string | null;
  machine_brand?: string | null;
  machine_name?: string | null;
  machine_code?: string | null;
  is_active?: boolean | null;
};
type Session = { id: string; status: string | null; started_at: string | null; completed_at: string | null; created_at: string | null };
type PtClient = { id: string; first_name: string; last_name: string | null; email: string | null; phone: string | null };
type TrainingData = { customers: Customer[]; customers_total?: number; pt_clients?: PtClient[]; programs: Program[]; exercises: Exercise[]; sessions: Session[] };

export type TrainingView = "dashboard" | "clients" | "programs" | "library" | "exercise" | "sessions" | "builder";

type Props = {
  view: TrainingView;
  programId?: string;
  exerciseId?: string;
  customerId?: string;
  customerName?: string;
  ptClientId?: string;
  fromId?: string;
  openShare?: boolean;
};

const emptyData: TrainingData = { customers: [], programs: [], exercises: [], sessions: [] };

const fullName = (customer?: { first_name: string | null; last_name: string | null } | null) =>
  personName(customer) || (customer ? "Cliente senza nome" : "Cliente non assegnato");

const levelLabel = (level: string | null) => LEVELS.find((item) => item.value === level)?.label ?? null;

const dateFormat = new Intl.DateTimeFormat("it-IT", { day: "2-digit", month: "short", year: "numeric" });
const formatDate = (value: string | null) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateFormat.format(date);
};

const SESSION_STATUS: Record<string, { label: string; tone: "neutral" | "success" | "warning" | "info" }> = {
  completed: { label: "Completata", tone: "success" },
  in_progress: { label: "In corso", tone: "info" },
  scheduled: { label: "Programmata", tone: "neutral" },
  skipped: { label: "Saltata", tone: "warning" },
};

async function trainingRequest(payload?: Record<string, unknown>) {
  const response = await fetch("/api/training", payload ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) } : { cache: "no-store" });
  const result = (await response.json().catch(() => null)) as { ok: boolean; data?: TrainingData; error?: string } | null;
  if (!response.ok || !result?.ok) throw new Error(result?.error || "Operazione Training fallita");
  return result;
}

export default function TrainingPremiumClient({ view, programId, exerciseId, customerId, customerName, ptClientId, fromId, openShare }: Props) {
  if (view === "builder") {
    return (
      <div className={styles.stack}>
        <TrainingNav />
        <ProgramBuilder programId={programId ?? "new"} customerId={customerId} customerName={customerName} ptClientId={ptClientId} fromId={fromId} openShare={openShare} />
      </div>
    );
  }
  return <TrainingBrowser view={view} exerciseId={exerciseId} />;
}

function TrainingBrowser({ view, exerciseId }: { view: Exclude<TrainingView, "builder">; exerciseId?: string }) {
  const [data, setData] = useState<TrainingData>(emptyData);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await trainingRequest();
      setData((result.data as TrainingData) || emptyData);
      setNotice(null);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Errore caricamento Training");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    trainingRequest()
      .then((result) => { if (alive) { setData((result.data as TrainingData) || emptyData); setNotice(null); } })
      .catch((error) => { if (alive) setNotice(error instanceof Error ? error.message : "Errore caricamento Training"); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const toggle = useCallback(async (table: "training_programs" | "exercises", id: string, isActive: boolean) => {
    try {
      await trainingRequest({ action: "toggle", table, id, is_active: isActive });
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Operazione non riuscita");
    }
  }, [load]);

  const titles: Record<Exclude<TrainingView, "builder">, { title: string; subtitle: string }> = {
    dashboard: { title: "Training", subtitle: "Schede, atleti e catalogo esercizi del centro." },
    clients: { title: "Atleti", subtitle: "Cerca un cliente e crea la sua scheda." },
    programs: { title: "Schede", subtitle: "Le schede di allenamento assegnate ai clienti." },
    library: { title: "Libreria esercizi", subtitle: "Il catalogo da cui gli istruttori compongono le schede." },
    exercise: { title: "Dettaglio esercizio", subtitle: "Muscoli, attrezzo e istruzioni." },
    sessions: { title: "Sessioni", subtitle: "Gli allenamenti registrati dai clienti." },
  };

  return (
    <div className={styles.stack}>
      <TrainingNav />
      <BGPageHeader
        eyebrow="BodyGate · Training"
        title={titles[view].title}
        subtitle={titles[view].subtitle}
        actions={view === "dashboard" || view === "programs" || view === "clients" ? <BGButton href="/training/programs/new">Nuova scheda</BGButton> : undefined}
      />
      {notice ? <BGCard variant="danger" role="alert">{notice}</BGCard> : null}
      {loading && data === emptyData ? <BGCard variant="soft">Caricamento…</BGCard> : null}
      {view === "dashboard" && <Dashboard data={data} />}
      {view === "clients" && <Clients customers={data.customers} ptClients={data.pt_clients ?? []} programs={data.programs} onReload={load} />}
      {view === "programs" && <Programs programs={data.programs} onToggle={toggle} />}
      {view === "library" && <Library exercises={data.exercises} onToggle={toggle} onReload={load} />}
      {view === "exercise" && <ExerciseDetail exercise={data.exercises.find((item) => item.id === exerciseId)} loading={loading} />}
      {view === "sessions" && <Sessions sessions={data.sessions} />}
    </div>
  );
}

function Dashboard({ data }: { data: TrainingData }) {
  const activePrograms = data.programs.filter((program) => program.is_active !== false);
  const activeExercises = data.exercises.filter((exercise) => exercise.is_active !== false).length;
  const total = typeof data.customers_total === "number" ? data.customers_total : data.customers.length;
  const recent = data.programs.slice(0, 5);
  return (
    <>
      <BGStatGrid>
        <BGStatCard label="Atleti" value={total} />
        <BGStatCard label="Schede attive" value={activePrograms.length} note={`${data.programs.length} in totale`} />
        <BGStatCard label="Esercizi in libreria" value={activeExercises} />
        <BGStatCard label="Sessioni" value={data.sessions.length} />
      </BGStatGrid>
      <BGSection title="Ultime schede" actions={<BGButton href="/training/programs" variant="secondary">Vedi tutte</BGButton>}>
        {recent.length === 0 ? (
          <BGEmptyState title="Nessuna scheda ancora" description="Crea la prima scheda scegliendo un cliente e gli esercizi dal catalogo." />
        ) : (
          recent.map((program) => <ProgramRow key={program.id} program={program} />)
        )}
      </BGSection>
    </>
  );
}

function ProgramRow({ program, onToggle }: { program: Program; onToggle?: (table: "training_programs", id: string, isActive: boolean) => void }) {
  const level = levelLabel(program.level);
  const meta = [fullName(program.customers ?? program.pt_clients), program.goal, formatDate(program.created_at)].filter(Boolean).join(" · ");
  const suspended = program.is_active === false;
  return (
    <BGListRow
      title={<Link className={styles.rowLink} href={`/training/programs/${program.id}`}>{program.title}</Link>}
      meta={meta}
      actions={
        <>
          {level ? <BGStatusBadge tone="info">{level}</BGStatusBadge> : null}
          <BGStatusBadge tone={suspended ? "warning" : "success"}>{suspended ? "Sospesa" : "Attiva"}</BGStatusBadge>
          {onToggle ? (
            <>
              <BGButton variant="secondary" href={`/training/programs/${program.id}?share=1`}>Invia</BGButton>
              <BGButton variant="secondary" href={`/training/programs/${program.id}/print`}>PDF</BGButton>
              <BGButton variant="secondary" href={`/training/programs/new?from=${program.id}`}>Duplica</BGButton>
              <BGButton variant="ghost" onClick={() => onToggle("training_programs", program.id, suspended)}>{suspended ? "Riattiva" : "Sospendi"}</BGButton>
            </>
          ) : null}
        </>
      }
    />
  );
}

function Clients({ customers, ptClients, programs, onReload }: { customers: Customer[]; ptClients: PtClient[]; programs: Program[]; onReload: () => void }) {
  const [query, setQuery] = useState("");
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    programs.forEach((program) => {
      const owner = program.customer_id ?? program.pt_client_id;
      if (owner) map.set(owner, (map.get(owner) ?? 0) + 1);
    });
    return map;
  }, [programs]);
  const filtered = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    // Le anagrafiche senza un nome vero (solo segnaposto) stanno in fondo, non in cima all'elenco.
    const named = [...customers].sort((a, b) => Number(!personName(a)) - Number(!personName(b)));
    return named.filter((customer) => {
      if (!words.length) return true;
      const haystack = `${customer.first_name ?? ""} ${customer.last_name ?? ""} ${customer.email ?? ""} ${customer.phone ?? ""}`.toLowerCase();
      return words.every((word) => haystack.includes(word));
    });
  }, [customers, query]);
  const visible = filtered.slice(0, 50);
  return (
    <>
    <PtClientsSection clients={ptClients} programCounts={counts} onReload={onReload} />
    <BGSection title="Elenco atleti" description={`${customers.length} clienti iscritti`}>
      <BGInput type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cerca per nome, telefono o email…" aria-label="Cerca atleta" />
      {visible.length === 0 ? (
        <BGEmptyState title="Nessun atleta trovato" description="Controlla il nome o prova con il telefono." />
      ) : (
        visible.map((customer) => {
          const name = fullName(customer);
          const count = counts.get(customer.id) ?? 0;
          return (
            <BGListRow
              key={customer.id}
              title={name}
              meta={customer.phone || customer.email || "Nessun contatto"}
              actions={
                <>
                  <BGStatusBadge tone={count > 0 ? "success" : "neutral"}>{count === 1 ? "1 scheda" : `${count} schede`}</BGStatusBadge>
                  <BGButton variant="secondary" href={`/training/programs/new?customer=${customer.id}&name=${encodeURIComponent(name)}`}>Nuova scheda</BGButton>
                </>
              }
            />
          );
        })
      )}
      {filtered.length > visible.length ? <p className={styles.countNote}>Mostrati {visible.length} di {filtered.length}: affina la ricerca.</p> : null}
    </BGSection>
    </>
  );
}

function Programs({ programs, onToggle }: { programs: Program[]; onToggle: (table: "training_programs", id: string, isActive: boolean) => void }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | "active" | "suspended">("active");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = programs.filter((program) => {
    if (status === "active" && program.is_active === false) return false;
    if (status === "suspended" && program.is_active !== false) return false;
    if (!words.length) return true;
    const haystack = `${program.title} ${program.goal ?? ""} ${fullName(program.customers ?? program.pt_clients)} ${program.coach_name ?? ""}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
  return (
    <BGSection title="Schede" description={`${filtered.length} di ${programs.length}`}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarSearch}>
          <BGInput type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cerca per titolo, cliente o istruttore…" aria-label="Cerca scheda" />
        </div>
        <div className={styles.chips} role="group" aria-label="Stato">
          {([["active", "Attive"], ["suspended", "Sospese"], ["all", "Tutte"]] as const).map(([value, label]) => (
            <button key={value} type="button" className={`${styles.chip} ${status === value ? styles.chipActive : ""}`.trim()} aria-pressed={status === value} onClick={() => setStatus(value)}>{label}</button>
          ))}
        </div>
      </div>
      {filtered.length === 0 ? (
        <BGEmptyState title="Nessuna scheda trovata" description="Cambia filtro o crea una nuova scheda." />
      ) : (
        filtered.map((program) => <ProgramRow key={program.id} program={program} onToggle={onToggle} />)
      )}
    </BGSection>
  );
}

function Library({ exercises, onToggle, onReload }: { exercises: Exercise[]; onToggle: (table: "exercises", id: string, isActive: boolean) => void; onReload: () => void }) {
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const base = showArchived ? exercises : exercises.filter((exercise) => exercise.is_active !== false);
  const filtered = useMemo(() => filterCatalog(base, query, muscle) as Exercise[], [base, query, muscle]);
  const visible = filtered.slice(0, 80);
  return (
    <BGSection title="Catalogo" description={`${filtered.length} esercizi`}>
      <AtlasImport onDone={onReload} />
      <ThumbnailGenerator onDone={onReload} />
      <div className={styles.toolbar}>
        <div className={styles.toolbarSearch}>
          <BGInput type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cerca esercizio, muscolo o attrezzo…" aria-label="Cerca esercizio" />
        </div>
        <button type="button" className={`${styles.chip} ${showArchived ? styles.chipActive : ""}`.trim()} aria-pressed={showArchived} onClick={() => setShowArchived(!showArchived)}>Mostra archiviati</button>
      </div>
      <div className={styles.chips}>
        <button type="button" className={`${styles.chip} ${muscle === "" ? styles.chipActive : ""}`.trim()} onClick={() => setMuscle("")}>Tutti</button>
        {MUSCLE_FILTERS.map((filter) => (
          <button key={filter.value} type="button" className={`${styles.chip} ${muscle === filter.value ? styles.chipActive : ""}`.trim()} aria-pressed={muscle === filter.value} onClick={() => setMuscle(muscle === filter.value ? "" : filter.value)}>{filter.label}</button>
        ))}
      </div>
      {visible.length === 0 ? (
        <BGEmptyState title="Nessun esercizio trovato" description="Prova con un'altra parola o togli il filtro." />
      ) : (
        visible.map((exercise) => {
          const details = [formatMuscles(exercise.muscle_group), formatEquipment(exercise.equipment)].filter(Boolean).join(" · ");
          const archived = exercise.is_active === false;
          return (
            <BGListRow
              key={exercise.id}
              title={
                <span className={styles.rowMain}>
                  <ExerciseThumb name={exercise.name} thumbnailUrl={exercise.thumbnail_url} videoUrl={exercise.video_url} />
                  <Link className={styles.rowLink} href={`/training/library/${exercise.id}`}>{exercise.name}</Link>
                </span>
              }
              meta={details || "Nessun dettaglio"}
              actions={
                <>
                  {archived ? <BGStatusBadge tone="warning">Archiviato</BGStatusBadge> : null}
                  <BGButton variant="ghost" onClick={() => onToggle("exercises", exercise.id, archived)}>{archived ? "Ripristina" : "Archivia"}</BGButton>
                </>
              }
            />
          );
        })
      )}
      {filtered.length > visible.length ? <p className={styles.countNote}>Mostrati {visible.length} di {filtered.length}: affina la ricerca.</p> : null}
    </BGSection>
  );
}

const DIFFICULTY: Record<string, string> = { beginner: "Base", intermediate: "Intermedio", advanced: "Avanzato", elite: "Elite" };

function ExerciseDetail({ exercise, loading }: { exercise?: Exercise; loading: boolean }) {
  if (!exercise) return loading ? null : <BGEmptyState title="Esercizio non trovato" description="Potrebbe essere stato rimosso dal catalogo." />;
  const steps = Array.isArray(exercise.instructions) ? exercise.instructions : exercise.instructions ? [exercise.instructions] : [];
  return (
    <BGSection title={exercise.name} actions={<BGButton href="/training/library" variant="secondary">Libreria</BGButton>}>
      <div className={styles.detailGrid}>
        {exercise.video_url ? (
          <video className={styles.detailImage} src={exercise.video_url} controls loop muted playsInline preload="metadata" aria-label={`Video dell'esercizio ${exercise.name}`} />
        ) : exercise.thumbnail_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={styles.detailImage} src={exercise.thumbnail_url} alt={exercise.name} />
        ) : (
          <BGEmptyState title="Nessuna immagine" />
        )}
        <div>
          <div className={styles.facts}>
            {formatMuscles(exercise.muscle_group, 6) ? <BGStatusBadge tone="info">{formatMuscles(exercise.muscle_group, 6)}</BGStatusBadge> : null}
            {formatEquipment(exercise.equipment, 4) ? <BGStatusBadge>{formatEquipment(exercise.equipment, 4)}</BGStatusBadge> : null}
            {exercise.difficulty ? <BGStatusBadge>{DIFFICULTY[exercise.difficulty] ?? exercise.difficulty}</BGStatusBadge> : null}
            {exercise.machine_name ? <BGStatusBadge tone="success">{[exercise.machine_brand, exercise.machine_name].filter(Boolean).join(" ")}</BGStatusBadge> : null}
          </div>
          {steps.length ? (
            <ol className={styles.steps}>{steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
          ) : (
            <p style={{ color: "var(--muted)" }}>Nessuna istruzione presente per questo esercizio.</p>
          )}
        </div>
      </div>
    </BGSection>
  );
}

function Sessions({ sessions }: { sessions: Session[] }) {
  return (
    <BGSection title="Ultime sessioni" description="Le ultime 50 registrate.">
      {sessions.length === 0 ? (
        <BGEmptyState title="Nessuna sessione registrata" description="Compariranno qui quando i clienti inizieranno ad allenarsi con la scheda." />
      ) : (
        sessions.map((session) => {
          const status = SESSION_STATUS[session.status ?? ""] ?? { label: session.status || "Programmata", tone: "neutral" as const };
          return (
            <BGListRow key={session.id} title={formatDate(session.started_at || session.created_at)} meta={session.completed_at ? `Completata il ${formatDate(session.completed_at)}` : undefined} actions={<BGStatusBadge tone={status.tone}>{status.label}</BGStatusBadge>} />
          );
        })
      )}
    </BGSection>
  );
}
