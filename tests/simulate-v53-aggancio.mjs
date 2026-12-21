/** V5.3 — 200 scenari SINTETICI separati: agganci dinamici, disponibilità incerta, sostituzioni temporanee del semirimorchio (25 autisti). Non sono dati reali. Verifica invarianti, non prestazioni economiche. */
import { writeFileSync } from 'node:fs';
import { makeEnv, DEFAULTS, rng, planTrips } from '../engine.js';
import { applyCalibration } from '../calibration.js';
import { vincoliSemirimorchio, violazioni, completaPiano } from '../autisti.js';
import { effettivi } from '../sostituzioni53.mjs';
import { nuovoAggancio, segnaArrivo, confermaAggancio, nessunPronto, disponibili, bilancio, alternative, vistaMotore, duplicati } from '../aggancio53.mjs';

const cfg = applyCalibration({ ...DEFAULTS }), NOW = Date.parse('2027-01-12T08:00:00Z'), POOLS = [3, 5, 10];
const L = ['NA', 'SA', 'TM', 'BASE', ...Array.from({ length: 4 }, (_, i) => 'C' + (i + 1))].map(id => ({ id, nome: id, tipo: id === 'NA' || id === 'SA' ? 'porto' : id[0] === 'C' ? 'cliente' : 'deposito', porto: id === 'NA' || id === 'SA' ? id : null, ...(id[0] === 'C' ? { cliente: id } : {}), orari: { '*': [[0, 1440]] } }));
const tt = Object.fromEntries(L.map(a => [a.id, Object.fromEntries(L.filter(b => b.id !== a.id).map(b => [b.id, 20 + ((a.id.charCodeAt(0) * 7 + b.id.charCodeAt(1) * 13) % 70)]))]));
const env = makeEnv(L, tt, {});
export function scenario(s) {
  const r = rng(s * 104729), pick = a => a[Math.floor(r() * a.length)], N = POOLS[s % 3], sito = 'C' + (1 + (s % 4)), num = i => 'MSCU' + String(2000000 + s * 20 + i).padStart(7, '0');
  const pool = Array.from({ length: N }, (_, i) => { const u = r(); return { numero: num(i), stato: 'sganciato_cliente', sganciatoPresso: sito, direzione: pick(['import', 'export']), compagnia: 'MSC', formato: '40', riconsegnaA: r() < 0.8 ? 'TM' : undefined, ...(u < 0.35 ? { prontoConfermato: true } : u < 0.7 ? { disponibilePerAggancio: '2027-01-12T15:00' } : {}) }; });
  const k = 1 + Math.floor(r() * (N + 2)), hooks = Array.from({ length: k }, (_, i) => nuovoAggancio(i + 1, { sito, cliente: sito, data: pick(['2027-01-12', '2027-01-13', '2027-01-14']), ora: String(7 + Math.floor(r() * 10)).padStart(2, '0') + ':00' }));
  const drivers = Array.from({ length: 25 }, (_, i) => ({ id: 'D' + i, nome: 'Autista ' + i, base: 'BASE', targa: 'AA' + String(100 + i) + 'ZZ', formati: ['20', '40', '40HC', '45'], compagnie: [], semirimorchio: i % 2 === 0 }));
  const sost = []; for (let i = 0; i < 25; i++) if (r() < 0.3) { const dal = pick(['2027-01-12', '2027-01-13']), al = pick(['2027-01-13', '2027-01-14']); if (al >= dal) sost.push({ id: 'S' + i, autista: 'D' + i, tipo: 'semirimorchio', dal, al, valore: drivers[i].semirimorchio ? 'no' : 'si' }); }
  return { s, r, N, sito, pool, hooks, drivers, sost, riprogrammi: r };
}
export function run(N = 200) {
  const tot = { scenari: 0, richieste: 0, confermati: 0, nessunPronto: 0, stimaTrattataComePronta: 0, doppiaAssegnazione: 0, rientroMancante: 0, alternativeVuote: 0, violazioniSemirimorchio: 0, vistaConDatiReali: 0, agganciAutistiFissi: 0, daVerificare: 0 }, fail = [];
  for (let s = 1; s <= N; s++) {
    const sc = scenario(s), trips = sc.hooks; tot.scenari++; tot.richieste += trips.length;
    const b = bilancio(sc.pool, trips, sc.sito, NOW); if (b.pronti !== sc.pool.filter(c => c.prontoConfermato).length) { tot.stimaTrattataComePronta++; fail.push(`s${s}: stima ≠ pronto`); }
    if (b.scoperti > 0 && !alternative(sc.pool, trips, sc.sito, NOW).length) { tot.alternativeVuote++; fail.push(`s${s}: nessuna alternativa`); }
    for (const t of trips) { const v = vistaMotore(t, { containers: sc.pool, trips, env, driver: sc.drivers[1] }); if (t.container || v.container || v.agg53.numero) { tot.vistaConDatiReali++; fail.push(`s${s}: preassegnato`); } }
    let containers = sc.pool;
    for (const t of trips) {
      segnaArrivo(t, NOW); const d = disponibili(containers, trips, sc.sito, NOW, t.id), cand = [...d.pronti, ...d.stimati.filter(() => sc.r() < 0.5), ...d.sconosciuti.filter(() => sc.r() < 0.5)];
      if (!cand.length || (!d.pronti.length && sc.r() < 0.5)) { const r = nessunPronto(t, { containers, trips, now: NOW }); if (r.ok) { containers = r.containers; tot.nessunPronto++; if (!r.alternative.length) { tot.alternativeVuote++; fail.push(`s${s}: alternative vuote dopo nessunPronto`); } if (bilancio(containers, trips, sc.sito, NOW).pronti > 0 && d.pronti.length) fail.push(`s${s}: disponibilità non invalidata`); } continue; }
      const c = cand[Math.floor(sc.r() * cand.length)], r = confermaAggancio(trips, t.id, c.numero, { containers, now: NOW });
      if (r.error && /riconsegna/.test(r.error)) { const r2 = confermaAggancio(trips, t.id, c.numero, { containers, now: NOW, riconsegna: 'TM' }); if (r2.ok) { tot.confermati++; continue; } fail.push(`s${s}: ${r2.error}`); } else if (r.ok) tot.confermati++; else fail.push(`s${s}: ${r.error}`);
    }
    const num = trips.map(t => t.container).filter(Boolean); if (new Set(num).size !== num.length) { tot.doppiaAssegnazione++; fail.push(`s${s}: doppia assegnazione`); }
    if (duplicati(trips).length && sc.hooks.length < 2) fail.push(`s${s}: duplicati`);
    for (const t of trips) { if (t.container && !t.destinazione) { tot.rientroMancante++; fail.push(`s${s}: riconsegna mancante`); } }
    const open = trips.filter(t => !t.container).map(t => vistaMotore(t, { containers, trips, env, driver: sc.drivers[1] })), ref = effettivi(sc.drivers, sc.sost, '2027-01-12'), S = { lista: sc.sost, anag: sc.drivers }, vin = vincoliSemirimorchio(open, ref, env, cfg, {}, S), p = completaPiano(planTrips(vin.trips, ref, env, cfg, { locks: vin.locks }), vin), v = violazioni(p, S);
    tot.violazioniSemirimorchio += v.length; if (v.length) fail.push(`s${s}: ${v[0]}`); tot.daVerificare += open.length;
  }
  return { tot, fail };
}
if (import.meta.url === 'file://' + process.argv[1]) { const { tot, fail } = run(+process.argv[2] || 200); console.log(JSON.stringify(tot, null, 1)); if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify({ ipotesi: 'scenari sintetici, pool 3/5/10, 25 autisti (13 con semirimorchio fisso), sostituzioni 30% degli autisti', ...tot }, null, 1)); if (fail.length) { console.error(fail.slice(0, 20).join('\n')); process.exit(1); } }
