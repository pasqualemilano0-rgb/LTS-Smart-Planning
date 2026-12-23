/** Dati SINTETICI dell'anteprima isolata: nessun nome, numero o importo reale. */
export const ADMIN = { id: 'a0000000-0000-4000-8000-000000000001', phone: '3000000000', password: 'anteprima-locale-28', codice: '246810', fattore: 'f0000000-0000-4000-8000-000000000001' };
/** Secondo amministratore sintetico: serve a provare che dati e bozze non passano da un utente all'altro. */
export const ADMIN2 = { ...ADMIN, id: 'a0000000-0000-4000-8000-000000000002', phone: '3000000009' };
const uid = n => 'd0000000-0000-4000-8000-' + String(n).padStart(12, '0');
export const AUTISTI = [
  { id: uid(1), phone: '+393000000001', firstName: 'Autista', lastName: 'A', status: 'active' },
  { id: uid(2), phone: '+393000000002', firstName: 'Autista', lastName: 'B', status: 'active' },
  { id: uid(3), phone: '+393000000003', firstName: 'Autista', lastName: 'C', status: 'disabled' },
  { id: null, phone: '+393000000004', firstName: 'Autista', lastName: 'D', status: 'invited' }
];
const giorno = (oggi, n) => new Date(Date.parse(oggi + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const viaggio = (oggi, id, n, client, city, container, fareCents, x = {}) => ({ id, date: giorno(oggi, n), client, city, container, secondClient: '', secondCity: '', services: [], note: '', adminNote: '', fareCents, secondFareCents: null, sumPickupFares: false, extraCents: {}, ...x });
/** Archivi per autista: coprono tariffa mancante, tariffa zero, seconda presa sommata e no, tutti gli extra, REEFER storico, note private e container ripetuto. */
export const archivi = oggi => {
  const v = (...a) => viaggio(oggi, ...a);
  const extra = { facchinaggioBilico: 1000, facchinaggioReefer: 1500, adr: 2000, pernotto: 4000, sabatoPorto: 2500, sabatoTrasferta: 3000, preOrario: 500 };
  const A = [
    v('via-a-1', 0, 'CLIENTE ALFA', 'NAPOLI', 'CNTR-DEMO-01', 12000, { note: 'NOTA PRIVATA AUTISTA A', adminNote: 'CONTROLLARE CMR' }),
    v('via-a-2', -1, 'CLIENTE BETA', 'CASERTA', 'CNTR-DEMO-02', null),
    v('via-a-3', -2, 'CLIENTE ALFA', 'NAPOLI', 'CNTR-DEMO-03', 12000, { secondClient: 'CLIENTE BETA', secondCity: 'CASERTA', secondFareCents: 9000, sumPickupFares: true }),
    v('via-a-4', -3, 'CLIENTE ALFA', 'NAPOLI', 'CNTR-DEMO-04', 12000, { secondClient: 'CLIENTE BETA', secondCity: 'CASERTA', secondFareCents: 9000, sumPickupFares: false }),
    v('via-a-5', -4, 'CLIENTE GAMMA', 'SALERNO', 'CNTR-DEMO-05', 15000, { services: Object.keys(extra), extraCents: extra }),
    v('via-a-6', -40, 'CLIENTE GAMMA', 'SALERNO', 'CNTR-DEMO-06', 14000, { services: ['reefer'], extraCents: { reefer: 3500 } }),
    v('via-a-7', -5, 'CLIENTE DELTA', 'AVELLINO', 'CNTR-DEMO-07', 0)
  ];
  const B = [
    v('via-b-1', 0, 'CLIENTE ALFA', 'NAPOLI', 'CNTR-DEMO-01', 12000),
    v('via-b-2', -1, 'CLIENTE DELTA', 'AVELLINO', 'CNTR-DEMO-08', null, { note: 'NOTA PRIVATA AUTISTA B' }),
    ...Array.from({ length: 40 }, (_, i) => v('via-b-s' + i, -6 - i, i % 2 ? 'CLIENTE ALFA' : 'CLIENTE GAMMA', i % 2 ? 'NAPOLI' : 'SALERNO', 'CNTR-DEMO-' + (100 + i), i % 2 ? 12000 : 15000))
  ];
  const persona = (i, trips, customers = [], tariffs = []) => ({ profile: { firstName: 'AUTISTA', lastName: 'ABC'[i] }, trips, customers, tariffs });
  const cli = (id, name, city, address = '') => ({ id, name, city, address, phone: '', vat: '' });
  return new Map([
    [uid(1), { revision: 7, giorni: 0, stato: persona(0, A, [cli('cli-a-1', 'CLIENTE PRIVATO', 'NOLA', 'VIA DEMO 9'), cli('cli-a-2', 'CLIENTE ALFA', 'NAPOLI')], [{ id: 'tar-a-1', customerId: 'cli-a-1', client: 'CLIENTE PRIVATO', city: 'NOLA', cents: 8000 }]) }],
    [uid(2), { revision: 3, giorni: 0, stato: persona(1, B) }],
    [uid(3), { revision: 1, giorni: 9, stato: persona(2, []) }]
  ]);
};
export const maps = () => [
  { name: 'CLIENTE ALFA', city: 'NAPOLI', address: 'VIA DEMO 1', mapsUrl: 'https://maps.app.goo.gl/demoAlfa0001', source: 'google_maps_link', operationalNotes: 'INGRESSO CANCELLO 2' },
  { name: 'CLIENTE GAMMA', city: 'SALERNO', address: 'VIA DEMO 3', mapsUrl: 'https://maps.app.goo.gl/demoGamma0003', source: 'google_maps_link', operationalNotes: '' },
  { name: 'CLIENTE BETA', city: 'CASERTA', address: 'VIA DEMO 2', mapsUrl: '', source: 'manual', operationalNotes: '' }
];
export const tariffe = () => [['CLIENTE ALFA', 'NAPOLI', 12500], ['CLIENTE BETA', 'CASERTA', 9000], ['CLIENTE GAMMA', 'SALERNO', 15000]]
  .map(([client, city, cents], i) => ({ id: 'e0000000-0000-4000-8000-00000000000' + (i + 1), client, city, cents, revision: 1 }));
export const richieste = () => [
  { id: 'b0000000-0000-4000-8000-000000000001', name: 'CLIENTE EPSILON', city: 'BENEVENTO', address: 'VIA DEMO 5', mapsUrl: 'https://maps.app.goo.gl/demoEpsilon05', driver: 'Autista A' },
  { id: 'b0000000-0000-4000-8000-000000000002', name: 'CLIENTE ZETA', city: 'NOLA', address: 'VIA DEMO 6', mapsUrl: 'https://maps.app.goo.gl/demoZeta000006', driver: 'Autista B' }
];
/** Letture Google Maps simulate: il servizio reale non è contattato. */
export const letture = { 'https://maps.app.goo.gl/demoNuovo0007': { name: 'CLIENTE ETA', city: 'POZZUOLI', address: 'VIA DEMO 7' } };
