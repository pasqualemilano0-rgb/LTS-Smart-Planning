import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createClient, LTS_ENDPOINTS } from '../lts-client.mjs';
import { creaCassa, riduci, ricomponi } from '../continuita661.mjs';
/** V6.6.1: cassaforte di scheda e ripresa verificata. Server simulato con rotazione e revoca per riuso. */
const host = new URL(LTS_ENDPOINTS.loginEndpoint).hostname, K = 'lts-sp-continuita-v1', pausa = ms => new Promise(r => setTimeout(r, ms));
const negozio = () => { const m = new Map(); return { m, getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); }, removeItem: k => { m.delete(k); } }; };
function serrature() { const code = new Map(); return { request(n, o, f) { f ??= o; const q = code.get(n) ?? []; code.set(n, q); return new Promise((ok, no) => { const v = () => { Promise.resolve().then(() => f()).then(ok, no).finally(() => { q.shift(); q[0]?.(); }); }; o.signal?.addEventListener('abort', () => { const i = q.indexOf(v); if (i > 0) { q.splice(i, 1); no(new Error('attesa')); } }); q.push(v); if (q.length === 1) v(); }); } }; }
function server(o = {}) {
  const s = { ora: 1e12, n: 0, log: [], ttl: 600, uid: 'uA', viva: true, guasto: null, ruolo: 'admin', mfa: true, corrente: null, padre: null, ...o };
  const coppia = () => { s.padre = s.corrente; s.corrente = 'rinnovo-' + ++s.n; s.acc = { t: 'acc-' + s.n, exp: s.ora + s.ttl * 1000 }; return { role: s.ruolo, user_id: s.uid, mfa_enrolled: true, mfa_verified: s.mfa, access_token: s.acc.t, refresh_token: s.corrente, expires_in: s.ttl }; };
  s.fetch = async (u, i) => {
    const b = JSON.parse(i.body), j = (x, status = 200, h = {}) => new Response(JSON.stringify(x), { status, headers: h }), bt = i.headers.Authorization?.slice(7); s.log.push(b.action); if (s.attendi) await s.attendi(b.action);
    const g = typeof s.guasto === 'function' ? s.guasto(b.action) : s.guasto; if (g === 'rete') throw new TypeError('rete'); if (g > 0) return j({}, g, { 'Retry-After': '1' });
    if (b.action === 'login') return j({ role: 'admin', user_id: s.uid, mfa_enrolled: true, mfa_verified: false, access_token: 'aal1' }); if (b.action === 'mfa-verify') { s.viva = true; return j(coppia()); }
    if (b.action === 'refresh') { if (!s.viva || ![s.corrente, s.padre].includes(b.refresh_token)) { s.viva = false; return j({}, 401); } const r = coppia(); if (g === 'persa') throw new TypeError('risposta persa'); return j(r); }
    if (!s.viva || bt !== s.acc?.t || s.acc.exp <= s.ora) return j({}, 401); if (b.action === 'logout') { s.viva = false; return j({ revoked: true }); }
    return j(b.action === 'session' ? { active: true, role: s.ruolo, user_id: s.uid, mfa_enrolled: true, mfa_verified: s.mfa } : { tariffs: [] });
  }; return s;
}
const scheda = (s, a = negozio(), locks = serrature(), x = {}) => { const cassa = creaCassa({ host, archivio: () => a, locks, now: () => s.ora, pazienza: 60, ...x }), fine = [], c = createClient(undefined, s.fetch, (st, id) => fine.push([st, id]), undefined, { now: () => s.ora, locks, cassa }); return { a, cassa, c, fine, locks }; };
const entra = async s => { const t = scheda(s); await t.c.login('1', 'x'); assert.equal(t.a.m.size, 0, 'nulla prima di Authenticator'); await t.c.verifyTotp('123456'); await pausa(0); return t; };
const ricarica = async (s, t) => { const n = scheda(s, t.a, serrature()), r = await n.cassa.leggi(); if (r && !r.duplicata) n.c.riprendi(r); return { ...n, r }; };

test('solo la sessione con Authenticator è conservata; nessun accesso prima della conferma del server', async () => {
  const s = server(), t = await entra(s), v = JSON.parse(t.a.getItem(K)); assert.deepEqual(Object.keys(v).sort(), ['access', 'app', 'exp', 'host', 'refresh', 'salvata', 'sid', 'uid', 'v']);
  const n = await ricarica(s, t); assert.deepEqual([n.c.authenticated, n.c.inRipresa], [false, true]); await assert.rejects(n.c.tariffs(), /Authenticator/); s.log.length = 0; await n.c.mantieni(); assert.equal(n.c.authenticated, true); assert.deepEqual(s.log, ['session'], 'token valido: nessuna rotazione');
});
test('100 ricariche: con scadenze e risposte di rinnovo perse la sessione resta la stessa, senza riuso di vecchi token', async () => {
  const s = server(); let t = await entra(s);
  for (let i = 0; i < 100; i++) { s.ora += i % 3 ? 1000 : 700000; if (i % 10 === 3) { s.ora += 700000; s.guasto = a => (a === 'refresh' ? 'persa' : null); const p = await ricarica(s, t); await assert.rejects(p.c.mantieni()); assert.equal(p.c.authenticated, false); s.guasto = null; t = p; } t = await ricarica(s, t); await t.c.mantieni(); assert.equal(t.c.authenticated, true, 'ricarica ' + i); assert.equal(JSON.parse(t.a.getItem(K)).refresh, s.corrente); }
  assert.equal(s.viva, true);
});
test('rotazione riuscita e verifica senza rete: ultimo token conservato, accesso negato, poi ripresa', async () => {
  const s = server(); let t = await entra(s); s.ora += 700000; s.guasto = a => (a === 'session' ? 'rete' : null); const n = await ricarica(s, t); await assert.rejects(n.c.mantieni(), TypeError); assert.equal(n.c.authenticated, false); assert.equal(JSON.parse(n.a.getItem(K)).refresh, s.corrente);
  await assert.rejects(n.c.mantieni(), e => e.status === 429); s.guasto = null; n.c.sveglia(); await n.c.mantieni(); assert.equal(n.c.authenticated, true);
});
test('401, 403, 428, ruolo, MFA e identità diversi: accesso negato e credenziale eliminata; 429 e 503 attendono', async () => {
  for (const x of [{ guasto: 403 }, { guasto: 428 }, { viva: false }, { ruolo: 'driver' }, { mfa: false }, { uid: 'uB' }]) { const s = server(), t = await entra(s); Object.assign(s, x); const n = await ricarica(s, t); await assert.rejects(n.c.mantieni()); assert.deepEqual([n.c.authenticated, n.c.inRipresa, n.a.getItem(K), n.fine.length, n.fine[0]?.[1]], [false, false, null, 1, 'uA'], JSON.stringify(x)); }
  for (const g of [429, 503]) { const s = server(), t = await entra(s); s.guasto = g; const n = await ricarica(s, t); await assert.rejects(n.c.mantieni(), e => e.status === g); assert.deepEqual([n.c.inRipresa, n.fine.length], [true, 0]); const k = s.log.length; n.c.sveglia(); await assert.rejects(n.c.mantieni()); assert.equal(s.log.length, k, 'nessuna raffica'); s.guasto = null; s.ora += 61000; await n.c.mantieni(); assert.equal(n.c.authenticated, true); }
});
test('uscita durante il rinnovo o la ripresa: la credenziale non risorge e il server è revocato', async () => {
  const s = server(), t = await entra(s); s.ora += 700000; let libera; s.attendi = a => (a === 'refresh' ? new Promise(r => { libera = r; }) : null); const m = t.c.mantieni().catch(e => e); await pausa(5); const u = t.c.logout(); assert.equal(t.a.getItem(K), null, 'eliminata prima della revoca'); libera(); s.attendi = null; assert.equal((await u).server, true); assert.equal((await m).ended, true); assert.equal(t.a.getItem(K), null); assert.equal(s.viva, false);
  const s2 = server(), n = await ricarica(s2, await entra(s2)); assert.equal((await n.c.logout()).server, true); assert.equal(n.a.getItem(K), null);
});
test('scheda duplicata: scarta la copia senza chiamare il server; l’originale continua', async () => {
  const s = server(), t = await entra(s), copia = negozio(); for (const [k, v] of t.a.m) copia.setItem(k, v); const n = scheda(s, copia, t.locks); s.log.length = 0; assert.deepEqual(await n.cassa.leggi(), { duplicata: true }); assert.equal(copia.m.size, 0); assert.deepEqual(s.log, []); s.ora += 700000; await t.c.mantieni(); assert.equal(t.c.authenticated, true);
});
test('contenuto alterato rifiutato; storage o blocchi non disponibili: sessione solo in memoria', async () => {
  const s = server(), t = await entra(s), v = JSON.parse(t.a.getItem(K));
  for (const x of [{ v: 2 }, { app: 'altro' }, { host: 'evil.supabase.co' }, { uid: '' }, { access: 'a b' }, { refresh: 'x' }, { exp: 'x' }, { exp: v.salvata + 9e8 }, { salvata: s.ora + 1e9 }, { sid: '<x>' }]) { const a = negozio(); a.setItem(K, JSON.stringify({ ...v, ...x })); assert.equal(await scheda(s, a).cassa.leggi(), null, JSON.stringify(x)); assert.equal(a.m.size, 0); }
  const rotto = negozio(); rotto.setItem(K, '{'); assert.equal(await scheda(s, rotto).cassa.leggi(), null);
  for (const x of [{ archivio: () => { throw new Error('negato'); } }, { archivio: () => ({ getItem: () => null, removeItem() {}, setItem() { throw new Error('pieno'); } }) }, { locks: null }]) { const s2 = server(), n = scheda(s2, negozio(), serrature(), x); await n.c.login('1', 'x'); await n.c.verifyTotp('123456'); assert.deepEqual([n.c.authenticated, n.cassa.attiva, n.a.m.size], [true, false, 0]); }
});
test('rinnovo unico per richieste contemporanee; controllo leggero solo dopo 5 minuti', async () => {
  const s = server(), t = await entra(s); s.log.length = 0; await t.c.mantieni(); assert.deepEqual(s.log, []); s.ora += 301000; await t.c.mantieni(); assert.deepEqual(s.log, ['session']); s.ora += 400000; s.log.length = 0; await Promise.all([t.c.mantieni(), t.c.tariffs(), t.c.mantieni()]); assert.equal(s.log.filter(a => a === 'refresh').length, 1);
});
test('bozza: nomi importati ridotti a impronta, campi ignoti scartati, sedi scomparse segnalate', () => {
  const L = [{ id: 'K:1', fonte: 'lts', cliente: 'ALFA SRL' }, { id: 'NA' }], f = { cliente: 'Alfa srl', destinazione: 'K:1', ritiro: 'NA', container: 'X', valore: '12', prov: { cliente: 'confermato' }, ciData: { a: 1 } }, r = riduci(f, L); assert.doesNotMatch(JSON.stringify(r), /alfa|ciData/i);
  assert.deepEqual(ricomponi(r, L), { f: { destinazione: 'K:1', ritiro: 'NA', container: 'X', valore: '12', prov: { cliente: 'confermato' }, cliente: 'ALFA SRL' }, persi: [] }); assert.deepEqual(ricomponi(r, [L[1]]).persi, ['cliente', 'stabilimento']); assert.equal(riduci({ cliente: 'Mio' }, L).cliente, 'Mio');
});
test('nessuna credenziale fuori dalla scheda', () => { const m = readFileSync(new URL('../continuita661.mjs', import.meta.url), 'utf8').replace(/\/\*\*[\s\S]*?\*\//g, ''); assert.doesNotMatch(m, /localStorage|indexedDB|BroadcastChannel|postMessage|console\.|fetch\(|password/i); assert.doesNotMatch(readFileSync(new URL('../lavoro.js', import.meta.url), 'utf8'), /continuita/); });
test('V6.6.1 timer: prossima verifica al minimo fra rinnovo e controllo a 5 minuti (TTL 3600 → 300 s, non 3570 s)', async () => {
  const s = server({ ttl: 3600 }), t = await entra(s); assert.equal(t.c.attesa, 300000);
  s.ora += 299000; s.log.length = 0; await t.c.mantieni(); assert.deepEqual([s.log, t.c.attesa], [[], 1000]);
  s.ora += 2000; assert.equal(t.c.attesa, 0); await t.c.mantieni(); assert.deepEqual([s.log, t.c.attesa], [['session'], 300000]);
  const b = server({ ttl: 120 }), u = await entra(b); assert.ok(u.c.attesa > 0 && u.c.attesa < 120000, 'rinnovo prima del controllo'); b.ora += u.c.attesa; b.log.length = 0; await u.c.mantieni(); assert.deepEqual(b.log, ['refresh', 'session']);
});
test('V6.6.1 anti-raffica: 429, 503 e rete assente sul controllo rispettano l’attesa; richieste concorrenti unite', async () => {
  for (const g of [429, 503, 'rete']) {
    const s = server({ ttl: 3600 }), t = await entra(s); s.ora += 301000; s.guasto = g; s.log.length = 0;
    const esiti = await Promise.allSettled(Array.from({ length: 5 }, () => t.c.mantieni())); assert.equal(s.log.length, 1, g + ': una sola richiesta'); assert.equal(esiti.filter(e => e.status === 'rejected').length, 5);
    assert.ok(t.c.attesa >= 60000, g + ': attesa ' + t.c.attesa); for (let i = 0; i < 20; i++) await t.c.mantieni(); assert.equal(s.log.length, 1, g + ': nessuna raffica');
    assert.deepEqual([t.c.authenticated, t.fine.length], [true, 0]); t.c.sveglia(); assert.equal(t.c.attesa === 0, g === 'rete', 'solo la rete si sveglia');
    s.guasto = null; s.ora += t.c.attesa; await t.c.mantieni(); assert.deepEqual([s.log.length, t.c.attesa], [2, 300000]);
  }
});
test('V6.6.1 backoff: la riconnessione azzera solo l’attesa di rete, mai Retry-After o backoff 429/503; online ripetuti e concorrenza', async () => {
  for (const g of [429, 503]) {
    const s = server({ ttl: 3600 }), t = await entra(s); s.ora += 301000; s.guasto = 'rete';
    await assert.rejects(t.c.mantieni()); assert.ok(t.c.attesa >= 60000);
    s.guasto = null; s.ora += t.c.attesa; await t.c.mantieni(); assert.equal(t.c.attesa, 300000, 'recupero riuscito');
    s.ora += 300000; s.guasto = g; s.log.length = 0; await Promise.allSettled([t.c.mantieni(), t.c.mantieni(), t.c.mantieni()]); assert.equal(s.log.length, 1, g + ': richieste concorrenti unite');
    const w = t.c.attesa; assert.ok(w >= 60000, g + ': ' + w);
    for (let i = 0; i < 10; i++) { t.c.sveglia(); assert.equal(t.c.attesa, w, g + ': sveglia() non azzera'); await t.c.mantieni(); }
    assert.equal(s.log.length, 1, g + ': nessuna richiesta durante l’attesa'); assert.equal(t.c.authenticated, true);
    s.guasto = null; s.ora += w; t.c.sveglia(); await t.c.mantieni(); assert.deepEqual([s.log.length, t.c.attesa], [2, 300000]);
  }
  const s = server({ ttl: 3600 }), t = await entra(s); s.ora += 301000; s.guasto = a => a === 'session' ? 429 : null;
  await assert.rejects(t.c.mantieni()); const w = t.c.attesa; t.c.sveglia(); assert.equal(t.c.attesa, w, 'Retry-After conservato');
  const r = server({ ttl: 3600 }), u = await entra(r); r.ora += 301000; r.guasto = 'rete'; await assert.rejects(u.c.mantieni()); r.ora += 100; for (let i = 0; i < 5; i++) u.c.sveglia(); assert.equal(u.c.attesa, 0, 'rete: online ripetuti riprovano subito');
  r.guasto = null; r.log.length = 0; await Promise.all([u.c.mantieni(), u.c.mantieni()]); assert.deepEqual(r.log, ['session']);
});
