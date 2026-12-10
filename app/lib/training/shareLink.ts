// Link pubblico di una scheda: il cliente la apre dal telefono senza accedere a BodyGate.
// Nel database resta solo l'hash del token: chi leggesse la tabella non potrebbe ricostruire i link.
// Solo sintassi TypeScript "cancellabile": i test lo importano direttamente con node.

import { createHash } from "node:crypto";

export const SHARE_VALID_DAYS = 180;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Token da 32 byte casuali (43 caratteri URL-safe). `randomBytes` e' iniettato per i test. */
export function generateShareToken(randomBytes: (size: number) => Uint8Array): string {
  return Buffer.from(randomBytes(32)).toString("base64url");
}

export function isWellFormedToken(token: unknown): token is string {
  return typeof token === "string" && TOKEN_PATTERN.test(token);
}

export function hashShareToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function shareExpiry(now: Date): Date {
  return new Date(now.getTime() + SHARE_VALID_DAYS * 24 * 60 * 60 * 1000);
}

export function isShareLinkUsable(link: { expires_at: string; revoked_at: string | null }, now: Date): boolean {
  if (link.revoked_at) return false;
  const expires = new Date(link.expires_at).getTime();
  return Number.isFinite(expires) && expires > now.getTime();
}

/** Messaggio pronto per WhatsApp. Niente dati sanitari: solo nome e link. */
export function shareMessage(customerName: string, url: string): string {
  const first = customerName.trim().split(/\s+/)[0];
  return `${first ? `Ciao ${first}, ecco` : "Ecco"} la tua scheda di allenamento Body Energy: ${url}`;
}
