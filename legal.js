/** Motore normativo versionato. Parametri immutabili: l'apprendimento non può modificarli. Sorgenti da verificare dall'amministratore prima dell'uso operativo. */
const deepFreeze = o => { Object.values(o).forEach(v => typeof v === 'object' && v && deepFreeze(v)); return Object.freeze(o); };
export const RULES = deepFreeze({
  version: '2026.12-1',
  stato: 'trascrizione da conoscenza normativa; parametri principali (guida 9/10 h, 56/90 h, pausa 45 min dopo 4,5 h, riposi 11/9 h, settimanale 45/24 h) riscontrati il 2026-12-18 in sintesi di ricerca di EUR-Lex e Commissione UE; testo integrale non letto, nessuna verifica amministrativa',
  riscontro: { data: '2026-12-18', fonti: ['https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A32006R0561', 'https://transport.ec.europa.eu/transport-modes/road/social-provisions/driving-time-and-rest-periods_en', 'https://eur-lex.europa.eu/legal-content/EN/TXT/PDF/?uri=CELEX%3A32020R1054'], esito: 'coerente per i parametri elencati; compensazione dei riposi ridotti e rientro ogni 4 settimane (art. 8, par. 8 bis) non modellati' },
  fonti: [
    { id: 'REG-561-2006', titolo: 'Regolamento (CE) n. 561/2006 — tempi di guida, pause e riposi', url: 'https://eur-lex.europa.eu/eli/reg/2006/561/oj', ente: 'EUR-Lex', verificata: false },
    { id: 'REG-165-2014', titolo: 'Regolamento (UE) n. 165/2014 — tachigrafi', url: 'https://eur-lex.europa.eu/eli/reg/2014/165/oj', ente: 'EUR-Lex', verificata: false },
    { id: 'DIR-2002-15', titolo: 'Direttiva 2002/15/CE — orario di lavoro dei lavoratori mobili', url: 'https://eur-lex.europa.eu/eli/dir/2002/15/oj', ente: 'EUR-Lex', verificata: false },
    { id: 'DLGS-234-2007', titolo: 'D.Lgs. 19 novembre 2007, n. 234 — recepimento direttiva 2002/15/CE', url: 'https://www.normattiva.it/', ente: 'Normattiva', verificata: false },
    { id: 'CDS-art-142-174', titolo: 'Codice della Strada, art. 174 e 142 — sanzioni tempi di guida/riposo', url: 'https://www.normattiva.it/', ente: 'Normattiva', verificata: false },
    { id: 'MIT-DIVIETI', titolo: 'Calendario annuale divieti di circolazione veicoli > 7,5 t', url: 'https://www.mit.gov.it/', ente: 'MIT', verificata: false },
  ],
  params: {
    maxDrive: 540, maxDriveExt: 600, extPerWeek: 2, breakAfter: 270, breakMin: 45,
    maxSpan: 780, maxSpanReduced: 900, reducedPerWeek: 3, dailyRest: 660, dailyRestReduced: 540,
    weekDrive: 3360, fortnightDrive: 5400, maxWorkWeek: 3600, nightWork: 600,
    weeklyRestRegular: 2700, weeklyRestReduced: 1440,
  },
  semplificazioni: [
    'Pausa 45 min unica (la scomposizione 15+30 non è usata: più restrittiva).',
    'Riposo giornaliero 11 h; ridotto a 9 h (anche come impegno fino a 15 h) per max 3 volte a settimana.',
    'Guida 10 h max 2 volte a settimana; settimana 56 h; due settimane 90 h.',
    'Lavoro = guida + servizio; attesa non classificata (né lavoro né riposo) e quindi non conteggiata come lavoro né come riposo valido.',
    'Lavoro notturno: se il turno interseca 00:00–04:00, lavoro max 10 h.',
    'Riposo settimanale verificato solo per settimane con almeno 6 giorni di turni pianificati.',
  ],
  nonVerificabile: [
    'Ore effettive di guida, lavoro e riposo precedenti al periodo pianificato (assenti: assunte nulle).',
    'Media settimanale 48 h su 4 mesi (Dir. 2002/15/CE).',
    'Compensazione dei riposi settimanali ridotti (entro la terza settimana successiva).',
    'Rientro del conducente alla sede o residenza ogni quattro settimane (art. 8, par. 8 bis) e divieto di riposo settimanale regolare a bordo.',
    'Deroghe e regimi particolari (Reg. 561/2006 art. 13, trasporto combinato).',
    'Periodi di disponibilità (POA) effettivi e dati del cronotachigrafo.',
    'Divieti di circolazione e limitazioni dei mezzi pesanti, finché il calendario MIT non è caricato in Impostazioni.',
  ],
});
