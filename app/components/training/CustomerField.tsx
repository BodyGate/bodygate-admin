"use client";

import { useEffect, useState } from "react";

import { BGInput, BGPickerAnchor, BGPickerMenu, BGPickerNote, BGPickerOption, BGPickerSelected } from "@/components/bodygate-ui";

import PtClientForm from "./PtClientForm";
import styles from "./training-ui.module.css";
import { personName } from "../../lib/training/programModel";

export type ClientChoice = { id: string; name: string; kind: "member" | "pt" };
type Person = { id: string; first_name: string | null; last_name: string | null; email: string | null; phone: string | null };

const nameOf = (person: Person) => personName(person) || "Cliente senza nome";

/**
 * Sceglie il cliente di una scheda tra gli iscritti e i clienti PT (non iscritti).
 * Con `allowPt` falso mostra solo gli iscritti (serve per collegare un cliente PT a un iscritto).
 */
export default function CustomerField({ value, onChange, invalid, allowPt = true }: { value: ClientChoice | null; onChange: (client: ClientChoice | null) => void; invalid: boolean; allowPt?: boolean }) {
  const [query, setQuery] = useState("");
  const [members, setMembers] = useState<Person[]>([]);
  const [ptClients, setPtClients] = useState<Person[]>([]);
  const [searching, setSearching] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const response = await fetch(`/api/training?customers=${encodeURIComponent(text)}`, { cache: "no-store" });
        const result = (await response.json().catch(() => null)) as { ok?: boolean; customers?: Person[]; pt_clients?: Person[] } | null;
        if (cancelled) return;
        setMembers(result?.ok ? result.customers ?? [] : []);
        setPtClients(result?.ok && allowPt ? result.pt_clients ?? [] : []);
      } catch {
        if (!cancelled) { setMembers([]); setPtClients([]); }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, allowPt]);

  const clear = () => { setMembers([]); setPtClients([]); setQuery(""); };

  if (value) {
    return <BGPickerSelected label={value.kind === "pt" ? `${value.name} · cliente PT` : value.name} onClear={() => { onChange(null); clear(); }} />;
  }

  if (creating) {
    return <PtClientForm onCancel={() => setCreating(false)} onCreated={(client) => { setCreating(false); clear(); onChange({ ...client, kind: "pt" }); }} />;
  }

  const showMenu = query.trim().length >= 2;
  const empty = members.length === 0 && ptClients.length === 0;
  return (
    <BGPickerAnchor>
      <BGInput
        value={query}
        className={invalid ? styles.invalid : ""}
        onChange={(event) => { setQuery(event.target.value); if (event.target.value.trim().length < 2) { setMembers([]); setPtClients([]); } }}
        placeholder="Cerca per nome, telefono o email…"
        aria-label="Cerca cliente"
        autoComplete="off"
      />
      {showMenu && (
        <BGPickerMenu>
          {searching ? (
            <BGPickerNote>Ricerca in corso…</BGPickerNote>
          ) : (
            <>
              {members.map((person) => (
                <BGPickerOption key={person.id} title={nameOf(person)} meta={person.phone || person.email} onSelect={() => { onChange({ id: person.id, name: nameOf(person), kind: "member" }); clear(); }} />
              ))}
              {ptClients.map((person) => (
                <BGPickerOption key={person.id} title={`${nameOf(person)} · PT`} meta={person.phone || person.email || "Cliente PT, non iscritto"} onSelect={() => { onChange({ id: person.id, name: nameOf(person), kind: "pt" }); clear(); }} />
              ))}
              {empty ? <BGPickerNote>Nessun cliente trovato.</BGPickerNote> : null}
            </>
          )}
          {allowPt && !searching ? <BGPickerOption title="+ Nuovo cliente PT (non iscritto)" meta="Basta il nome" onSelect={() => setCreating(true)} /> : null}
        </BGPickerMenu>
      )}
    </BGPickerAnchor>
  );
}
