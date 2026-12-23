/** Mappa del portale: aree, voci, ruoli e schede delle tavole approvate. Solo configurazione. */
/** Viste reali di LTS Admin: [pulsante originale, titolo, sottotitolo]. */
export const ADMIN = {
  overview: ['overview-tab', 'Cruscotto Admin', 'Indicatori, approvazioni e stato dei servizi'], drivers: ['management-tab', 'Autisti e accessi', 'Inviti, stato account, credenziali e archivi'], trips: ['report-tab', 'Registro viaggi', 'Storico, ricerca e dettaglio'],
  approvals: ['overview-tab', 'Approvazioni Google Maps', 'Verifica i clienti proposti e conferma le tariffe aziendali'], customers: ['customers-tab', 'Clienti e sedi', 'Anagrafica aziendale, Google Maps e inserimento manuale'], payroll: ['payroll-tab', 'Documenti e buste paga', 'Bozza, pubblicazione e revoca riservate'], analysis: ['analysis-tab', 'Analisi e grafici', 'Confronti, periodi, clienti e località'],
  records: ['records-tab', 'Archivi autisti · Modifica viaggio', 'Stessi campi, selettori e servizi dell’editor LTS Admin attuale'], rates: ['rates-tab', 'Tariffe e servizi', 'Listino aziendale ed extra; i viaggi già registrati non cambiano'], alerts: ['alerts-tab', 'Anomalie', 'Coda amministrativa delle verifiche'],
  exports: ['exports-tab', 'Report PDF ed Excel', 'Esportazioni del periodo selezionato'], security: ['security-tab', 'Sicurezza e accessi', 'MFA, sessioni e stato dei servizi']
};
/** Viste reali di Smart Planning (chiavi di app.js; torre.x = modulo della Torre). */
export const PLANNING = {
  dash: 'Pianificazione del giorno', torre: 'Torre di controllo', 'torre.eventi': 'Imprevisti operativi', 'torre.margini': 'Tempi e margini', 'torre.booking': 'Booking', 'torre.piazzale': 'Piazzale e preparazione', 'torre.equita': 'Equità', viaggi: 'Viaggi da programmare', nuovo: 'Nuovo viaggio', turni: 'Programmazione autisti', cal: 'Calendario', mappa: 'Mappa operativa', opt: 'Ottimizzatore', abbin: 'Abbinamenti', genera: 'Imprevisti e indisponibilità',
  clitar: 'Clienti e tariffe (lettura)', clienti: 'Stabilimenti', comp: 'Compagnie marittime', intel: 'Customer Intelligence', aut: 'Autisti in Planning', terminal: 'Terminal vuoti', porti: 'Porti', term: 'Terminal e porti', risorse: 'Semirimorchi e Drop & Hook', cont: 'Container e magazzino', inv: 'Inventario container', recup: 'Recuperi e scadenze', compensi: 'Compensi autisti', econ: 'Monitoraggio economico', norm: 'Normativa e riposi',
  appren: 'Apprendimento', appr: 'Strategie e laboratorio', memv: 'Memoria logistica', stat: 'Statistiche', ind: 'Indicatori', arch: 'Archivio operativo', reg: 'Arrivo e partenza', truck: 'Truck Intelligence', sett: 'Impostazioni Planning', imp: 'Parametri', bk: 'Backup Planning', d1: 'Archivio D1'
};
const PIAZZALE = ['torre.piazzale', 'cont', 'inv', 'recup'], ECONOMIA = ['compensi', 'econ', 'torre.equita', 'clitar'];
/** Ruoli: solo `admin` esiste sul server. Gli altri sono una proposta di navigazione (flag OFF), non un'autorizzazione. */
export const RUOLI = {
  admin: { nome: 'Amministratore', planning: () => true, admin: true },
  programmatore: { nome: 'Programmatore', planning: k => !ECONOMIA.includes(k), admin: false },
  operatore: { nome: 'Operatore piazzale', planning: k => PIAZZALE.includes(k), admin: false }
};
/** Consentita al ruolo? `r` = rotta senza «#/». */
export const consentita = (ruolo, r) => { const R = Object.hasOwn(RUOLI, ruolo) && RUOLI[ruolo], [a, b = ''] = r.split('/'); if (!R) return false; if (a === 'admin') return R.admin && Object.hasOwn(ADMIN, b); if (a === 'planning') return Object.hasOwn(PLANNING, b) && R.planning(b); return r === '' ? true : Object.hasOwn(AREE, r) && (R.admin || !!AREE[r].schede.some(s => visibile(ruolo, s))); };
export const visibile = (ruolo, s) => consentita(ruolo, s.vai);

/** Schede 2×2 delle tavole: t titolo, s sottotitolo, vai rotta, az [etichetta, rotta, selettore da premere], d dati (chiave di lettura), p piede. */
export const AREE = {
  organizzazione: { t: 'Organizzazione', s: 'Anagrafiche, clienti, tariffe e accessi in un unico spazio.', schede: [
    { t: 'Autisti e presenze', s: 'Anagrafica e stato degli account', vai: 'admin/drivers', az: ['＋ Nuovo autista', 'admin/drivers', '#invite-first'], d: 'autisti', p: 'Ferie e permessi: proposta non attiva, nessun contratto esistente.' },
    { t: 'Clienti e sedi', s: 'Aziendali, Google Maps e approvazioni', vai: 'admin/customers', az: ['＋ Nuovo cliente', 'admin/customers', '[data-open-manual]'], altri: [['Da Google Maps', 'admin/customers', '[data-open-maps]'], ['Approvazioni', 'admin/approvals']], d: 'clienti', p: 'Unico punto di modifica: nessuna copia in Smart Planning.' },
    { t: 'Tariffe e servizi', s: 'Listino aziendale ed extra', vai: 'admin/rates', az: ['＋ Nuova tariffa', 'admin/rates'], d: 'tariffe', p: 'Una nuova tariffa non ricalcola i viaggi già registrati.' },
    { t: 'Utenti e accessi', s: 'Inviti, sessioni e verifica in due passaggi', vai: 'admin/security', az: ['＋ Invita utente', 'admin/drivers', '#invite-first'], d: 'accessi', p: 'Ruoli programmatore e operatore: da autorizzare sul server.' }] },
  amministrazione: { t: 'Amministrazione', s: 'Controllo dei viaggi registrati, compensi, documenti e anomalie.', schede: [
    { t: 'Registro viaggi', s: 'Storico, ricerca e dettaglio', vai: 'admin/trips', az: ['Esporta', 'admin/exports'], altri: [['Archivi autisti', 'admin/records'], ['Cruscotto Admin', 'admin/overview']], d: 'viaggi', p: 'Accesso autorizzato allo storico; nessuna duplicazione dei viaggi.' },
    { t: 'Compensi', s: 'Totali registrati del mese', vai: 'admin/analysis', az: ['Report mese', 'admin/exports'], d: 'compensi', p: 'Importi registrati distinti dalle stime della programmazione.' },
    { t: 'Documenti e scadenze', s: 'Documenti paghe autorizzati', vai: 'admin/payroll', az: ['＋ Nuovo documento', 'admin/payroll'], d: 'documenti', p: 'Non esposti alla logistica. Le scadenze personali restano nell’app autista.' },
    { t: 'Anomalie e controlli', s: 'Coda amministrativa delle verifiche', vai: 'admin/alerts', az: ['Filtra', 'admin/alerts'], altri: [['Correggi con azione diretta', 'correzione']], d: 'anomalie', p: 'Una voce sparisce solo quando il dato risulta corretto alla rilettura.' }] },
  logistica: { t: 'Smart Planning', s: 'Programmazione, booking, terminal e piazzale.', schede: [
    { t: 'Programmazione giornaliera', s: 'Viaggi, turni e assegnazioni', vai: 'planning/turni', az: ['Genera proposta', 'planning/turni'], altri: [['Posizionamenti', 'posizionamenti'], ['Viaggi', 'planning/viaggi'], ['Calendario', 'planning/cal'], ['Mappa', 'planning/mappa'], ['Abbinamenti', 'planning/abbin'], ['Imprevisti', 'planning/genera']], d: 'giornata', p: 'Nessuna assegnazione automatica senza approvazione.' },
    { t: 'Booking e terminal', s: 'Quantità, nave, accettazione e chiusure', vai: 'planning/torre.booking', az: ['＋ Booking', 'planning/torre.booking'], altri: [['Terminal', 'planning/terminal'], ['Porti', 'planning/porti']], d: 'torre:booking', p: 'Finestre non confermate restano da verificare.' },
    { t: 'Piazzale e magazzino', s: 'Vuoti, pieni e scarico a magazzino', vai: 'planning/cont', az: ['＋ Entrata', 'planning/cont'], altri: [['Inventario', 'planning/inv'], ['Recuperi', 'planning/recup']], d: 'torre:piazzale', p: 'Disponibilità solo da movimenti confermati.' },
    { t: 'Preparazione piazzale', s: 'Entro le 18:00, con il foglio per domani', vai: 'planning/torre.piazzale', az: ['Foglio PDF', 'piazzale'], altri: [['Cerca container', 'planning/inv']], p: 'La gestisce l’amministratore: nessun secondo account obbligatorio.' }] },
  intelligence: { t: 'LTS Intelligence', s: 'Memoria, previsioni, suggerimenti ed equità.', schede: [
    { t: 'Memoria logistica', s: 'Osservazioni verificate e stime', vai: 'planning/memv', az: ['Apri memoria', 'planning/memv'], altri: [['Customer Intelligence', 'planning/intel'], ['Statistiche', 'planning/stat']], p: 'Le simulazioni non entrano nella memoria reale.' },
    { t: 'Compensi ed equità', s: 'Obiettivi e residui stimati', vai: 'planning/compensi', az: ['Apri equità', 'planning/torre.equita'], altri: [['Monitoraggio economico', 'planning/econ']], d: 'torre:equita', p: 'Stime separate dai compensi registrati.' },
    { t: 'Laboratorio', s: 'Strategie e prove isolate', vai: 'planning/appr', az: ['Apri laboratorio', 'planning/appr'], altri: [['Ottimizzatore', 'planning/opt'], ['Indicatori', 'planning/ind']], p: 'Prove senza effetto sul piano.' },
    { t: 'Previsioni e feedback', s: 'Errori previsionali e apprendimento', vai: 'planning/appren', az: ['Apri apprendimento', 'planning/appren'], altri: [['Tempi e margini', 'planning/torre.margini']], p: 'Motore adattivo (PR #27): non integrato, in attesa di collaudo.' }] },
  controlli: { t: 'Controlli e report', s: 'Archivi, analisi, esportazioni e sicurezza.', schede: [
    { t: 'Archivi autisti', s: 'Viaggi, clienti e tariffe personali, storico', vai: 'admin/records', az: ['Apri archivio', 'admin/records'], d: 'archivi', p: 'La nota privata dell’autista non è mai mostrata.' },
    { t: 'Analisi e grafici', s: 'Periodi, clienti, confronti', vai: 'admin/analysis', az: ['Vedi report', 'admin/analysis'], d: 'compensi' , p: 'Dati sincronizzati, consultazione riservata.' },
    { t: 'Report PDF / Excel', s: 'Esportazioni complete del periodo', vai: 'admin/exports', az: ['Genera report', 'admin/exports'], p: 'Generati sul dispositivo dal codice Admin attuale.' },
    { t: 'Sicurezza e accessi', s: 'MFA, sessioni e servizi', vai: 'admin/security', az: ['Verifica stato', 'admin/security'], altri: [['Correzione rapida', 'correzione']], d: 'accessi', p: 'Centro installazioni: rollout avanzato non attivo nella configurazione reale.' }] },
  strumenti: { t: 'Strumenti', s: 'Inserimento, mappa, porti e risorse.', schede: [
    { t: 'Nuovo viaggio', s: 'Inserimento guidato da programmare', vai: 'planning/nuovo', az: ['＋ Nuovo viaggio', 'planning/nuovo'], altri: [['Archivio operativo', 'planning/arch'], ['Arrivo e partenza', 'planning/reg']], p: 'Non crea un viaggio maturato nel Registro.' },
    { t: 'Mappa e itinerari', s: 'Strutture, percorsi e Truck Intelligence', vai: 'planning/mappa', az: ['Apri mappa', 'planning/mappa'], altri: [['Truck Intelligence', 'planning/truck'], ['Stabilimenti', 'planning/clienti']], p: 'Nessuna posizione GPS.' },
    { t: 'Porti e terminal', s: 'Orari, chiusure e compagnie', vai: 'planning/porti', az: ['Apri porti', 'planning/porti'], altri: [['Terminal vuoti', 'planning/terminal'], ['Terminal e porti', 'planning/term'], ['Compagnie', 'planning/comp']], p: 'Orari da fonti esistenti, da verificare.' },
    { t: 'Risorse e impostazioni', s: 'Semirimorchi, normativa, parametri e backup', vai: 'planning/risorse', az: ['Apri risorse', 'planning/risorse'], altri: [['Autisti', 'planning/aut'], ['Clienti e tariffe', 'planning/clitar'], ['Normativa', 'planning/norm'], ['Parametri', 'planning/imp'], ['Backup', 'planning/bk'], ['Archivio D1', 'planning/d1'], ['Impostazioni', 'planning/sett'], ['Torre di controllo', 'planning/torre'], ['Imprevisti operativi', 'planning/torre.eventi'], ['Giornata', 'planning/dash']], p: 'Il collegamento LTS di Planning resta nell’app attuale: sessione unica da autorizzare.' }] },
  posizionamenti: { t: 'Posizionamenti', s: 'Sgancio e aggancio dal cliente. Il cliente comunica il numero: LTS non sceglie il container.', schede: [] },
  piazzale: { t: 'Foglio piazzale di domani', s: 'Solo passaggi effettivi al piazzale della programmazione confermata.', schede: [] },
  correzione: { t: 'Correzione rapida e sincronizzazione', s: 'Cinque potenziamenti senza modificare il flusso di salvataggio dell’editor esistente.', schede: [] }
};
/** Menu laterale: [gruppo, [[icona, etichetta, rotta]…]]. */
export const MENU = [
  ['', [['⌂', 'Panoramica', '']]],
  ['Organizzazione', [['♟', 'Autisti e presenze', 'admin/drivers'], ['◉', 'Clienti e sedi', 'admin/customers'], ['€', 'Tariffe e servizi', 'admin/rates'], ['⚙', 'Utenti e accessi', 'admin/security']]],
  ['Amministrazione', [['▤', 'Registro viaggi', 'admin/trips'], ['✎', 'Archivi autisti', 'admin/records'], ['€', 'Compensi', 'admin/analysis'], ['▧', 'Documenti e scadenze', 'admin/payroll'], ['!', 'Anomalie', 'correzione']]],
  ['Logistica', [['▦', 'Programmazione', 'planning/turni'], ['⇄', 'Posizionamenti', 'posizionamenti'], ['▥', 'Booking e terminal', 'planning/torre.booking'], ['▣', 'Piazzale e magazzino', 'planning/cont'], ['▣', 'Preparazione piazzale', 'planning/torre.piazzale'], ['▤', 'Foglio piazzale PDF', 'piazzale']]],
  ['Intelligenza', [['◇', 'Memoria logistica', 'planning/memv'], ['↔', 'Compensi ed equità', 'planning/compensi'], ['◈', 'Laboratorio', 'planning/appr']]],
  ['Tutte le aree', [['▸', 'Organizzazione', 'organizzazione'], ['▸', 'Amministrazione', 'amministrazione'], ['▸', 'Smart Planning', 'logistica'], ['▸', 'LTS Intelligence', 'intelligence'], ['▸', 'Controlli e report', 'controlli'], ['▸', 'Strumenti', 'strumenti']]]
];
