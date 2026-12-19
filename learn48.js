import { wstats } from './memory.js';
import { findCombos, dirOf, isDh, comboType } from './flow.js';

export const MIN_N = 3;
const NV = 'non valutabile';
const num = v => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
const ok = (o, origini = ['reale']) => o && !o.annullata && origini.includes(o.origine);
const real = (mem, tipo) => (mem?.obs || []).filter(o => o.tipo === tipo && ok(o));
const med = a => { const v = a.filter(x => x != null).sort((x, y) => x - y); return v.length ? v[Math.floor((v.length - 1) / 2)] : null; };
const sum = a => a.reduce((s, x) => s + x, 0);
const rnd = v => (v == null ? null : Math.round(v * 10) / 10);

export const reliability = (n, minN = MIN_N) => (!n || n < minN ? NV : n >= 12 ? 'alta' : n >= 6 ? 'media' : 'bassa');
const rank = { [NV]: 0, bassa: 1, media: 2, alta: 3 };
export const weakest = (...r) => r.reduce((m, x) => (rank[x] < rank[m] ? x : m), 'alta');

/** Firma di una strategia: la stessa usata per registrare gli esiti reali (combinazione). */
export const signature = (tipo, from, to) => `${tipo}|${from}>${to}`;

export function kmBetween(mem, a, b) {
  const v = real(mem, 'percorrenza').filter(o => num(o.km) > 0 && ((o.a === a && o.b === b) || (o.a === b && o.b === a))).map(o => +o.km);
  return { km: med(v), n: v.length };
}

/** Km a pieno e a vuoto: solo dalle percorrenze reali con km e stato pieno/vuoto dichiarati. */
export function kmReport(mem) {
  const it = real(mem, 'percorrenza'), acc = { pieno: [], vuoto: [] };
  for (const o of it) if (num(o.km) >= 0 && num(o.km) != null && acc[o.pienoVuoto]) acc[o.pienoVuoto].push(+o.km);
  const p = sum(acc.pieno), v = sum(acc.vuoto), n = acc.pieno.length + acc.vuoto.length, tot = p + v;
  return { n, nPieno: acc.pieno.length, nVuoto: acc.vuoto.length, kmPieno: acc.pieno.length ? rnd(p) : null, kmVuoto: acc.vuoto.length ? rnd(v) : null, quotaVuoto: n && acc.pieno.length && acc.vuoto.length && tot > 0 ? rnd(v / tot * 100) : null, attendibilita: reliability(n, mem?.minN ?? MIN_N), senzaKm: it.length - n };
}

const dwellRow = (mem, items, key) => { const s = wstats(items, mem.now?.() ?? Date.now(), 90, mem.prolungata ?? 120); return { chiave: key, n: s.n, media: s.n ? s.media : null, p80: s.n ? s.p80 : null, attendibilita: reliability(s.n, mem.minN ?? MIN_N) }; };
const grp = (arr, f) => { const m = new Map(); for (const o of arr) { const k = f(o); if (k) (m.get(k) || m.set(k, []).get(k)).push(o); } return m; };

export function learn(mem) {
  const minN = mem?.minN ?? MIN_N, perm = real(mem, 'permanenza'), term = real(mem, 'terminale'), cl = real(mem, 'cliente'), combos = real(mem, 'combinazione');
  const clienti = [...grp(perm, o => o.cliente)].map(([c, it]) => ({ cliente: c, siti: [...new Set(it.map(o => o.sito).filter(Boolean))].length, carico: dwellRow(mem, it.filter(o => o.op === 'carico'), 'carico'), scarico: dwellRow(mem, it.filter(o => o.op === 'scarico'), 'scarico') })).sort((a, b) => (b.carico.n + b.scarico.n) - (a.carico.n + a.scarico.n));
  const stab = [...grp(cl, o => o.sito)].map(([s, it]) => ({ sito: s, registrazioni: it.length, attendibilita: reliability(it.length, minN) }));
  const formati = [...grp(perm, o => o.formato)].map(([f, it]) => dwellRow(mem, it, f));
  const compagnie = [...grp(real(mem, 'compagnia'), o => o.cid || o.dati?.id)].map(([c, it]) => ({ compagnia: c, schede: it.length }));
  const strutt = [['terminal', 'Terminal pieni'], ['deposito', 'Depositi vuoti'], ['terminal_esterno', 'Terminal esterni']].flatMap(([k, l]) => ['import', 'export'].map(d => ({ tipo: k, etichetta: l, dir: d, ...dwellRow(mem, term.filter(o => o.kind === k && o.dir === d), k + '/' + d) })));
  const sgancio = dwellRow(mem, perm.filter(o => o.modo === 'dh' || /sgancio|aggancio/.test(o.modo || '')), 'sgancio/aggancio');
  const g = grp(combos, o => o.firma), strategie = [...g].map(([firma, it]) => { const ine = it.filter(o => /inefficien|fallit|negativ/i.test(o.esito)).length, n = it.length, tasso = (n - ine) / n, kmV = sum(it.map(o => num(o.kmVuoto) || 0)); return { firma, n, riuscite: n - ine, inefficienti: ine, tasso: rnd(tasso * 100), kmVuoto: rnd(kmV), esito: n < minN ? 'in osservazione' : tasso >= 0.7 ? 'riuscita' : tasso < 0.5 ? 'inefficiente' : 'mista', attendibilita: reliability(n, minN) }; }).sort((a, b) => b.n - a.n);
  const sezioni = { clienti: clienti.reduce((s, c) => s + c.carico.n + c.scarico.n, 0), stabilimenti: stab.length, formati: perm.filter(o => o.formato).length, strutture: term.length, percorrenze: real(mem, 'percorrenza').length, combinazioni: combos.length };
  return { clienti, stabilimenti: stab, formati, compagnie, strutture: strutt, sgancio, km: kmReport(mem), strategie, sezioni, escluse: (mem?.obs || []).filter(o => !o.annullata && o.origine !== 'reale').length, minN };
}

const sitePort = (L, id) => L.find(l => l.id === id)?.porto || null;

/** Confronto strategie sui viaggi pianificati. Nessuna approvazione automatica, nessun riuso container senza autorizzazione. */
export function compare(mem, trips, { locations = [], byNum = {}, carrierAllows, base = null, max = 40 } = {}) {
  const minN = mem?.minN ?? MIN_N, L = locations, nameOf = id => L.find(l => l.id === id)?.nome || id || '?', T = new Map(trips.map(t => [t.id, t]));
  const hist = new Map(learn(mem).strategie.map(s => [s.firma, s])), out = [];
  for (const c of findCombos(trips, { portOf: id => sitePort(L, id), byNum, carrierAllows, max: 400 })) {
    const a = T.get(c.a), b = T.get(c.b), kind = c.riuso ? (c.riuso.ok ? 'riuso_autorizzato' : 'riuso_non_autorizzato') : isDh(a) || isDh(b) ? 'sgancio_aggancio' : 'concatenazione';
    const da = a.riconsegna || a.destinazione, db = b.ritiro, firma = signature(c.tipo, da, db), h = hist.get(firma), vinc = [], aut = [];
    let sav = null, nSav = 0, calc = '';
    if (c.riuso) {
      const x = kmBetween(mem, a.destinazione, a.riconsegna), y = kmBetween(mem, b.ritiro, b.destinazione), z = kmBetween(mem, a.destinazione, b.destinazione);
      nSav = Math.min(x.n, y.n, z.n);
      if (x.km != null && y.km != null && z.km != null) { sav = rnd(x.km + y.km - z.km); calc = `vuoto evitato: ${x.km} + ${y.km} − ${z.km} km`; }
      if (!c.riuso.ok) aut.push(...c.riuso.motivi); else aut.push('autorizzazione compagnia registrata: ' + (byNum[a.container]?.streetTurn?.riferimento || ''));
    } else if (base) {
      const x = kmBetween(mem, da, base), y = kmBetween(mem, base, db), z = kmBetween(mem, da, db);
      nSav = Math.min(x.n, y.n, z.n);
      if (x.km != null && y.km != null && z.km != null) { sav = rnd(x.km + y.km - z.km); calc = `rientro evitato: ${x.km} + ${y.km} − ${z.km} km`; }
    }
    if (c.riuso) vinc.push('autorizzazione della compagnia e idoneità del container da verificare prima dell’uso');
    if (sav == null) vinc.push('km a vuoto: ' + NV + ' (mancano percorrenze reali con km)');
    if (a.data !== b.data) vinc.push('viaggi su giorni diversi: verificare disponibilità e orario di apertura');
    const punt = a.data === b.data && a.ora && b.ora ? (Date.parse(`${b.data}T${b.ora}:00Z`) - Date.parse(`${a.data}T${a.ora}:00Z`)) / 6e4 : null;
    const [pa, pb] = c.riuso ? [a.destinazione, b.destinazione] : [da, db];
    const mins = med(real(mem, 'percorrenza').filter(o => num(o.effettivi) > 0 && ((o.a === pa && o.b === pb) || (o.a === pb && o.b === pa))).map(o => +o.effettivi));
    const puntualita = a.data !== b.data ? 'giorni diversi: da verificare' : punt == null || mins == null ? NV : punt >= mins ? `compatibile (percorrenza appresa ${mins} min, intervallo ${punt} min)` : 'non compatibile';
    const equita = a.autista && b.autista && a.autista !== b.autista ? 'da verificare: autisti diversi' : 'invariata: nessuna riassegnazione proposta';
    const fattibile = !(puntualita === 'non compatibile');
    const att = sav == null ? NV : weakest(reliability(nSav, minN), h ? h.attendibilita === NV ? 'alta' : h.attendibilita : 'alta');
    const storico = h ? (h.esito === 'inefficiente' ? 'inefficiente' : h.esito) : 'nessuno storico';
    const applicabile = kind !== 'riuso_non_autorizzato' && fattibile && storico !== 'inefficiente';
    out.push({ id: `${c.a}>${c.b}`, a: c.a, b: c.b, tipo: kind, etichetta: ({ riuso_autorizzato: 'Riutilizzo container (street turn)', riuso_non_autorizzato: 'Riutilizzo container — non autorizzato', sgancio_aggancio: 'Sgancio + aggancio', concatenazione: 'Concatenazione viaggi' })[kind], firma, tags: c.tags,
      motivazione: `${comboType(a, b)}: ${nameOf(da)} → ${nameOf(db)}${a.data !== b.data ? ' (multigiorno)' : ''}${c.tags.length ? ' — ' + c.tags.join(', ') : ''}`,
      risparmioKm: sav, risparmioCalc: calc || NV, attendibilita: att, storico, puntualita, equita, fattibile, applicabile,
      vincoli: vinc, autorizzazioni: aut, approvazione: 'manuale: nessuna applicazione automatica' });
  }
  const key = s => (s.applicabile ? 0 : 1) * 1e6 - (s.risparmioKm ?? -1);
  return out.sort((x, y) => key(x) - key(y)).slice(0, max);
}

export const totaleRisparmio = list => { const v = list.filter(s => s.applicabile && s.risparmioKm != null && s.risparmioKm > 0); return { n: v.length, km: v.length ? rnd(sum(v.map(s => s.risparmioKm))) : null }; };
