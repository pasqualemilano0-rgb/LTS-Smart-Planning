/** Anagrafica autisti semplificata: nome, cognome, targa, semirimorchio. Regola sgancio/aggancio e collegamento dello storico compensi LTS senza duplicazioni. Motore invariato. */
import { planTrips } from './engine.js';
import { faseOf } from './flow.js';
import { effettivi } from './sostituzioni53.mjs';
import { FORMATI } from './engine.js';

const norm = s => String(s ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleUpperCase('it-IT');
const tokens = s => norm(s).split(' ').filter(Boolean).sort().join(' ');
export const splitName = full => { const p = norm(full) ? String(full).trim().replace(/\s+/g, ' ').split(' ') : []; return { nomeP: p[0] ?? '', cognome: p.slice(1).join(' ') }; };
export const fullName = (nomeP, cognome) => [nomeP, cognome].map(x => String(x ?? '').trim().replace(/\s+/g, ' ')).filter(Boolean).join(' ');
export const normTarga = t => String(t ?? '').toUpperCase().replace(/[\s.\-]/g, '');
export const parts = d => (d.nomeP != null || d.cognome != null ? { nomeP: d.nomeP ?? '', cognome: d.cognome ?? '' } : splitName(d.nome));
/** Senza semirimorchio in dotazione (campo assente = No): può fare sgancio e aggancio. */
export const haSemirimorchio = d => d?.semirimorchio === true;
/** Viaggi che lasciano o riprendono un container (sgancio, drop & hook, aggancio/recupero). */
export const sganciaAggancia = t => ['sgancio', 'dh', 'recupero'].includes(faseOf(t));
const nextId = (drivers, used) => { let n = 1; const ids = new Set([...drivers.map(d => d.id), ...used]); while (ids.has('M' + String(n).padStart(2, '0'))) n++; return 'M' + String(n).padStart(2, '0'); };

/** Valida e costruisce l'autista. Nessun duplicato per nome (anche con nome/cognome invertiti) né per targa. Gli autisti LTS conservano il nome importato. */
export function buildDriver(drivers, input, { editId = null, usedIds = [] } = {}) {
  const old = editId ? drivers.find(d => d.id === editId) : null, lts = !!old && (old.fonte === 'lts' || !!old.ref);
  const p = lts ? parts(old) : { nomeP: String(input.nome ?? '').trim().replace(/\s+/g, ' '), cognome: String(input.cognome ?? '').trim().replace(/\s+/g, ' ') };
  if (!p.nomeP) return { error: 'Indica il nome.' }; if (!p.cognome && !lts) return { error: 'Indica il cognome.' };
  const full = lts ? old.nome : fullName(p.nomeP, p.cognome), targa = normTarga(input.targa);
  if (!targa && !lts) return { error: 'Indica la targa del mezzo.' };
  if (targa && !/^[A-Z0-9]{5,10}$/.test(targa)) return { error: 'Targa non valida (lettere e cifre, 5–10 caratteri).' };
  if (!['si', 'no', 'sì'].includes(String(input.semirimorchio ?? '').toLowerCase())) return { error: 'Indica se il semirimorchio è in dotazione (Sì/No).' };
  const dup = drivers.find(d => d.id !== editId && tokens(d.nome) === tokens(full)); if (dup) return { error: 'Esiste già un autista con questo nome.' };
  const tw = targa && drivers.find(d => d.id !== editId && normTarga(d.targa) === targa); if (tw) return { error: 'Targa già assegnata a ' + tw.nome + '.' };
  const semi = String(input.semirimorchio).toLowerCase() !== 'no';
  if (old) return { driver: Object.assign(old, { ...(lts ? {} : { nome: full, nomeP: p.nomeP, cognome: p.cognome }), targa, semirimorchio: semi }) };
  return { driver: { id: nextId(drivers, usedIds), nome: full, nomeP: p.nomeP, cognome: p.cognome, targa, semirimorchio: semi, base: null, formati: [...FORMATI], compagnie: [], fonte: 'manuale' } };
}
/** Parte salvata sul dispositivo (memoria logistica): per gli autisti LTS solo identificativo, targa e semirimorchio, mai il nome. */
export const profilo = d => (d.fonte === 'lts' ? { id: d.id, targa: d.targa ?? '', semirimorchio: !!d.semirimorchio, fonte: 'lts' } : { id: d.id, nome: d.nome, nomeP: d.nomeP, cognome: d.cognome, targa: d.targa ?? '', semirimorchio: !!d.semirimorchio, formati: d.formati, compagnie: d.compagnie ?? [], base: d.base ?? null, fonte: 'manuale' });
/** Ripristina l'anagrafica dal catalogo: aggiorna targa/semirimorchio degli autisti presenti, ricrea i manuali, rimuove gli eliminati. */
export function ripristina(drivers, catalog) {
  const out = [...drivers];
  for (const e of catalog ?? []) {
    if (!e?.id) continue; const i = out.findIndex(d => d.id === e.id);
    if (e.eliminato) { if (i >= 0 && out[i].fonte !== 'lts') out.splice(i, 1); continue; }
    if (i >= 0) { out[i].targa = e.targa ?? out[i].targa; out[i].semirimorchio = e.semirimorchio ?? out[i].semirimorchio; if (e.fonte !== 'lts' && out[i].fonte !== 'lts') Object.assign(out[i], { nome: e.nome ?? out[i].nome, nomeP: e.nomeP, cognome: e.cognome, formati: e.formati ?? out[i].formati, compagnie: e.compagnie ?? out[i].compagnie }); }
    else if (e.fonte === 'manuale' && e.nome && !out.some(d => tokens(d.nome) === tokens(e.nome))) out.push({ id: e.id, nome: e.nome, nomeP: e.nomeP, cognome: e.cognome, targa: e.targa ?? '', semirimorchio: !!e.semirimorchio, base: e.base ?? null, formati: e.formati?.length ? e.formati : [...FORMATI], compagnie: e.compagnie ?? [], fonte: 'manuale' });
  }
  return out;
}
/** Regola semirimorchio: i viaggi di sgancio/aggancio vanno solo ad autisti senza semirimorchio. Pre-assegna (blocco) i viaggi ristretti agli autisti ammessi; quelli non assegnabili escono dal piano con codice SEMIRIMORCHIO. */
/** Autista con mezzo/semirimorchio effettivi alla data (sostituzioni temporanee valutate giorno per giorno; `sost` = { lista, anag }). */
export const alla = (d, data, sost) => (sost?.lista?.length ? effettivi([sost.anag?.find(x => x.id === d.id) ?? d], sost.lista, data)[0] : d);
export function vincoliSemirimorchio(trips, drivers, env, cfg, locks = {}, sost = null) {
  const ristretti = trips.filter(sganciaAggancia), bloccati = { ...locks }, esclusi = [], ids = new Set(ristretti.map(t => t.id));
  if (!ristretti.length) return { trips, locks: bloccati, esclusi, ristretti: ids };
  const byId = Object.fromEntries(drivers.map(d => [d.id, d])), lockR = {}, perData = sost?.lista?.length > 0;
  for (const t of ristretti) { const d = byId[locks[t.id]]; if (d && haSemirimorchio(alla(d, t.data, sost))) { delete bloccati[t.id]; esclusi.push({ id: t.id, code: 'SEMIRIMORCHIO', reason: 'sgancio/aggancio bloccato su ' + d.nome + ', che ha il semirimorchio in dotazione' + (perData ? ' il ' + t.data : '') }); } else if (d) lockR[t.id] = d.id; }
  const out = new Set(esclusi.map(x => x.id)), da = ristretti.filter(t => !out.has(t.id)), gruppi = perData ? [...new Set(da.map(t => t.data))].map(g => [g, da.filter(t => t.data === g)]) : [[null, da]], A = { byDriver: [], unassigned: [] };
  for (const [g, tr] of gruppi) { const liberi = (g ? drivers.map(d => alla(d, g, sost)) : drivers).filter(d => !haSemirimorchio(d)), r = liberi.length && tr.length ? planTrips(tr, liberi, env, cfg, { locks: Object.fromEntries(tr.filter(t => lockR[t.id]).map(t => [t.id, lockR[t.id]])) }) : { byDriver: [], unassigned: tr.map(t => ({ id: t.id, reason: 'nessun autista senza semirimorchio' })) }; A.byDriver.push(...r.byDriver); A.unassigned.push(...r.unassigned); }
  for (const b of A.byDriver) for (const t of b.trips) bloccati[t.id] = b.driver.id;
  for (const u of A.unassigned) { esclusi.push({ id: u.id, code: 'SEMIRIMORCHIO', reason: 'sgancio/aggancio: nessun autista senza semirimorchio assegnabile' + (u.reason ? ' (' + u.reason + ')' : '') }); delete bloccati[u.id]; }
  const ex = new Set(esclusi.map(x => x.id));
  return { trips: trips.filter(t => !ex.has(t.id)), locks: bloccati, esclusi, ristretti: ids };
}
/** Applica al piano gli esclusi (non assegnati con codice SEMIRIMORCHIO) e la motivazione dei viaggi pre-assegnati. */
export function completaPiano(plan, vin) {
  if (!plan) return plan;
  plan.unassigned.push(...vin.esclusi); plan.kpi.unassigned += vin.esclusi.length; plan.kpi.trips += vin.esclusi.length;
  for (const b of plan.byDriver) for (const p of b.ev.per) if (vin.ristretti.has(p.id) && Array.isArray(p.motivo)) p.motivo = p.motivo.map(m => (/bloccata dall/.test(m) ? 'sgancio/aggancio: autista senza semirimorchio in dotazione' : m));
  return plan;
}
/** Violazioni residue (es. spostamento manuale): sgancio/aggancio su autista con semirimorchio. */
export function violazioni(plan, sost = null) {
  return plan ? plan.byDriver.flatMap(b => b.trips.filter(t => sganciaAggancia(t) && haSemirimorchio(alla(b.driver, t.data, sost))).map(t => `${t.id}: sgancio/aggancio assegnato a ${b.driver.nome}, che ha il semirimorchio in dotazione.`)) : [];
}
/** Storico compensi LTS ↔ autista: per identificativo LTS; in assenza, per nome (anche invertito) solo se univoco su entrambi i lati; mai duplicati. Il maturato del mese corrente si imposta solo se non inserito a mano. */
export function collegaStorico(S, oggi) {
  const H = S.live?.history; if (!H?.drivers?.length) return { collegati: 0, nuovi: 0, ambigui: 0, senzaAutista: 0 };
  let collegati = 0, ambigui = 0, senza = 0; const mese = oggi.slice(0, 7), usati = new Set();
  const liberi = () => S.drivers.filter(d => !d.ref && !usati.has(d.id));
  for (const h of H.drivers) {
    let d = S.drivers.find(x => x.ref === h.ref);
    if (!d) { const cand = liberi().filter(x => tokens(x.nome) === tokens(h.nome)), righe = H.drivers.filter(r => tokens(r.nome) === tokens(h.nome)); if (cand.length === 1 && righe.length === 1) { d = cand[0]; d.ref = h.ref; } else if (cand.length || righe.length > 1) { if (cand.length) ambigui++; else senza++; continue; } }
    if (!d) { senza++; continue; }
    usati.add(d.id); d.storico = { mese: H.mese, giorni: h.giorni, viaggi: h.viaggi, totale: h.totale, mediaGiorno: h.mediaGiorno, tariffeMancanti: h.tariffeMancanti ?? null };
    if (H.mese === mese && (!d.mtd || d.mtd.fonte === 'lts')) d.mtd = { earned: h.totale, giorni: h.giorni, fonte: 'lts' };
    collegati++;
  }
  return { collegati, ambigui, senzaAutista: senza };
}
