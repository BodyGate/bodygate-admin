"use client";

import { useState } from "react";

import { BGButton, BGInput } from "@/components/bodygate-ui";
import { checkPtClient } from "../../lib/training/programModel";

import styles from "./training-ui.module.css";

export type PtClientRef = { id: string; name: string };

/** Crea un cliente PT: persona seguita da un istruttore che non e' iscritta in palestra. Basta il nome. */
export default function PtClientForm({ onCreated, onCancel }: { onCreated: (client: PtClientRef) => void; onCancel: () => void }) {
  const [values, setValues] = useState({ first_name: "", last_name: "", phone: "", email: "" });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (key: keyof typeof values) => (event: React.ChangeEvent<HTMLInputElement>) => setValues((current) => ({ ...current, [key]: event.target.value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const checked = checkPtClient(values);
    if (!checked.ok) { setError(checked.error); return; }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/training", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "create-pt-client", client: checked.value }),
      });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string; client?: { id: string; first_name: string; last_name: string | null } } | null;
      if (!response.ok || !result?.ok || !result.client) throw new Error(result?.error || "Impossibile salvare il cliente. Riprova.");
      onCreated({ id: result.client.id, name: `${result.client.first_name} ${result.client.last_name ?? ""}`.trim() });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossibile salvare il cliente. Riprova.");
      setSaving(false);
    }
  }

  return (
    <form className={styles.ptForm} onSubmit={submit} noValidate>
      <p className={styles.ptFormHint}>Cliente PT: non serve iscriverlo in palestra. Se si iscrive in futuro, lo colleghi e le sue schede lo seguono.</p>
      <div className={styles.ptFormGrid}>
        <label className={styles.ptFormField}>
          <span className={styles.fieldLabel}>Nome</span>
          <BGInput value={values.first_name} onChange={set("first_name")} maxLength={60} autoComplete="off" autoFocus />
        </label>
        <label className={styles.ptFormField}>
          <span className={styles.fieldLabel}>Cognome</span>
          <BGInput value={values.last_name} onChange={set("last_name")} maxLength={60} autoComplete="off" />
        </label>
        <label className={styles.ptFormField}>
          <span className={styles.fieldLabel}>Telefono (facoltativo)</span>
          <BGInput type="tel" value={values.phone} onChange={set("phone")} maxLength={30} autoComplete="off" />
        </label>
        <label className={styles.ptFormField}>
          <span className={styles.fieldLabel}>Email (facoltativa)</span>
          <BGInput type="email" value={values.email} onChange={set("email")} maxLength={120} autoComplete="off" />
        </label>
      </div>
      {error ? <p className={styles.shareError} role="alert">{error}</p> : null}
      <div className={styles.shareActions}>
        <BGButton type="submit" disabled={saving}>{saving ? "Salvataggio…" : "Salva cliente"}</BGButton>
        <BGButton variant="secondary" onClick={onCancel} disabled={saving}>Annulla</BGButton>
      </div>
    </form>
  );
}
