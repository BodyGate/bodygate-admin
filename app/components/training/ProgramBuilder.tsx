"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Copy, Link2, Plus, Repeat, Trash2 } from "lucide-react";
import {
  BGButton,
  BGCard,
  BGEmptyState,
  BGInput,
  BGPageHeader,
  BGSection,
  BGSelect,
  BGStatusBadge,
  BGTextarea,
} from "@/components/bodygate-ui";
import { alternativesFor } from "../../lib/training/draftGenerator";
import {
  EXERCISE_KINDS,
  LEVELS,
  LIMITS,
  MUSCLE_FILTERS,
  addDay,
  addExercise,
  duplicateDay,
  emptyProgram,
  filterCatalog,
  formatEquipment,
  formatMuscles,
  moveDay,
  moveExercise,
  removeDay,
  removeExercise,
  renameDay,
  replaceExercise,
  summarize,
  toPayload,
  updateExercise,
  validateProgram,
  type BuilderDay,
  type BuilderExercise,
  type BuilderProgram,
  type CatalogExercise,
  type ValidationIssue,
} from "../../lib/training/programModel";
import CustomerField from "./CustomerField";
import DraftGeneratorPanel from "./DraftGeneratorPanel";
import ExerciseThumb from "./ExerciseThumb";
import ProgramAnalysis from "./ProgramAnalysis";
import ShareSheetPanel from "./ShareSheetPanel";
import styles from "./training-ui.module.css";

type Props = {
  /** "new" per una scheda nuova, altrimenti l'id del programma da modificare. */
  programId: string;
  /** Cliente da preselezionare (arriva dalla pagina Atleti). */
  customerId?: string;
  customerName?: string;
  /** Cliente PT (non iscritto) da preselezionare. */
  ptClientId?: string;
  openShare?: boolean;
  /** Id di una scheda da usare come modello: viene copiata senza cliente. */
  fromId?: string;
};

const RENDER_LIMIT = 60;

const snapshotOf = (value: BuilderProgram) => JSON.stringify(toPayload(value));

async function api<T>(url: string, init?: RequestInit): Promise<T & { ok: boolean; error?: string; issues?: ValidationIssue[] }> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const result = (await response.json().catch(() => null)) as (T & { ok: boolean; error?: string; issues?: ValidationIssue[] }) | null;
  if (!result) throw new Error("Risposta non valida dal server");
  return result;
}

function Field({ label, hint, error, className = "", children }: { label: string; hint?: string; error?: string; className?: string; children: ReactNode }) {
  return (
    <div className={`${styles.field} ${className}`.trim()}>
      <span className={styles.fieldLabel}>{label}</span>
      {children}
      {error ? <span className={styles.fieldError}>{error}</span> : hint ? <span className={styles.fieldHint}>{hint}</span> : null}
    </div>
  );
}

function IconButton({ label, onClick, disabled, active, danger, children }: { label: string; onClick: () => void; disabled?: boolean; active?: boolean; danger?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      className={`${styles.iconBtn} ${active ? styles.iconBtnOn : ""} ${danger ? styles.iconBtnDanger : ""}`.trim()}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
      title={label}
    >
      {children}
    </button>
  );
}

function SwapPanel({ name, alternatives, onPick }: { name: string; alternatives: CatalogExercise[]; onPick: (alternative: CatalogExercise) => void }) {
  return (
    <div className={styles.swapPanel} role="group" aria-label={`Alternative a ${name}`}>
      <span className={styles.swapTitle}>Sostituisci con (stesso muscolo e stesso tipo; serie e ripetizioni restano):</span>
      {alternatives.length === 0 ? (
        <span className={styles.swapEmpty}>Nessuna alternativa trovata: scegli un esercizio dal catalogo e rimuovi questo.</span>
      ) : (
        <div className={styles.swapList}>
          {alternatives.map((alternative) => (
            <button key={alternative.id} type="button" className={styles.chip} onClick={() => onPick(alternative)}>{alternative.name}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function ExerciseRow({
  exercise,
  index,
  total,
  invalid,
  getAlternatives,
  onChange,
  onMove,
  onRemove,
  onSwap,
}: {
  exercise: BuilderExercise;
  index: number;
  total: number;
  invalid: boolean;
  /** Esercizi che possono prendere il posto di questo (stesso gruppo e stessa meccanica): calcolati solo quando il pannello è aperto. */
  getAlternatives: () => CatalogExercise[];
  onChange: (patch: Partial<Omit<BuilderExercise, "key" | "exercise_id" | "name">>) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
  onSwap: (replacement: CatalogExercise) => void;
}) {
  const [swapOpen, setSwapOpen] = useState(false);
  const isLast = index === total - 1;
  const linked = exercise.superset_with_next && !isLast;
  return (
    <div className={`${styles.exItem} ${linked ? styles.exLinked : ""} ${invalid ? styles.exInvalid : ""}`.trim()}>
      <div className={styles.exRow}>
        <span className={styles.exNum}>{index + 1}</span>
        <div className={styles.exName}>
          <ExerciseThumb name={exercise.name} thumbnailUrl={exercise.thumbnail_url} videoUrl={exercise.video_url} />
          <div className={styles.exNameText}>
            <strong>{exercise.name}</strong>
            {exercise.muscle ? <span>{exercise.muscle}</span> : null}
          </div>
        </div>
        <div className={styles.exFields}>
          <label className={styles.exCell}>
            <span className={styles.exCellLabel}>Serie</span>
            <BGInput compact="sm" inputMode="numeric" value={exercise.sets} onChange={(e) => onChange({ sets: e.target.value })} aria-label={`Serie, ${exercise.name}`} maxLength={5} />
          </label>
          <label className={styles.exCell}>
            <span className={styles.exCellLabel}>Ripetizioni</span>
            <BGInput compact="sm" value={exercise.reps} onChange={(e) => onChange({ reps: e.target.value })} aria-label={`Ripetizioni, ${exercise.name}`} maxLength={LIMITS.maxReps} placeholder="8-10" />
          </label>
          <label className={styles.exCell}>
            <span className={styles.exCellLabel}>Recupero (s)</span>
            <BGInput compact="sm" inputMode="numeric" value={exercise.rest_seconds} onChange={(e) => onChange({ rest_seconds: e.target.value })} aria-label={`Recupero in secondi, ${exercise.name}`} maxLength={4} />
          </label>
          <label className={styles.exCell}>
            <span className={styles.exCellLabel}>RIR</span>
            <BGInput compact="sm" value={exercise.rir} onChange={(e) => onChange({ rir: e.target.value })} aria-label={`RIR, ${exercise.name}`} maxLength={LIMITS.maxRir} />
          </label>
          <label className={styles.exCell}>
            <span className={styles.exCellLabel}>Carico</span>
            <BGInput compact="sm" value={exercise.target_load} onChange={(e) => onChange({ target_load: e.target.value })} aria-label={`Carico, ${exercise.name}`} maxLength={LIMITS.maxLoad} placeholder="kg" />
          </label>
          <label className={`${styles.exCell} ${styles.exCellWide}`}>
            <span className={styles.exCellLabel}>Tipo</span>
            <BGSelect value={exercise.kind} onChange={(e) => onChange({ kind: e.target.value as BuilderExercise["kind"] })} aria-label={`Tipo, ${exercise.name}`}>
              <option value="">—</option>
              {EXERCISE_KINDS.map((kind) => <option key={kind.value} value={kind.value}>{kind.label}</option>)}
            </BGSelect>
          </label>
        </div>
        <div className={styles.exActions}>
          <IconButton label="Sposta su" onClick={() => onMove(-1)} disabled={index === 0}><ArrowUp /></IconButton>
          <IconButton label="Sposta giù" onClick={() => onMove(1)} disabled={isLast}><ArrowDown /></IconButton>
          <IconButton label="Superset con l'esercizio successivo" onClick={() => onChange({ superset_with_next: !exercise.superset_with_next })} disabled={isLast} active={linked}><Link2 /></IconButton>
          <IconButton label={`Sostituisci ${exercise.name}`} onClick={() => setSwapOpen((open) => !open)} active={swapOpen}><Repeat /></IconButton>
          <IconButton label={`Rimuovi ${exercise.name}`} onClick={onRemove} danger><Trash2 /></IconButton>
        </div>
        <div className={styles.exNotes}>
          <BGInput compact="sm" value={exercise.notes} onChange={(e) => onChange({ notes: e.target.value })} aria-label={`Note, ${exercise.name}`} maxLength={LIMITS.maxNotes} placeholder="Note tecniche per il cliente (facoltative)" />
        </div>
        {linked ? <div className={styles.supersetTag}>Superset con l&apos;esercizio successivo</div> : null}
        {swapOpen ? (
          <SwapPanel name={exercise.name} alternatives={getAlternatives()} onPick={(alternative) => { onSwap(alternative); setSwapOpen(false); }} />
        ) : null}
      </div>
    </div>
  );
}

function DayCard({
  day,
  index,
  total,
  active,
  invalid,
  invalidExercises,
  onActivate,
  onRename,
  onMove,
  onDuplicate,
  onRemove,
  onExerciseChange,
  onExerciseMove,
  onExerciseRemove,
  onExerciseSwap,
  catalog,
  level,
  usedIds,
}: {
  day: BuilderDay;
  index: number;
  total: number;
  active: boolean;
  invalid: boolean;
  invalidExercises: Set<string>;
  onActivate: () => void;
  onRename: (title: string) => void;
  onMove: (direction: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onExerciseChange: (exerciseKey: string, patch: Partial<Omit<BuilderExercise, "key" | "exercise_id" | "name">>) => void;
  onExerciseMove: (exerciseKey: string, direction: -1 | 1) => void;
  onExerciseRemove: (exerciseKey: string) => void;
  onExerciseSwap: (exerciseKey: string, replacement: CatalogExercise) => void;
  catalog: CatalogExercise[];
  level: BuilderProgram["level"];
  usedIds: ReadonlySet<string>;
}) {
  const byId = useMemo(() => new Map(catalog.map((item) => [item.id, item])), [catalog]);
  return (
    <section className={`${styles.day} ${active ? styles.dayActive : ""} ${invalid ? styles.dayInvalid : ""}`.trim()} onFocusCapture={onActivate} onClick={onActivate} data-day={day.key}>
      <div className={styles.dayHead}>
        <span className={styles.dayIndex}>{index + 1}</span>
        <div className={styles.dayTitle}>
          <BGInput value={day.title} onChange={(e) => onRename(e.target.value)} aria-label={`Nome del giorno ${index + 1}`} maxLength={LIMITS.maxDayTitle} />
        </div>
        <div className={styles.dayTools}>
          <IconButton label="Sposta il giorno prima" onClick={() => onMove(-1)} disabled={index === 0}><ArrowUp /></IconButton>
          <IconButton label="Sposta il giorno dopo" onClick={() => onMove(1)} disabled={index === total - 1}><ArrowDown /></IconButton>
          <IconButton label="Duplica il giorno" onClick={onDuplicate} disabled={total >= LIMITS.maxDays}><Copy /></IconButton>
          <IconButton label="Elimina il giorno" onClick={onRemove} disabled={total <= 1} danger><Trash2 /></IconButton>
        </div>
      </div>
      <div className={styles.dayBody}>
        {day.exercises.length === 0 ? (
          <div className={styles.dayEmpty}>Nessun esercizio. Scegline uno dal catalogo a destra: verrà aggiunto a questo giorno.</div>
        ) : (
          <>
            {day.exercises.map((exercise, exerciseIndex) => (
              <ExerciseRow
                key={exercise.key}
                exercise={exercise}
                index={exerciseIndex}
                total={day.exercises.length}
                invalid={invalidExercises.has(exercise.key)}
                getAlternatives={() => {
                  const current = byId.get(exercise.exercise_id);
                  return current ? alternativesFor(catalog, current, level, usedIds) : [];
                }}
                onChange={(patch) => onExerciseChange(exercise.key, patch)}
                onMove={(direction) => onExerciseMove(exercise.key, direction)}
                onRemove={() => onExerciseRemove(exercise.key)}
                onSwap={(replacement) => onExerciseSwap(exercise.key, replacement)}
              />
            ))}
          </>
        )}
      </div>
    </section>
  );
}

const DIFFICULTY_LABELS: Record<string, string> = { beginner: "Principiante", intermediate: "Intermedio", advanced: "Avanzato", elite: "Élite" };

function Catalog({
  catalog,
  program,
  activeDayKey,
  onActiveDayChange,
  onAdd,
}: {
  catalog: CatalogExercise[];
  program: BuilderProgram;
  activeDayKey: string;
  onActiveDayChange: (key: string) => void;
  onAdd: (exercise: CatalogExercise) => void;
}) {
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState("");
  const results = useMemo(() => {
    // Si scartano solo i doppioni veri: stesso nome, attrezzo, difficoltà e muscoli (cambia solo il video).
    // Le varianti con difficoltà o muscoli diversi restano entrambe.
    const seen = new Map<string, CatalogExercise>();
    for (const exercise of filterCatalog(catalog, query, muscle)) {
      const key = [exercise.name.trim().toLowerCase(), formatEquipment(exercise.equipment, 1), exercise.difficulty ?? "", formatMuscles(exercise.muscle_group, 3)].join("|");
      const current = seen.get(key);
      if (!current || (!current.thumbnail_url && exercise.thumbnail_url)) seen.set(key, exercise);
    }
    return [...seen.values()];
  }, [catalog, query, muscle]);
  // Se due voci hanno lo stesso nome, la riga mostra anche la difficoltà per distinguerle.
  const sameName = useMemo(() => {
    const counts = new Map<string, number>();
    results.forEach((exercise) => counts.set(exercise.name.trim().toLowerCase(), (counts.get(exercise.name.trim().toLowerCase()) ?? 0) + 1));
    return counts;
  }, [results]);
  const activeDay = program.days.find((day) => day.key === activeDayKey);
  const inDay = useMemo(() => {
    const counts = new Map<string, number>();
    activeDay?.exercises.forEach((exercise) => counts.set(exercise.exercise_id, (counts.get(exercise.exercise_id) ?? 0) + 1));
    return counts;
  }, [activeDay]);
  const full = (activeDay?.exercises.length ?? 0) >= LIMITS.maxExercisesPerDay;

  return (
    <aside className={styles.catalog} aria-label="Catalogo esercizi">
      <h2 className={styles.catalogTitle}>Catalogo esercizi</h2>
      <Field label="Aggiungi a" hint={full ? `Il giorno ha già ${LIMITS.maxExercisesPerDay} esercizi.` : undefined}>
        <BGSelect value={activeDayKey} onChange={(e) => onActiveDayChange(e.target.value)} aria-label="Giorno a cui aggiungere gli esercizi">
          {program.days.map((day, index) => <option key={day.key} value={day.key}>{day.title.trim() || `Giorno ${index + 1}`}</option>)}
        </BGSelect>
      </Field>
      <div>
        <BGInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cerca esercizio, muscolo o attrezzo…" aria-label="Cerca nel catalogo" type="search" />
        <div className={styles.chips} style={{ marginTop: 10 }}>
          <button type="button" className={`${styles.chip} ${muscle === "" ? styles.chipActive : ""}`.trim()} onClick={() => setMuscle("")}>Tutti</button>
          {MUSCLE_FILTERS.map((filter) => (
            <button key={filter.value} type="button" className={`${styles.chip} ${muscle === filter.value ? styles.chipActive : ""}`.trim()} onClick={() => setMuscle(muscle === filter.value ? "" : filter.value)} aria-pressed={muscle === filter.value}>
              {filter.label}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.catalogList} role="list">
        {results.length === 0 ? (
          <BGEmptyState title="Nessun esercizio trovato" description="Prova con un'altra parola o togli il filtro." />
        ) : (
          results.slice(0, RENDER_LIMIT).map((exercise) => {
            const count = inDay.get(exercise.id) ?? 0;
            const difficulty = (sameName.get(exercise.name.trim().toLowerCase()) ?? 0) > 1 ? DIFFICULTY_LABELS[exercise.difficulty ?? ""] : undefined;
            const details = [formatMuscles(exercise.muscle_group, 2), formatEquipment(exercise.equipment, 1), difficulty].filter(Boolean).join(" · ");
            return (
              <button key={exercise.id} type="button" role="listitem" className={styles.catalogItem} onClick={() => onAdd(exercise)} disabled={full} aria-label={`Aggiungi ${exercise.name}`}>
                <ExerciseThumb name={exercise.name} thumbnailUrl={exercise.thumbnail_url} videoUrl={exercise.video_url} />
                <span className={styles.catalogText}>
                  <strong>{exercise.name}</strong>
                  {details ? <span>{details}</span> : null}
                </span>
                {count > 0 ? <span className={styles.catalogCount} title="Già presente in questo giorno">{count}</span> : null}
                <span className={styles.catalogAdd} aria-hidden="true"><Plus /></span>
              </button>
            );
          })
        )}
        {results.length > RENDER_LIMIT ? <p className={styles.countNote}>Mostrati {RENDER_LIMIT} di {results.length}: affina la ricerca per vedere gli altri.</p> : null}
      </div>
    </aside>
  );
}

export default function ProgramBuilder({ programId, customerId, customerName, ptClientId, fromId, openShare }: Props) {
  const router = useRouter();
  const isNew = programId === "new";
  const [program, setProgram] = useState<BuilderProgram | null>(null);
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [showIssues, setShowIssues] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [activeDayKey, setActiveDayKey] = useState("");
  const [snapshot, setSnapshot] = useState("");

  // Carica catalogo e scheda senza toccare lo stato: così può essere usata sia da un effetto sia da un pulsante.
  const fetchInitial = useCallback(async () => {
    const [catalogResult, programResult, templateResult] = await Promise.all([
      api<{ exercises: CatalogExercise[]; staff_name?: string }>("/api/training?scope=catalog"),
      isNew ? Promise.resolve(null) : api<{ program: BuilderProgram }>(`/api/training?program=${encodeURIComponent(programId)}`),
      isNew && fromId ? api<{ program: BuilderProgram }>(`/api/training?program=${encodeURIComponent(fromId)}`) : Promise.resolve(null),
    ]);
    if (!catalogResult.ok) throw new Error(catalogResult.error || "Catalogo esercizi non disponibile");
    if (programResult && !programResult.ok) throw new Error(programResult.error || "Scheda non trovata");
    if (templateResult && !templateResult.ok) throw new Error(templateResult.error || "Scheda modello non trovata");

    let next: BuilderProgram;
    if (programResult) {
      next = programResult.program;
    } else if (templateResult) {
      next = { ...templateResult.program, program_id: "", customer_id: "", pt_client_id: "", customer_name: "", title: `${templateResult.program.title} (copia)`.slice(0, LIMITS.maxTitle), starts_at: "", ends_at: "" };
    } else {
      next = emptyProgram();
    }
    if (isNew) {
      if (customerId) { next.customer_id = customerId; next.pt_client_id = ""; next.customer_name = customerName || ""; }
      else if (ptClientId) { next.pt_client_id = ptClientId; next.customer_id = ""; next.customer_name = customerName || ""; }
      if (!next.coach_name) next.coach_name = catalogResult.staff_name || "";
    }
    return { catalog: catalogResult.exercises, program: next };
  }, [isNew, programId, customerId, customerName, ptClientId, fromId]);

  const applyInitial = useCallback((result: { catalog: CatalogExercise[]; program: BuilderProgram }) => {
    setLoadError(null);
    setCatalog(result.catalog);
    setProgram(result.program);
    setActiveDayKey(result.program.days[0]?.key ?? "");
    setSnapshot(snapshotOf(result.program));
  }, []);

  const load = useCallback(async () => {
    try {
      applyInitial(await fetchInitial());
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Caricamento non riuscito");
    }
  }, [fetchInitial, applyInitial]);

  useEffect(() => {
    let alive = true;
    fetchInitial()
      .then((result) => { if (alive) applyInitial(result); })
      .catch((error) => { if (alive) setLoadError(error instanceof Error ? error.message : "Caricamento non riuscito"); });
    return () => { alive = false; };
  }, [fetchInitial, applyInitial]);

  // "Invia" dall'elenco schede apre direttamente il pannello per il cliente.
  const shareRequested = useRef(Boolean(openShare));
  useEffect(() => {
    if (shareRequested.current && !isNew && program?.program_id) {
      shareRequested.current = false;
      setShareOpen(true);
    }
  }, [isNew, program?.program_id]);

  const issues = useMemo(() => (program ? validateProgram(program) : []), [program]);
  const issuePaths = useMemo(() => new Set(showIssues ? issues.map((issue) => issue.path) : []), [issues, showIssues]);
  const dirty = program ? snapshotOf(program) !== snapshot : false;

  useEffect(() => {
    if (!dirty || saving) return;
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    // Navigando dentro BodyGate (link del menu, "Schede", PDF...) il browser non avvisa: lo facciamo noi.
    const leaveGuard = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || (url.pathname === window.location.pathname && url.search === window.location.search)) return;
      if (!window.confirm("Hai modifiche non salvate. Se esci le perdi. Vuoi uscire lo stesso?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", guard);
    document.addEventListener("click", leaveGuard, true);
    return () => {
      window.removeEventListener("beforeunload", guard);
      document.removeEventListener("click", leaveGuard, true);
    };
  }, [dirty, saving]);

  const change = useCallback((updater: (current: BuilderProgram) => BuilderProgram) => {
    setProgram((current) => (current ? updater(current) : current));
    setNotice(null);
  }, []);

  async function save() {
    if (!program || saving) return;
    setShowIssues(true);
    if (issues.length > 0) {
      setNotice({ tone: "danger", text: "Controlla i campi segnalati prima di salvare." });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const result = await api<{ id: string }>("/api/training", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "save-program", program }),
      });
      if (!result.ok) throw new Error(result.error || "Salvataggio non riuscito");
      setSnapshot(snapshotOf(program));
      setShowIssues(false);
      if (isNew || result.id !== program.program_id) {
        router.replace(`/training/programs/${result.id}`);
      } else {
        setNotice({ tone: "success", text: "Scheda salvata." });
        void load();
      }
    } catch (error) {
      setNotice({ tone: "danger", text: error instanceof Error ? error.message : "Salvataggio non riuscito" });
    } finally {
      setSaving(false);
    }
  }

  if (loadError) {
    return (
      <div className={styles.stack}>
        <BGPageHeader eyebrow="Training · Schede" title="Scheda non disponibile" subtitle={loadError} actions={<BGButton href="/training/programs" variant="secondary">Torna alle schede</BGButton>} />
        <BGButton onClick={() => void load()}>Riprova</BGButton>
      </div>
    );
  }
  if (!program) {
    return (
      <div className={styles.stack}>
        <BGPageHeader eyebrow="Training · Schede" title={isNew ? "Nuova scheda" : "Scheda"} subtitle="Caricamento in corso…" />
      </div>
    );
  }

  const totals = summarize(program);
  const usedExerciseIds = new Set(program.days.flatMap((day) => day.exercises.map((e) => e.exercise_id)));
  const invalidExercises = new Set(program.days.flatMap((day) => day.exercises.filter((e) => issuePaths.has(`exercise:${e.key}`)).map((e) => e.key)));
  const customerIssue = issues.find((issue) => issue.path === "customer");
  const titleIssue = issues.find((issue) => issue.path === "title");
  const datesIssue = issues.find((issue) => issue.path === "ends_at" || issue.path === "starts_at");

  return (
    <div className={styles.stack}>
      <BGPageHeader
        eyebrow="Training · Schede"
        title={program.title.trim() || (isNew ? "Nuova scheda" : "Scheda senza titolo")}
        subtitle={program.customer_name ? `Per ${program.customer_name}` : "Scegli il cliente, imposta i giorni e aggiungi gli esercizi."}
        actions={
          <>
            <BGButton href="/training/programs" variant="secondary">Schede</BGButton>
          </>
        }
      />

      {shareOpen && program.program_id ? <ShareSheetPanel programId={program.program_id} customerName={program.customer_name} onClose={() => setShareOpen(false)} /> : null}

      {notice ? <BGCard variant={notice.tone === "success" ? "success" : "danger"} role="status">{notice.text}</BGCard> : null}

      <div className={styles.builderGrid}>
        <div className={styles.builderMain}>
          <BGSection title="Dati della scheda">
            <div className={styles.formGrid}>
              <Field label="Cliente" className={styles.span6} error={showIssues ? customerIssue?.message : undefined}>
                <CustomerField
                  value={program.customer_id || program.pt_client_id ? { id: program.customer_id || program.pt_client_id, name: program.customer_name || "Cliente selezionato", kind: program.pt_client_id ? "pt" : "member" } : null}
                  onChange={(client) => change((current) => ({
                    ...current,
                    customer_id: client?.kind === "member" ? client.id : "",
                    pt_client_id: client?.kind === "pt" ? client.id : "",
                    customer_name: client?.name ?? "",
                  }))}
                  invalid={showIssues && Boolean(customerIssue)}
                />
              </Field>
              <Field label="Titolo" className={styles.span6} error={showIssues ? titleIssue?.message : undefined}>
                <BGInput value={program.title} onChange={(e) => change((current) => ({ ...current, title: e.target.value }))} maxLength={LIMITS.maxTitle} placeholder="Es. Forza — Dicembre" className={showIssues && titleIssue ? styles.invalid : ""} />
              </Field>
              <Field label="Livello" className={styles.span12}>
                <div className={styles.segment} role="group" aria-label="Livello del cliente">
                  {LEVELS.map((level) => (
                    <button key={level.value} type="button" className={`${styles.chip} ${program.level === level.value ? styles.chipActive : ""}`.trim()} aria-pressed={program.level === level.value} onClick={() => change((current) => ({ ...current, level: current.level === level.value ? "" : level.value }))}>
                      {level.label}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Obiettivo" className={styles.span6}>
                <BGInput value={program.goal} onChange={(e) => change((current) => ({ ...current, goal: e.target.value }))} maxLength={LIMITS.maxGoal} placeholder="Es. Ipertrofia" />
              </Field>
              <Field label="Istruttore" className={styles.span6}>
                <BGInput value={program.coach_name} onChange={(e) => change((current) => ({ ...current, coach_name: e.target.value }))} maxLength={80} />
              </Field>
              <Field label="Periodo" className={styles.span12} error={showIssues ? datesIssue?.message : undefined}>
                <div className={styles.dateRange}>
                  <BGInput type="date" value={program.starts_at} onChange={(e) => change((current) => ({ ...current, starts_at: e.target.value }))} aria-label="Inizio" />
                  <BGInput type="date" value={program.ends_at} onChange={(e) => change((current) => ({ ...current, ends_at: e.target.value }))} aria-label="Fine" />
                </div>
              </Field>
              <Field label="Note per il cliente" className={styles.span12}>
                <BGTextarea rows={2} value={program.description} onChange={(e) => change((current) => ({ ...current, description: e.target.value }))} maxLength={LIMITS.maxDescription} />
              </Field>
            </div>
          </BGSection>

          <DraftGeneratorPanel
            catalog={catalog}
            level={program.level}
            hasExercises={totals.exercises > 0}
            onLevelChange={(level) => change((current) => ({ ...current, level }))}
            onApply={(draft) => {
              change((current) => ({
                ...current,
                days: draft.days,
                level: draft.level,
                goal: current.goal.trim() ? current.goal : draft.goalLabel,
                description: draft.notes.slice(0, LIMITS.maxDescription),
              }));
              setActiveDayKey(draft.days[0]?.key ?? "");
            }}
          />

          {program.days.map((day, index) => (
            <DayCard
              key={day.key}
              day={day}
              index={index}
              total={program.days.length}
              active={day.key === activeDayKey}
              invalid={issuePaths.has(`day:${day.key}`)}
              invalidExercises={invalidExercises}
              onActivate={() => setActiveDayKey(day.key)}
              onRename={(title) => change((current) => renameDay(current, day.key, title))}
              onMove={(direction) => change((current) => moveDay(current, day.key, direction))}
              onDuplicate={() => change((current) => duplicateDay(current, day.key))}
              onRemove={() => {
                const count = day.exercises.length;
                if (count > 0 && !window.confirm(`Eliminare "${day.title || `Giorno ${index + 1}`}" con ${count} esercizi?`)) return;
                change((current) => removeDay(current, day.key));
                if (day.key === activeDayKey) setActiveDayKey(program.days.find((d) => d.key !== day.key)?.key ?? "");
              }}
              onExerciseChange={(exerciseKey, patch) => change((current) => updateExercise(current, day.key, exerciseKey, patch))}
              onExerciseMove={(exerciseKey, direction) => change((current) => moveExercise(current, day.key, exerciseKey, direction))}
              onExerciseRemove={(exerciseKey) => change((current) => removeExercise(current, day.key, exerciseKey))}
              onExerciseSwap={(exerciseKey, replacement) => change((current) => replaceExercise(current, day.key, exerciseKey, replacement))}
              catalog={catalog}
              level={program.level}
              usedIds={usedExerciseIds}
            />
          ))}

          <ProgramAnalysis program={program} catalog={catalog} />

          <BGButton
            variant="secondary"
            disabled={program.days.length >= LIMITS.maxDays}
            onClick={() => {
              const next = addDay(program);
              change(() => next);
              setActiveDayKey(next.days[next.days.length - 1].key);
            }}
          >
            + Aggiungi giorno
          </BGButton>

          <div className={styles.saveBar}>
            <div className={styles.saveInfo}>
              <strong>{totals.days} {totals.days === 1 ? "giorno" : "giorni"}</strong>
              <span>{totals.exercises} {totals.exercises === 1 ? "esercizio" : "esercizi"}</span>
              {dirty ? <BGStatusBadge tone="warning">Modifiche non salvate</BGStatusBadge> : isNew ? <BGStatusBadge tone="neutral">Nuova scheda</BGStatusBadge> : <BGStatusBadge tone="success">Salvata</BGStatusBadge>}
              {showIssues && issues.length > 0 ? <BGStatusBadge tone="danger">{issues.length} {issues.length === 1 ? "problema" : "problemi"}</BGStatusBadge> : null}
            </div>
            <div className={styles.saveActions}>
              {!isNew && program.program_id && !dirty ? <BGButton variant="secondary" onClick={() => setShareOpen(true)}>Invia al cliente</BGButton> : null}
              {!isNew && program.program_id && !dirty ? <BGButton href={`/training/programs/${program.program_id}/print`} variant="secondary">PDF per il cliente</BGButton> : null}
              <BGButton onClick={() => void save()} disabled={saving}>{saving ? "Salvataggio…" : "Salva scheda"}</BGButton>
            </div>
          </div>
          {showIssues && issues.length > 0 ? (
            <BGCard variant="danger">
              <strong>Da correggere prima di salvare</strong>
              <ul className={styles.issues}>{issues.slice(0, 8).map((issue, i) => <li key={`${issue.path}-${i}`}>{issue.message}</li>)}</ul>
            </BGCard>
          ) : null}
        </div>

        <Catalog
          catalog={catalog}
          program={program}
          activeDayKey={activeDayKey}
          onActiveDayChange={setActiveDayKey}
          onAdd={(exercise) => change((current) => addExercise(current, activeDayKey || current.days[0].key, exercise))}
        />
      </div>
    </div>
  );
}
