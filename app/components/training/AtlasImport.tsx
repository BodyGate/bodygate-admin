"use client";

import { useCallback, useEffect, useState } from "react";
import { BGButton, BGCard, BGStatusBadge } from "@/components/bodygate-ui";
import styles from "./training-ui.module.css";

type Status = { configured: boolean; total: number; imported: number };
type Phase = "loading" | "ready" | "running" | "error";

async function call(init?: RequestInit) {
  const response = await fetch("/api/training/import-atlas", { cache: "no-store", ...init });
  const json = await response.json().catch(() => ({}));
  if (!response.ok || json.ok === false) {
    const detail = Array.isArray(json.problems) && json.problems.length ? ` (${json.problems.slice(0, 2).join("; ")})` : "";
    throw new Error(`${json.error ?? "Errore di importazione"}${detail}`);
  }
  return json;
}

/** Porta in BodyGate gli esercizi e i video della libreria Atlas, a blocchi, senza doppioni. */
export default function AtlasImport({ onDone }: { onDone: () => void }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    try {
      const json = await call();
      setStatus({ configured: Boolean(json.configured), total: json.total ?? 0, imported: json.imported ?? 0 });
      setPhase("ready");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Errore");
      setPhase("error");
    }
  }, []);

  useEffect(() => {
    let alive = true;
    call()
      .then((json) => {
        if (!alive) return;
        setStatus({ configured: Boolean(json.configured), total: json.total ?? 0, imported: json.imported ?? 0 });
        setPhase("ready");
      })
      .catch((error) => {
        if (!alive) return;
        setMessage(error instanceof Error ? error.message : "Errore");
        setPhase("error");
      });
    return () => { alive = false; };
  }, []);

  const run = async () => {
    setPhase("running");
    setMessage("");
    let offset = 0;
    try {
      for (;;) {
        const json = await call({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ offset }) });
        offset = json.next;
        setProgress(offset);
        if (json.done) break;
      }
      await refresh();
      onDone();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Errore");
      setPhase("error");
    }
  };

  if (phase === "loading" || !status) return phase === "error" ? <BGCard><p className={styles.countNote}>Importazione da Atlas non disponibile: {message}</p></BGCard> : null;
  if (!status.configured) {
    return (
      <BGCard>
        <p className={styles.countNote}>
          Per importare la libreria di Atlas aggiungi su Vercel le variabili <strong>ATLAS_SUPABASE_URL</strong> e <strong>ATLAS_SERVICE_ROLE_KEY</strong> del progetto client-base-app, poi ricarica la pagina.
        </p>
      </BGCard>
    );
  }
  const complete = status.imported >= status.total && status.total > 0;
  return (
    <BGCard>
      <div className={styles.toolbar}>
        <div className={styles.toolbarSearch}>
          <strong>Libreria Atlas</strong>{" "}
          <BGStatusBadge tone={complete ? "success" : "warning"}>{status.imported} di {status.total} importati</BGStatusBadge>
          {phase === "running" ? <p className={styles.countNote}>Importazione in corso: {progress} di {status.total}. Non chiudere la pagina.</p> : null}
          {phase === "error" ? <p className={styles.countNote} role="alert">{message} Puoi riprovare: riparte senza creare doppioni.</p> : null}
        </div>
        <BGButton variant={complete ? "secondary" : "primary"} disabled={phase === "running"} onClick={run}>
          {phase === "running" ? "Importazione…" : complete ? "Ricontrolla" : "Importa da Atlas"}
        </BGButton>
      </div>
    </BGCard>
  );
}
