/** V7.0 — compensi ed equità: calcoli in centesimi. Maturato = solo importi registrati negli archivi LTS; programmato = stima dei viaggi futuri; residuo = obiettivo − (maturato + programmato). Un valore mancante non è mai zero. Nessuna rete, nessuna scrittura. */
import { dayIndex, dayToDate, normalizeTrip } from './engine.js';
import { giornateDisponibili, targets } from './assign53.mjs';
import { dayEarn } from './v40.js';
import { viaggiUtili } from './potenza68.mjs';
import { sganciaAggancia } from './autisti.js';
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
const compagni = (a, b) => sganciaAggancia(a) && sganciaAggancia(b) && !a.recupero && !!b.recupero && nome(a.cliente) === nome(b.cliente) && a.data === b.data;
/** Rotazione (regola LTS drop & hook, come `trasferte` in aggancio53): sgancio e aggancio di stesso cliente, giorno e autista valgono UNA trasferta. Restituisce id → {con, base}: base in centesimi già senza doppione; l'importo resta al viaggio concluso, altrimenti allo sgancio (il maggiore dei due). */
export function rotazioni(viaggi, chi) {
  const out = new Map(), V = viaggi.filter(t => t.esec !== 'annullato' && sganciaAggancia(t) && chi(t) != null), H = V.filter(t => t.recupero);
  for (const s of V) { const h = H.find(x => !out.has(x.id) && compagni(s, x) && chi(x) === chi(s)); if (!h) continue; const [a, b] = [s, h].map(t => euroCent(t.valore)), fine = t => t.esec === 'completato', tieneH = fine(h) && !fine(s), base = fine(s) === fine(h) ? (a == null ? b : Math.max(a, b ?? 0)) : tieneH ? b ?? a : a ?? b; out.set(s.id, { con: h.id, base: tieneH ? 0 : base }); out.set(h.id, { con: s.id, base: tieneH ? base : 0 }); }
  return out;
}
/** Compensi programmati dal piano corrente: viaggi futuri non eseguiti del mese (navette comprese) e completati non ancora registrati in LTS; una sola trasferta per rotazione. */
export function programmatiDaPiano(piano, viaggi, { oggi, mese, registratoAl = {} }) {
  const T = new Map(viaggi.map(t => [t.id, t])), out = [], suo = new Map((piano?.byDriver ?? []).flatMap(b => b.trips.map(t => [t.id, b.driver.id]))), rot = rotazioni(viaggi, t => (t.esec === 'completato' ? t.autista : suo.get(t.id)) ?? null), valore = t => { const x = rot.get(t.id); return x ? { base: x.base, rotazione: x.con } : { base: euroCent(t.valore) }; };
  for (const b of piano?.byDriver ?? []) for (const p of b.ev.per) { const data = dayToDate(Math.floor(p.begin / 1440)), t = T.get(p.id) ?? b.trips.find(x => x.id === p.id); if (!t || !data.startsWith(mese) || data < oggi || t.esec === 'completato') continue; const { base, ...x } = valore(t); out.push({ id: p.id, autista: b.driver.id, data, cents: base == null ? null : base + euroCent(dayEarn([p], () => 0, b.ev.navs, Math.floor(p.begin / 1440), piano.cfg?.navettaValue)), ...x }); }
  for (const t of viaggi) if (t.esec === 'completato' && t.autista && t.data?.startsWith(mese) && t.data > (registratoAl[t.autista] ?? '')) { const { base, ...x } = valore(t); out.push({ id: t.id, autista: t.autista, data: t.data, cents: base, daRegistrare: true, ...x }); }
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
/** Proposte per ridurre gli scostamenti, dagli scambi già convalidati dal motore (viaggiUtili V6.8: vincoli di entrambi gli autisti, nessun aumento del vuoto negli spostamenti): solo viaggi futuri del mese non approvati, e chi cede non deve finire più indietro di chi riceve; sganci e agganci della stessa rotazione non si separano. Nessun effetto sul piano. */
export function compensazioni(dati, { piano, viaggi, env, approvati = {}, adesso, rischio = null, massimo = 3, alternative = 3 }) {
  if (!piano || !dati.corrente) return [];
  const R = new Map(dati.righe.map(r => [r.id, r])), usati = new Set(), out = [], nel = new Set(piano.byDriver.flatMap(b => b.trips.flatMap(t => [t.id, ...(t.merged ?? [])]))), T = new Map(viaggi.filter(t => !(t.id in approvati) && !viaggi.some(x => compagni(t, x) || compagni(x, t)) && normalizeTrip(t).start > adesso && String(t.data).startsWith(dati.mese)).map(t => [t.id, t])), arg = { plan: { ...piano, unassigned: [...T.keys()].filter(id => !nel.has(id)).map(id => ({ id })) }, trips: [...T.values()], env, cfg: piano.cfg, eco: dati.righe.filter(r => r.previsto != null).map(r => ({ id: r.id, proiezione: r.previsto / 100 })) };
  for (const lo of dati.righe.filter(r => r.residuo > 0 && !r.parziale).sort((a, b) => b.residuo - a.residuo)) {
    if (out.length >= massimo) break;
    const C = viaggiUtili(lo.id, arg).filter(x => !usati.has(x.id)).flatMap(x => { const t = T.get(x.id), piu = euroCent(x.valore), h = x.da && R.get(x.da); if (x.da && (h?.previsto == null || h.parziale || h.previsto - piu <= lo.previsto)) return []; const cede = h ? { id: h.id, nome: h.nome, meno: piu, residuoPrima: h.residuo, residuoDopo: h.residuo + piu } : null; return [{ viaggio: t.id, data: t.data, cliente: t.cliente ?? '', incremento: piu, residuoPrima: lo.residuo, residuoDopo: lo.residuo - piu, cede, vuotoMinuti: Math.round(x.vuoto), peggiore: Math.max(lo.residuo - piu, cede?.residuoDopo ?? -Infinity), previsione: rischio?.(t) ?? null }]; });
    C.sort((a, b) => !!a.cede - !!b.cede || a.peggiore - b.peggiore || a.vuotoMinuti - b.vuotoMinuti || String(a.viaggio).localeCompare(String(b.viaggio))); if (!C.length) continue;
    usati.add(C[0].viaggio); out.push({ autista: lo.id, nome: lo.nome, residuo: lo.residuo, proposta: C[0], alternative: C.slice(1, alternative), senzaEffetto: true });
  }
  return out;
}
