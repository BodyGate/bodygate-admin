// Creazione dell'accesso (email + password) per un utente staff, senza dipendenze da Next, Supabase o bcrypt:
// il chiamante inietta archivio e funzioni crittografiche, cosi' la logica si prova in isolamento.
// Solo sintassi TypeScript "cancellabile".

import { validateNewPassword } from "../auth/passwordPolicy.ts";

/** Senza caratteri ambigui (0/O, 1/l/I): la password temporanea si detta o si legge su un foglio senza errori. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
export const TEMP_PASSWORD_LENGTH = 16;

export function generateTemporaryPassword(randomInt: (max: number) => number): string {
  let password = "";
  for (let i = 0; i < TEMP_PASSWORD_LENGTH; i += 1) password += ALPHABET[randomInt(ALPHABET.length)];
  return password;
}

export type StaffRecord = { id: string; email: string; full_name: string | null; is_active: boolean; role_key: string | null };

export type LoginStore = {
  getStaff(staffUserId: string): Promise<StaffRecord | null>;
  findLogin(email: string): Promise<{ id: string } | null>;
  insertLogin(input: { email: string; passwordHash: string; role: string }): Promise<{ id: string }>;
  updateLogin(input: { id: string; passwordHash: string; role: string }): Promise<void>;
  audit(input: { entityId: string; action: "login_created" | "password_reset"; actorEmail: string; targetEmail: string; role: string }): Promise<void>;
};

export type CreateLoginDeps = {
  store: LoginStore;
  hash: (plain: string) => Promise<string>;
  randomInt: (max: number) => number;
};

export type CreateLoginResult =
  | { ok: true; created: boolean; email: string; fullName: string; role: string; temporaryPassword: string }
  | { ok: false; status: 400 | 403 | 404 | 409; error: string };

/**
 * Crea l'accesso per un utente staff gia' registrato. Solo un amministratore puo' farlo (`actor.isAdmin`):
 * altrimenti chi gestisce lo staff potrebbe darsi una password su un account con piu' poteri.
 * Il ruolo del login viene SEMPRE dal ruolo dello staff, mai dalla richiesta.
 * Se l'accesso esiste gia', la password viene reimpostata (la vecchia smette di funzionare) e l'accesso risulta attivo.
 * La password temporanea e' restituita una volta sola e non viene mai scritta in chiaro (ne' nel log, ne' nell'audit).
 */
export async function createStaffLogin(
  deps: CreateLoginDeps,
  input: { staffUserId: string; actor: { email: string; isAdmin: boolean } },
): Promise<CreateLoginResult> {
  if (!input.actor.isAdmin) return { ok: false, status: 403, error: "Solo l'amministrazione puo' creare un accesso." };
  if (!input.staffUserId) return { ok: false, status: 400, error: "Utente staff non indicato." };

  const staff = await deps.store.getStaff(input.staffUserId);
  if (!staff) return { ok: false, status: 404, error: "Utente staff non trovato." };
  if (!staff.is_active) return { ok: false, status: 409, error: "L'utente staff e' disattivato: riattivalo prima di creare l'accesso." };
  if (!staff.role_key) return { ok: false, status: 409, error: "L'utente staff non ha un ruolo: assegnalo prima di creare l'accesso." };

  const email = staff.email.trim().toLowerCase();
  if (!email) return { ok: false, status: 400, error: "L'utente staff non ha un indirizzo email." };
  const existing = await deps.store.findLogin(email);

  // La password generata deve rispettare gli stessi criteri richiesti agli utenti; si rigenera se per caso non li rispetta.
  let temporaryPassword = generateTemporaryPassword(deps.randomInt);
  for (let attempt = 0; attempt < 5 && validateNewPassword({ current: "", next: temporaryPassword, email }) !== null; attempt += 1) {
    temporaryPassword = generateTemporaryPassword(deps.randomInt);
  }
  if (validateNewPassword({ current: "", next: temporaryPassword, email }) !== null) {
    return { ok: false, status: 400, error: "Impossibile generare una password valida. Riprova." };
  }

  const passwordHash = await deps.hash(temporaryPassword);
  let entityId: string;
  if (existing) {
    await deps.store.updateLogin({ id: existing.id, passwordHash, role: staff.role_key });
    entityId = existing.id;
  } else {
    entityId = (await deps.store.insertLogin({ email, passwordHash, role: staff.role_key })).id;
  }
  await deps.store.audit({
    entityId,
    action: existing ? "password_reset" : "login_created",
    actorEmail: input.actor.email,
    targetEmail: email,
    role: staff.role_key,
  });

  return { ok: true, created: !existing, email, fullName: staff.full_name ?? email, role: staff.role_key, temporaryPassword };
}
