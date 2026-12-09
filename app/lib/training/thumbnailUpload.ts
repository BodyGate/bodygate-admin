// Controllo puro (senza Next, senza Supabase) di un'anteprima esercizio caricata dal browser.
// Solo sintassi TypeScript "cancellabile": i test lo importano direttamente con node.

export const THUMB_BUCKET = "exercise-thumbs";
export const THUMB_MIN_BYTES = 800;
export const THUMB_MAX_BYTES = 150 * 1024;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ThumbnailCheck = { ok: true; id: string; bytes: Uint8Array } | { ok: false; error: string };

/** Accetta solo: id esercizio valido e un vero JPEG (firma FFD8FF) di dimensione ragionevole, in base64. */
export function checkThumbnailPayload(body: unknown): ThumbnailCheck {
  if (!body || typeof body !== "object") return { ok: false, error: "Richiesta non valida." };
  const { exercise_id: id, image } = body as { exercise_id?: unknown; image?: unknown };
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, error: "Esercizio non valido." };
  if (typeof image !== "string" || image.length > THUMB_MAX_BYTES * 2) return { ok: false, error: "Immagine non valida o troppo grande." };
  const base64 = image.replace(/^data:image\/jpeg;base64,/, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return { ok: false, error: "Immagine non valida." };
  const bytes = Uint8Array.from(Buffer.from(base64, "base64"));
  if (bytes.length < THUMB_MIN_BYTES || bytes.length > THUMB_MAX_BYTES) return { ok: false, error: "Dimensione dell'immagine non valida." };
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return { ok: false, error: "Serve un'immagine JPEG." };
  return { ok: true, id: id.toLowerCase(), bytes };
}
