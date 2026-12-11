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
import { DIFFICULTY_LABELS } from "../../lib/training/exerciseModel";
import { LEVELS, MUSCLE_FILTERS, filterCatalog, formatEquipment, formatMuscles, personName, type CatalogExercise } from "../../lib/training/programModel";
import { invalidateCatalog, trainingGet, trainingPost, useTrainingQuery } from "../../lib/training/trainingApi";
import ProgramBuilder from "./ProgramBuilder";
import AtlasImport from "./AtlasImport";
import ThumbnailGenerator from "./ThumbnailGenerator";
import ExerciseForm, { type ExerciseRecord } from "./ExerciseForm";
import ExerciseThumb from "./ExerciseThumb";
import PtClientsSection from "./PtClientsSection";
import TrainingNav from "./TrainingNav";
import styles from "./training-ui.module.css";

type Customer = { id: string; first_name: string | null; last_name: string | null; email?: string | null; phone?: string | null; is_active?: boolean | null };
type Person = { first_name: string | null; last_name: string | null };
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
  customers?: Person | null;
  pt_clients?: Person | null;
};
type ListExercise = CatalogExercise & { is_active?: boolean | null };
type Session = { id: string; status: string | null; started_at: string | null; completed_at: string | null; created_at: string | null };
type PtClient = { id: string; first_name: string; last_name: string | null; email: string | null; phone: string | null };

type DashboardData = { counts: { customers: number; programs: number; active_programs: number; exercises: number; sessions: number }; programs: Program[] };
type ProgramsData = { programs: Program[]; total: number; owner: (Person & { id: string; kind: "customer" | "pt" }) | null };
type ClientsData = { customers: Customer[]; total: number; pt_clients: PtClient[]; program_counts: Record<string, number>; page_size: number };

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
  /** Elenco schede: mostra solo lo storico di questo cliente (iscritto o PT). */
  ownerId?: string;
};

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

function ErrorNote({ message }: { message: string | null }) {
  return message ? <BGCard variant="danger" role="alert">{message}</BGCard> : null;
}

function LoadingNote() {
  return <BGCard variant="soft" role="status">Caricamento…</BGCard>;
}

export default function TrainingPremiumClient({ view, programId, exerciseId, customerId, customerName, ptClientId, fromId, openShare, ownerId }: Props) {
  if (view === "builder") {
    return (
      <div className={styles.stack}>
        <TrainingNav />
        <ProgramBuilder programId={programId ?? "new"} customerId={customerId} customerName={customerName} ptClientId={ptClientId} fromId={fromId} openShare={openShare} />
      </div>
    );
  }
  return <TrainingBrowser view={view} exerciseId={exerciseId} ownerId={ownerId} />;
}

const TITLES: Record<Exclude<TrainingView, "builder">, { title: string; subtitle: string }> = {
  dashboard: { title: "Training", subtitle: "Schede, atleti e catalogo esercizi del centro." },
  clients: { title: "Atleti", subtitle: "Cerca un cliente, apri le sue schede o creane una nuova." },
  programs: { title: "Schede", subtitle: "Le schede di allenamento assegnate ai clienti." },
  library: { title: "Libreria esercizi", subtitle: "Il catalogo da cui gli istruttori compongono le schede: modifica i nomi o aggiungi esercizi." },
  exercise: { title: "Dettaglio esercizio", subtitle: "Muscoli, attrezzo e istruzioni." },
  sessions: { title: "Sessioni", subtitle: "Gli allenamenti registrati dai clienti." },
};

// Ogni schermata legge solo i dati che mostra (vedi /api/training?view=...): aprire una pagina non scarica piu' tutto Training.
function TrainingBrowser({ view, exerciseId, ownerId }: { view: Exclude<TrainingView, "builder">; exerciseId?: string; ownerId?: string }) {
  return (
    <div className={styles.stack}>
      <TrainingNav />
      <BGPageHeader
        eyebrow="BodyGate · Training"
        title={TITLES[view].title}
        subtitle={TITLES[view].subtitle}
        actions={view === "dashboard" || (view === "programs" && !ownerId) || view === "clients" ? <BGButton href="/training/programs/new">Nuova scheda</BGButton> : undefined}
      />
      {view === "dashboard" && <Dashboard />}
      {view === "clients" && <Clients />}
      {view === "programs" && <Programs ownerId={ownerId} />}
      {view === "library" && <Library />}
      {view === "exercise" && <ExerciseDetail exerciseId={exerciseId ?? ""} />}
      {view === "sessions" && <Sessions />}
    </div>
  );
}

function Dashboard() {
  const { data, error } = useTrainingQuery<DashboardData>("view=dashboard");
  if (!data) return error ? <ErrorNote message={error} /> : <LoadingNote />;
  const { counts, programs } = data;
  return (
    <>
      <ErrorNote message={error} />
      <BGStatGrid>
        <BGStatCard label="Atleti" value={counts.customers} />
        <BGStatCard label="Schede attive" value={counts.active_programs} note={`${counts.programs} in totale`} />
        <BGStatCard label="Esercizi in libreria" value={counts.exercises} />
        <BGStatCard label="Sessioni" value={counts.sessions} />
      </BGStatGrid>
      <BGSection title="Ultime schede" actions={<BGButton href="/training/programs" variant="secondary">Vedi tutte</BGButton>}>
        {programs.length === 0 ? (
          <BGEmptyState title="Nessuna scheda ancora" description="Crea la prima scheda scegliendo un cliente e gli esercizi dal catalogo." />
        ) : (
          programs.map((program) => <ProgramRow key={program.id} program={program} />)
        )}
      </BGSection>
    </>
  );
}

function ProgramRow({ program, onToggle, renewOwner }: { program: Program; onToggle?: (id: string, isActive: boolean) => void; renewOwner?: { id: string; kind: "customer" | "pt"; name: string } }) {
  const level = levelLabel(program.level);
  const meta = [fullName(program.customers ?? program.pt_clients), program.goal, formatDate(program.created_at)].filter(Boolean).join(" · ");
  const suspended = program.is_active === false;
  // "Rinnova" riparte dalla scheda tenendo lo stesso cliente; "Duplica" la usa come modello per qualcun altro.
  const renewHref = renewOwner
    ? `/training/programs/new?from=${program.id}&${renewOwner.kind === "pt" ? "pt" : "customer"}=${renewOwner.id}&name=${encodeURIComponent(renewOwner.name)}`
    : null;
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
              <BGButton variant="secondary" href={renewHref ?? `/training/programs/new?from=${program.id}`}>{renewHref ? "Rinnova" : "Duplica"}</BGButton>
              <BGButton variant="ghost" onClick={() => onToggle(program.id, suspended)}>{suspended ? "Riattiva" : "Sospendi"}</BGButton>
            </>
          ) : null}
        </>
      }
    />
  );
}

const namelessLast = (a: Customer, b: Customer) => Number(!personName(a)) - Number(!personName(b));

function Clients() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  // La ricerca parte quando si smette di scrivere, non a ogni lettera.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const first = useTrainingQuery<ClientsData>(`view=clients&q=${encodeURIComponent(search)}`);
  const [more, setMore] = useState<{ search: string; rows: Customer[]; counts: Record<string, number> }>({ search: "", rows: [], counts: {} });
  const [moreBusy, setMoreBusy] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const extra = more.search === search ? more : { search, rows: [] as Customer[], counts: {} as Record<string, number> };

  const data = first.data;
  const customers = useMemo(() => [...(data?.customers ?? []), ...extra.rows].sort(namelessLast), [data, extra.rows]);
  const counts = useMemo(() => new Map(Object.entries({ ...(data?.program_counts ?? {}), ...extra.counts })), [data, extra.counts]);

  async function loadMore() {
    setMoreBusy(true);
    setMoreError(null);
    try {
      const result = await trainingGet<{ data: ClientsData }>(`view=clients&q=${encodeURIComponent(search)}&offset=${(data?.customers.length ?? 0) + extra.rows.length}`);
      setMore({ search, rows: [...extra.rows, ...result.data.customers], counts: { ...extra.counts, ...result.data.program_counts } });
    } catch (e) {
      setMoreError(e instanceof Error ? e.message : "Non sono riuscito a caricare altri atleti.");
    } finally {
      setMoreBusy(false);
    }
  }

  const total = data?.total ?? 0;
  const searching = search !== "";
  return (
    <>
      <ErrorNote message={first.error} />
      {data ? <PtClientsSection clients={data.pt_clients} programCounts={counts} onReload={first.reload} /> : null}
      <BGSection title="Elenco atleti" description={data ? (searching ? `${total} trovati` : `${total} clienti iscritti`) : undefined}>
        <BGInput type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cerca per nome, telefono o email…" aria-label="Cerca atleta" />
        {!data ? (
          first.error ? null : <LoadingNote />
        ) : customers.length === 0 ? (
          <BGEmptyState title="Nessun atleta trovato" description="Controlla il nome o prova con il telefono." />
        ) : (
          <div aria-busy={first.loading}>
            {customers.map((customer) => {
              const name = fullName(customer);
              const count = counts.get(customer.id) ?? 0;
              return (
                <BGListRow
                  key={customer.id}
                  title={name}
                  meta={customer.phone || customer.email || "Nessun contatto"}
                  actions={
                    <>
                      {count > 0 ? (
                        <BGButton variant="secondary" href={`/training/programs?owner=${customer.id}`}>{count === 1 ? "1 scheda" : `${count} schede`}</BGButton>
                      ) : (
                        <BGStatusBadge tone="neutral">Nessuna scheda</BGStatusBadge>
                      )}
                      <BGButton variant="secondary" href={`/training/programs/new?customer=${customer.id}&name=${encodeURIComponent(name)}`}>Nuova scheda</BGButton>
                    </>
                  }
                />
              );
            })}
          </div>
        )}
        {data && customers.length < total ? (
          <>
            <p className={styles.countNote}>Mostrati {customers.length} di {total}{searching ? "." : ": cerca per nome per trovare un atleta in particolare."}</p>
            <div><BGButton variant="secondary" onClick={() => void loadMore()} disabled={moreBusy || first.loading}>{moreBusy ? "Carico…" : "Mostra altri"}</BGButton></div>
          </>
        ) : null}
        {moreError ? <p className={styles.shareError} role="alert">{moreError}</p> : null}
      </BGSection>
    </>
  );
}

function Programs({ ownerId }: { ownerId?: string }) {
  const { data, error, reload } = useTrainingQuery<ProgramsData>(ownerId ? `view=programs&owner=${encodeURIComponent(ownerId)}` : "view=programs");
  const [query, setQuery] = useState("");
  // Nello storico di un cliente si vedono tutte le sue schede, anche quelle sospese; nell'elenco generale solo le attive.
  const [status, setStatus] = useState<"all" | "active" | "suspended">(ownerId ? "all" : "active");
  const [actionError, setActionError] = useState<string | null>(null);

  const toggle = useCallback(async (id: string, isActive: boolean) => {
    try {
      await trainingPost({ action: "toggle", table: "training_programs", id, is_active: isActive });
      setActionError(null);
      reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Operazione non riuscita");
    }
  }, [reload]);

  if (!data) return error ? <ErrorNote message={error} /> : <LoadingNote />;
  const owner = data.owner;
  if (ownerId && !owner) {
    return (
      <>
        <BGEmptyState title="Cliente non trovato" description="Potrebbe essere stato rimosso. Torna all'elenco degli atleti." />
        <div><BGButton href="/training/clients" variant="secondary">Atleti</BGButton></div>
      </>
    );
  }
  const ownerName = owner ? fullName(owner) : "";
  const renewOwner = owner ? { id: owner.id, kind: owner.kind, name: ownerName } : undefined;

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = data.programs.filter((program) => {
    if (status === "active" && program.is_active === false) return false;
    if (status === "suspended" && program.is_active !== false) return false;
    if (!words.length) return true;
    const haystack = `${program.title} ${program.goal ?? ""} ${fullName(program.customers ?? program.pt_clients)} ${program.coach_name ?? ""}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
  return (
    <>
      <ErrorNote message={error ?? actionError} />
      <BGSection
        title={owner ? `Schede di ${ownerName}` : "Schede"}
        description={owner ? `${filtered.length} di ${data.programs.length}` : `${filtered.length} di ${data.total}`}
        actions={
          owner ? (
            <div className={styles.ownerBar}>
              <BGButton variant="secondary" href="/training/programs">Tutte le schede</BGButton>
              <BGButton href={`/training/programs/new?${owner.kind === "pt" ? "pt" : "customer"}=${owner.id}&name=${encodeURIComponent(ownerName)}`}>Nuova scheda</BGButton>
            </div>
          ) : undefined
        }
      >
        <div className={styles.toolbar}>
          <div className={styles.toolbarSearch}>
            <BGInput type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={owner ? "Cerca tra le sue schede…" : "Cerca per titolo, cliente o istruttore…"} aria-label="Cerca scheda" />
          </div>
          <div className={styles.chips} role="group" aria-label="Stato">
            {([["active", "Attive"], ["suspended", "Sospese"], ["all", "Tutte"]] as const).map(([value, label]) => (
              <button key={value} type="button" className={`${styles.chip} ${status === value ? styles.chipActive : ""}`.trim()} aria-pressed={status === value} onClick={() => setStatus(value)}>{label}</button>
            ))}
          </div>
        </div>
        {filtered.length === 0 ? (
          <BGEmptyState title="Nessuna scheda trovata" description={owner ? "Questo cliente non ha ancora schede con questi filtri." : "Cambia filtro o crea una nuova scheda."} />
        ) : (
          filtered.map((program) => <ProgramRow key={program.id} program={program} onToggle={toggle} renewOwner={renewOwner} />)
        )}
        {!owner && data.total > data.programs.length ? <p className={styles.countNote}>Mostrate le ultime {data.programs.length} schede su {data.total}: apri un atleta per vedere il suo storico.</p> : null}
      </BGSection>
    </>
  );
}

function Library() {
  const { data, error, reload } = useTrainingQuery<{ exercises: ListExercise[] }>("view=library");
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  // Form aperto: "new" per un esercizio nuovo, oppure l'esercizio che si sta modificando.
  const [editing, setEditing] = useState<"new" | ExerciseRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Subito dopo un salvataggio la lista mostra l'esercizio aggiornato, senza aspettare la rilettura dal server.
  const [patch, setPatch] = useState<{ base: unknown; items: Record<string, ListExercise> }>({ base: null, items: {} });
  const exercises = useMemo(() => {
    const loaded = data?.exercises;
    if (!loaded || patch.base !== data) return loaded;
    const known = new Set(loaded.map((exercise) => exercise.id));
    return [...loaded.map((exercise) => patch.items[exercise.id] ?? exercise), ...(Object.values(patch.items) as ListExercise[]).filter((exercise) => !known.has(exercise.id))];
  }, [data, patch]);
  const filtered = useMemo(() => {
    const base = showArchived ? (exercises ?? []) : (exercises ?? []).filter((exercise) => exercise.is_active !== false);
    return filterCatalog(base, query, muscle) as ListExercise[];
  }, [exercises, showArchived, query, muscle]);
  const visible = filtered.slice(0, 80);

  async function archive(id: string, isActive: boolean) {
    setBusyId(id);
    try {
      await trainingPost({ action: "toggle", table: "exercises", id, is_active: isActive });
      invalidateCatalog();
      setActionError(null);
      reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Operazione non riuscita");
    } finally {
      setBusyId(null);
    }
  }

  async function edit(id: string) {
    setBusyId(id);
    try {
      const result = await trainingGet<{ data: { exercise: ExerciseRecord } }>(`exercise=${encodeURIComponent(id)}`);
      setEditing(result.data.exercise);
      setActionError(null);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Non sono riuscito ad aprire l'esercizio.");
    } finally {
      setBusyId(null);
    }
  }

  if (!data) return error ? <ErrorNote message={error} /> : <LoadingNote />;
  return (
    <>
      <ErrorNote message={error ?? actionError} />
      <BGSection
        title="Catalogo"
        description={`${filtered.length} esercizi`}
        actions={editing ? undefined : <BGButton onClick={() => setEditing("new")}>Nuovo esercizio</BGButton>}
      >
        {editing ? (
          <ExerciseForm
            key={editing === "new" ? "new" : editing.id}
            exercise={editing === "new" ? undefined : editing}
            onCancel={() => setEditing(null)}
            onSaved={(saved) => {
              setPatch((previous) => ({ base: data, items: { ...(previous.base === data ? previous.items : {}), [saved.id]: saved as ListExercise } }));
              // Un esercizio appena creato si trova subito: la ricerca parte dal suo nome.
              if (editing === "new") { setQuery(saved.name); setMuscle(""); setShowArchived(false); }
              setEditing(null);
              reload();
            }}
          />
        ) : null}
        <AtlasImport onDone={reload} />
        <ThumbnailGenerator onDone={reload} />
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
            const busy = busyId === exercise.id;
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
                    <BGButton variant="secondary" onClick={() => void edit(exercise.id)} disabled={busy}>Modifica</BGButton>
                    <BGButton variant="ghost" onClick={() => void archive(exercise.id, archived)} disabled={busy}>{archived ? "Ripristina" : "Archivia"}</BGButton>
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

function ExerciseDetail({ exerciseId }: { exerciseId: string }) {
  const { data, error, reload } = useTrainingQuery<{ exercise: ExerciseRecord }>(exerciseId ? `exercise=${encodeURIComponent(exerciseId)}` : null);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState<{ base: unknown; value: ExerciseRecord } | null>(null);
  if (!data) {
    if (!error) return <LoadingNote />;
    return (
      <>
        <BGEmptyState title="Esercizio non trovato" description="Potrebbe essere stato rimosso dal catalogo." />
        <div><BGButton href="/training/library" variant="secondary">Libreria</BGButton></div>
      </>
    );
  }
  // Dopo il salvataggio si vede subito il nuovo testo, senza aspettare la rilettura.
  const exercise = saved && saved.base === data ? saved.value : data.exercise;
  const steps = Array.isArray(exercise.instructions) ? exercise.instructions : exercise.instructions ? [exercise.instructions] : [];
  return (
    <BGSection
      title={exercise.name}
      actions={
        <>
          {editing ? null : <BGButton variant="secondary" onClick={() => setEditing(true)}>Modifica</BGButton>}
          <BGButton href="/training/library" variant="secondary">Libreria</BGButton>
        </>
      }
    >
      {editing ? <ExerciseForm exercise={exercise} onCancel={() => setEditing(false)} onSaved={(value) => { setSaved({ base: data, value }); setEditing(false); reload(); }} /> : null}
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
            {exercise.difficulty ? <BGStatusBadge>{DIFFICULTY_LABELS[exercise.difficulty] ?? exercise.difficulty}</BGStatusBadge> : null}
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

function Sessions() {
  const { data, error } = useTrainingQuery<{ sessions: Session[] }>("view=sessions");
  if (!data) return error ? <ErrorNote message={error} /> : <LoadingNote />;
  const { sessions } = data;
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
