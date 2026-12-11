"use client";

import { useState } from "react";

import { BGButton, BGEmptyState, BGListRow, BGSection, BGStatusBadge } from "@/components/bodygate-ui";

import CustomerField from "./CustomerField";
import PtClientForm from "./PtClientForm";
import styles from "./training-ui.module.css";
import { personName } from "../../lib/training/programModel";

export type PtClientRow = { id: string; first_name: string; last_name: string | null; email: string | null; phone: string | null };

const nameOf = (client: PtClientRow) => personName(client) || "Cliente senza nome";

/** Elenco dei clienti PT non iscritti in palestra, con creazione e collegamento a un iscritto. */
export default function PtClientsSection({ clients: serverClients, programCounts, onReload }: { clients: PtClientRow[]; programCounts: Map<string, number>; onReload: () => void }) {
  const [creating, setCreating] = useState(false);
  const [linkingId, setLinkingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Mostra subito i clienti appena creati/collegati, senza aspettare il ricaricamento completo dei dati.
  const [added, setAdded] = useState<PtClientRow[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const clients = [...serverClients, ...added.filter((a) => !serverClients.some((c) => c.id === a.id))].filter((c) => !removed.includes(c.id));

  async function link(ptClientId: string, customerId: string) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/training", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "link-pt-client", pt_client_id: ptClientId, customer_id: customerId }),
      });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !result?.ok) throw new Error(result?.error || "Collegamento non riuscito. Riprova.");
      setLinkingId(null);
      setRemoved((current) => [...current, ptClientId]);
      onReload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Collegamento non riuscito. Riprova.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <BGSection
      title="Clienti PT"
      description={clients.length === 1 ? "1 cliente non iscritto in palestra" : `${clients.length} clienti non iscritti in palestra`}
      actions={creating ? undefined : <BGButton variant="secondary" onClick={() => setCreating(true)}>Nuovo cliente PT</BGButton>}
    >
      {creating ? <PtClientForm onCancel={() => setCreating(false)} onCreated={(created) => { setCreating(false); setAdded((current) => [...current, { id: created.id, first_name: created.name, last_name: null, email: null, phone: null }]); onReload(); }} /> : null}
      {error ? <p className={styles.shareError} role="alert">{error}</p> : null}
      {clients.length === 0 && !creating ? (
        <BGEmptyState title="Nessun cliente PT" description="Aggiungi chi alleni senza che sia iscritto in palestra: basta il nome." />
      ) : (
        clients.map((client) => {
          const count = programCounts.get(client.id) ?? 0;
          return (
            <div key={client.id}>
              <BGListRow
                title={nameOf(client)}
                meta={client.phone || client.email || "Nessun contatto"}
                actions={
                  <>
                    {count > 0 ? (
                      <BGButton variant="secondary" href={`/training/programs?owner=${client.id}`}>{count === 1 ? "1 scheda" : `${count} schede`}</BGButton>
                    ) : (
                      <BGStatusBadge tone="neutral">Nessuna scheda</BGStatusBadge>
                    )}
                    <BGButton variant="secondary" href={`/training/programs/new?pt=${client.id}&name=${encodeURIComponent(nameOf(client))}`}>Nuova scheda</BGButton>
                    <BGButton variant="ghost" onClick={() => setLinkingId(linkingId === client.id ? null : client.id)}>Si è iscritto</BGButton>
                  </>
                }
              />
              {linkingId === client.id ? (
                <div className={styles.linkBox}>
                  <p className={styles.ptFormHint}>Cerca {client.first_name} tra gli iscritti: le sue schede passeranno all&apos;iscritto e non comparirà più tra i clienti PT.</p>
                  <CustomerField allowPt={false} invalid={false} value={null} onChange={(picked) => { if (picked && !busy) void link(client.id, picked.id); }} />
                </div>
              ) : null}
            </div>
          );
        })
      )}
    </BGSection>
  );
}
