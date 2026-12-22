import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLogisticMemory, memoriaHtml, OBIETTIVO } from '../memoria67.mjs';
import { createSync } from '../sync49.mjs';

const U = i => '00000000-0000-4000-8000-' + String(i).padStart(12, '0');
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const trip = (id, date, o = {}) => ({ id, date, client: 'Cliente ' + (o.k ?? 'A'), city: o.city ?? 'Napoli', secondClient: o.sc ?? '', secondCity: o.scity ?? '', container: 'TEST1234567', note: 'privata', adminNote: 'riservata',
  services: o.s ?? [], fareCents: 'f' in o ? o.f : 3500, secondFareCents: o.f2 ?? null, sumPickupFares: o.sum ?? true, extraCents: o.x ?? {}, createdAt: o.ca ?? date + 'T08:00:00Z', updatedAt: date + 'T09:00:00Z' });
const arc = (trips, revision) => ({ revision, state: { trips } });
const day = n => new Date(Date.UTC(2026, 0, 1) + n * 864e5).toISOString().slice(0, 10);
/** Ricostruzione da zero: la memoria incrementale deve coincidere. */
const rebuild = archives => { const m = createLogisticMemory({ now: () => 0 }); for (const [id, a] of archives) m.ingest(id, a); return m.summary(); };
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
  assert.equal(m.ingest(U(1), arc(base.slice(0, 3), 7)).esito, 'riduzione anomala');
  assert.equal(m.size, 21);
  assert.equal(m.ingest(U(1), arc(base.slice(0, 3), 7)).revocati, 18, 'la stessa revisione confermata due volte si applica');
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
  const t0 = performance.now(), m = createLogisticMemory();
  const snap = () => new Map([...archives].map(([id, t]) => [id, arc(t.slice(), revs.get(id))]));
  for (const [id, a] of snap()) m.ingest(id, a);
  assert.equal(m.size, 18200); const boot = performance.now() - t0;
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
    for (const [id, a] of snap()) m.ingest(id, a);
  }
  const total = [...archives.values()].reduce((s, t) => s + t.length, 0);
  assert.equal(m.size, total);
  assert.deepEqual(strip(m.summary()), strip(rebuild(snap())));
  const s = m.summary();
  assert.equal(s.viaggi, total); assert.equal(s.autisti, 25); assert.equal(s.revocati > 0 && s.aggiornati > 0, true);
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
  let res = await sync.run(client, S, async () => ({}), { auto: true }); sync.commit(res, client); m.sync(res.snap.arch, true);
  assert.equal(calls.length, 25); assert.equal(m.size, 25); assert.equal(res.data.driversNew.length <= 23, true);
  drivers[4].revision = 2; calls.length = 0;
  res = await sync.run(client, S, async () => ({}), { auto: true }); sync.commit(res, client); const r = m.sync(res.snap.arch, true);
  assert.deepEqual(calls, [U(5)]); assert.deepEqual([r.nuovi, r.revocati], [1, 1]); assert.equal(m.size, 25);
  assert.equal(Object.keys(client).some(k => /write|save|update|delete/i.test(k)), false);
});

test('app: memoria solo in sessione, azzerata alla disconnessione, nessun nuovo endpoint', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /sync\.wipe\(\); ltsRes = null; MEM67\.wipe\(\);/);
  assert.match(app, /if \(client !== c \|\| c\.epoch !== res\.epoch\) return;[\s\S]{0,300}MEM67\.sync\(res\.snap\.arch/);
  assert.doesNotMatch(readFileSync(new URL('../lavoro.js', import.meta.url), 'utf8'), /MEM67|memoria67/);
  assert.ok(app.split('\n').length < 1800);
});
