// Classificazione "fondamentale / complementare" degli esercizi di forza.
//
// Nel database la colonna `mechanics` vale `compound` (fondamentale: movimento multiarticolare che regge la seduta)
// oppure `isolation` (complementare: lavoro mirato su un muscolo, core, polpacci, braccia, accessori).
//
// Atlas non dà questo dato e il muscolo "principale" dei suoi esercizi è spesso incoerente (un leg curl figura come
// quadricipiti), quindi si decide dal TIPO DI MOVIMENTO letto dal nome, con regole in ordine di priorità.
// Se nessuna regola riconosce il nome l'esercizio resta complementare (regola "ripiego") e va rivisto a mano.

export const CLASSIFIER_VERSION = "nome-v2";

const strip = (text) =>
  String(text ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

// 1) Esercizi "complessi": più movimenti insieme, superfici instabili, versioni da specialisti.
//    Non sono adatti come fondamentali di una scheda standard: restano complementari e segnati `complex`.
const COMPLEX =
  /( con | e )(curl|military|press|affond|rematore|tirat|alzat|scrollat|spinta|kickback|pullover|lancio|torsione|rotazione|slider)|bosu|fitball|slider|battle rope|a un braccio.*(push-up|piegament)|push-up a un braccio|pistol|handstand|nordic|dragon flag|l-sit|chaturanga|slam ball|giro del mondo|windmill|affondo .* e |stacco .* su bosu/;

// 2) Complementari riconosciuti per nome (isolamento, core, polpacci, accessori, lavoro statico).
const ISOLATION = [
  // core e lavoro statico
  /crunch|plank|sit-?up|russian twist|dead bug|hollow|flutter|scissor|v-up|heel tap|toe tap|tocco|raccolta|sollevamento gambe|ab (roller|wheel)|bear (hold|crawl)|mountain climber|pallof|wood ?chop|cable (lift|low)|chopper|drag con|tergicristallo|windmill|rotazion|torsion|gomito-ginocchio|bird dog|superman|wall sit|bicycle|piegamento con tocco|sit up/,
  // presa e trasporti
  /farmer|suitcase|tenuta|avambracc/,
  // bicipiti e flessori (qualsiasi "curl"), salvo i composti con stacco/affondo/squat gestiti dopo
  /\bcurl\b|\bscott\b|spider|zottman|concentra/,
  // tricipiti
  /pushdown|french press|tate press|kickback per tricipiti|estensioni (per|con|sopra)|dip (su panca|per tricipiti)/,
  // spalle, dorso alto, petto: aperture, alzate, tirate leggere
  /alzat[ae]|\bcroci\b|\bfly\b|pec deck|face pull|pull-apart|pull apart|tirat[ae] al mento|tirata laterale|scrollat|\bshrug\b|reverse fly|svend/,
  // dorso: lavoro a braccia tese
  /pullover|pulldown a brac|braccia tese|braccio teso/,
  // gambe e glutei: macchine e movimenti mirati
  /leg (extension|curl)|estensioni per quadricipiti|sissy|calf|polpacc|abduz|adduz|abductor|adductor|calcio|kickback|donkey|fire hydrant|frog pump|monster walk|camminata laterale|contrazione glutei|iperestension|estensioni lombari|good morning|marcia/,
  // ponti glutei senza bilanciere
  /^ponte(?!.*bilanciere)|^tenuta del ponte|^marcia nel ponte|^trx bridge/,
  // trapezi, carry
  /\bshrug\b/,
];

// 3) Fondamentali riconosciuti per nome (multiarticolari che reggono la seduta).
const COMPOUND = [
  /^(front |goblet |hack |reverse hack |zercher |jefferson |pendulum |split |sumo )?squat|^squat/,
  /^affond/,
  /^(salita sul box|step-up|step indietro|passo indietro)/,
  /^marcia con (bilanciere|kettlebell)/,
  /^(leg )?press|^pressa|^leg press/,
  /^stacco/,
  /^hip thrust|^kas hip thrust|^glute drive|^hip hinge/,
  /^ponte (per )?glutei.*bilanciere|^ponte glutei a rana con bilanciere/,
  /^(kettlebell )?swing/,
  /^sollevamento della kettlebell/,
  /^panca/,
  /^chest press/,
  /^push-?up|^piegament/,
  /^dip alle parallele|^dip per il petto/,
  /^(landmine press|viking press|military press|lento|arnold press|shoulder press|pike push|thruster)/,
  /^(trazioni|rematore|lat machine|lat pulldown|pulldown|pulley|tirata al cavo|meadows|yates|pendlay|gorilla|renegade|t-bar)/,
];


/**
 * @param {{ name: string, category: string }} input
 * @returns {{ mechanics: "compound"|"isolation"|null, rule: "nome"|"ripiego"|null, complex: boolean }}
 */
export function classifyMechanics({ name, category }) {
  if (category !== "strength") return { mechanics: null, rule: null, complex: false };
  const text = strip(name);
  const complex = COMPLEX.test(text);

  const lead = COMPOUND.some((re) => re.test(text));
  const isolated = ISOLATION.some((re) => re.test(text));

  // I composti con "curl" (stacco con curl, affondi con curl) sono complessi e non fondamentali.
  if (isolated && !(lead && /^(stacco|affond|squat)/.test(text) && !complex)) {
    return { mechanics: "isolation", rule: "nome", complex };
  }
  if (lead) {
    return { mechanics: complex ? "isolation" : "compound", rule: "nome", complex };
  }
  // Nessuna regola riconosce il nome: per prudenza resta complementare (mai un fondamentale per errore).
  // Il muscolo principale non basta a decidere: nei dati di Atlas è spesso incoerente.
  return { mechanics: "isolation", rule: "ripiego", complex };
}
