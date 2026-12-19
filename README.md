# LTS Smart Planning V4.5

PWA indipendente (HTML, CSS, JavaScript, manifest, Service Worker) per proporre la programmazione di viaggi container su 25 autisti. **Solo dati reali** (da LTS in sola lettura o inseriti a mano), nessun backend proprio, nessun costo. I dati aziendali restano in memoria; si conservano solo memoria logistica e anagrafiche manuali (IndexedDB).

## Uso
Viaggi → inserimento (cliente, compagnia, formato, data/ora, diretto/sgancio, ritiro, destinazione, riconsegna, valore €) · Programmazione → genera, controlla impossibili, approva manualmente, esporta JSON · Autisti → formati e compagnie ammesse · Configurazione → obiettivi (35 €/giorno, 980 €/mese), pesi, limiti, orari porti, matrice percorrenze.

## Regole del motore (`engine.js`)
- Abbinamento: i viaggi sono concatenati sullo stesso autista se l'appuntamento successivo è raggiungibile (tolleranza configurabile); assegnazione greedy per ordine di orario + miglioramento locale a spostamenti, deterministico.
- Obiettivo: minimizza dispersione economica, dispersione ore di impegno, mancato obiettivo giornaliero e guida a vuoto (pesi configurabili).
- Compatibilità: formato container e compagnia ammessa per mezzo/autista.
- Porti Napoli (NA) e Salerno (SA): orari di apertura e servizio in porto configurabili.
- Limiti (Reg. CE 561/2006 semplificato): guida 540 min/giorno, 270 min continui poi pausa 45, impegno 780 min, riposo 660 min, 3360 min/settimana.
- Navetta: trasferimento a vuoto tra porti diversi; il valore è accreditato una sola volta per autista al giorno, le successive sono segnalate come non conteggiate.
- Impossibili segnalati con codice: `DATI`, `PERCORRENZA`, `PORTO_CHIUSO`, `NESSUN_MEZZO_COMPATIBILE`, `IMPOSSIBILE_DA_SOLO`, `CAPACITA`. Nessun viaggio viene scartato in silenzio.
- Nessuna tariffa o percorrenza reale: valori e minuti sono sintetici o inseriti dall'utente; cella percorrenza vuota = viaggio impossibile.

## Test
`npm test` (44 test) · `npm run simulate` (2000 scenari; risultati in `docs/risultati-simulazioni-v21.json`).

## Limitazioni
Interpretazioni, non requisiti verificati: "obiettivo" riferito a ogni autista; "navetta" = trasferimento a vuoto tra i due porti; sgancio termina in destinazione (la riconsegna del vuoto è un viaggio separato). Non modellati: riposo settimanale, guida estesa 10 h, tempi di attesa non di guida reali, lavori non di guida, ADR, manutenzione mezzi, traffico, orari clienti. Ottimizzazione euristica, non ottimo garantito. Non sostituisce cronotachigrafo né consulenza legale.

## V1.1 — Collegamento LTS (sola lettura)
Collegamento LTS (solo amministratore con Authenticator, dati solo in memoria). Vedi `docs/INTEGRAZIONE-LTS-V1.1.md`. Nessuna credenziale o dato aziendale nel repository.

## V2.0
Legal Engine versionato, memoria logistica persistente (IndexedDB), apprendimento tempi cliente, ottimizzatore con priorità/blocchi/alternative, 16 sezioni. Stato reale e limiti: `docs/V2.0-RESOCONTO.md`.

## V2.1
Timeline interattiva, anagrafica terminal con orari, catalogo compagnie, memoria portuale. Stato reale: `docs/V2.1-RESOCONTO.md`.

## V2.2 — Real Data Only
Nessuna modalità DEMO. Dati reali da LTS (sola lettura, admin + Authenticator) o inserimento manuale; conferma bloccata se mancano informazioni. Dettagli: `docs/V2.2-RESOCONTO.md`.

## V2.3–V2.4 — Container Lifecycle & Advanced Optimizer
Schede container (ISO 6346, stati, storico), recupero sganciati, scadenze, ottimizzatore con confronto di 8 strategie, finestre di disponibilità, Street Turn solo se autorizzato, calendario, mappa, apprendimento dalla memoria. Dettagli e limiti: `docs/V2.3-V2.4-RESOCONTO.md`. Test: `npm test`, `npm run simulate:v24`.

## V3.0
Booking/nave, accettazioni, inventario predittivo, Drop & Hook, semirimorchi, torre di controllo, ALNS/rolling horizon. Vedi `docs/V3.0-RESOCONTO.md`.

## V3.1
Truck Intelligence (ETA appreso, restrizioni, costi, ricalcolo dinamico), profili memoria per account, skill di progetto in `.claude/skills/`. Vedi `docs/V3.1-RESOCONTO.md` e `docs/SKILLS-ESTERNE.md`.

## V3.3
Interfaccia professionale: logo LTS, palette navy/bianco/grigio, tema chiaro/scuro, navigazione inferiore (smartphone) e laterale (PC), flusso in 3 passi (Inserisci viaggi → Genera → Approva), dettagli avanzati comprimibili. Vedi `docs/V3.3-RESOCONTO.md`.

## V3.4
Sezione Viaggi: schede (smartphone/tablet) e tabella (PC), vista giorno/settimana/tutti, stati operativi, combinazioni evidenziate, inserimento dinamico, importazione verificata, selezione multipla. Vedi `docs/V3.4-RESOCONTO.md`.

## V3.5
Import/Export: selettore EXPORT — Carico / IMPORT — Scarico, ruoli delle strutture (porto, terminal portuale, terminal esterno, deposito vuoti, stabilimento cliente), percorso con stato pieno/vuoto, combinazioni individuate, riutilizzo del vuoto solo se autorizzato, apprendimento separato. Vedi docs/V3.5-RESOCONTO.md.

## V3.6
Combinazioni con fattibilità, riequilibrio compensi, apprendimento IMPORT/EXPORT con ETA, blocco approvazione per dati mancanti, sabati lavorati configurabili. Vedi docs/V3.6-RESOCONTO.md e docs/V3.6-ROUTING.md.

## V4.0 — Professional Hybrid
Interfaccia del prototipo D approvato integrata nel motore V3.6 (file del motore invariati, verificato da test). Home, Viaggi, Programmazione, Archivio + menu Altro; inserimento viaggio unico con precompilazione suggerito/confermato; timeline interattiva per autista (PC) e schede cronologiche (smartphone); tema chiaro/scuro; icone Lucide (ISC). Vedi docs/V4.0-RESOCONTO.md (stato reale dei test, confronto V3.6/V4.0, limiti, rollback). Nessun deploy né merge: Pull Request in bozza.

## V4.1 — Correzioni post-audit PR #1
Cinque anomalie di accessibilità e usabilità corrette, grafica V4.0 e motore V3.6 invariati. Vedi docs/V4.1-CORREZIONI.md.

## V4.2 — Cinque anomalie PR #1
Precompilazione cliente, spostamenti su viaggi originali, compensi con navette, trascinamento verticale, indicatore di approvazione. Vedi docs/V4.2-CORREZIONI.md.

## V4.3 — Compensi a cavallo della mezzanotte e spostamenti
Vedi docs/V4.3-CORREZIONI.md.

## V4.4 — Final Fix
Compensi giornalieri riconciliati col motore; spostamenti e modifiche manuali atomici. Vedi docs/V4.4-CORREZIONI.md.

## V4.5 — Congelamento funzionale
Calendario con tutte le date di esecuzione, compensi riconciliati, modifica manuale protetta anche per gli abbinati. Nessuna nuova funzione. Vedi docs/V4.5-CORREZIONI.md.

## V4.6 — Real Data Integration
Collegamento LTS solo lettura rafforzato: anteprima dell'importazione, identificativi stabili, segnalazione di dati mancanti/duplicati/parziali, pulizia dei dati aziendali al logout. Grafica V4.5 e motore V3.6 invariati. Vedi docs/V4.6-RESOCONTO.md.

## V4.6.1 — Security & Data Integrity
Correzioni PR #2: endpoint e token vincolati al progetto LTS verificato, tariffe non perse nella deduplicazione, autisti omonimi per id, disattivati esclusi, pulizia al logout con lavoro manuale preservato. Vedi docs/V4.6-RESOCONTO.md.

## V4.6.2 — Final Security & Integrity
Logout durante l'importazione, deduplicazione tariffe per revisione, identificazione sedi per cliente/città/indirizzo. Vedi docs/V4.6-RESOCONTO.md.

## V4.6.3 — Session & Extra Integrity
Chiusura sessione lato server, nessun dato precedente durante nuovo accesso o autenticazione fallita, extra discordanti bloccati, test sui flussi reali dell'interfaccia. Vedi docs/V4.6-RESOCONTO.md.

## V4.6.4 — Privacy Closure
Ricerca globale, bozze e moduli ripuliti dai dati LTS a logout, cambio account e scadenza; lavoro manuale preservato; suite grafica che si salta senza Chromium. Vedi docs/V4.6-RESOCONTO.md.

## V4.6.5 — Final Closure
Test del processo figlio con reporter TAP esplicito; verificata la compatibilità con Node.js 22 e 24. Vedi docs/V4.6-RESOCONTO.md.

## V4.7 — Operational Redesign
- **Grafica**: nuova veste (palette, pulsanti uniformi ≥ 44 px, focus visibile), layout per PC, tablet e smartphone, tema chiaro/scuro invariato. Menu: 4 voci principali e «Altro» ripiegato (PC); su smartphone gruppi ripiegabili. Rimossi i duplicati (pulsante «Nuovo viaggio» in Home, scheda «Flusso», riquadro laterale ripetitivo).
- **Inserimento guidato** (`v47.js`, `app.js`): Tipo (IMPORT/EXPORT; Diretto, Diretto con sgancio e aggancio, Sgancio, Aggancio) → Cliente e stabilimento → Data e orario → Container (formato, compagnia, booking, sigillo) → Terminal di ritiro e riconsegna → Riepilogo con tariffa, anomalie e salvataggio. Aggancio usa solo i container già sganciati.
- **Correzioni**: nessun porto/terminal/deposito come cliente o stabilimento; nessun terminal, formato, orario o import/export preimpostato; Annulla con conferma e bozza ripristinabile o scartabile; stabilimenti clienti manuali inseribili e modificabili (Altro → Anagrafiche → Clienti); date `gg/mm/aaaa` e orario 24 ore; stato di ogni dato: confermato, suggerito, mancante, facoltativo.
- Motore logistico V3.6 e collegamento LTS in sola lettura invariati. Importazione commesse: rinviata alla fase finale. Dettagli e verifiche: `docs/V4.7-RESOCONTO.md`.

## V4.7.1 — Operational Fixes
Aggancio con ruoli del motore (ritiro presso il cliente; riconsegna vuoto per IMPORT, consegna pieno al terminal/porto per EXPORT), inserimento manuale degli autisti, blocco cliente/stabilimento incongruenti, azzeramento dei campi residui al cambio operazione, sigillo visibile e modificabile, riepilogo mobile compatto, pulsanti non duplicati, stato «Non valutabile» in assenza di dati. Dettagli: `docs/V4.7.1-RESOCONTO.md`.

## V4.7.2 — Operational Final Fix
Cinque correzioni: nome cliente (non id) nei viaggi di aggancio; secondo aggancio dello stesso container bloccato; compenso negativo/non numerico rifiutato; modifica rapida con data `gg/mm/aaaa` e ora 24 ore validate; messaggi di azzeramento non più obsoleti nel percorso. Vedi `docs/V4.7.2-RESOCONTO.md`.

## V4.7.3
Percorrenze verificate su tutti i tratti; nave «Non valutabile» senza accettazione/cut-off; ricerca per sigillo valida con qualsiasi data, filtro e vista; modifica rapida senza booking residuo (EXPORT→IMPORT) né riconsegna residua (sgancio). Vedi `docs/V4.7.3-RESOCONTO.md`.

## V4.7.4 — Final Search Fix
La ricerca viaggi ora ricalcola l'elenco a ogni modifica (prima nascondeva soltanto le schede già visualizzate): cancellandola o modificandola dopo un cambio di data, filtro o vista tornano tutti i risultati pertinenti. Test con più viaggi e sigilli differenti.

## V4.8.0 — Continuous Logistic Learning
Modulo separato `learn48.js` (sola lettura sulla memoria logistica IndexedDB esistente; motore V3.6 invariato). Apprende da dati **reali verificati** (simulati, stimati e annullati esclusi): tempi di carico/scarico per cliente e formato, attese terminal/depositi, km a pieno e a vuoto, sgancio/aggancio, esiti di strategie riuscite/inefficienti. Scheda «Apprendimento e strategie» (Altro → Memoria e statistiche): per ogni strategia motivazione, risparmio stimato di km a vuoto, attendibilità, vincoli e autorizzazioni. Dato mancante = «non valutabile». Nessun riutilizzo container senza autorizzazione della compagnia, nessuna approvazione o applicazione automatica; i dati LTS restano in sola lettura e non vengono salvati in memoria.

## V4.8.1 — Logistic Learning Hardening
Una sola strategia selezionata per viaggio (nessun doppio conteggio dei km). Percorrenze direzionali e per stato pieno/vuoto; concatenazioni calcolate solo con una base operativa verificata (struttura con «Base operativa» e data di verifica). Proponibile solo con evidenze sufficienti (≥ 3 osservazioni reali) e verifiche su permanenze, attese, orari di apertura, cut-off ed equità autisti. Esiti registrati solo per coppie di viaggi completati, una volta sola (`learn48w.js`, unico scrittore); km sconosciuti restano «non valutabile». Storico differenziato per compagnia, formato, stabilimento, terminal, deposito e tipo di strategia, con calibrazione del risparmio sugli esiti reali. Dati LTS mai salvati in memoria.

## V4.8.2 — Real Logistics Validation
Tempi allineati al motore V3.6 (l'orario del viaggio è l'appuntamento al **ritiro**): si verifica l'intero percorso ritiro → cliente → riconsegna → trasferimento → viaggio successivo con attese e percorrenze apprese per stato pieno/vuoto, aperture di ogni struttura, cut-off, riposi/limiti (valutati dal motore normativo sul piano dell'autista) e compatibilità del mezzo. Riutilizzo container vietato se l'export ha già un container diverso o la compagnia/formato/idoneità non coincidono; la concatenazione tradizionale resta sempre come alternativa. Esiti registrati solo per strategie realmente eseguite (autista esecutore, stesso container per lo street turn), anche in perdita; esiti incompatibili sullo stesso viaggio rifiutati. Il risparmio delle concatenazioni usa la base operativa verificata dell'autista.

## V4.8.3 — Final Safety Hardening
Nessuna nuova funzione. Ogni strategia è verificata dal motore V3.6 sull'intera programmazione dell'autista (viaggi precedenti, intermedi e successivi) e le strategie selezionate sono validate congiuntamente: se l'insieme viola appuntamenti, riposi, disponibilità o cut-off, la strategia meno vantaggiosa viene scartata. Compatibilità di terminal, compagnie, formati, operazioni e container verificata con `validateTrip`. Esiti non salvati se viaggi, strutture, basi o autisti provengono da LTS (anche identificativi). Test di integrazione con il motore reale (`tests/v483.test.mjs`).

## V4.8.4 — Final Release Validation
Viaggi non assegnati: la strategia è proponibile solo se l'integrazione nel turno dell'autista è verificata dal motore V3.6 (altrimenti non valutabile). Risparmio incrementale: confronto tra programmazione esistente e ottimizzata sulle sole tratte a vuoto che cambiano (km già evitati dal motore esclusi). Risparmio distinto in **stimato** (incrementale, contato nei totali), **ipotetico** (viaggi non assegnati, escluso dai totali) e **reale** (mediana di esecuzioni reali).

## V4.9.0 — Intelligent LTS Synchronization
Sincronizzazione unidirezionale e in sola lettura da LTS Registro Viaggi (`sync49.mjs`, nuovo; client, importazione, adattatore, autenticazione e TOTP invariati). Pulsante **Sincronizza ora**; aggiornamento periodico opzionale (5/15/30 min), **disattivato** all'avvio; indicatore dell'ultimo aggiornamento e dello stato della connessione. Aggiornamento differenziale calcolato in locale (gli endpoint esistenti non espongono `since`/etag/cursore): rilettura dei soli archivi autista la cui firma (nome, stato, contatori) è cambiata, lettura completa ogni 5 sincronizzazioni. Rilevamento di duplicati, variazioni (tariffe, extra, autisti, indirizzi) e conflitti; dati manuali mai sovrascritti o rimossi; riduzione anomala degli elenchi bloccata; gestione di 401/403/428, 429 (backoff esponenziale), rete assente e logout durante la lettura. Snapshot solo in memoria, azzerato a logout/scadenza. Compagnia, container, km e tempi di attesa non vengono dedotti. Dettagli ed evidenze: `docs/V4.9.0-RESOCONTO.md`.

## V5.0.0 — Persistent Secure Connection

**Altro → Sistema → Collegamento LTS** usa i quattro endpoint del [Registro Viaggi](https://github.com/pasqualemilano0-rgb/LTS-Registro-Viaggi/blob/main/runtime-config.mjs). Dopo l’accesso amministratore e Authenticator, Smart Planning sincronizza ogni 15 minuti. La prima importazione richiede conferma dell’anteprima. Gli aggiornamenti automatici rileggono gli archivi modificati e fanno una rilettura completa ogni 24 ore.

La sessione e i token ruotati restano in memoria. Smart Planning rinnova l’accesso prima delle letture che lo richiedono e rimuove i dati LTS quando rileva una revoca o esegui il logout. Con l’app in pausa o senza rete, riprende la sincronizzazione scaduta al primo momento utile. Chiudendo o ricaricando l’app serve un nuovo accesso con Authenticator. Un 401 può avviare un solo rinnovo. La lettura viene ripetuta una sola volta dopo la verifica della stessa identità amministratore e di Authenticator. Revoca, 403 e 428 chiudono subito la sessione. Se il token è scaduto al logout, il rinnovo serve esclusivamente a chiedere la revoca su LTS. Le risposte 429 ritardano le richieste successive secondo il backoff e l’eventuale `Retry-After`.

## Container in attesa (DA RITIRARE)
Il numero container è facoltativo: senza numero il viaggio IMPORT/EXPORT resta pienamente programmabile e assume automaticamente lo stato DA RITIRARE (nessun numero inventato). Il numero reale si associa dal dettaglio del viaggio (ISO 6346, nessun duplicato). Controllo operativo: IMPORT non parte senza numero; EXPORT può ritirare il vuoto ma non proseguire (carico/consegna) senza numero. Fasi: Da ritirare → Programmato → Ritirato → Riconsegnato. Test: `tests/pending.test.mjs`, `tests/ui-pending.test.mjs`.
