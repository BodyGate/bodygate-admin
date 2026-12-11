import { getCurrentAuthContext, withPermission } from "../../lib/server/auth";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { slugify } from "../../../scripts/lib/atlasExerciseMap.mjs";
import { checkExercise, findDuplicate, mergeEquipment, sameIdentity } from "../../lib/training/exerciseModel";
import {
  PROGRAM_SELECT,
  checkPtClient,
  fromServerProgram,
  isUuid,
  toPayload,
  validateProgram,
  type BuilderProgram,
  type ServerProgram,
} from "../../lib/training/programModel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type JsonRecord = Record<string, unknown>;

function serverSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Configurazione Supabase server mancante");
  return createClient(url, key, { auth: { persistSession: false } });
}

function fail(message: string, status = 500) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

// Gli errori imprevisti (database, rete) si registrano sul server: chi usa l'app legge solo una frase chiara, mai il testo tecnico.
function unexpected(error: unknown, userMessage: string) {
  console.error("[training]", error);
  return fail(userMessage, 500);
}

type Db = ReturnType<typeof serverSupabase>;

// PostgREST taglia a 1000 righe per richiesta, qualunque .limit() chieda il client: gli elenchi grandi (catalogo
// esercizi) si leggono a pagine con .range(), altrimenti le righe oltre la mille sparirebbero senza errori.
const PAGE = 1000;

const PROGRAM_LIST_SELECT =
  "id, customer_id, pt_client_id, title, coach_name, goal, level, is_active, created_at, customers(first_name,last_name), pt_clients(first_name,last_name)";
const PROGRAM_LIST_LIMIT = 500;
const CLIENT_PAGE = 50;

// Campi completi di un esercizio, per il dettaglio e per il form di modifica.
const EXERCISE_DETAIL_SELECT =
  "id, name, category, mechanics, muscle_group, equipment, difficulty, thumbnail_url, video_url, instructions, machine_brand, machine_name, machine_code, is_active, source:metadata->>source";

// Ogni schermata chiede solo quello che mostra: prima ogni pagina scaricava tutto (1800 clienti, tutto il catalogo
// con le istruzioni, tutte le schede) a ogni apertura.
async function dashboardData(supabase: Db) {
  const head = { count: "exact" as const, head: true };
  const [customers, programs, activePrograms, exercises, sessions, latest] = await Promise.all([
    supabase.from("customers").select("id", head),
    supabase.from("training_programs").select("id", head),
    supabase.from("training_programs").select("id", head).or("is_active.is.null,is_active.eq.true"),
    supabase.from("exercises").select("id", head).eq("is_active", true),
    supabase.from("workout_sessions").select("id", head),
    supabase.from("training_programs").select(PROGRAM_LIST_SELECT).order("created_at", { ascending: false }).limit(5),
  ]);
  const firstError = [customers, programs, activePrograms, exercises, sessions, latest].find((result) => result.error)?.error;
  if (firstError) throw new Error(firstError.message);
  return {
    counts: {
      customers: customers.count ?? 0,
      programs: programs.count ?? 0,
      active_programs: activePrograms.count ?? 0,
      exercises: exercises.count ?? 0,
      sessions: sessions.count ?? 0,
    },
    programs: latest.data ?? [],
  };
}

// Schede di tutti, oppure solo quelle di un cliente (iscritto o PT) se `ownerId` e' indicato: e' lo storico del cliente.
async function programsData(supabase: Db, ownerId: string | null) {
  let query = supabase.from("training_programs").select(PROGRAM_LIST_SELECT, { count: "exact" }).order("created_at", { ascending: false }).limit(PROGRAM_LIST_LIMIT);
  if (ownerId) query = query.or(`customer_id.eq.${ownerId},pt_client_id.eq.${ownerId}`);
  const { data, error, count } = await query;
  if (error) throw new Error(error.message);

  let owner: { id: string; kind: "customer" | "pt"; first_name: string | null; last_name: string | null } | null = null;
  if (ownerId) {
    const [customer, ptClient] = await Promise.all([
      supabase.from("customers").select("id, first_name, last_name").eq("id", ownerId).maybeSingle(),
      supabase.from("pt_clients").select("id, first_name, last_name").eq("id", ownerId).maybeSingle(),
    ]);
    if (customer.error) throw new Error(customer.error.message);
    if (ptClient.error) throw new Error(ptClient.error.message);
    if (customer.data) owner = { ...customer.data, kind: "customer" };
    else if (ptClient.data) owner = { ...ptClient.data, kind: "pt" };
  }
  return { programs: data ?? [], total: count ?? data?.length ?? 0, owner };
}

// Ogni parola della ricerca deve comparire in almeno uno tra nome, cognome, email, telefono.
function searchTokens(rawQuery: string) {
  return rawQuery
    .slice(0, 60)
    .replace(/[%,()*\\"'`:;]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 0)
    .slice(0, 3);
}

const CUSTOMER_COLUMNS = "id, first_name, last_name, email, phone, is_active, status";

// Elenco atleti a pagine di 50, con ricerca fatta dal database: non si scaricano piu' tutti gli iscritti nel browser.
async function clientsData(supabase: Db, rawQuery: string, offset: number) {
  let query = supabase.from("customers").select(CUSTOMER_COLUMNS, { count: "exact" });
  for (const token of searchTokens(rawQuery)) {
    const like = `%${token}%`;
    query = query.or(`first_name.ilike.${like},last_name.ilike.${like},email.ilike.${like},phone.ilike.${like}`);
  }
  const first = offset === 0;
  const [page, ptClients] = await Promise.all([
    query.order("last_name", { ascending: true }).order("id", { ascending: true }).range(offset, offset + CLIENT_PAGE - 1),
    // Clienti PT ancora non iscritti: quando si iscrivono vengono collegati e spariscono da qui. Servono solo alla prima pagina.
    first
      ? supabase.from("pt_clients").select("id, first_name, last_name, email, phone, created_at").eq("is_active", true).is("customer_id", null).order("first_name", { ascending: true })
      : Promise.resolve({ data: [] as JsonRecord[], error: null }),
  ]);
  if (page.error) throw new Error(page.error.message);
  if (ptClients.error) throw new Error(ptClients.error.message);

  // Quante schede ha ciascun cliente mostrato (solo per loro, non per tutti).
  const customerIds = (page.data ?? []).map((row) => row.id as string);
  const ptIds = (ptClients.data ?? []).map((row) => row.id as string);
  const [byCustomer, byPt] = await Promise.all([
    customerIds.length ? supabase.from("training_programs").select("customer_id").in("customer_id", customerIds) : Promise.resolve({ data: [], error: null }),
    ptIds.length ? supabase.from("training_programs").select("pt_client_id").in("pt_client_id", ptIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (byCustomer.error) throw new Error(byCustomer.error.message);
  if (byPt.error) throw new Error(byPt.error.message);
  const program_counts: Record<string, number> = {};
  for (const row of byCustomer.data ?? []) program_counts[row.customer_id as string] = (program_counts[row.customer_id as string] ?? 0) + 1;
  for (const row of byPt.data ?? []) program_counts[row.pt_client_id as string] = (program_counts[row.pt_client_id as string] ?? 0) + 1;

  return { customers: page.data ?? [], total: page.count ?? 0, pt_clients: ptClients.data ?? [], program_counts, page_size: CLIENT_PAGE };
}

// Libreria: tutte le righe (anche archiviate, per il filtro), ma senza istruzioni e testi lunghi.
async function readExercises(supabase: Db, select: string, activeOnly: boolean) {
  const rows: JsonRecord[] = [];
  for (let from = 0; from < 10000; from += PAGE) {
    let query = supabase.from("exercises").select(select);
    if (activeOnly) query = query.eq("is_active", true);
    const { data: page, error } = await query.order("name", { ascending: true }).order("id", { ascending: true }).range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...((page ?? []) as unknown as JsonRecord[]));
    if (!page || page.length < PAGE) break;
  }
  return rows;
}

async function sessionsData(supabase: Db) {
  const { data, error } = await supabase.from("workout_sessions").select("id, program_id, customer_id, status, started_at, completed_at, created_at").order("created_at", { ascending: false }).limit(50);
  if (error) throw new Error(error.message);
  return data ?? [];
}

async function loadProgram(supabase: ReturnType<typeof serverSupabase>, id: string) {
  const { data, error } = await supabase.from("training_programs").select(PROGRAM_SELECT).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as unknown as ServerProgram | null) ?? null;
}

// Ricerca clienti per il builder (selettore del cliente nella scheda): solo iscritti attivi, i primi 10.
async function searchCustomers(rawQuery: string) {
  const tokens = searchTokens(rawQuery);
  if (tokens.join("").length < 2) return [];
  let query = serverSupabase().from("customers").select("id, first_name, last_name, email, phone").eq("is_active", true);
  for (const token of tokens) {
    const like = `%${token}%`;
    query = query.or(`first_name.ilike.${like},last_name.ilike.${like},email.ilike.${like},phone.ilike.${like}`);
  }
  const { data, error } = await query.order("last_name", { ascending: true }).limit(10);
  if (error) throw new Error(error.message);
  return data ?? [];
}

// Clienti PT non iscritti: stessa ricerca per parole degli iscritti.
async function searchPtClients(rawQuery: string) {
  const tokens = searchTokens(rawQuery);
  if (tokens.join("").length < 2) return [];
  let query = serverSupabase().from("pt_clients").select("id, first_name, last_name, email, phone").eq("is_active", true).is("customer_id", null);
  for (const token of tokens) {
    const like = `%${token}%`;
    query = query.or(`first_name.ilike.${like},last_name.ilike.${like},email.ilike.${like},phone.ilike.${like}`);
  }
  const { data, error } = await query.order("first_name", { ascending: true }).limit(10);
  if (error) throw new Error(error.message);
  return data ?? [];
}

async function handleGET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const customerQuery = params.get("customers");
    if (customerQuery !== null) {
      const [customers, pt_clients] = await Promise.all([searchCustomers(customerQuery), searchPtClients(customerQuery)]);
      return NextResponse.json({ ok: true, customers, pt_clients });
    }
    const supabase = serverSupabase();
    if (params.get("scope") === "catalog") {
      // Catalogo per comporre le schede: solo esercizi attivi, con i dati che servono alla bozza automatica.
      const exercises = await readExercises(supabase, "id, name, muscle_group, equipment, difficulty, thumbnail_url, video_url, category, mechanics, complex:metadata->>complex", true);
      const { staffName } = await getCurrentAuthContext();
      return NextResponse.json({ ok: true, exercises, staff_name: staffName });
    }
    const exerciseId = params.get("exercise");
    if (exerciseId !== null) {
      if (!isUuid(exerciseId)) return fail("Identificativo esercizio non valido", 400);
      const { data, error } = await supabase.from("exercises").select(EXERCISE_DETAIL_SELECT).eq("id", exerciseId).maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return fail("Esercizio non trovato", 404);
      return NextResponse.json({ ok: true, data: { exercise: data } });
    }
    const programId = params.get("program");
    if (programId !== null) {
      if (!isUuid(programId)) return fail("Identificativo programma non valido", 400);
      const program = await loadProgram(serverSupabase(), programId);
      if (!program) return fail("Programma non trovato", 404);
      return NextResponse.json({ ok: true, program: fromServerProgram(program) });
    }
    const view = params.get("view");
    if (view === "dashboard") return NextResponse.json({ ok: true, data: await dashboardData(supabase) });
    if (view === "programs") {
      const owner = params.get("owner");
      if (owner !== null && !isUuid(owner)) return fail("Identificativo cliente non valido", 400);
      return NextResponse.json({ ok: true, data: await programsData(supabase, owner) });
    }
    if (view === "clients") {
      const offset = Math.max(0, Math.floor(Number(params.get("offset")) || 0));
      return NextResponse.json({ ok: true, data: await clientsData(supabase, params.get("q") ?? "", offset) });
    }
    if (view === "library") {
      const exercises = await readExercises(supabase, "id, name, muscle_group, equipment, difficulty, thumbnail_url, video_url, is_active", false);
      return NextResponse.json({ ok: true, data: { exercises } });
    }
    if (view === "sessions") return NextResponse.json({ ok: true, data: { sessions: await sessionsData(supabase) } });
    return fail("Richiesta Training non valida", 400);
  } catch (error) {
    return unexpected(error, "Non sono riuscito a caricare i dati. Riprova tra qualche istante.");
  }
}

async function handlePOST(request: NextRequest) {
  try {
    const supabase = serverSupabase();
    const body = (await request.json()) as JsonRecord;
    const action = String(body.action || "");
    if (action === "create-program") {
      const { data, error } = await supabase.rpc("create_training_program_atomic", { payload: body.payload });
      if (error) return unexpected(error, "Impossibile creare la scheda. Riprova.");
      return NextResponse.json({ ok: true, data });
    }
    if (action === "save-program") {
      const program = body.program as BuilderProgram | undefined;
      if (!program || typeof program !== "object") return fail("Scheda mancante", 400);
      const issues = validateProgram(program);
      if (issues.length) return NextResponse.json({ ok: false, error: issues[0].message, issues }, { status: 400 });
      const payload = toPayload(program);
      if (!payload.coach_name) payload.coach_name = (await getCurrentAuthContext()).staffName;
      const { data, error } = await supabase.rpc("save_training_program_atomic", { payload });
      if (error) return unexpected(error, "Non sono riuscito a salvare la scheda. Riprova: se continua, avvisa l'amministratore.");
      return NextResponse.json({ ok: true, id: data });
    }
    if (action === "create-pt-client") {
      const checked = checkPtClient((body.client ?? {}) as JsonRecord);
      if (!checked.ok) return fail(checked.error, 400);
      const { staffName } = await getCurrentAuthContext();
      const { first_name, last_name, phone, email } = checked.value;
      const { data, error } = await supabase
        .from("pt_clients")
        .insert({ first_name, last_name: last_name || null, phone: phone || null, email: email || null, created_by: staffName })
        .select("id, first_name, last_name")
        .single();
      if (error) return fail("Impossibile salvare il cliente. Riprova.", 500);
      return NextResponse.json({ ok: true, client: data });
    }
    if (action === "link-pt-client") {
      // Il cliente PT si e' iscritto: le sue schede passano all'iscritto e non compare piu' tra i PT.
      const ptClientId = String(body.pt_client_id || "");
      const customerId = String(body.customer_id || "");
      if (!isUuid(ptClientId) || !isUuid(customerId)) return fail("Cliente non valido", 400);
      const { data: customer, error: customerError } = await supabase.from("customers").select("id").eq("id", customerId).maybeSingle();
      if (customerError) return fail("Lettura iscritto non riuscita.", 500);
      if (!customer) return fail("Iscritto non trovato.", 404);
      const { error: moveError } = await supabase.from("training_programs").update({ customer_id: customerId, pt_client_id: null }).eq("pt_client_id", ptClientId);
      if (moveError) return fail("Non sono riuscito a spostare le schede. Riprova.", 500);
      const { error: linkError } = await supabase.from("pt_clients").update({ customer_id: customerId, is_active: false }).eq("id", ptClientId);
      if (linkError) return fail("Schede spostate, ma il collegamento non e' stato salvato. Riprova.", 500);
      return NextResponse.json({ ok: true });
    }
    if (action === "create-exercise" || action === "update-exercise") {
      const checked = checkExercise((body.exercise ?? {}) as JsonRecord);
      if (!checked.ok) return fail(checked.error, 400);
      const value = checked.value;
      const creating = action === "create-exercise";
      const id = creating ? "" : String(body.id || "");
      if (!creating && !isUuid(id)) return fail("Identificativo esercizio non valido", 400);

      type ExistingExercise = { name: string; equipment: string[] | null; metadata: JsonRecord | null };
      let current: ExistingExercise | null = null;
      if (!creating) {
        const { data, error } = await supabase.from("exercises").select("name, equipment, metadata").eq("id", id).maybeSingle();
        if (error) throw new Error(error.message);
        if (!data) return fail("Esercizio non trovato", 404);
        current = data as ExistingExercise;
      }
      const equipment = mergeEquipment(value.equipment, current?.equipment);

      // Stesso nome e stessi attrezzi di un altro esercizio: quasi sempre un doppio clic o un doppione involontario.
      // Modificando un esercizio senza cambiare nome e attrezzi il controllo non serve (il catalogo ha gia' omonimi con video diversi).
      if (creating || !current || !sameIdentity(value.name, equipment, current)) {
        const escaped = value.name.replace(/[\\%_]/g, (char) => `\\${char}`);
        const { data: same, error: sameError } = await supabase.from("exercises").select("id, name, equipment").ilike("name", escaped).limit(20);
        if (sameError) throw new Error(sameError.message);
        const twin = findDuplicate((same ?? []) as { id: string; name: string; equipment: string[] | null }[], value.name, equipment, id || undefined);
        if (twin) return fail(`«${twin.name}» è già in libreria con lo stesso attrezzo. Se è una variante, cambia il nome.`, 409);
      }

      if (creating) {
        const { data: last, error: lastError } = await supabase.from("exercises").select("display_order").order("display_order", { ascending: false }).limit(1).maybeSingle();
        if (lastError) throw new Error(lastError.message);
        const slug = `custom-${slugify(value.name)}-${Date.now().toString(36)}`.slice(0, 250);
        const { data, error } = await supabase
          .from("exercises")
          .insert({
            name: value.name, slug, category: value.category, mechanics: value.mechanics, difficulty: value.difficulty,
            muscle_group: value.muscle_group, equipment, instructions: value.instructions,
            display_order: ((last?.display_order as number | undefined) ?? 0) + 1,
            metadata: { source: "custom", complex: false }, is_active: true,
          })
          .select(EXERCISE_DETAIL_SELECT)
          .single();
        if (error) return unexpected(error, "Impossibile salvare l'esercizio. Riprova.");
        return NextResponse.json({ ok: true, exercise: data });
      }

      // `staff_edited` protegge la riga dalla reimportazione di Atlas, che altrimenti riscriverebbe nome e dati.
      const metadata = { ...(current?.metadata ?? {}), staff_edited: true };
      const { data, error } = await supabase
        .from("exercises")
        .update({
          name: value.name, category: value.category, mechanics: value.mechanics, difficulty: value.difficulty,
          muscle_group: value.muscle_group, equipment, instructions: value.instructions, metadata, updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .select(EXERCISE_DETAIL_SELECT)
        .single();
      if (error) return unexpected(error, "Impossibile salvare le modifiche. Riprova.");
      return NextResponse.json({ ok: true, exercise: data });
    }
    if (action === "toggle") {
      const table = String(body.table || "");
      if (!["training_programs", "exercises"].includes(table)) return fail("Tabella non consentita", 400);
      const { error } = await supabase.from(table).update({ is_active: Boolean(body.is_active) }).eq("id", String(body.id || ""));
      if (error) return unexpected(error, "Operazione non riuscita. Riprova tra qualche istante.");
      return NextResponse.json({ ok: true });
    }
    return fail("Azione training non supportata", 400);
  } catch (error) {
    return unexpected(error, "Operazione non riuscita. Riprova tra qualche istante.");
  }
}

export const GET = withPermission("manage_training", handleGET);

export const POST = withPermission("manage_training", handlePOST);
