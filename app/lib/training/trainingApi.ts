"use client";

import { useCallback, useEffect, useState } from "react";

import type { CatalogExercise } from "./programModel";

type ApiResult<T> = { ok?: boolean; error?: string } & T;

async function readJson<T>(response: Response): Promise<ApiResult<T>> {
  const result = (await response.json().catch(() => null)) as ApiResult<T> | null;
  if (!response.ok || !result?.ok) throw new Error(result?.error || "Operazione Training non riuscita. Riprova.");
  return result;
}

/** Legge un dato di Training. `query` e' la parte dopo il "?", per esempio `view=programs&owner=...`. */
export async function trainingGet<T>(query: string): Promise<T> {
  return readJson<T>(await fetch(`/api/training?${query}`, { cache: "no-store" }));
}

export async function trainingPost<T>(payload: Record<string, unknown>): Promise<T> {
  return readJson<T>(
    await fetch("/api/training", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }),
  );
}

/**
 * Carica i dati di una schermata. Cambiando `query` riparte la lettura tenendo a video i dati precedenti
 * (niente schermo vuoto che lampeggia mentre si cerca) e le risposte arrivate in ritardo vengono scartate.
 */
export function useTrainingQuery<T>(query: string | null) {
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null }>({ key: "", data: null, error: null });
  const key = query === null ? null : `${tick}:${query}`;

  useEffect(() => {
    if (query === null || key === null) return;
    let alive = true;
    trainingGet<{ data: T }>(query)
      .then((result) => { if (alive) setState({ key, data: result.data, error: null }); })
      .catch((e) => { if (alive) setState((previous) => ({ key, data: previous.data, error: e instanceof Error ? e.message : "Errore caricamento Training" })); });
    return () => { alive = false; };
  }, [query, key]);

  const reload = useCallback(() => setTick((value) => value + 1), []);
  return { data: state.data, error: state.error, loading: key !== null && state.key !== key, reload };
}

// ---- Catalogo per il builder -------------------------------------------------------------------------------
// Il catalogo cambia di rado ma pesa: riaprendo il builder o passando da una scheda all'altra non si riscarica.
// Dopo ogni modifica dalla libreria si invalida, e comunque scade dopo 5 minuti.

type CatalogPayload = { exercises: CatalogExercise[]; staff_name?: string };
const CATALOG_TTL_MS = 5 * 60 * 1000;
let catalogCache: { at: number; promise: Promise<CatalogPayload> } | null = null;

export function invalidateCatalog() {
  catalogCache = null;
}

export function loadCatalog(force = false): Promise<CatalogPayload> {
  if (!force && catalogCache && Date.now() - catalogCache.at < CATALOG_TTL_MS) return catalogCache.promise;
  const promise = trainingGet<CatalogPayload>("scope=catalog");
  const entry = { at: Date.now(), promise };
  catalogCache = entry;
  // Una lettura fallita non resta in cache: il tentativo successivo riparte da capo.
  promise.catch(() => { if (catalogCache === entry) catalogCache = null; });
  return promise;
}
