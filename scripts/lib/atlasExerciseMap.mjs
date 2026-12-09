// Mappatura pura (senza rete) da un esercizio della libreria di Atlas a una riga di
// `public.exercises` di BodyGate. La usa scripts/import-atlas-exercises.mjs.

export const MEDIA_BUCKET = "exercise-media";
export const MEDIA_PREFIX = "atlas";

// Valori "target" e "secondary" di Atlas (italiano) -> enum `muscle_group` di BodyGate.
const MUSCLE = {
  quadricipiti: ["quadriceps"],
  addominali: ["abs"],
  glutei: ["glutes"],
  deltoidi: ["shoulders"],
  spalle: ["shoulders"],
  "deltoidi laterali": ["side_delt"],
  "deltoidi anteriori": ["front_delt"],
  "deltoidi posteriori": ["rear_delt"],
  dorsali: ["lats"],
  femorali: ["hamstrings"],
  bicipiti: ["biceps"],
  tricipiti: ["triceps"],
  braccia: ["biceps", "triceps"],
  pettorali: ["chest"],
  petto: ["chest"],
  "petto alto": ["upper_chest"],
  "petto basso": ["lower_chest"],
  obliqui: ["obliques"],
  core: ["abs"],
  "zona lombare": ["lower_back"],
  schiena: ["back"],
  "parte alta della schiena": ["back"],
  "grande rotondo": ["lats"],
  trapezi: ["traps"],
  "trapezio superiore": ["traps"],
  "trapezio medio": ["traps"],
  romboidi: ["rhomboids"],
  polpacci: ["calves"],
  soleo: ["calves"],
  "parte bassa della gamba": ["calves"],
  "stabilizzatori della caviglia": ["tibialis"],
  avambracci: ["forearms"],
  brachioradiale: ["forearms"],
  brachiale: ["biceps"],
  adduttori: ["adductors"],
  "adduttori dell'anca": ["adductors"],
  "interno coscia": ["adductors"],
  abduttori: ["abductors"],
  "abduttori dell'anca": ["abductors"],
  "tensore della fascia lata": ["abductors"],
  "flessori dell'anca": ["hip_flexors"],
  "cuffia dei rotatori": ["shoulders"],
  sovraspinato: ["shoulders"],
  gambe: ["quadriceps"],
};

// Valori senza un muscolo equivalente nell'enum: si importano comunque, senza muscolo.
export const MUSCLE_IGNORED = new Set(["cardio", "sistema cardiovascolare", "collo"]);

const EQUIPMENT = {
  "corpo libero": ["bodyweight"],
  manubri: ["dumbbell"],
  bilanciere: ["barbell"],
  "hex bar": ["barbell"],
  "trap bar": ["barbell"],
  macchina: ["machine"],
  "macchina a leva": ["machine"],
  assistito: ["machine"],
  cavi: ["cable"],
  elastico: ["band"],
  kettlebell: ["kettlebell"],
  "palla medica": ["med_ball"],
  multipower: ["multipower"],
  trx: ["trx"],
  "ruota addominali": ["bodyweight"],
};

// Attrezzi senza un valore nell'enum `equipment_type`: restano solo nei metadati.
export const EQUIPMENT_IGNORED = new Set(["palla svizzera", "bosu", "corde ondulatorie", "vipr", "slitta", "fune", "disco"]);

const CATEGORY = {
  forza: "strength",
  cardio: "cardio",
  pliometria: "plyometric",
  stretching: "mobility",
  mobilità: "mobility",
  riabilitazione: "mobility",
  equilibrio: "mobility",
};

const DIFFICULTY = { principiante: "beginner", intermedio: "intermediate", avanzato: "advanced" };

const norm = (value) => String(value ?? "").trim().toLowerCase();

export function mapMuscles(target, secondary = []) {
  const groups = [];
  const unmapped = [];
  for (const raw of [target, ...(secondary ?? [])]) {
    const key = norm(raw);
    if (!key || MUSCLE_IGNORED.has(key)) continue;
    const mapped = MUSCLE[key];
    if (!mapped) { unmapped.push(key); continue; }
    for (const group of mapped) if (!groups.includes(group)) groups.push(group);
  }
  return { groups, unmapped };
}

export function mapEquipment(equipment) {
  const key = norm(equipment);
  if (!key || EQUIPMENT_IGNORED.has(key)) return { items: [], unmapped: [] };
  const mapped = EQUIPMENT[key];
  return mapped ? { items: [...mapped], unmapped: [] } : { items: [], unmapped: [key] };
}

/**
 * Stima della meccanica: solo per la forza, "compound" se coinvolge almeno 3 gruppi muscolari.
 * È una stima da rivedere, non un dato di Atlas: viene segnata nei metadati.
 */
export function guessMechanics(category, groups) {
  if (category !== "strength" || groups.length === 0) return null;
  return groups.length >= 3 ? "compound" : "isolation";
}

export function slugify(text) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 200);
}

/** Percorso del video nel bucket di BodyGate. */
export const mediaPath = (animPath) => `${MEDIA_PREFIX}/${animPath}`;

/**
 * @param row riga di Atlas `exercise_library`
 * @param opts { publicBase: string, index: number }  publicBase = URL pubblico del bucket
 * @returns { record, unmapped }  record = riga pronta per `exercises`, null se la riga non è importabile
 */
export function mapAtlasExercise(row, { publicBase, index = 0 }) {
  const unmapped = [];
  const name = String(row.name_it ?? "").trim();
  const category = CATEGORY[norm(row.category)];
  const difficulty = DIFFICULTY[norm(row.difficulty)];
  if (!row.ref || !name) return { record: null, unmapped: ["riga senza ref o nome"] };
  if (!category) unmapped.push(`categoria: ${row.category}`);
  if (!difficulty) unmapped.push(`difficoltà: ${row.difficulty}`);

  const muscles = mapMuscles(row.target, row.secondary);
  unmapped.push(...muscles.unmapped.map((value) => `muscolo: ${value}`));
  const equipment = mapEquipment(row.equipment);
  unmapped.push(...equipment.unmapped.map((value) => `attrezzo: ${value}`));
  if (unmapped.length) return { record: null, unmapped };

  const slug = `${slugify(row.name_en || name)}-${row.ref}`.slice(0, 250);
  return {
    unmapped,
    record: {
      name: name.slice(0, 255),
      slug,
      category,
      muscle_group: muscles.groups,
      equipment: equipment.items,
      difficulty,
      mechanics: guessMechanics(category, muscles.groups),
      description: row.description_it ?? null,
      instructions: Array.isArray(row.instructions_it) ? row.instructions_it : [],
      video_url: row.anim_path ? `${publicBase}/${mediaPath(row.anim_path)}` : null,
      is_active: true,
      media_status: "atlas",
      media_attribution: null,
      display_order: 1000 + index,
      metadata: {
        source: "atlas",
        ref: row.ref,
        pack: row.pack ?? null,
        name_en: row.name_en ?? null,
        target_it: row.target ?? null,
        equipment_it: row.equipment ?? null,
        category_it: row.category ?? null,
        mechanics_guess: true,
      },
    },
  };
}
