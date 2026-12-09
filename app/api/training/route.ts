import { getCurrentAuthContext, withPermission } from "../../lib/server/auth";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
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

// PostgREST enforces its own server-side max row count (currently 1000 on
// this project) regardless of any .limit() requested by the client - with
// 1745 real customers, a plain unpaginated query silently dropped 745 of
// them everywhere this list is used, including the program customer picker
// (staff simply couldn't assign a program to them). Page through with
// .range() to fetch the true full set instead of raising the app-side
// limit, which the server would have ignored anyway.
async function fetchAllCustomers(
  supabase: ReturnType<typeof serverSupabase>,
) {
  const pageSize = 1000;
  const hardCap = 20000;
  const rows: NonNullable<
    Awaited<ReturnType<typeof queryCustomersPage>>["data"]
  > = [];

  for (let from = 0; from < hardCap; from += pageSize) {
    const { data, error } = await queryCustomersPage(supabase, from, pageSize);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) return rows;
  }

  // Every page up to the safety cap was full - that only proves the count
  // is at least the cap, not beyond it (e.g. exactly 20000 rows). Probe one
  // row past it before deciding whether the fetched set is actually
  // incomplete.
  const { data: probe, error: probeError } = await queryCustomersPage(
    supabase,
    hardCap,
    1,
  );
  if (probeError) throw new Error(probeError.message);
  if (!probe || probe.length === 0) return rows;

  throw new Error(
    `Trovati oltre ${hardCap} clienti: paginazione interrotta per sicurezza, aumenta il limite.`,
  );
}

function queryCustomersPage(
  supabase: ReturnType<typeof serverSupabase>,
  from: number,
  pageSize: number,
) {
  return supabase
    .from("customers")
    .select("id, first_name, last_name, email, phone, is_active, status")
    .order("last_name", { ascending: true })
    .order("id", { ascending: true })
    .range(from, from + pageSize - 1);
}

async function listTrainingData() {
  const supabase = serverSupabase();
  const [programs, customers, exercises, sessions, ptClients] = await Promise.all([
    supabase.from("training_programs").select("id, customer_id, pt_client_id, title, description, coach_name, goal, level, is_active, starts_at, ends_at, created_at, customers(first_name,last_name), pt_clients(first_name,last_name)").order("created_at", { ascending: false }),
    fetchAllCustomers(supabase),
    supabase.from("exercises").select("id, name, muscle_group, equipment, difficulty, machine_brand, machine_name, machine_code, thumbnail_url, video_url, instructions, is_active, created_at").order("name", { ascending: true }),
    supabase.from("workout_sessions").select("id, program_id, customer_id, status, started_at, completed_at, created_at").order("created_at", { ascending: false }).limit(50),
    // Clienti PT ancora non iscritti: quando si iscrivono vengono collegati e spariscono da qui.
    supabase.from("pt_clients").select("id, first_name, last_name, email, phone, created_at").eq("is_active", true).is("customer_id", null).order("first_name", { ascending: true }),
  ]);
  const firstError = programs.error || exercises.error || sessions.error || ptClients.error;
  if (firstError) throw new Error(firstError.message);
  return {
    programs: programs.data ?? [],
    customers,
    customers_total: customers.length,
    exercises: exercises.data ?? [],
    sessions: sessions.data ?? [],
    pt_clients: ptClients.data ?? [],
  };
}

async function loadProgram(supabase: ReturnType<typeof serverSupabase>, id: string) {
  const { data, error } = await supabase.from("training_programs").select(PROGRAM_SELECT).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as unknown as ServerProgram | null) ?? null;
}

// Ricerca clienti per il builder: evita di caricare tutti i 1800+ iscritti nel browser.
// Ogni parola della ricerca deve comparire in almeno uno tra nome, cognome, email, telefono.
async function searchCustomers(rawQuery: string) {
  const tokens = rawQuery
    .slice(0, 60)
    .replace(/[%,()*\\"'`:;]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 0)
    .slice(0, 3);
  if (tokens.join("").length < 2) return [];
  let query = serverSupabase()
    .from("customers")
    .select("id, first_name, last_name, email, phone")
    .eq("is_active", true);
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
  const tokens = rawQuery
    .slice(0, 60)
    .replace(/[%,()*\\"'`:;]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 0)
    .slice(0, 3);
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
    if (params.get("scope") === "catalog") {
      // PostgREST taglia a 1000 righe per richiesta: si legge a pagine così il catalogo non viene troncato in silenzio.
      const supabase = serverSupabase();
      const data: JsonRecord[] = [];
      for (let from = 0; from < 10000; from += 1000) {
        const { data: page, error } = await supabase
          .from("exercises")
          .select("id, name, muscle_group, equipment, difficulty, thumbnail_url, video_url, category, mechanics, complex:metadata->>complex")
          .eq("is_active", true)
          .order("name", { ascending: true })
          .order("id", { ascending: true })
          .range(from, from + 999);
        if (error) throw new Error(error.message);
        data.push(...(page ?? []));
        if (!page || page.length < 1000) break;
      }
      const { staffName } = await getCurrentAuthContext();
      return NextResponse.json({ ok: true, exercises: data, staff_name: staffName });
    }
    const programId = params.get("program");
    if (programId !== null) {
      if (!isUuid(programId)) return fail("Identificativo programma non valido", 400);
      const program = await loadProgram(serverSupabase(), programId);
      if (!program) return fail("Programma non trovato", 404);
      return NextResponse.json({ ok: true, program: fromServerProgram(program) });
    }
    return NextResponse.json({ ok: true, data: await listTrainingData() });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Errore lettura Training");
  }
}

async function handlePOST(request: NextRequest) {
  try {
    const supabase = serverSupabase();
    const body = (await request.json()) as JsonRecord;
    const action = String(body.action || "");
    if (action === "create-program") {
      const { data, error } = await supabase.rpc("create_training_program_atomic", { payload: body.payload });
      if (error) return fail(`RPC atomica create_training_program_atomic non disponibile o fallita: ${error.message}`, 409);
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
      if (error) return fail(`Salvataggio non riuscito: ${error.message}`, 409);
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
    if (action === "save-exercise") {
      const payload = body.payload as JsonRecord | undefined;
      if (!payload?.name || typeof payload.name !== "string") return fail("Nome esercizio obbligatorio", 400);
      const { data, error } = await supabase.from("exercises").insert(payload).select("*").single();
      if (error) return fail(error.message, 400);
      return NextResponse.json({ ok: true, data });
    }
    if (action === "toggle") {
      const table = String(body.table || "");
      if (!["training_programs", "exercises"].includes(table)) return fail("Tabella non consentita", 400);
      const { error } = await supabase.from(table).update({ is_active: Boolean(body.is_active) }).eq("id", String(body.id || ""));
      if (error) return fail(error.message, 400);
      return NextResponse.json({ ok: true });
    }
    return fail("Azione training non supportata", 400);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Errore mutazione Training");
  }
}

export const GET = withPermission("manage_training", handleGET);

export const POST = withPermission("manage_training", handlePOST);
