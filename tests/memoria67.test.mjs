import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLogisticMemory, memoriaHtml, OBIETTIVO } from '../memoria67.mjs';
import { createSync } from '../sync49.mjs';

const U = i => '00000000-0000-4000-8000-' + String(i).padStart(12, '0');
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const trip = (id, date, o = {}) => ({ id, date, client: 'Cliente ' + (o.k ?? 'A'), city: o.city ?? 'Napoli', secondClient: o.sc ?? '', secondCity: o.scity ?? '', container: 'TEST1234567', note: 'privata', adminNote: 'riservata',
  services: o.s ?? [], fareCents: 'f' in o ? o.f : 3500, secondFareCents: o.f2 ?? null, sumPickupFares: o.sum ?? true, extraCents: o.x ?? {}, createdAt: o.ca ?? date + 'T08:00:00Z', updatedAt: date + 'T09:00:00Z' });
const arc = (trips, revision, letto = null) => ({ revision, letto, state: { trips } });
const day = n => new Date(Date.UTC(2026, 0, 1) + n * 864e5).toISOString().slice(0, 10);
/** Ricostruzione da zero: la memoria incrementale deve coincidere. */
const rebuild = (archives, off) => { const m = createLogisticMemory({ now: () => 0 }); for (const [id, a] of archives) m.ingest(id, a, id !== off); return m.summary(); };
const strip = s => { const { nuovi, aggiornati, revocati, ignorati, ultimo, ultimoCompleto, ...r } = s; return r; };

test('stesso trip.id in archivi diversi: eventi distinti; 100 letture identiche non duplicano', () => {
  const m = createLogisticMemory();
  m.ingest(U(1), arc([trip('t1', '2026-03-02')], 1)); m.ingest(U(2), arc([trip('t1', '2026-03-02')], 1));
  const s0 = m.summary();
  for (let i = 0; i < 100; i++) { m.ingest(U(1), arc([trip('t1', '2026-03-02')], 1)); m.ingest(U(2), arc([trip('t1', '2026-03-02')], null)); }
  assert.equal(m.size, 2); assert.deepEqual(strip(m.summary()), strip(s0)); assert.equal(m.summary().nuovi, 2);
});

test('importi come il Registro: snapshot, seconda presa, null ≠ 0, sabato trasferta una volta per autista e giorno', () => {
  const m = createLogisticMemory(), sab = { sabatoTrasferta: 1500 };
  m.ingest(U(1), arc([
    trip('a', '2026-03-07', { s: ['sabatoTrasferta'], x: sab, ca: '2026-03-07T07:00:00Z' }),
    trip('b', '2026-03-07', { s: ['sabatoTrasferta', 'adr'], x: { ...sab, adr: 1000 }, ca: '2026-03-07T10:00:00Z' }),
    trip('c', '2026-03-09', { sc: 'Cliente B', scity: 'Caserta', f2: 2000 }),
    trip('d', '2026-03-10', { sc: 'Cliente B', scity: 'Caserta', f2: 2000, sum: false }),
    trip('e', '2026-03-11', { f: null }),
    trip('z', '2026-03-12', { f: 0 })], 3));
  m.ingest(U(2), arc([trip('a', '2026-03-07', { s: ['sabatoTrasferta'], x: sab })], 1));
  const s = m.summary();
  // 3500+1500 | 3500+1000 | 3500+2000 | 3500 | 0 (mancante) | 0 (zero registrato) | autista 2: 3500+1500
  assert.equal(s.importoRegistrato, 5000 + 4500 + 5500 + 3500 + 0 + 0 + 5000);
  assert.equal(s.importiMancanti, 1);
  assert.deepEqual(s.coppie, [['CLIENTE A — NAPOLI → CLIENTE B — CASERTA', 2]]);
  assert.equal(s.autistaGiorni, 6);
  assert.equal(s.minutiDedotti, 0);
});

test('nuovo, corretto, cancellato e ripristinato senza duplicati; revisioni vecchie e archivi troncati ignorati', () => {
  const m = createLogisticMemory(), base = Array.from({ length: 20 }, (_, i) => trip('t' + i, day(i)));
  m.ingest(U(1), arc(base, 1));
  let r = m.ingest(U(1), arc([...base, trip('n', day(30))], 2)); assert.deepEqual([r.nuovi, r.aggiornati, r.revocati], [1, 0, 0]);
  r = m.ingest(U(1), arc([...base.slice(1), { ...base[0], fareCents: 4000 }, trip('n', day(30))], 3)); assert.deepEqual([r.nuovi, r.aggiornati, r.revocati], [0, 1, 0]);
  assert.equal(m.summary().importoRegistrato, 20 * 3500 + 500 + 3500);
  r = m.ingest(U(1), arc([...base.slice(1), { ...base[0], fareCents: 4000 }], 4)); assert.equal(r.revocati, 1);
  assert.equal(m.ingest(U(1), arc([...base, trip('n', day(30))], 3)).esito, 'revisione precedente');
  r = m.ingest(U(1), arc([...base.slice(1), { ...base[0], fareCents: 4000 }, trip('n', day(30))], 5)); assert.equal(r.nuovi, 1);
  assert.equal(m.ingest(U(1), { revision: 6, state: {} }).esito, 'incompleto');
  assert.equal(m.ingest(U(1), arc(base.slice(0, 3), 7, 'L1')).esito, 'riduzione anomala');
  assert.equal(m.ingest(U(1), arc(base.slice(0, 3), 7, 'L1')).esito, 'riduzione anomala', 'copia riusata: non conferma');
  assert.equal(m.ingest(U(1), arc(base.slice(0, 3), 7)).esito, 'riduzione anomala', 'lettura non verificata: non conferma');
  assert.equal(m.size, 21);
  assert.equal(m.ingest(U(1), arc(base.slice(0, 3), 7, 'L2')).revocati, 18, 'nuova lettura server della stessa revisione: si applica');
  assert.equal(m.size, 3);
});

test('record non validi scartati, nessun campo privato o temporale nella memoria', () => {
  const m = createLogisticMemory();
  const r = m.ingest(U(1), arc([trip('ok', '2026-02-02'), trip('ok', '2026-02-03'), trip('', '2026-02-02'), trip('x', '2026-02-30'), trip('y', '2026-02-04', { f: -5 }), trip('w', '2026-02-04', { s: ['sconosciuto'] }), { id: 'v' }], 1));
  assert.equal(r.scartati, 6); assert.equal(m.size, 1);
  const out = JSON.stringify(m.summary()) + memoriaHtml(m.summary(), esc, 0);
  assert.doesNotMatch(out, /TEST1234567|privata|riservata|T08:00|T09:00/);
  assert.doesNotMatch(readFileSync(new URL('../memoria67.mjs', import.meta.url), 'utf8'), /fetch\(|localStorage|indexedDB|sessionStorage|caches\.|postMessage/);
  m.wipe(); assert.equal(m.size, 0); assert.equal(m.summary().viaggi, 0);
  assert.match(memoriaHtml(m.summary(), esc), /In attesa della prima lettura completa/);
});

test('25 autisti, 18.200 record sintetici, 365 giorni di aggiornamenti: incrementale = ricostruzione, letture contate', () => {
  let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const archives = new Map(), revs = new Map(), next = new Map();
  for (let d = 1; d <= 25; d++) {
    const id = U(d), trips = [];
    for (let i = 0; i < 728; i++) trips.push(trip('T' + i, day(-730 + Math.floor(i * 730 / 728)), { k: 'K' + rnd(60), city: 'C' + rnd(25), s: rnd(5) ? [] : ['adr'], x: { adr: 1000 }, f: rnd(40) ? 3000 + rnd(20) * 100 : null }));
    archives.set(id, trips); revs.set(id, 1); next.set(id, 728);
  }
  let letto = 0, tempo = 0, aut = new Set(archives.keys());
  const t0 = performance.now(), m = createLogisticMemory({ now: () => ++tempo });
  const snap = () => new Map([...archives].filter(([id]) => aut.has(id)).map(([id, t]) => [id, arc(t.slice(), revs.get(id))]));
  const giro = () => m.sync(new Map([...snap()].map(([id, a]) => [id, { state: a.state, rev: a.revision, letto: ++letto, on: id !== U(24) }])), { completa: true, elenco: { completo: true, ids: aut } });
  giro();
  assert.equal(m.size, 18200); const boot = performance.now() - t0, c0 = m.summary().ultimoCompleto; assert.ok(c0);
  let changes = 0;
  for (let g = 0; g < 365; g++) {
    for (let d = 1; d <= 25; d++) {
      if (rnd(3)) continue;
      const id = U(d), t = archives.get(id), op = rnd(10);
      if (op < 7) t.push(trip('T' + next.set(id, next.get(id) + 1).get(id), day(g), { k: 'K' + rnd(60), city: 'C' + rnd(25) }));
      else if (op < 9) { const i = rnd(t.length); t[i] = { ...t[i], fareCents: 2500 + rnd(30) * 100 }; }
      else t.splice(rnd(t.length), 1);
      revs.set(id, revs.get(id) + 1); changes++;
    }
    if (g === 200) aut = new Set([...aut].filter(id => id !== U(25)));
    const r = giro(); assert.equal(r.problemi, 0);
  }
  assert.ok(m.summary().ultimoCompleto > c0);
  const total = [...archives].filter(([id]) => aut.has(id)).reduce((s, [, t]) => s + t.length, 0);
  assert.equal(m.size, total);
  assert.deepEqual(strip(m.summary()), strip(rebuild(snap(), U(24))));
  const s = m.summary();
  assert.equal(s.viaggi, total); assert.deepEqual([s.autisti, s.autistiInattivi], [23, 1]); assert.equal(s.viaggiInattivi, archives.get(U(24)).length); assert.equal(s.revocati > 0 && s.aggiornati > 0, true);
  assert.ok(s.mediaGiornoAutista > 0 && s.giorniObiettivo >= 0 && OBIETTIVO.giorno === 3500);
  const ms = performance.now() - t0;
  console.log(`memoria67: bootstrap 18.200 in ${boot.toFixed(0)} ms; ${changes} revisioni in 365 giorni; ${total} viaggi finali; totale ${ms.toFixed(0)} ms; heap ${(process.memoryUsage().heapUsed / 1048576).toFixed(0)} MB`);
  assert.ok(ms < 60000);
});

test('sincronizzazione: letture solo degli archivi cambiati (revisione), storico degli autisti non attivi, nessuna scrittura', async () => {
  const drivers = Array.from({ length: 25 }, (_, i) => ({ id: U(i + 1), name: 'Autista ' + i, status: i < 23 ? 'active' : 'blocked', counts: { trips: 1 }, revision: 1, updatedAt: '2026-01-01T00:00:00Z' }));
  const calls = []; let t = 0;
  const client = { authenticated: true, epoch: 1, need() {}, async tariffs() { return { tariffs: [], extraRates: {} }; }, async drivers() { return { drivers: structuredClone(drivers) }; },
    async archive(id) { calls.push(id); const d = drivers.find(x => x.id === id); return { archive: { revision: d.revision, state: { trips: [trip('t-' + d.revision, '2026-01-0' + Math.min(9, d.revision))], customers: [] } } }; } };
  const S = { drivers: [], locations: [], trips: [], sospesi: [], priv: { loc: {}, tt: {}, prof: {} } };
  const sync = createSync({ now: () => (t += 100000) }), m = createLogisticMemory();
  let res = await sync.run(client, S, async () => ({}), { auto: true }); sync.commit(res, client); m.sync(res.snap.arch, { completa: true, elenco: res.elenco });
  assert.equal(calls.length, 25); assert.equal(m.size, 25); assert.equal(res.data.driversNew.length <= 23, true);
  drivers[4].revision = 2; calls.length = 0;
  res = await sync.run(client, S, async () => ({}), { auto: true }); sync.commit(res, client); const r = m.sync(res.snap.arch, { completa: true, elenco: res.elenco });
  assert.deepEqual(calls, [U(5)]); assert.deepEqual([r.nuovi, r.revocati], [1, 1]); assert.equal(m.size, 25);
  assert.equal(Object.keys(client).some(k => /write|save|update|delete/i.test(k)), false);
});

test('V6.7.1 difetto 1: denominatori = giornate e mesi con viaggi anche a totale zero; null ≠ 0; somme incomplete segnalate', () => {
  const m = createLogisticMemory();
  m.ingest(U(1), arc([trip('a', '2026-03-02', { f: 7000 }), trip('b', '2026-03-03', { f: 0 }), trip('c', '2026-04-01', { f: 0 })], 1));
  let s = m.summary();
  assert.deepEqual([s.autistaGiorni, s.mediaGiornoAutista, s.giorniObiettivo, s.autistaMesi, s.mesiObiettivo], [3, Math.round(7000 / 3), 1, 2, 0]);
  assert.deepEqual([s.importoRegistrato, s.importiMancanti, s.giornateIncomplete, s.mesiIncompleti], [7000, 0, 0, 0]);
  m.ingest(U(2), arc([trip('n', '2026-03-02', { f: null })], 1)); s = m.summary();
  assert.deepEqual([s.autistaGiorni, s.autistaMesi, s.importiMancanti, s.senzaImporto, s.giornateIncomplete, s.mesiIncompleti], [4, 3, 1, 1, 1, 1]);
  assert.equal(s.mediaGiornoAutista, Math.round(7000 / 4));
  assert.match(memoriaHtml(s, esc), /su 4 giornate · 1 a obiettivo · somma incompleta in 1/);
  const n = createLogisticMemory(); n.ingest(U(3), arc([trip('x', '2026-03-02', { f: null })], 1)); const z = n.summary();
  assert.deepEqual([z.importoRegistrato, z.mediaGiornoAutista, z.autistaGiorni, z.giornateIncomplete], [null, null, 1, 1]);
  assert.match(memoriaHtml(z, esc), /n\/d su 1 giornate/);
});

test('V6.7.1 difetto 2: archivi assenti dall’elenco autorevole completo revocati; non leggibili conservati; inattivi separati', () => {
  let t = 0; const m = createLogisticMemory({ now: () => ++t }), A = { state: { trips: [trip('a', '2026-03-02')] }, rev: 1, letto: 1 };
  const arch = o => new Map(Object.entries(o)), el = (completo, ...ids) => ({ completo, ids: new Set(ids) });
  m.sync(arch({ [U(1)]: A, [U(2)]: { ...A, on: false }, [U(3)]: A }), { completa: true, elenco: el(true, U(1), U(2), U(3)) });
  let s = m.summary(); assert.deepEqual([s.viaggi, s.autisti, s.autistiInattivi, s.viaggiInattivi], [3, 2, 1, 1]); const c0 = s.ultimoCompleto; assert.ok(c0);
  let r = m.sync(arch({ [U(1)]: A }), { completa: false, elenco: el(true, U(1), U(2)) });
  s = m.summary(); assert.deepEqual([r.autistiRimossi, r.revocati, s.viaggi, s.autistiInattivi], [1, 1, 2, 1], 'U3 non più autorizzato revocato; U2 non letto conservato');
  assert.equal(s.ultimoCompleto, c0, 'lettura fallita: ultimo completo fermo');
  r = m.sync(arch({ [U(1)]: A }), { completa: true, elenco: el(false, U(1)) });
  assert.deepEqual([r.autistiRimossi, m.size, m.summary().ultimoCompleto], [0, 2, c0], 'elenco non completo: nessuna revoca, nessun avanzamento');
  m.sync(arch({ [U(1)]: A, [U(2)]: { ...A, on: false } }), { completa: true, elenco: el(true, U(1), U(2)) });
  assert.ok(m.summary().ultimoCompleto > c0);
  m.sync(new Map(), { completa: true, elenco: el(true) }); assert.equal(m.size, 0, 'nessun archivio autorizzato: memoria vuota');
});

test('V6.7.1 difetto 3: riduzione non confermata da copia riusata; serve nuova lettura server; ultimo completo fermo su anomalie', async () => {
  const many = n => Array.from({ length: n }, (_, i) => trip('t' + i, day(i)));
  const drivers = [{ id: U(1), name: 'A', status: 'active', counts: { trips: 1 }, revision: 1 }];
  let arch = many(20), calls = 0, t = 0;
  const client = { authenticated: true, epoch: 1, need() {}, async tariffs() { return { tariffs: [], extraRates: {} }; }, async drivers() { return { drivers: structuredClone(drivers) }; },
    async archive() { calls++; return { archive: { revision: drivers[0].revision, state: { trips: structuredClone(arch), customers: [] } } }; } };
  const S = { drivers: [], locations: [], trips: [], sospesi: [], priv: { loc: {}, tt: {}, prof: {} } };
  const sync = createSync({ now: () => (t += 100000) }), m = createLogisticMemory({ now: () => t });
  const giro = async (rileggi = new Set()) => { const res = await sync.run(client, S, async () => ({}), { auto: true, rileggi }); sync.commit(res, client); return m.sync(res.snap.arch, { completa: !res.delta.archivi.failed, elenco: res.elenco }); };
  await giro(); assert.equal(m.size, 20); const c0 = m.summary().ultimoCompleto;
  arch = many(3); drivers[0].revision = 2; await giro();
  assert.deepEqual([m.size, m.summary().inAttesa, m.summary().ultimoCompleto], [20, 1, c0]);
  calls = 0; const r = await giro(); assert.equal(calls, 0, 'copia riusata dalla cache');
  assert.deepEqual([r.problemi, m.size, m.summary().ultimoCompleto], [1, 20, c0], 'riusata: nessuna conferma, nessun avanzamento');
  assert.deepEqual([...m.rileggi()], [U(1)]);
  calls = 0; await giro(m.rileggi()); assert.equal(calls, 1, 'nuova lettura server forzata');
  assert.deepEqual([m.size, m.summary().inAttesa], [3, 0]); assert.ok(m.summary().ultimoCompleto > c0);
  const c1 = m.summary().ultimoCompleto;
  arch = many(4); calls = 0; await giro(new Set([U(1)])); assert.equal(calls, 1);
  assert.deepEqual([m.size, m.summary().ultimoCompleto], [3, c1], 'stessa revisione con contenuto diverso: incoerente, ignorata');
  assert.equal(m.ingest(U(1), { revision: null, state: { trips: many(3) } }).esito, 'revisione incoerente');
  assert.equal(m.ingest(U(1), { revision: 1, state: { trips: many(3) } }).esito, 'revisione precedente');
  assert.equal(m.ingest(U(1), { revision: 9, state: {} }).esito, 'incompleto');
  assert.equal(m.sync(new Map([[U(1), { rev: 1, state: { trips: many(3) }, letto: 99 }]]), { completa: true, elenco: { completo: true, ids: new Set([U(1)]) } }).problemi, 1);
  assert.equal(m.summary().ultimoCompleto, c1);
});

test('app: memoria solo in sessione, azzerata alla disconnessione, nessun nuovo endpoint', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /sync\.wipe\(\); ltsRes = null; MEM67\.wipe\(\);/);
  assert.match(app, /if \(client !== c \|\| c\.epoch !== res\.epoch\) return;[\s\S]{0,300}MEM67\.sync\(res\.snap\.arch, \{ completa: [^}]*elenco: res\.elenco \}\)/);
  assert.match(app, /rileggi: MEM67\.rileggi\(\)/);
  assert.doesNotMatch(readFileSync(new URL('../lavoro.js', import.meta.url), 'utf8'), /MEM67|memoria67/);
  assert.ok(app.split('\n').length < 1800);
});

test('V6.9 contratto Registro: autisti rimossi (status removed) revocati anche con archivio leggibile; disabilitati solo storico', async () => {
  const drivers = [['active', 1], ['disabled', 2], ['removed', 3]].map(([status, i]) => ({ id: U(i), name: 'A' + i, status, counts: { trips: 1 }, revision: 1 }));
  const calls = []; let t = 0;
  const client = { authenticated: true, epoch: 1, need() {}, async tariffs() { return { tariffs: [], extraRates: {} }; }, async drivers() { return { drivers: structuredClone(drivers) }; },
    async archive(id) { calls.push(id); return { archive: { revision: 1, state: { trips: [trip('t', '2026-01-02')], customers: [] } } }; } };
  const S = { drivers: [], locations: [], trips: [], sospesi: [], priv: { loc: {}, tt: {}, prof: {} } };
  const sync = createSync({ now: () => (t += 100000) }), m = createLogisticMemory(), res = await sync.run(client, S, async () => ({}), { auto: true });
  m.sync(res.snap.arch, { completa: true, elenco: res.elenco });
  assert.deepEqual(calls.sort(), [U(1), U(2)], 'archivio rimosso mai letto'); assert.deepEqual([m.summary().autisti, m.summary().autistiInattivi, m.size], [1, 1, 2]);
});


test('Multipresa V2: 3–20 prese, tariffa somma/unica, importi mancanti e sedi aggiuntive, correzioni',()=>{
 const m=createLogisticMemory(), a={...trip('a','2026-12-01',{sc:'Secondo',scity:'Nola',f:1500,f2:2000}),extraPickups:[{id:'p3',client:'Terzo',city:'Salerno',fareCents:2500}]};
 const b={...trip('b','2026-12-02',{sc:'Secondo',scity:'Nola',f:1500,f2:2000,sum:false}),extraPickups:[{id:'p3',client:'Terzo',city:'Salerno',fareCents:2500}]};
 const c={...trip('c','2026-12-03',{sc:'Secondo',scity:'Nola',f:1500,f2:2000}),extraPickups:Array.from({length:18},(_,i)=>({id:'p'+i,client:'Cliente '+i,city:'Città '+i,fareCents:100}))};
 const d={...trip('d','2026-12-04',{sc:'Secondo',scity:'Nola',f:1500,f2:2000}),extraPickups:[{id:'p3',client:'Quarto',city:'Caserta',fareCents:null}]};
 m.ingest(U(1),arc([a,b,c,d],1));let s=m.summary();assert.equal(s.viaggi,4);assert.equal(s.importoRegistrato,6000+1500+5300+3500);assert.equal(s.importiMancanti,1);assert.equal(s.localita,22);assert.ok(s.sedi.some(([k])=>k==='TERZO — SALERNO'));assert.ok(s.coppie.some(([k])=>k.includes('TERZO — SALERNO')));
 const a2=structuredClone(a);a2.extraPickups[0].fareCents=3000;assert.equal(m.ingest(U(1),arc([a2,b,c,d],2)).aggiornati,1);assert.equal(m.summary().importoRegistrato,s.importoRegistrato+500);
 for(const malformed of [null,[{id:'p',client:'Terzo',city:'',fareCents:2}],Array.from({length:19},(_,i)=>({id:String(i),client:'Z',city:'Y',fareCents:0})),[{id:'p',client:'X',city:'Y',fareCents:1},{id:'p',client:'X',city:'Y',fareCents:2}]]){const bad={...a2,extraPickups:malformed};assert.equal(m.ingest(U(1),arc([bad],3)).esito,'incompleto');assert.equal(m.size,4);}
});
