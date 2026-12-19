import { wstats } from './memory.js';
import { findCombos, dirOf, faseOf, phases, isDh, comboType } from './flow.js';

export const MIN_N = 3;
const NV = 'non valutabile';
const num = v => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
const ok = o => o && !o.annullata && o.origine === 'reale';
const real = (mem, tipo) => (mem?.obs || []).filter(o => o.tipo === tipo && ok(o));
const sorted = a => a.filter(x => x != null).sort((x, y) => x - y);
const med = a => { const v = sorted(a); return v.length ? v[Math.floor((v.length - 1) / 2)] : null; };
const q80 = a => { const v = sorted(a); return v.length ? v[Math.ceil(v.length * 0.8) - 1] : null; };
const sum = a => a.reduce((s, x) => s + x, 0);
const rnd = v => (v == null ? null : Math.round(v * 10) / 10);
const norm = v => String(v ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleUpperCase('it-IT');
const at = (d, h) => (d && /^\d{1,2}:\d{2}$/.test(h || '') ? Date.parse(`${d}T${h.padStart(5, '0')}:00Z`) / 6e4 : null);
const stamp = s => { if (!s) return null; const t = String(s), v = Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(t) ? t : (t.length === 16 ? t + ':00Z' : t + 'Z')); return Number.isNaN(v) ? null : v / 6e4; };

export const reliability = (n, minN = MIN_N) => (!n || n < minN ? NV : n >= 12 ? 'alta' : n >= 6 ? 'media' : 'bassa');
const rank = { [NV]: 0, bassa: 1, media: 2, alta: 3 };
export const weakest = (...r) => r.reduce((m, x) => (rank[x] < rank[m] ? x : m), 'alta');
export const signature = (tipo, from, to) => `${tipo}|${from}>${to}`;
export const pairKey = (a, b) => `${a}>${b}`;

/** Km direzionali (a→b) per stato pieno/vuoto dichiarato. Una percorrenza inversa o senza stato non vale. */
export function kmBetween(mem, a, b, pv) {
  if (a && a === b) return { km: 0, n: Infinity };
  const v = real(mem, 'percorrenza').filter(o => o.a === a && o.b === b && num(o.km) > 0 && (!pv || o.pienoVuoto === pv)).map(o => +o.km);
  return { km: med(v), n: v.length };
}
export function minutes(mem, a, b, pv) {
  if (a && a === b) return { p80: 0, n: Infinity };
  const v = real(mem, 'percorrenza').filter(o => o.a === a && o.b === b && num(o.effettivi) > 0 && (!pv || o.pienoVuoto === pv)).map(o => +o.effettivi);
  return { p80: q80(v), n: v.length };
}
export function kmReport(mem) {
  const it = real(mem, 'percorrenza'), acc = { pieno: [], vuoto: [] };
  for (const o of it) if (num(o.km) != null && acc[o.pienoVuoto]) acc[o.pienoVuoto].push(+o.km);
  const p = sum(acc.pieno), v = sum(acc.vuoto), n = acc.pieno.length + acc.vuoto.length;
  const dir = [...it.reduce((m, o) => { if (num(o.km) > 0 && acc[o.pienoVuoto]) { const k = `${o.a}>${o.b}|${o.pienoVuoto}`; (m.get(k) || m.set(k, { a: o.a, b: o.b, pienoVuoto: o.pienoVuoto, v: [] }).get(k)).v.push(+o.km); } return m; }, new Map()).values()].map(x => ({ a: x.a, b: x.b, pienoVuoto: x.pienoVuoto, km: med(x.v), n: x.v.length }));
  return { n, nPieno: acc.pieno.length, nVuoto: acc.vuoto.length, kmPieno: acc.pieno.length ? rnd(p) : null, kmVuoto: acc.vuoto.length ? rnd(v) : null, quotaVuoto: acc.pieno.length && acc.vuoto.length && p + v > 0 ? rnd(v / (p + v) * 100) : null, attendibilita: reliability(n), senzaKm: it.length - n, direzionali: dir };
}

const dwellRow = (mem, items, key) => { const s = wstats(items, mem.now?.() ?? Date.now(), 90, mem.prolungata ?? 120); return { chiave: key, n: s.n, media: s.n ? s.media : null, p80: s.n ? s.p80 : null, attendibilita: reliability(s.n, mem.minN ?? MIN_N) }; };
const grp = (arr, f) => { const m = new Map(); for (const o of arr) { const k = f(o); if (k) (m.get(k) || m.set(k, []).get(k)).push(o); } return m; };
const bad = o => /inefficien|fallit|negativ/i.test(o.esito || '');

const DIM = ['tipoStrategia', 'base', 'compagnia', 'formato', 'stabilimento', 'terminal', 'deposito'];
const LEVELS = [['base', 'compagnia', 'formato', 'stabilimento', 'terminal', 'deposito'], ['base', 'compagnia', 'formato', 'stabilimento'], ['compagnia', 'formato', 'stabilimento', 'terminal', 'deposito'], ['compagnia', 'formato', 'stabilimento'], ['compagnia', 'formato'], ['stabilimento'], ['base'], []];
const executed = (mem, tipo = 'combinazione') => real(mem, tipo).filter(o => o.eseguita === true);

/** Storico differenziato: solo strategie realmente eseguite; livello più specifico con almeno minN esiti. */
export function storico(mem, key) {
  const minN = mem?.minN ?? MIN_N, mine = executed(mem).filter(o => o.esito && o.ctx?.tipoStrategia === key.tipoStrategia);
  const stat = (it, livello) => { const n = it.length, okn = it.filter(o => !bad(o)).length, tasso = n ? okn / n : null; return { livello, n, ok: okn, tasso, stima: n ? (okn + 1) / (n + 2) : null, esito: n < minN ? 'in osservazione' : tasso >= 0.7 ? 'riuscita' : tasso < 0.5 ? 'inefficiente' : 'mista' }; };
  for (const L of LEVELS) { if (L.includes('base') && key.base == null) continue; const it = mine.filter(o => L.every(k => (o.ctx[k] ?? null) === (key[k] ?? null))); if (it.length >= minN) return stat(it, L.length ? L.join('+') : 'tipo'); }
  return { ...stat(mine, 'insufficiente'), esito: 'in osservazione' };
}
/** Rapporto mediano risparmio reale / stimato (anche negativo se le esecuzioni hanno prodotto perdite). */
export function calibrazione(mem, tipo) {
  const r = executed(mem).filter(o => o.ctx?.tipoStrategia === tipo && num(o.risparmioStimato) > 0 && num(o.risparmioReale) != null).map(o => +o.risparmioReale / +o.risparmioStimato);
  return r.length >= (mem?.minN ?? MIN_N) ? { fattore: Math.min(1.5, Math.max(-1, med(r))), n: r.length } : null;
}

/** Risparmio REALE: mediana dei risparmi misurati in esecuzioni reali dello stesso tipo (almeno minN). */
export function risparmioReale(mem, tipo) { const v = executed(mem).filter(o => o.ctx?.tipoStrategia === tipo && num(o.risparmioReale) != null).map(o => +o.risparmioReale); return v.length >= (mem?.minN ?? MIN_N) ? { km: rnd(med(v)), n: v.length } : null; }
/** Tratte a vuoto di una programmazione (trasferimenti e tratte interne a vuoto), dalla base dell'autista. */
const legsOf = (seq, base) => { const out = []; let loc = base; for (const t of seq) { out.push([loc, t.ritiro, 'vuoto']); const ph = phases(t); out.push([t.ritiro, t.destinazione, ph[0].stato]); if (ph[1] && t.riconsegna) { out.push([t.destinazione, t.riconsegna, ph[1].stato]); loc = t.riconsegna; } else loc = t.destinazione; } return out.filter(l => l[2] === 'vuoto'); };
export function learn(mem) {
  const minN = mem?.minN ?? MIN_N, perm = real(mem, 'permanenza'), term = real(mem, 'terminale'), cl = real(mem, 'cliente'), combos = executed(mem);
  const clienti = [...grp(perm, o => o.cliente)].map(([c, it]) => ({ cliente: c, siti: new Set(it.map(o => o.sito).filter(Boolean)).size, carico: dwellRow(mem, it.filter(o => o.op === 'carico'), 'carico'), scarico: dwellRow(mem, it.filter(o => o.op === 'scarico'), 'scarico') })).sort((a, b) => (b.carico.n + b.scarico.n) - (a.carico.n + a.scarico.n));
  const stab = [...grp(cl, o => o.sito)].map(([s, it]) => ({ sito: s, registrazioni: it.length, attendibilita: reliability(it.length, minN) }));
  const formati = [...grp(perm, o => o.formato)].map(([f, it]) => dwellRow(mem, it, f));
  const compagnie = [...grp(real(mem, 'compagnia'), o => o.cid || o.dati?.id)].map(([c, it]) => ({ compagnia: c, schede: it.length }));
  const strutture = [['terminal', 'Terminal pieni'], ['deposito', 'Depositi vuoti'], ['terminal_esterno', 'Terminal esterni']].flatMap(([k, l]) => ['import', 'export'].map(d => ({ tipo: k, etichetta: l, dir: d, ...dwellRow(mem, term.filter(o => o.kind === k && o.dir === d), k + '/' + d) })));
  const sgancio = dwellRow(mem, perm.filter(o => o.modo === 'dh' || /sgancio|aggancio/.test(o.modo || '')), 'sgancio/aggancio');
  const kmV = it => { const v = it.map(o => num(o.kmVuoto)).filter(x => x != null); return v.length ? rnd(sum(v)) : null; };
  const stat = (it, extra) => { const n = it.length, ine = it.filter(bad).length, t = (n - ine) / n; return { ...extra, n, riuscite: n - ine, inefficienti: ine, tasso: rnd(t * 100), kmVuoto: kmV(it), esito: n < minN ? 'in osservazione' : t >= 0.7 ? 'riuscita' : t < 0.5 ? 'inefficiente' : 'mista', attendibilita: reliability(n, minN) }; };
  const strategie = [...grp(combos, o => o.firma)].map(([firma, it]) => stat(it, { firma })).sort((a, b) => b.n - a.n);
  const dettaglio = DIM.flatMap(d => [...grp(combos.filter(o => o.ctx), o => o.ctx[d])].map(([v, it]) => stat(it, { dim: d, valore: v }))).sort((a, b) => DIM.indexOf(a.dim) - DIM.indexOf(b.dim) || b.n - a.n);
  const sezioni = { clienti: perm.length, stabilimenti: stab.length, formati: perm.filter(o => o.formato).length, strutture: term.length, percorrenze: real(mem, 'percorrenza').length, combinazioni: combos.length };
  return { clienti, stabilimenti: stab, formati, compagnie, strutture, sgancio, km: kmReport(mem), strategie, dettaglio, sezioni, escluse: (mem?.obs || []).filter(o => !o.annullata && o.origine !== 'reale').length, minN };
}

export const isBase = l => !!l && l.baseOperativa === true && !!l.verificatoIl;
export const isLtsDriver = (d, L = []) => !!d && (d.fonte === 'lts' || !!d.ref || L.find(l => l.id === d.base)?.fonte === 'lts');
export const isLts = (t, L = []) => !!t && (t.fonte === 'lts' || t.lts === true || [t.ritiro, t.destinazione, t.riconsegna].some(i => L.find(l => l.id === i)?.fonte === 'lts'));
const ctxOf = (kind, a, b, L, base = null) => {
  const tp = id => L.find(l => l.id === id)?.tipo, ids = [a.riconsegna, b.ritiro, a.ritiro, b.riconsegna].filter(Boolean);
  return { tipoStrategia: kind.startsWith('riuso') ? 'riuso' : kind, base: kind === 'concatenazione' || kind === 'sgancio_aggancio' ? base : null, compagnia: norm(b.compagnia) || null, formato: b.formato || null, stabilimento: b.destinazione || null, terminal: ids.find(i => ['porto', 'terminal'].includes(tp(i))) || null, deposito: ids.find(i => ['deposito', 'terminal_esterno'].includes(tp(i))) || null };
};
/** Riutilizzo: oltre alle condizioni del motore, il container non deve essere diverso da quello già assegnato all'export. */
const riusoEval = (c, a, b) => { if (!c.riuso) return null; const motivi = [...c.riuso.motivi]; let okk = c.riuso.ok; if (b.container && b.container !== a.container) { okk = false; motivi.push('export già assegnato al container ' + b.container + ': incompatibile con ' + (a.container || 'quello IMPORT')); } return { ok: okk, motivi }; };
const LABEL = { riuso_autorizzato: 'Riutilizzo container (street turn)', riuso_non_autorizzato: 'Riutilizzo container — non autorizzato', sgancio_aggancio: 'Sgancio + aggancio', concatenazione: 'Concatenazione viaggi' };
const compatDrv = (d, t) => (d.formati || []).includes(t.formato) && (!d.compagnie?.length || d.compagnie.includes(t.compagnia));
const iso = m => new Date(m * 6e4).toISOString();

/** Confronto strategie sulla semantica del motore V3.6: l'orario del viaggio è l'appuntamento al RITIRO; si verifica l'intero percorso
 *  (ritiro → cliente → riconsegna → trasferimento → viaggio successivo) con tempi appresi, aperture, cut-off, riposi (motore) e mezzi. */
export function compare(mem, trips, { locations: L = [], byNum = {}, carrierAllows, navi = {}, isOpen = null, drivers = [], evaluate = null, validate = null, cfg = {}, max = 40 } = {}) {
  const minN = mem?.minN ?? MIN_N, tol = cfg.tolerance ?? 15, maxAcc = cfg.maxAccWait ?? 120, nameOf = id => L.find(l => l.id === id)?.nome || id || '?', T = new Map(trips.map(t => [t.id, t])), locOf = id => L.find(l => l.id === id);
  const load = new Map(); for (const t of trips) if (t.autista) load.set(t.autista, (load.get(t.autista) || 0) + 1);
  const mean = load.size ? sum([...load.values()]) / load.size : 0, perm = real(mem, 'permanenza'), wait = real(mem, 'terminale');
  const dwellOf = t => { const dh = t.tipo === 'sgancio' || t.dh, v = perm.filter(o => dh ? (o.modo === 'dh' || /sgancio|aggancio/.test(o.modo || '')) : o.cliente === norm(t.cliente) && o.op === (t.operazione === 'carico' ? 'carico' : 'scarico')).map(o => o.min); return { p80: q80(v), n: v.length, dh }; };
  const wt = (id, dir) => { const v = wait.filter(o => o.sito === id && o.dir === dir).map(o => o.min); return { p80: q80(v), n: v.length }; };
  const startOf = t => at(t.data, t.ora) ?? 0, out = [];
  const seqOf = (id, mods) => { let s = trips.filter(t => t.autista === id); for (const m of mods) if (m.drv === id) s = m.ins ? s.concat(m.ins.filter(t => !s.some(x => x.id === t.id))) : s.filter(t => t.id !== m.a.id && t.id !== m.b.id).concat([m.a1, m.b1]); return s.sort((p, q) => startOf(p) - startOf(q)); };
  const strutt = (id, op, formato, comp, label) => { const l = locOf(id), p = []; if (!l || l.tipo === 'cliente') return p; if (l.formati?.length && !l.formati.includes(formato)) p.push(`${l.nome} non gestisce il formato ${formato} (${label})`); if (l.compagnie?.length && !l.compagnie.some(c => norm(c) === norm(comp))) p.push(`${l.nome} non serve ${comp} (${label})`); if (l.operazioni?.length && !l.operazioni.includes(op)) p.push(`${l.nome}: operazione ${op} non consentita (${label})`); return p; };
  const build = (kind, c, a, b, ru, alt) => {
    const reuse = kind.startsWith('riuso'), da = a.riconsegna || a.destinazione, db = b.ritiro, firma = signature(c.tipo, da, db), mancanti = [], blocchi = [], need = [], vinc = [], aut = [];
    const dName = a.autista || b.autista || null, dr = drivers.find(d => d.id === dName) || null;
    if (a.autista && b.autista && a.autista !== b.autista) blocchi.push('autisti diversi: servirebbe una riassegnazione (equità da verificare)');
    const leg = (from, to, pv) => { const m = minutes(mem, from, to, pv); need.push(m.n); if (m.n < minN) { mancanti.push(`percorrenza ${pv} ${nameOf(from)}→${nameOf(to)}: ${NV}`); return null; } return m.p80; };
    const svc = (id, dir) => { const l = locOf(id); if (!l || l.tipo === 'cliente') return 0; const W = wt(id, dir); need.push(W.n); if (W.n < minN) { mancanti.push('attesa presso ' + nameOf(id) + ': ' + NV); return null; } return W.p80; };
    const dw = t => { const d = dwellOf(t); need.push(d.n); if (d.n < minN) { mancanti.push((d.dh ? 'permanenza sgancio/aggancio' : 'permanenza cliente ' + (t.cliente || '?')) + ': ' + NV); return null; } return d.p80; };
    const chk = (id, abs, label) => { if (typeof isOpen !== 'function') return void mancanti.push('orari strutture non verificabili'); const l = locOf(id); if (!l) return void mancanti.push('struttura ' + id + ' sconosciuta'); const r = isOpen(l, abs); if (r.noData && l.tipo !== 'cliente') mancanti.push('orari di ' + nameOf(id) + ': ' + NV); else if (!r.ok) blocchi.push(label + ' ' + nameOf(id) + ' chiuso (' + (r.why || '') + ')'); };
    let cutMsg = 'non richiesto';
    const run = (t, S, from, stop) => {
      let time = S; const d = dirOf(t), ph = phases(t);
      if (from === 'ritiro') { chk(t.ritiro, time, 'ritiro:'); const w = svc(t.ritiro, d); if (w == null) return null; time += w; const l1 = leg(t.ritiro, t.destinazione, ph[0].stato); if (l1 == null) return null; time += l1; }
      chk(t.destinazione, time, 'destinazione:'); const dv = dw(t); if (dv == null) return null; time += dv; if (stop) return { end: time };
      if (ph[1] && t.riconsegna) {
        const l2 = leg(t.destinazione, t.riconsegna, ph[1].stato); if (l2 == null) return null; time += l2;
        if (t.operazione === 'carico' && t.booking) {
          const cut = stamp(navi[t.booking]?.cutoff || t.accettazione?.cutoff), ap = stamp(navi[t.booking]?.apertura || t.accettazione?.apertura);
          if (cut == null) mancanti.push('cut-off del booking ' + t.booking + ': ' + NV);
          else { if (ap != null && time < ap) { if (ap - time > maxAcc) blocchi.push('riconsegna prima dell’apertura accettazione'); else time = ap; } cutMsg = time <= cut ? `rispettato (margine ${Math.round(cut - time)} min su P80)` : `non rispettato (${Math.round(time - cut)} min oltre)`; if (time > cut) blocchi.push('cut-off ' + cutMsg); }
        }
        chk(t.riconsegna, time, 'riconsegna:'); const w2 = svc(t.riconsegna, d); if (w2 == null) return null; time += w2;
      }
      return { end: time };
    };
    const S1 = at(a.data, a.ora), S2 = at(b.data, b.ora); let puntualita = NV, sav = null, calc = '', tFree = null;
    if (S1 == null || S2 == null) mancanti.push('orari dei viaggi mancanti (appuntamento al ritiro)');
    else if (reuse) {
      const ra = run(a, S1, 'ritiro', true), tr = ra && leg(a.destinazione, b.destinazione, 'vuoto'), w = svc(b.ritiro, dirOf(b)), l = leg(b.ritiro, b.destinazione, 'vuoto');
      if (ra && tr != null && w != null && l != null) {
        tFree = ra.end; const arr = tFree + tr, lim = S2 + w + l + tol; puntualita = arr <= lim ? `compatibile (arrivo dal cliente ${Math.round(lim - arr)} min prima dell’appuntamento + tolleranza)` : `non compatibile (${Math.round(arr - lim)} min oltre l’appuntamento)`; if (arr > lim) blocchi.push('appuntamento: ' + puntualita);
        run(b, arr, 'dest');
      }
    } else {
      const ra = run(a, S1, 'ritiro'), endLoc = a.riconsegna || a.destinazione, tr = ra && leg(endLoc, b.ritiro, 'vuoto');
      if (ra && tr != null) { const arr = ra.end + tr; puntualita = arr <= S2 + tol ? `compatibile (arrivo al ritiro ${Math.round(S2 + tol - arr)} min prima dell’appuntamento + tolleranza)` : `non compatibile (${Math.round(arr - S2)} min dopo l’appuntamento)`; if (arr > S2 + tol) blocchi.push('appuntamento: ' + puntualita); run(b, Math.max(arr, S2), 'ritiro'); }
    }
    const take = (x, label) => { need.push(x.n); if (x.km == null) mancanti.push('km ' + label + ': ' + NV); return x.km; };
    const unass = [a, b].filter(t => !t.autista); let mod = null, tipoSav = null;
    if (dr) { if (reuse) { if (tFree != null) mod = { drv: dr.id, a, b, a1: { ...a, tipo: 'sgancio', riconsegna: undefined, autista: dr.id }, b1: { ...b, tipo: 'diretto', ritiro: a.destinazione, data: iso(tFree).slice(0, 10), ora: iso(tFree).slice(11, 16), autista: dr.id } }; } else if (unass.length) mod = { drv: dr.id, ins: unass.map(t => ({ ...t, autista: dr.id })) }; }
    if (reuse) { aut.push(...(ru.ok ? ['autorizzazione compagnia registrata: ' + (byNum[a.container]?.streetTurn?.riferimento || '')] : ru.motivi)); vinc.push('autorizzazione della compagnia e idoneità del container da verificare prima dell’uso'); }
    if (unass.length) vinc.push('viaggio non assegnato (' + unass.map(t => t.id).join(', ') + '): integrazione nel turno verificata con il motore; risparmio ipotetico, non incrementale');
    if (dr && !unass.length && a.autista === b.autista && (!reuse || mod)) {
      const B = legsOf(seqOf(dr.id, []), dr.base), O = legsOf(seqOf(dr.id, mod ? [mod] : []), dr.base), cnt = new Map(); for (const l of B) cnt.set(l.join('>'), (cnt.get(l.join('>')) || 0) + 1);
      const onlyO = []; for (const l of O) { const k = l.join('>'); if (cnt.get(k) > 0) cnt.set(k, cnt.get(k) - 1); else onlyO.push(l); }
      const onlyB = []; const c2 = new Map(); for (const l of O) c2.set(l.join('>'), (c2.get(l.join('>')) || 0) + 1); for (const l of B) { const k = l.join('>'); if (c2.get(k) > 0) c2.set(k, c2.get(k) - 1); else onlyB.push(l); }
      const km = ls => { const v = ls.map(l => take(kmBetween(mem, l[0], l[1], 'vuoto'), 'vuoto ' + nameOf(l[0]) + '→' + nameOf(l[1]))); return v.every(x => x != null) ? sum(v) : null; }, sb = km(onlyB), so = km(onlyO);
      if (sb != null && so != null) { sav = rnd(sb - so); tipoSav = 'stimato'; calc = `incrementale: programmazione attuale ${rnd(sb)} km − ottimizzata ${rnd(so)} km a vuoto (solo tratte che cambiano)`; if (!reuse && !onlyB.length && !onlyO.length) blocchi.push('km a vuoto già evitati dal motore: i due viaggi sono già consecutivi nella programmazione di ' + dr.nome); }
    } else if (reuse) {
      const x = take(kmBetween(mem, a.destinazione, a.riconsegna, 'vuoto'), 'vuoto ' + nameOf(a.destinazione) + '→' + nameOf(a.riconsegna)), y = take(kmBetween(mem, b.ritiro, b.destinazione, 'vuoto'), 'vuoto ' + nameOf(b.ritiro) + '→' + nameOf(b.destinazione)), z = take(kmBetween(mem, a.destinazione, b.destinazione, 'vuoto'), 'vuoto ' + nameOf(a.destinazione) + '→' + nameOf(b.destinazione));
      if (x != null && y != null && z != null) { sav = rnd(x + y - z); tipoSav = 'ipotetico'; calc = `ipotetico (viaggio non assegnato): vuoto evitato ${x} + ${y} − ${z} km`; }
    } else if (!dr) mancanti.push('autista non assegnato: base operativa effettiva non determinabile');
    else if (!isBase(locOf(dr.base))) mancanti.push('base operativa di ' + dr.nome + ' non verificata');
    else { const B = dr.base, x = take(kmBetween(mem, da, B, 'vuoto'), 'vuoto ' + nameOf(da) + '→' + nameOf(B)), y = take(kmBetween(mem, B, db, 'vuoto'), 'vuoto ' + nameOf(B) + '→' + nameOf(db)), z = take(kmBetween(mem, da, db, 'vuoto'), 'vuoto ' + nameOf(da) + '→' + nameOf(db)); if (x != null && y != null && z != null) { sav = rnd(x + y - z); tipoSav = 'ipotetico'; calc = `ipotetico (viaggio non assegnato): rientro evitato alla base di ${dr.nome} (${nameOf(B)}): ${x} + ${y} − ${z} km`; } }
    if (sav != null && !(sav > 0)) blocchi.push('nessun risparmio di km a vuoto (' + sav + ' km)');
    vinc.push('indicazioni su riposi e guida: validate con il motore normativo sul piano dell’autista');
    if (!dr) mancanti.push('autista non assegnato: riposi e compatibilità del mezzo non valutabili');
    else {
      for (const t of [a, b]) { if (!compatDrv(dr, t)) blocchi.push('mezzo/autista ' + dr.nome + ' non compatibile con formato/compagnia di ' + t.id); if ((dr.indisponibile || []).includes(t.data)) blocchi.push(dr.nome + ' indisponibile il ' + t.data); }
      if (typeof evaluate !== 'function') mancanti.push('motore normativo non disponibile');
      else {
        const base = evaluate(dr, seqOf(dr.id, []));
        if (!base?.ok) blocchi.push('programmazione attuale di ' + dr.nome + ' già non valida: ' + (base?.code || '') + ' ' + (base?.reason || ''));
        else if (!reuse || tFree != null) {
          if (!reuse && !unass.length && trips.some(t => t.autista === dr.id && t.id !== a.id && t.id !== b.id && startOf(t) > startOf(a) && startOf(t) < startOf(b))) blocchi.push('viaggi intermedi nella programmazione di ' + dr.nome + ': la concatenazione non sarebbe consecutiva');
          const r = evaluate(dr, seqOf(dr.id, mod ? [mod] : [])); if (!r?.ok) blocchi.push('motore (intera programmazione di ' + dr.nome + '): ' + (r?.code || 'esito non valido') + ' — ' + (r?.reason || ''));
        }
      }
    }
    if (typeof validate !== 'function') mancanti.push('compatibilità di terminal, compagnie e container non verificabile'); else for (const t of [a, b]) for (const p of validate(t)) blocchi.push('compatibilità ' + t.id + ': ' + p);
    if (reuse && ru.ok) { const ca = byNum[a.container]; for (const p of strutt(b.riconsegna, 'consegna_pieno', ca?.formato || b.formato, ca?.compagnia || b.compagnia, 'riconsegna export')) blocchi.push('compatibilità container: ' + p); }
    let equita = 'invariata: assegnazione demandata al motore';
    if (a.autista && b.autista && a.autista !== b.autista) equita = 'da verificare: autisti diversi';
    else if (dName && load.size >= 2) { const next = (load.get(dName) || 0) + (a.autista && b.autista ? 0 : 1), sq = next > mean * 1.25 + 1; equita = (sq ? 'squilibrio: ' : 'verificata: carico ') + dName + ' ' + next + ' viaggi (media ' + rnd(mean) + ')'; if (sq) blocchi.push('equità: ' + equita); }
    const ctx = ctxOf(kind, a, b, L, dr?.base ?? null), st = storico(mem, ctx), cal = calibrazione(mem, ctx.tipoStrategia);
    if (st.esito === 'inefficiente') blocchi.push('storico inefficiente (' + st.livello + ', n=' + st.n + ')');
    if (kind === 'riuso_non_autorizzato') blocchi.push('riutilizzo non autorizzato o container incompatibile: alternativa tradizionale disponibile');
    const nMin = need.length ? Math.min(...need) : 0, att = sav == null ? NV : weakest(reliability(nMin, minN), st.esito === 'in osservazione' ? 'alta' : reliability(st.n, minN));
    if (sav != null && att === NV) mancanti.push('evidenze insufficienti (< ' + minN + ' osservazioni per i dati usati)');
    const atteso = sav == null ? null : rnd(sav * (cal?.fattore ?? 1)); if (atteso != null && atteso <= 0 && sav > 0) blocchi.push('esiti reali in perdita su strategie dello stesso tipo (fattore ' + cal.fattore + ')');
    const score = atteso == null ? null : atteso * (st.n >= minN ? st.stima : 1), M = [...new Set(mancanti)], proponibile = !M.length && !blocchi.length && sav > 0 && att !== NV;
    return { id: pairKey(c.a, c.b) + (alt ? '~trad' : ''), a: c.a, b: c.b, tipo: kind, etichetta: LABEL[kind] + (alt ? ' — alternativa tradizionale' : ''), firma, ctx, tags: c.tags, lts: isLts(a, L) || isLts(b, L) || isLtsDriver(dr, L), autista: dName,
      motivazione: `${comboType(a, b)}: ${nameOf(da)} → ${nameOf(db)}${a.data !== b.data ? ' (multigiorno)' : ''}${c.tags.length ? ' — ' + c.tags.join(', ') : ''}`,
      risparmioKm: sav, risparmioTipo: tipoSav, risparmio: { stimato: tipoSav === 'stimato' ? sav : null, ipotetico: tipoSav === 'ipotetico' ? sav : null, reale: risparmioReale(mem, ctx.tipoStrategia) }, risparmioAtteso: atteso, calibrazione: cal, risparmioCalc: calc || NV, attendibilita: att, storico: st.esito === 'in osservazione' && !st.n ? 'nessuno storico' : st.esito, storicoDettaglio: st, puntualita, cutoff: cutMsg, equita,
      mancanti: M, blocchi, fattibile: !blocchi.length, proponibile, applicabile: proponibile, score, selezionata: false, conflitto: null, mod, vincoli: vinc, autorizzazioni: aut, approvazione: 'manuale: nessuna applicazione automatica' };
  };
  for (const c of findCombos(trips, { portOf: id => locOf(id)?.porto || null, byNum, carrierAllows, max: 400 })) {
    const a = T.get(c.a), b = T.get(c.b), ru = riusoEval(c, a, b);
    if (ru) { out.push(build(ru.ok ? 'riuso_autorizzato' : 'riuso_non_autorizzato', c, a, b, ru, false)); out.push(build('concatenazione', c, a, b, null, true)); }
    else out.push(build(isDh(a) || isDh(b) ? 'sgancio_aggancio' : 'concatenazione', c, a, b, null, false));
  }
  const used = new Map(), acc = [];
  for (const s of out.filter(x => x.proponibile).sort((p, q) => q.score - p.score)) {
    const hit = used.get(s.a) || used.get(s.b); if (hit) { s.conflitto = hit; continue; }
    if (s.mod) { const mods = [...acc.map(x => x.mod).filter(Boolean), s.mod], dr = drivers.find(d => d.id === s.mod.drv), r = evaluate(dr, seqOf(dr.id, mods)); if (!r?.ok) { s.conflitto = 'validazione congiunta: ' + (r?.code || '') + ' ' + (r?.reason || ''); s.blocchi.push('validazione congiunta con le altre strategie selezionate: ' + (r?.code || '') + ' — ' + (r?.reason || '')); s.proponibile = s.applicabile = s.fattibile = false; continue; } }
    s.selezionata = true; used.set(s.a, s.id); used.set(s.b, s.id); acc.push(s);
  }
  const g = s => (s.selezionata ? 0 : s.proponibile ? 1 : 2);
  return out.sort((p, q) => g(p) - g(q) || (q.score ?? -1) - (p.score ?? -1)).slice(0, max);
}

export const totaleRisparmio = list => { const v = list.filter(s => s.selezionata && s.risparmioTipo === 'stimato' && s.risparmioKm > 0), h = list.filter(s => s.selezionata && s.risparmioTipo === 'ipotetico' && s.risparmioKm > 0); return { n: v.length, km: v.length ? rnd(sum(v.map(s => s.risparmioKm))) : null, kmAtteso: v.length ? rnd(sum(v.map(s => s.risparmioAtteso))) : null, nIpotetici: h.length, kmIpotetico: h.length ? rnd(sum(h.map(s => s.risparmioKm))) : null }; };

/** Coppie di viaggi COMPLETATI con strategia realmente eseguita: stesso container IMPORT→EXPORT = riutilizzo; altrimenti concatenazione dello stesso autista (dichiarato in registrazione). */
export function completate(mem, trips, { locations: L = [], byNum = {}, carrierAllows } = {}) {
  const T = new Map(trips.map(t => [t.id, t])), done = trips.filter(t => t.esec === 'completato').map(t => ({ ...t, esec: undefined })), ex = executed(mem);
  const usedP = new Set(ex.map(o => o.viaggi?.[0]).filter(Boolean)), usedS = new Set(ex.map(o => o.viaggi?.[1]).filter(Boolean)), regs = new Set(ex.map(o => o.rif));
  return findCombos(done, { portOf: id => L.find(l => l.id === id)?.porto || null, byNum, carrierAllows, max: 400 }).map(c => {
    const a = T.get(c.a), b = T.get(c.b), ru = riusoEval(c, a, b), same = !!(a.container && a.container === b.container), kind = same && ru ? (ru.ok ? 'riuso_autorizzato' : 'riuso_non_autorizzato') : isDh(a) || isDh(b) ? 'sgancio_aggancio' : 'concatenazione', id = pairKey(c.a, c.b);
    return { id, a: c.a, b: c.b, tipo: kind, ctx: ctxOf(kind, a, b, L), firma: signature(c.tipo, a.riconsegna || a.destinazione, b.ritiro), dir: dirOf(a), lts: isLts(a, L) || isLts(b, L), registrata: regs.has(id), conflitto: usedP.has(c.a) || usedS.has(c.b) ? 'viaggio già associato a un altro esito' : null, trips: [a, b] };
  });
}
