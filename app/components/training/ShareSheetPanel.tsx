"use client";

import { useEffect, useState } from "react";

import { BGButton, BGCard, BGInput } from "@/components/bodygate-ui";
import { formatDate } from "../../lib/training/sheetFormat";
import { shareMessage } from "../../lib/training/shareLink";

import styles from "./training-ui.module.css";

type Props = { programId: string; customerName: string; onClose: () => void };
type Result = { ok?: boolean; error?: string; active?: boolean; expires_at?: string | null; url?: string };

async function call(method: "GET" | "POST" | "DELETE", programId: string): Promise<Result> {
  const response = await fetch(method === "GET" ? `/api/training/share?program=${encodeURIComponent(programId)}` : "/api/training/share", {
    method,
    cache: "no-store",
    headers: method === "GET" ? undefined : { "Content-Type": "application/json" },
    body: method === "GET" ? undefined : JSON.stringify({ program_id: programId }),
  });
  const result = (await response.json().catch(() => null)) as Result | null;
  if (!response.ok || !result?.ok) throw new Error(result?.error || "Operazione non riuscita. Riprova.");
  return result;
}

export default function ShareSheetPanel({ programId, customerName, onClose }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existing, setExisting] = useState<string | null | undefined>(undefined);
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    call("GET", programId)
      .then((result) => { if (!cancelled) setExisting(result.active ? result.expires_at ?? "" : null); })
      .catch(() => { if (!cancelled) setExisting(null); });
    return () => { cancelled = true; };
  }, [programId]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Operazione non riuscita. Riprova.");
    } finally {
      setBusy(false);
    }
  }

  const create = () => run(async () => {
    const result = await call("POST", programId);
    setUrl(result.url ?? "");
    setExisting(result.expires_at ?? "");
    setCopied(false);
  });

  const revoke = () => run(async () => {
    await call("DELETE", programId);
    setUrl("");
    setExisting(null);
  });

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setError("Non riesco a copiare in automatico: seleziona il link e copialo a mano.");
    }
  }

  const whatsapp = `https://wa.me/?text=${encodeURIComponent(shareMessage(customerName, url))}`;

  return (
    <BGCard>
      <div className={styles.sharePanel}>
        <div className={styles.shareHead}>
          <strong>Invia la scheda al cliente</strong>
          <BGButton variant="secondary" onClick={onClose}>Chiudi</BGButton>
        </div>
        <p className={styles.shareText}>
          Il cliente apre la scheda dal telefono, con le immagini degli esercizi, senza dover accedere a BodyGate. Chi ha il link la può vedere: mandalo solo al cliente.
        </p>

        {url ? (
          <>
            <BGInput readOnly value={url} aria-label="Link della scheda" onFocus={(e) => e.currentTarget.select()} />
            <div className={styles.shareActions}>
              <BGButton onClick={() => void copy()}>{copied ? "Link copiato ✓" : "Copia link"}</BGButton>
              <BGButton variant="secondary" onClick={() => window.open(whatsapp, "_blank", "noopener,noreferrer")}>Apri WhatsApp</BGButton>
            </div>
          </>
        ) : (
          <div className={styles.shareActions}>
            <BGButton onClick={() => void create()} disabled={busy || existing === undefined}>
              {busy ? "Un attimo…" : existing ? "Crea un nuovo link" : "Crea il link"}
            </BGButton>
          </div>
        )}

        {existing !== undefined && existing !== null ? (
          <p className={styles.shareText}>
            Link attivo{existing ? ` fino al ${formatDate(existing)}` : ""}.{" "}
            {url ? "" : "Crearne uno nuovo disattiva quello vecchio. "}
            <button type="button" className={styles.shareLink} onClick={() => void revoke()} disabled={busy}>Disattiva il link</button>
          </p>
        ) : null}

        {error ? <p className={styles.shareError} role="alert">{error}</p> : null}
      </div>
    </BGCard>
  );
}
