/** V7.0 — compensi ed equità: calcoli in centesimi. Maturato = solo importi registrati negli archivi LTS; programmato = stima dei viaggi futuri; residuo = obiettivo − (maturato + programmato). Un valore mancante non è mai zero. Nessuna rete, nessuna scrittura. */
import { compat, dayIndex, dayToDate, evaluate, normalizeTrip } from './engine.js';
import { giornateDisponibili, targets } from './assign53.mjs';
import { dayEarn } from './v40.js';
const SAT = 'sabatoTrasferta', PORTO = 'LAVORATO PORTO', CAT = { sabatoTrasferta: 'trasferte', pernotto: 'trasferte', sabatoPorto: 'porto', facchinaggioBilico: 'extra', facchinaggioReefer: 'extra', reefer: 'extra', adr: 'extra', preOrario: 'extra' };
export const CATEGORIE = [['viaggi', 'Viaggi'], ['trasferte', 'Trasferte'], ['porto', 'Lavorato porto'], ['extra', 'Altri extra'], ['altro', 'Non classificabili']];
const DAY = /^\d{4}-\d{2}-\d{2}$/, cent = v => (v == null ? null : Number.isSafeInteger(v) && v >= 0 ? v : NaN), nome = v => String(v ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleUpperCase('it-IT'), somma = L => L.reduce((a, b) => a + b, 0), noto = t => t.extraCents?.[SAT] != null;
export const euroCent = v => (v == null || v === '' || !Number.isFinite(+v) ? null : Math.round(+v * 100));

/** Viaggi registrati di un autista, con le regole del Registro: importi storici, seconda presa solo se da sommare, SABATO TRASFERTA una volta al giorno. */
export function registrati(trips) {
  const visti = new Set(), ok = []; let scartati = 0;
  for (const t of trips) { const S = [...new Set(t?.services ?? [])], valido = t && typeof t.id === 'string' && t.id && !visti.has(t.id) && dayIndex(t.date) != null && nome(t.client) && nome(t.city) && S.every(s => CAT[s]) && ![t.fareCents, t.secondFareCents, ...S.map(s => t.extraCents?.[s])].some(v => Number.isNaN(cent(v))); if (!valido) { scartati++; continue; } visti.add(t.id); ok.push({ ...t, services: S }); }
  const primo = new Map(); for (const t of ok) if (t.services.includes(SAT)) { const o = primo.get(t.date), a = String(t.createdAt ?? ''), b = String(o?.createdAt ?? ''); if (!o || (noto(t) !== noto(o) ? noto(t) : a !== b ? a < b : t.id < o.id)) primo.set(t.date, t); }
  return { scartati, viaggi: ok.map(t => { const v = { data: t.date, tot: 0, manca: false, parti: {} }, metti = (k, c) => { if (c == null) v.manca = true; else { v.tot += c; v.parti[k] = (v.parti[k] ?? 0) + c; } }; metti(nome(t.client) === PORTO ? 'porto' : 'viaggi', t.fareCents); if (t.secondCity && t.sumPickupFares !== false) metti(nome(t.secondClient) === PORTO ? 'porto' : 'viaggi', t.secondFareCents); for (const s of t.services) if (s !== SAT || primo.get(t.date) === t) metti(CAT[s], t.extraCents?.[s]); return v; }) };
}
/** Compensi programmati dal piano corrente: viaggi futuri non eseguiti del mese (navette comprese) e completati non ancora registrati in LTS. */
export function programmatiDaPiano(piano, viaggi, { oggi, mese, registratoAl = {} }) {
  const T = new Map(viaggi.map(t => [t.id, t])), out = [];
  for (const b of piano?.byDriver ?? []) for (const p of b.ev.per) { const data = dayToDate(Math.floor(p.begin / 1440)), t = T.get(p.id) ?? b.trips.find(x => x.id === p.id); if (!t || !data.startsWith(mese) || data < oggi || t.esec === 'completato') continue; const base = euroCent(t.valore); out.push({ id: p.id, autista: b.driver.id, data, cents: base == null ? null : euroCent(dayEarn([p], () => t.valore, b.ev.navs, Math.floor(p.begin / 1440), piano.cfg?.navettaValue)) }); }
  for (const t of viaggi) if (t.esec === 'completato' && t.autista && t.data?.startsWith(mese) && t.data > (registratoAl[t.autista] ?? '')) out.push({ id: t.id, autista: t.autista, data: t.data, cents: euroCent(t.valore), daRegistrare: true });
  return out;
}
/** `archivi`: Map autista → {trips} oppure assente (dato mancante). `autisti` è già l'elenco autorizzato. `mtd` LTS (solo totale) vale se l'archivio manca, nel mese in corso. */
export function calcolaCompensi({ autisti, archivi, programmati = [], cfg = {}, oggi, mese = oggi.slice(0, 7), solo = null }) {
  if (!DAY.test(oggi) || !/^\d{4}-\d{2}$/.test(mese)) throw new Error('Periodo non valido.');
  const T = targets(cfg), ob = { giorno: euroCent(T.feriale), mese: euroCent(T.mensile) }, corrente = mese === oggi.slice(0, 7), giorni = new Map(), comp = Object.fromEntries(CATEGORIE.map(([k]) => [k, 0]));
  const righe = autisti.filter(a => !solo || a.id === solo).map(a => {
    const arc = archivi.get(a.id), R = arc?.trips ? registrati(arc.trips.filter(t => String(t?.date ?? '').startsWith(mese))) : null, solido = !R && corrente && a.mtd?.earned != null, P = programmati.filter(p => p.autista === a.id && p.data.startsWith(mese)), gg = new Set(R?.viaggi.map(v => v.data)), prezzati = R?.viaggi.filter(v => Object.keys(v.parti).length) ?? [];
    let maturato = null; if (R) { maturato = R.viaggi.length && !prezzati.length ? null : somma(R.viaggi.map(v => v.tot)); for (const v of R.viaggi) { for (const k in v.parti) comp[k] += v.parti[k]; const d = giorni.get(v.data) ?? giorni.set(v.data, { c: 0, a: new Set(), manca: 0 }).get(v.data); d.c += v.tot; d.a.add(a.id); if (v.manca) d.manca++; } } else if (solido) { maturato = euroCent(a.mtd.earned); comp.altro += maturato; }
    const mancanti = R ? R.viaggi.filter(v => v.manca).length + R.scartati : 0, senzaTariffa = P.filter(p => p.cents == null).length, programmato = P.length && senzaTariffa === P.length ? null : somma(P.map(p => p.cents ?? 0)), n = R ? gg.size : solido ? a.mtd.giorni ?? 0 : 0, previsto = maturato == null ? null : maturato + (programmato ?? 0), residuo = previsto == null ? null : ob.mese - previsto;
    const futuri = new Set(P.filter(p => p.data >= oggi).map(p => p.data)), liberi = corrente ? Math.max(0, giornateDisponibili(a, cfg, oggi) - futuri.size) : 0, parziale = mancanti > 0 || senzaTariffa > 0;
    return { id: a.id, nome: a.nome, maturato, programmato, previsto, residuo, viaggi: R?.viaggi.length ?? null, giorni: n, media: n && maturato != null ? Math.round(maturato / n) : null, mancanti, senzaTariffa, liberi, alGiorno: residuo > 0 && liberi ? Math.ceil(residuo / liberi) : null, parziale, fonte: R ? 'archivio' : solido ? 'totale LTS' : null, stato: maturato == null ? 'dati mancanti' : residuo <= 0 ? 'raggiunto' : 'sotto' };
  });
  const noti = righe.filter(r => r.maturato != null), gg = somma(noti.map(r => r.giorni)), tot = noti.length ? somma(noti.map(r => r.maturato)) : null, composizione = CATEGORIE.map(([k, n]) => ({ k, nome: n, cents: comp[k] })).filter(x => x.cents > 0);
  return { mese, oggi, corrente, obiettivo: ob, righe, totale: { maturato: tot, programmato: noti.length ? somma(noti.map(r => r.programmato ?? 0)) : null, giornate: gg, mediaGiorno: gg ? Math.round(tot / gg) : null, mediaMese: noti.length ? Math.round(somma(noti.map(r => r.previsto)) / noti.length) : null, sotto: noti.length ? noti.filter(r => r.residuo > 0).length : null, noti: noti.length, autisti: righe.length, mancanti: somma(righe.map(r => r.mancanti)), senzaTariffa: somma(righe.map(r => r.senzaTariffa)) },
    andamento: [...giorni].sort(([a], [b]) => (a < b ? -1 : 1)).slice(-7).map(([data, d]) => ({ data, media: Math.round(d.c / d.a.size), autisti: d.a.size, parziale: d.manca > 0 })), composizione };
}
/** Proposte per ridurre gli scostamenti: solo viaggi futuri del mese, non approvati, con sequenze di entrambi gli autisti convalidate da evaluate(). Chi cede non deve finire più indietro di chi riceve. Nessun effetto sul piano. */
export function compensazioni(dati, { piano, viaggi, env, approvati = {}, adesso, rischio = null, massimo = 3, alternative = 3 }) {
  if (!piano || !dati.corrente) return [];
  const { cfg } = piano, R = new Map(dati.righe.map(r => [r.id, r])), seq = new Map(piano.byDriver.map(b => [b.driver.id, { d: b.driver, L: b.trips, ev: b.ev }])), by = (a, b) => a.start - b.start || String(a.id).localeCompare(String(b.id)), usati = new Set(), out = [];
  const apribile = t => !t.merged && !(t.id in approvati) && t.esec !== 'completato' && t.start > adesso && String(t.data).startsWith(dati.mese) && euroCent(t.valore) > 0, N = t => ({ ...normalizeTrip(t), data: t.data }), grezzi = new Map(viaggi.map(t => [t.id, t])), nel = new Set(piano.byDriver.flatMap(b => b.trips.flatMap(t => [t.id, ...(t.merged ?? [])]))), aperti = [...piano.byDriver.flatMap(b => b.trips.map(t => [t, b.driver.id])), ...viaggi.filter(t => !nel.has(t.id)).map(t => [N(t), null])].filter(([t]) => apribile({ ...grezzi.get(t.id), ...t }));
  for (const lo of dati.righe.filter(r => r.residuo > 0 && !r.parziale && seq.has(r.id)).sort((a, b) => b.residuo - a.residuo)) {
    if (out.length >= massimo) break; const A = seq.get(lo.id), C = [];
    for (const [t, da] of aperti) {
      if (da === lo.id || usati.has(t.id) || !compat(A.d, t)) continue; const e = evaluate(A.d, [...A.L, t].sort(by), env, cfg); if (!e.ok) continue; const piu = euroCent(e.earn - A.ev.earn); if (!(piu > 0)) continue; let cede = null, vuoto = e.empty - A.ev.empty;
      if (da) { const H = seq.get(da), h = R.get(da), x = evaluate(H.d, H.L.filter(y => y.id !== t.id), env, cfg); if (!h || h.previsto == null || h.parziale || !x.ok) continue; const meno = euroCent(H.ev.earn - x.earn), dopo = h.previsto - meno; if (dopo <= lo.previsto) continue; cede = { id: da, nome: h.nome, meno, residuoPrima: h.residuo, residuoDopo: h.residuo + meno }; vuoto += x.empty - H.ev.empty; }
      C.push({ viaggio: t.id, data: t.data, cliente: grezzi.get(t.id)?.cliente ?? '', incremento: piu, residuoPrima: lo.residuo, residuoDopo: lo.residuo - piu, cede, vuotoMinuti: Math.round(vuoto), peggiore: Math.max(lo.residuo - piu, cede?.residuoDopo ?? -Infinity), previsione: rischio?.(t) ?? null });
    }
    C.sort((a, b) => !!a.cede - !!b.cede || a.peggiore - b.peggiore || a.vuotoMinuti - b.vuotoMinuti || String(a.viaggio).localeCompare(String(b.viaggio))); if (!C.length) continue;
    usati.add(C[0].viaggio); out.push({ autista: lo.id, nome: lo.nome, residuo: lo.residuo, proposta: C[0], alternative: C.slice(1, alternative), senzaEffetto: true });
  }
  return out;
}
