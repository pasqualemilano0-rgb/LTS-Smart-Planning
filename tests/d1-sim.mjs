/** Banco di prova V6.1.2: Worker su D1 locale (Miniflare), LTS simulato, dispositivi simulati con Data Core in memoria e la STESSA logica di ricezione atomica dell'applicazione (Archivio.salva con `extra`). Nessuna risorsa cloud. */
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { memCore, Archivio } from '../core60.mjs';
import { snapshot, unisci, tomba } from '../lavoro.js';
import { creaD1, httpTrasporto, righeASnap, baseComune } from '../d1/client.mjs';
const req = createRequire(import.meta.url); let Miniflare = null; try { ({ Miniflare } = req('miniflare')); } catch {}
export const haMiniflare = !!Miniflare;
const ROOT = new URL('..', import.meta.url).pathname, parti = f => readFileSync(ROOT + f, 'utf8').split(/;\s*\n\s*\n/).map(s => s.replace(/^(--.*\n)+/, '').trim()).filter(Boolean);
export const SCHEMA3 = parti('d1/schema.sql'), MIGRA4 = parti('d1/migrazioni/0004_v69_spazio_condiviso.sql'), ROLLBACK4 = parti('d1/migrazioni/0004_v69_rollback.sql'), SCHEMA = [...SCHEMA3, ...MIGRA4];
export const U = n => '00000000-0000-4000-9000-' + String(n).padStart(12, '0');
export const UTENTE = { A: U(901), B: U(902), C: U(903) };
export async function banco({ profili = ['base', 'p2'], vars = {}, schema = SCHEMA } = {}) {
  const sess = {}, ltsSrv = http.createServer((q, r) => { const t = (q.headers.authorization ?? '').slice(7), s = sess[t]; r.writeHead(s ? 200 : 401, { 'content-type': 'application/json' }); r.end(JSON.stringify(s ?? {})); q.resume(); });
  await new Promise(r => ltsSrv.listen(0, '127.0.0.1', r));
  for (const [k, id] of Object.entries(UTENTE)) sess['lts-token-' + k + '-0123456789'] = { active: true, role: 'admin', mfa_enrolled: true, mfa_verified: true, user_id: id };
  const mf = new Miniflare({ workers: [{ name: 'w', modules: true, scriptPath: ROOT + 'd1/worker.mjs', d1Databases: ['DB'], compatibilityDate: '2025-01-01', bindings: { D1_ATTIVO: '1', LTS_AUTH_URL: 'http://127.0.0.1:' + ltsSrv.address().port + '/s', LTS_AUTH_KEY: 'pubblica', ORIGINE_CONSENTITA: 'https://esempio.test', ...vars } }] });
  const db = await mf.getD1Database('DB'); for (const s of schema) await db.prepare(s).run();
  for (const id of Object.values(UTENTE)) await db.prepare('INSERT INTO utenti (id, nome, profili, attivo) VALUES (?, ?, ?, 1)').bind(id, 'prova', JSON.stringify(profili)).run();
  const conta = { l: 0, s: 0, n: 0, qmax: 0, qper: '' };
  /** Contabilità delle risposte: righe lette/scritte (x-d1-righe) e query D1 per invocazione (x-d1-query, limite Free 50: una batch conta come una). */
  const f = async (u, i) => { const r = await mf.dispatchFetch(u, i), h = r.headers.get('x-d1-righe'), q = +r.headers.get('x-d1-query'); if (h) { const [l, s] = h.split('/').map(Number); conta.l += l; conta.s += s; conta.n++; } if (q > conta.qmax) { conta.qmax = q; conta.qper = new URL(u).pathname; } return r; };
  const chiudi = async () => { ltsSrv.close(); await mf.dispose(); };
  const trasporto = (utente = 'A', profilo = 'base', fx = f, o = {}) => httpTrasporto('http://d1.local', { credenziale: async () => ({ access: 'lts-token-' + utente + '-0123456789' }), profilo, ...o }, fx);
  return { mf, db, f, conta, sess, trasporto, chiudi, dispositivo: (nome, o = {}) => dispositivo(nome, { trasporto: trasporto(o.utente, o.profilo, o.fetch, { spazio: o.spazio, postazione: o.postazione }), ...o }) };
}
/** Dispositivo: stato S, Data Core, Archivio e client D1 con adattatore identico a quello dell'app. */
export function dispositivo(nome, { trasporto, S0 } = {}) {
  const S = S0 ?? { trips: [], sospesi: [], drivers: [{ id: 'D1', nome: 'Autista Uno' }, { id: 'D2', nome: 'Autista Due' }], locations: [{ id: 'L1', nome: 'Porto', tipo: 'porto' }], tt: { L1: { L1: 0 } }, locks: {}, cfg: {}, tomb: {}, seq: 1, assign: {} };
  const core = memCore(), arch = new Archivio(core, { writer: nome }); arch.attacca(S); arch.mem = 'reale'; const D = creaD1(core, { trasporto, client: nome });
  const KO = 'm:reale:obs', falli = { dati: 0, mem: 0 };
  const host = {
    snapshot: () => snapshot(S), obsLocali: async () => (await core.get(KO)) ?? [],
    async applicaDati(righe, agg, ack) { if (falli.dati-- > 0) throw new Error('guasto-iniettato'); if (righe.length) { const { snap } = righeASnap(righe); for (const k of ['learn', 'adv', 'etaQ', 'prog', 'seq']) if (!righe.some(r => r.t === 'config' && (r.k === k || (k !== 'prog' && k !== 'seq' && r.k === 'flags')))) delete snap[k]; unisci(S, snap, baseComune(ack)); } const rc = await arch.salva(S, { extra: agg }); if (!rc.ok) throw new Error('salvataggio non riuscito'); },
    async applicaMem(righe, agg) { if (falli.mem-- > 0) throw new Error('guasto-memoria'); const obs = righeASnap(righe).obs; await core.tx([KO, ...agg.chiavi], cur => { const a = cur[KO] ?? [], ids = new Set(a.map(o => o.id)), nuove = obs.filter(o => !ids.has(o.id)); return [...(nuove.length ? [[KO, [...a, ...nuove]]] : []), ...agg.fn(cur)]; }); },
  };
  const num = () => { const v = Math.max(+S.seq || 1, ...S.trips.map(t => (/^V(\d+)$/.exec(t.id) ? +RegExp.$1 + 1 : 0))); S.seq = v + 1; return 'V' + String(v).padStart(5, '0'); };
  let cnt = 0;
  return { S, core, arch, D, host, nome, falli, trasporto,
    crea(extra = {}) { const t = { id: num(), uid: U(Math.floor(Math.random() * 1e12) + 1e6 + (++cnt)), uv: 2, cliente: 'C-' + nome + cnt, data: '2027-01-05', formato: '40', mod: new Date().toISOString(), ...extra }; S.trips.push(t); return t; },
    modifica(t, extra) { Object.assign(t, extra, { mod: new Date().toISOString() }); }, elimina(t) { tomba(S, 't', t.uid, t.id); S.trips.splice(S.trips.indexOf(t), 1); delete S.assign[t.id]; },
    async obs(o) { await core.tx([KO], cur => [[KO, [...(cur[KO] ?? []), o]]]); }, async salvaLocale() { const r = await arch.salva(S); if (!r.ok) throw new Error('salvataggio locale'); return r; },
    async attiva() { await D.abilita(); }, sync() { return D.sincronizza(host); }, migra() { return D.migra(host); } };
}
