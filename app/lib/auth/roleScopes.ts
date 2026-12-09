/**
 * Ambito di navigazione per ruolo, senza dipendenze da Next o dal database
 * cosi' da poterlo testare in isolamento.
 *
 * Gli istruttori (ruolo "trainer") possono usare solo il Training: le sue
 * pagine, le sue API, il login/logout e il cambio password. Tutto il resto
 * (clienti, incassi, accessi, staff, impostazioni...) e' chiuso a prescindere
 * dai singoli controlli di permesso delle route: e' una seconda barriera,
 * applicata dal proxy, che non dipende dal fatto che ogni route sia protetta.
 */
export const TRAINING_ONLY_ROLES: ReadonlySet<string> = new Set(["trainer", "istruttore"]);

export const TRAINING_HOME_PATH = "/training";

const TRAINING_ONLY_PREFIXES = [
  "/training",
  "/api/training",
  "/api/auth",
  "/login",
  "/settings/password",
] as const;

export function isTrainingOnlyRole(role: string | null | undefined): boolean {
  return TRAINING_ONLY_ROLES.has((role ?? "").toLowerCase().trim());
}

/** Vero se `pathname` e' esattamente il prefisso o una sua sotto-pagina (mai un prefisso "a meta'": /training-x non vale). */
function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isPathAllowedForTrainingOnly(pathname: string): boolean {
  // Normalizza per evitare di aggirare il controllo con barre doppie o segmenti "..".
  const clean = pathname.replace(/\/{2,}/g, "/");
  if (clean.split("/").some((segment) => segment === "..")) return false;
  return TRAINING_ONLY_PREFIXES.some((prefix) => matchesPrefix(clean, prefix));
}
