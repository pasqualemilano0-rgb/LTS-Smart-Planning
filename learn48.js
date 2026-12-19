import { wstats } from './memory.js';
import { findCombos, dirOf, isDh, comboType } from './flow.js';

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

const DIM = ['tipoStrategia', 'compagnia', 'formato', 'stabilimento', 'terminal', 'deposito'];
const LEVELS = [['compagnia', 'formato', 'stabilimento', 'terminal', 'deposito'], ['compagnia', 'formato', 'stabilimento'], ['compagnia', 'formato'], ['stabilimento'], []];

/** Storico differenziato: livello più specifico (compagnia, formato, stabilimento, terminal, deposito) con almeno minN esiti reali del tipo di strategia. */
export function storico(mem, key, firma) {
  const minN = mem?.minN ?? MIN_N, all = real(mem, 'combinazione').filter(o => o.esito), mine = all.filter(o => o.ctx?.tipoStrategia === key.tipoStrategia);
  const stat = (it, livello) => { const n = it.length, okn = it.filter(o => !bad(o)).length, tasso = n ? okn / n : null; return { livello, n, ok: okn, tasso, stima: n ? (okn + 1) / (n + 2) : null, esito: n < minN ? 'in osservazione' : tasso >= 0.7 ? 'riuscita' : tasso < 0.5 ? 'inefficiente' : 'mista' }; };
  for (const L of LEVELS) { const it = mine.filter(o => L.every(k => (o.ctx[k] ?? null) === (key[k] ?? null))); if (it.length >= minN) return stat(it, L.length ? L.join('+') : 'tipo'); }
  const leg = all.filter(o => !o.ctx && o.firma === firma); if (leg.length >= minN) return stat(leg, 'firma');
  return { ...stat(mine.length ? mine : leg, 'insufficiente'), esito: 'in osservazione' };
}
/** Rapporto mediano risparmio reale / stimato per tipo di strategia (solo esiti con entrambi i valori noti). */
export function calibrazione(mem, tipo) {
  const r = real(mem, 'combinazione').filter(o => o.ctx?.tipoStrategia === tipo && num(o.risparmioStimato) > 0 && num(o.risparmioReale) != null).map(o => +o.risparmioReale / +o.risparmioStimato);
  return r.length >= (mem?.minN ?? MIN_N) ? { fattore: Math.min(1.5, Math.max(0.25, med(r))), n: r.length } : null;
}

export function learn(mem) {
  const minN = mem?.minN ?? MIN_N, perm = real(mem, 'permanenza'), term = real(mem, 'terminale'), cl = real(mem, 'cliente'), combos = real(mem, 'combinazione');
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
export const isLts = (t, L = []) => !!t && (t.fonte === 'lts' || t.lts === true || [t.ritiro, t.destinazione, t.riconsegna].some(i => L.find(l => l.id === i)?.fonte === 'lts'));
const ctxOf = (kind, a, b, L) => {
  const tp = id => L.find(l => l.id === id)?.tipo, ids = [a.riconsegna, b.ritiro, a.ritiro, b.riconsegna].filter(Boolean);
  return { tipoStrategia: kind === 'riuso_non_autorizzato' ? 'riuso' : kind.replace('_autorizzato', ''), compagnia: norm(b.compagnia) || null, formato: b.formato || null, stabilimento: b.destinazione || null, terminal: ids.find(i => ['porto', 'terminal'].includes(tp(i))) || null, deposito: ids.find(i => ['deposito', 'terminal_esterno'].includes(tp(i))) || null };
};
const kindOf = (c, a, b) => (c.riuso ? (c.riuso.ok ? 'riuso_autorizzato' : 'riuso_non_autorizzato') : isDh(a) || isDh(b) ? 'sgancio_aggancio' : 'concatenazione');
const LABEL = { riuso_autorizzato: 'Riutilizzo container (street turn)', riuso_non_autorizzato: 'Riutilizzo container — non autorizzato', sgancio_aggancio: 'Sgancio + aggancio', concatenazione: 'Concatenazione viaggi' };

/** Confronto strategie: proponibile solo con evidenze sufficienti, vincoli verificati e risparmio > 0; una sola strategia per viaggio (nessun doppio conteggio). */
export function compare(mem, trips, { locations: L = [], byNum = {}, carrierAllows, navi = {}, isOpen = null, max = 40 } = {}) {
  const minN = mem?.minN ?? MIN_N, nameOf = id => L.find(l => l.id === id)?.nome || id || '?', T = new Map(trips.map(t => [t.id, t])), locOf = id => L.find(l => l.id === id);
  const bases = L.filter(isBase), load = new Map(); for (const t of trips) if (t.autista) load.set(t.autista, (load.get(t.autista) || 0) + 1);
  const mean = load.size ? sum([...load.values()]) / load.size : 0, perm = real(mem, 'permanenza'), wait = real(mem, 'terminale');
  const dwell = (t) => { const v = perm.filter(o => o.cliente === norm(t.cliente) && o.op === (t.operazione === 'carico' ? 'carico' : 'scarico')).map(o => o.min); return { p80: q80(v), n: v.length }; };
  const wt = (id, dir) => { const v = wait.filter(o => o.sito === id && o.dir === dir).map(o => o.min); return { p80: q80(v), n: v.length }; };
  const out = [];
  for (const c of findCombos(trips, { portOf: id => locOf(id)?.porto || null, byNum, carrierAllows, max: 400 })) {
    const a = T.get(c.a), b = T.get(c.b), kind = kindOf(c, a, b), da = a.riconsegna || a.destinazione, db = b.ritiro, ctx = ctxOf(kind, a, b, L), firma = signature(c.tipo, da, db);
    const mancanti = [], blocchi = [], vinc = ['riposi e tempi di guida da verificare dal motore normativo'], aut = [], need = []; let sav = null, calc = '';
    const take = (x, label) => { if (x.km == null) mancanti.push('km ' + label + ': ' + NV); need.push(x.n); return x.km; };
    if (c.riuso) {
      const x = take(kmBetween(mem, a.destinazione, a.riconsegna, 'vuoto'), 'vuoto ' + nameOf(a.destinazione) + '→' + nameOf(a.riconsegna)), y = take(kmBetween(mem, b.ritiro, b.destinazione, 'vuoto'), 'vuoto ' + nameOf(b.ritiro) + '→' + nameOf(b.destinazione)), z = take(kmBetween(mem, a.destinazione, b.destinazione, 'vuoto'), 'vuoto ' + nameOf(a.destinazione) + '→' + nameOf(b.destinazione));
      if (x != null && y != null && z != null) { sav = rnd(x + y - z); calc = `vuoto evitato: ${x} + ${y} − ${z} km`; }
      aut.push(...(c.riuso.ok ? ['autorizzazione compagnia registrata: ' + (byNum[a.container]?.streetTurn?.riferimento || '')] : c.riuso.motivi)); vinc.push('autorizzazione della compagnia e idoneità del container da verificare prima dell’uso');
    } else if (!bases.length) mancanti.push('base operativa verificata assente (struttura con “Base operativa” e data di verifica)');
    else {
      const cand = bases.map(B => { const x = kmBetween(mem, da, B.id, 'vuoto'), y = kmBetween(mem, B.id, db, 'vuoto'), z = kmBetween(mem, da, db, 'vuoto'); return x.km != null && y.km != null && z.km != null ? { v: rnd(x.km + y.km - z.km), n: Math.min(x.n, y.n, z.n), t: `rientro evitato via ${B.nome}: ${x.km} + ${y.km} − ${z.km} km` } : null; }).filter(Boolean).sort((p, q) => p.v - q.v)[0];
      if (cand) { sav = cand.v; calc = cand.t; need.push(cand.n); } else mancanti.push('km a vuoto verso la base: ' + NV);
    }
    if (sav != null && !(sav > 0)) blocchi.push('nessun risparmio di km a vuoto (' + sav + ' km)');
    const t0 = at(a.data, a.ora), t1 = at(b.data, b.ora), dA = dwell(a); need.push(dA.n);
    const [pa, pb] = c.riuso ? [a.destinazione, b.destinazione] : [da, db], tr = minutes(mem, pa, pb, 'vuoto'); need.push(tr.n);
    let puntualita = NV, ready = null, cutoff = 'non richiesto';
    if (t0 == null || t1 == null) mancanti.push('orari dei viaggi mancanti'); else if (dA.n < minN) mancanti.push('permanenza cliente ' + (a.cliente || '?') + ': ' + NV); else if (tr.n < minN) mancanti.push('percorrenza vuoto ' + nameOf(pa) + '→' + nameOf(pb) + ': ' + NV);
    else {
      let w = 0; if (!c.riuso) { const W = wt(db, dirOf(b)); need.push(W.n); if (W.n < minN) mancanti.push('attesa presso ' + nameOf(db) + ': ' + NV); else w = W.p80; }
      if (!mancanti.length) { ready = t0 + dA.p80 + tr.p80 + w; const slack = t1 - ready; puntualita = slack >= 0 ? `compatibile (margine ${Math.round(slack)} min su P80)` : `non compatibile (ritardo ${Math.round(-slack)} min su P80)`; if (slack < 0) blocchi.push('puntualità: ' + puntualita); }
    }
    const chk = (id, abs, label) => { if (typeof isOpen !== 'function') return mancanti.push('orari strutture non verificabili'); const l = locOf(id); if (!l) return mancanti.push('struttura ' + id + ' sconosciuta'); const r = isOpen(l, abs); if (r.noData && l.tipo !== 'cliente') mancanti.push('orari di ' + nameOf(id) + ': ' + NV); else if (!r.ok) blocchi.push(label + ' ' + nameOf(id) + ' chiuso: ' + (r.why || '')); };
    if (ready != null) chk(c.riuso ? b.destinazione : db, ready, 'disponibilità:');
    if (b.operazione === 'carico' && b.booking) {
      const cut = stamp(navi[b.booking]?.cutoff || b.accettazione?.cutoff), dB = dwell(b), tB = minutes(mem, b.destinazione, b.riconsegna, 'pieno'); need.push(dB.n, tB.n);
      if (cut == null) mancanti.push('cut-off del booking ' + b.booking + ': ' + NV); else if (t1 == null || dB.n < minN || tB.n < minN) mancanti.push('permanenza/percorrenza a pieno del viaggio EXPORT: ' + NV);
      else { const arr = Math.max(t1, ready ?? t1) + dB.p80 + tB.p80, m = cut - arr; cutoff = m >= 0 ? `rispettato (margine ${Math.round(m)} min su P80)` : `non rispettato (${Math.round(-m)} min oltre)`; if (m < 0) blocchi.push('cut-off ' + cutoff); else chk(b.riconsegna, arr, 'disponibilità:'); }
    }
    let equita = 'invariata: assegnazione demandata al motore';
    if (a.autista && b.autista && a.autista !== b.autista) { equita = 'da verificare: autisti diversi'; blocchi.push('autisti diversi: servirebbe una riassegnazione (equità da verificare)'); }
    else if ((a.autista || b.autista) && load.size >= 2) { const d = a.autista || b.autista, next = (load.get(d) || 0) + (a.autista && b.autista ? 0 : 1); equita = next > mean * 1.25 + 1 ? 'squilibrio: ' + d + ' arriverebbe a ' + next + ' viaggi (media ' + rnd(mean) + ')' : 'verificata: carico ' + d + ' ' + next + ' viaggi (media ' + rnd(mean) + ')'; if (next > mean * 1.25 + 1) blocchi.push('equità: ' + equita); }
    const st = storico(mem, ctx, firma), cal = calibrazione(mem, ctx.tipoStrategia);
    if (st.esito === 'inefficiente') blocchi.push('storico inefficiente (' + st.livello + ', n=' + st.n + ')');
    if (kind === 'riuso_non_autorizzato') blocchi.push('riutilizzo non autorizzato');
    const nMin = need.length ? Math.min(...need) : 0, att = sav == null ? NV : weakest(reliability(nMin, minN), st.esito === 'in osservazione' ? 'alta' : reliability(st.n, minN));
    if (sav != null && att === NV) mancanti.push('evidenze insufficienti (< ' + minN + ' osservazioni per i dati usati)');
    const atteso = sav == null ? null : rnd(sav * (cal?.fattore ?? 1)), score = atteso == null ? null : atteso * (st.n >= minN ? st.stima : 1);
    const proponibile = !mancanti.length && !blocchi.length && sav > 0 && att !== NV;
    out.push({ id: pairKey(c.a, c.b), a: c.a, b: c.b, tipo: kind, etichetta: LABEL[kind], firma, ctx, tags: c.tags, lts: isLts(a, L) || isLts(b, L),
      motivazione: `${comboType(a, b)}: ${nameOf(da)} → ${nameOf(db)}${a.data !== b.data ? ' (multigiorno)' : ''}${c.tags.length ? ' — ' + c.tags.join(', ') : ''}`,
      risparmioKm: sav, risparmioAtteso: atteso, calibrazione: cal, risparmioCalc: calc || NV, attendibilita: att, storico: st.esito === 'in osservazione' && !st.n ? 'nessuno storico' : st.esito, storicoDettaglio: st, puntualita, cutoff, equita,
      mancanti: [...new Set(mancanti)], blocchi, fattibile: !blocchi.length, proponibile, applicabile: proponibile, score, selezionata: false, conflitto: null,
      vincoli: vinc, autorizzazioni: aut, approvazione: 'manuale: nessuna applicazione automatica' });
  }
  const used = new Map();
  for (const s of out.filter(x => x.proponibile).sort((p, q) => q.score - p.score)) { const hit = used.get(s.a) || used.get(s.b); if (hit) s.conflitto = hit; else { s.selezionata = true; used.set(s.a, s.id); used.set(s.b, s.id); } }
  const g = s => (s.selezionata ? 0 : s.proponibile ? 1 : 2);
  return out.sort((p, q) => g(p) - g(q) || (q.score ?? -1) - (p.score ?? -1)).slice(0, max);
}

/** Totale del vuoto evitabile: solo strategie selezionate (reciprocamente compatibili), mai sommando alternative sugli stessi viaggi. */
export const totaleRisparmio = list => { const v = list.filter(s => s.selezionata && s.risparmioKm > 0); return { n: v.length, km: v.length ? rnd(sum(v.map(s => s.risparmioKm))) : null, kmAtteso: v.length ? rnd(sum(v.map(s => s.risparmioAtteso))) : null }; };

/** Coppie di viaggi COMPLETATI su cui è possibile registrare l'esito reale (una sola volta per coppia). */
export function completate(mem, trips, { locations: L = [], byNum = {}, carrierAllows } = {}) {
  const T = new Map(trips.map(t => [t.id, t])), done = trips.filter(t => t.esec === 'completato').map(t => ({ ...t, esec: undefined })), reg = new Set(real(mem, 'combinazione').map(o => o.rif).filter(Boolean));
  return findCombos(done, { portOf: id => L.find(l => l.id === id)?.porto || null, byNum, carrierAllows, max: 400 }).map(c => { const a = T.get(c.a), b = T.get(c.b), kind = kindOf(c, a, b), id = pairKey(c.a, c.b); return { id, a: c.a, b: c.b, tipo: kind, riusoOk: !!c.riuso?.ok, ctx: ctxOf(kind, a, b, L), firma: signature(c.tipo, a.riconsegna || a.destinazione, b.ritiro), dir: dirOf(a), lts: isLts(a, L) || isLts(b, L), registrata: reg.has(id) }; });
}
