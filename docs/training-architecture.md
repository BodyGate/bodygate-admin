# Training architecture — Premium rebuild

## Audit sintetico
- La sidebar Training puntava a rotte non implementate (`/training/dashboard`, `/training/clients`, `/training/workouts`, `/training/checkins`). La nuova navigazione usa solo rotte reali: `/training`, `/training/clients`, `/training/programs`, `/training/sessions`, `/training/library`.
- La dashboard placeholder è stata sostituita da KPI calcolati sui dati restituiti dall'API server `/api/training`.
- Il catalogo canonico è `exercises`. La vecchia tabella `exercises_library` resta fuori dal nuovo flusso applicativo e deve essere migrata lato database con backfill controllato.
- Le mutazioni browser dirette su Supabase sono state rimosse dal nuovo modulo: la UI chiama route handler server e il server usa service role/RPC.
- La creazione programma passa dalla RPC `create_training_program_atomic`, così programma, giorni ed esercizi sono commit/rollback in una singola transazione PostgreSQL.
- Alert/confirm standard sono sostituiti da messaggi inline Premium.

## Architettura definitiva

```text
app/training/* pages
  -> app/components/training/TrainingPremiumClient.tsx
    -> fetch('/api/training')
      -> Supabase server client / RPC
        -> training_programs, training_program_days, training_day_exercises, exercises, workout_sessions
```

## Rotte UI
- `/training`: dashboard premium.
- `/training/clients`: vista clienti/atleti e conteggio programmi.
- `/training/programs`: lista programmi e creazione atomica.
- `/training/programs/[id]`: builder programma.
- `/training/library`: catalogo canonico `exercises`.
- `/training/library/[id]`: dettaglio esercizio.
- `/training/sessions`: sessioni workout.

## API server
- `GET /api/training`: aggrega programmi, clienti, esercizi canonici e sessioni.
- `POST /api/training` con `action=create-program`: chiama `create_training_program_atomic(payload)`.
- `POST /api/training` con `action=save-exercise`: crea un record in `exercises`.
- `POST /api/training` con `action=toggle`: abilita/disabilita solo `training_programs` o `exercises`.

## Database e RLS
La migration `supabase/migrations/202607070001_training_atomic_rpc.sql` definisce una RPC transazionale. Le policy RLS devono consentire la lettura agli utenti autorizzati e demandare le scritture operative al server/RPC, evitando insert multipli dal browser.

## Rollback atteso
Se un giorno o un esercizio del payload non è valido, la RPC solleva eccezione e PostgreSQL annulla l'intera creazione del programma.

## Builder schede (dicembre 2026)
- `/training/programs/new` crea una scheda; `/training/programs/[id]` la modifica. Parametri opzionali: `?customer=<uuid>&name=<testo>` precompila il cliente (arriva da Atleti), `?from=<uuid>` usa una scheda esistente come modello (copia senza cliente).
- Logica pura e validazione condivisa client/server: `app/lib/training/programModel.ts` (test: `npm run qa:training`).
- `GET /api/training?program=<uuid>` legge una scheda con giorni ed esercizi; `?scope=catalog` restituisce il catalogo attivo e il nome dell'istruttore; `?customers=<testo>` cerca i clienti attivi (max 10).
- `POST /api/training` con `action=save-program` valida il payload e chiama `save_training_program_atomic` (crea o aggiorna; in modifica i giorni vengono riscritti). Se l'istruttore non è indicato, viene usato il nome dell'utente connesso.
- Rimosso il form "Salva esercizio" della libreria: non poteva funzionare (`slug` obbligatorio, valori enum diversi). L'azione `save-exercise` resta nell'API ma non ha più interfaccia.

## Attenzione: `supabase/baseline` non è allineato al database
Online `training_day_exercises.exercise_id` punta a `exercises` (non `exercises_library`) e `create_training_program_atomic` delega a `save_training_program_atomic`, che usa `day_name`, `sort_order`, `level`, `exercise_kind`, `superset_with_next`. La migrazione `202607070001` e il baseline descrivono invece uno schema precedente. Ricostruire il baseline dal database prima di usarlo come riferimento.

## Importazione della libreria da Atlas
- `scripts/import-atlas-exercises.mjs` porta i 823 esercizi di Atlas (`exercise_library`, in italiano, con istruzioni e video) in `exercises` e copia i video nel bucket pubblico `exercise-media`. Prima va applicata la migrazione `20261209120000_exercise_media_bucket.sql`.
- Prova senza scrivere: `node --env-file=.env.local scripts/import-atlas-exercises.mjs`. Importazione: aggiungere `--apply`. Servono anche `ATLAS_SUPABASE_URL` e `ATLAS_SERVICE_ROLE_KEY` (progetto client-base-app). Si può rilanciare: gli slug sono deterministici.
- La mappatura italiano -> enum è in `scripts/lib/atlasExerciseMap.mjs` (test in `tests/atlasExerciseMap.test.mjs`). La meccanica (fondamentale/complementare) è una stima, segnata in `metadata.mechanics_guess`.
- Gli esercizi importati hanno solo il video: l'interfaccia usa il primo fotogramma come miniatura.

### Fondamentale / complementare (`exercises.mechanics`)
- `compound` = fondamentale, `isolation` = complementare. Atlas non fornisce il dato e il suo muscolo "principale" è spesso incoerente, quindi `scripts/lib/exerciseClassifier.mjs` decide dal tipo di movimento letto dal nome (regole in ordine di priorità, test in `tests/exerciseClassifier.test.mjs`).
- Nei metadati restano `mechanics_rule` (`nome` oppure `ripiego`: nome non riconosciuto, resta complementare e va rivisto a mano), `mechanics_version` e `complex` (movimenti combinati o su superfici instabili: mai fondamentali, da evitare per i neofiti).
- Rilanciare l'importazione ("Ricontrolla" nel Catalogo) riapplica le regole a tutti gli esercizi di Atlas senza riattivare quelli archiviati a mano.

## Bozza automatica

`app/lib/training/draftGenerator.ts` (modulo puro, testato in `tests/draftGenerator.test.mjs`) costruisce una bozza con il metodo Client Base:

1. i **giorni** scelgono la suddivisione in monofrequenza (1-6 giorni, variante glutei a 4 giorni);
2. il **livello** decide volume, tetti per seduta, ripetizioni, RIR e recuperi (il professionista non ha bozza automatica);
3. l'**obiettivo** sposta la posizione dentro le fasce e cambia ripetizioni, recuperi, superserie (solo dimagrimento) e note;
4. la **sicurezza**: semaforo rosso blocca, giallo restringe esercizi/RIR/ripetizioni e scrive limiti generici nelle note (mai il nome della condizione).

Usa solo esercizi `strength` con `mechanics` valorizzato, esclude i `complex`, gli esercizi sopra livello e quelli già scelti; i fondamentali vengono prima dei complementari. La durata di ogni seduta (≈ serie × (45 s + recupero) + riscaldamento) è tenuta entro il limite scelto. A parità di dati la bozza è identica.

`app/lib/training/programAnalysis.ts` calcola serie settimanali per gruppo (dirette 1, indirette 0,5) rispetto alla fascia del livello e la durata stimata; la mostra `ProgramAnalysis.tsx` sotto i giorni del builder. Il pannello `DraftGeneratorPanel.tsx` è sopra i giorni e sostituisce i giorni (con conferma) e le note della scheda.
