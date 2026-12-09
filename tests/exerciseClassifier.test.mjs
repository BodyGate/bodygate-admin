import test from "node:test";
import assert from "node:assert/strict";
import { classifyMechanics } from "../scripts/lib/exerciseClassifier.mjs";

const F = "compound";
const C = "isolation";

// [nome, atteso]: nomi reali della libreria di Atlas.
const CASES = [
  // gambe: fondamentali
  ["Squat con bilanciere", F], ["Front squat con bilanciere", F], ["Goblet squat", F], ["Hack squat alla macchina", F],
  ["Squat al multipower", F], ["Squat bulgaro con manubri", F], ["Squat bulgaro", F], ["Pendulum squat", F], ["Zercher squat", F],
  ["Leg press", F], ["Pressa orizzontale", F], ["Pressa con piedi stretti", F], ["Reverse hack squat", F], ["Split squat al multipower", F],
  ["Affondi camminati", F], ["Affondi con bilanciere", F], ["Affondi indietro con manubri", F], ["Step-up con manubri", F], ["Salita sul box con manubri", F],
  ["Stacco da terra", F], ["Stacco rumeno con bilanciere", F], ["Stacco sumo con bilanciere", F], ["Stacco con trap bar", F], ["Stacco a una gamba con manubrio", F],
  ["Hip thrust con bilanciere", F], ["Hip thrust alla pressa", F], ["Glute drive", F], ["Kettlebell swing", F], ["Ponte glutei con bilanciere", F],
  // gambe: complementari
  ["Leg extension", C], ["Leg curl da sdraiati", C], ["Leg curl da seduto alla macchina", C], ["Nordic curl", C], ["Sissy squat con landmine", C],
  ["Calf raise in piedi con bilanciere", C], ["Calf alla pressa", C], ["Abductor machine", C], ["Adductor machine", C], ["Abduzione dell'anca ai cavi", C],
  ["Donkey kick", C], ["Fire hydrant", C], ["Kickback ai cavi per glutei", C], ["Frog pumps", C], ["Monster walk con elastico", C],
  ["Ponte glutei", C], ["Ponte glutei a una gamba", C], ["Marcia nel ponte glutei", C], ["Good morning con bilanciere", C], ["Wall sit", C],
  ["Iperestensioni (estensioni lombari)", C], ["Estensioni lombari alla panca a 45 gradi", C], ["Superman", C], ["Marcia con manubri", C],
  // petto
  ["Panca piana con bilanciere", F], ["Panca inclinata con manubri", F], ["Panca declinata con manubri", F], ["Panca piana presa stretta con bilanciere", F],
  ["Chest press alla macchina da seduti", F], ["Chest press ai cavi in piedi", F], ["Push-up", F], ["Piegamenti sulle braccia", F], ["Dip alle parallele", F],
  ["Pec deck alla macchina", C], ["Croci con manubri su panca piana", C], ["Croci ai cavi alti", C], ["Svend press", C],
  // dorso
  ["Trazioni alla sbarra", F], ["Trazioni assistite", F], ["Lat machine presa larga", F], ["Pulley basso ai cavi", F], ["Rematore con bilanciere", F],
  ["Rematore con manubri", F], ["Lat machine incrociata ai cavi", F], ["Rematore a un braccio con manubrio", F], ["T-bar row", F], ["Rematore al T-bar", F], ["Rematore alla macchina", F],
  ["Pendlay row", F], ["Meadows row", F], ["Pullover con manubrio", C], ["Pulldown a braccia tese ai cavi", C],
  // spalle
  ["Military press in piedi con bilanciere", F], ["Lento avanti con manubri", F], ["Arnold press con manubri", F], ["Shoulder press alla macchina", F],
  ["Landmine press per le spalle", F], ["Alzate laterali con manubri", C], ["Alzate frontali con disco", C], ["Alzate posteriori su panca inclinata", C],
  ["Reverse fly alla macchina", C], ["Face pull ai cavi", C], ["Tirate al mento con bilanciere", C], ["Scrollate con manubri", C], ["Shrug con bilanciere", C],
  ["Pull-apart con elastico", C],
  // braccia
  ["Curl con bilanciere", C], ["Curl con manubri alternato", C], ["Hammer curl con manubri", C], ["Curl alla panca Scott con barra EZ", C], ["Panca Scott alla macchina", C],
  ["Pushdown ai cavi con corda", C], ["French press con manubri", C], ["Kickback per tricipiti con manubrio", C], ["Estensioni per tricipiti sopra la testa ai cavi", C],
  ["Dip su panca per tricipiti", C], ["Dip per tricipiti alla macchina", C], ["Tate press", C],
  // core
  ["Crunch", C], ["Plank", C], ["Ab wheel", C], ["Sollevamento gambe alla sbarra", C], ["Russian twist", C], ["Pallof press in piedi", C], ["Woodchopper ai cavi", C],
  ["Sit-up", C], ["Mountain climber con palla medica", C], ["Dead bug", C], ["Hollow body hold", C],
  // complessi: mai fondamentali
  ["Squat con military press in landmine", C], ["Affondo con bilanciere e military press", C], ["Stacco da terra con curl per bicipiti", C],
  ["Stacco con curl e military press con manubri su BOSU", C], ["Goblet squat con affondo indietro", C], ["Pistol squat", C], ["Panca piana con manubri su fitball", C],
  ["Affondi alternati con curl per bicipiti", C], ["Handstand push-up", C], ["Push-up a un braccio", C], ["Rematore con elastico e kickback per tricipiti", C],
];

test("classifica per tipo di movimento (fondamentale / complementare)", () => {
  const wrong = [];
  for (const [name, expected] of CASES) {
    const { mechanics } = classifyMechanics({ name, category: "strength", });
    if (mechanics !== expected) wrong.push(`${name}: atteso ${expected}, ottenuto ${mechanics}`);
  }
  assert.deepEqual(wrong, []);
});

test("le categorie diverse dalla forza non hanno meccanica", () => {
  for (const category of ["cardio", "mobility", "plyometric"]) {
    assert.deepEqual(classifyMechanics({ name: "Squat", category }), { mechanics: null, rule: null, complex: false });
  }
});

test("i nomi non riconosciuti restano complementari, segnati come ripiego", () => {
  assert.deepEqual(classifyMechanics({ name: "Esercizio inventato", category: "strength" }), { mechanics: "isolation", rule: "ripiego", complex: false });
});

test("segnala gli esercizi complessi", () => {
  assert.equal(classifyMechanics({ name: "Squat con military press in landmine", category: "strength" }).complex, true);
  assert.equal(classifyMechanics({ name: "Squat con bilanciere", category: "strength" }).complex, false);
});
