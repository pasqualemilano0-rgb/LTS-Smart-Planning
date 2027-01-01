import { valoriTrattaPrivata } from './real.js';
/** Integrazione LTS V4.6: validazione risposte, id stabili, anteprima, applicazione senza perdite, pulizia al logout. Solo dati ricevuti: nessun valore stimato. */
import { normKey } from './lts-adapter.mjs';
import { pulisciCatalogo, chiaveSede, chiaveCliente, LIMITE, inCatalogo, sediTariffa } from './clienti65.mjs';
export const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const EXTRA_KEYS = ['facchinaggioBilico', 'facchinaggioReefer', 'reefer', 'adr', 'pernotto', 'sabatoPorto', 'sabatoTrasferta', 'preOrario'];
export const LIMITS = { tariffs: 500, drivers: 200 };
const txt = (v, n = 200) => (typeof v === 'string' && v.trim() && v.length <= n ? v.trim() : null);
const cents = v => (Number.isSafeInteger(v) && v >= 0 && v <= 1e9 ? v : null);
export function shash(s) { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36); }
export const driverId = ref => 'L:' + ref;
export const siteKey = (n, c, a) => JSON.stringify([normKey(n), normKey(c), normKey(a)]);
export const siteId = (n, c, a) => 'K:' + shash(siteKey(n, c, a));
export const depotId = n => 'D:' + shash(normKey(n));

export function cleanTariffs(resp) {
  const issues = [], seen = new Map();
  const list = Array.isArray(resp?.tariffs) ? resp.tariffs : (issues.push({ code: 'TARIFFE_FORMATO', msg: 'Risposta tariffe non valida.', partial: true }), []);
  if (list.length >= LIMITS.tariffs) issues.push({ code: 'TARIFFE_TRONCATE', msg: 'Raggiunto il limite di ' + LIMITS.tariffs + ' tariffe: elenco possibilmente incompleto.', partial: true });
  const cmp = (a, b) => (Number.isSafeInteger(a.revision) && Number.isSafeInteger(b.revision) && a.revision !== b.revision ? Math.sign(a.revision - b.revision) : (typeof a.updatedAt === 'string' && typeof b.updatedAt === 'string' && a.updatedAt !== b.updatedAt ? (a.updatedAt > b.updatedAt ? 1 : -1) : 0));
  const bad = new Set();
  for (const t of list) {
    const client = txt(t?.client), city = txt(t?.city), c = cents(t?.cents);
    if (!UUID.test(t?.id || '') || !client || !city) { issues.push({ code: 'TARIFFA_SCARTATA', msg: 'Tariffa senza id, cliente o città validi.' }); continue; }
    if (c === null) { issues.push({ code: 'TARIFFA_MANCANTE', msg: 'Importo mancante: ' + client + ' — ' + city }); continue; }
    const k = normKey(client) + '|' + normKey(city), e = { id: t.id, k, client, city, cents: c, revision: t.revision, updatedAt: t.updatedAt };
    if (bad.has(k)) continue;
    const o = seen.get(k);
    if (!o) { seen.set(k, e); continue; }
    const d = cmp(e, o);
    if (o.cents === c) { issues.push({ code: 'TARIFFA_DUPLICATA', msg: 'Duplicata: ' + client + ' — ' + city }); if (d > 0) seen.set(k, e); continue; }
    if (d === 0) { seen.delete(k); bad.add(k); issues.push({ code: 'TARIFFA_CONFLITTO_BLOCCANTE', msg: 'Importi diversi senza revisione più recente: ' + client + ' — ' + city + '. Correggere in LTS.', partial: true, blocking: true }); continue; }
    issues.push({ code: 'TARIFFA_CONFLITTO', msg: 'Importi diversi per ' + client + ' — ' + city + ': usata la revisione più recente.', partial: true, k });
    if (d > 0) seen.set(k, e);
  }
  const fares = [...seen.values()];
  const extras = {}, rawX = Array.isArray(resp?.extraRates) ? resp.extraRates : [], xs = new Map(), xbad = new Set();
  for (const x of rawX) {
    if (!EXTRA_KEYS.includes(x?.serviceKey) || xbad.has(x.serviceKey)) continue;
    const c = cents(x.cents), o = xs.get(x.serviceKey); if (c === null) continue;
    if (!o) { xs.set(x.serviceKey, { ...x, cents: c }); continue; }
    const d = cmp(x, o);
    if (o.cents === c) { issues.push({ code: 'EXTRA_DUPLICATO', msg: 'Extra duplicato: ' + x.serviceKey }); if (d > 0) xs.set(x.serviceKey, { ...x, cents: c }); continue; }
    if (d === 0) { xs.delete(x.serviceKey); xbad.add(x.serviceKey); issues.push({ code: 'EXTRA_CONFLITTO_BLOCCANTE', msg: 'Importi extra discordanti senza revisione più recente: ' + x.serviceKey + '. Correggere in LTS.', partial: true, blocking: true }); continue; }
    issues.push({ code: 'EXTRA_CONFLITTO', msg: 'Importi extra discordanti per ' + x.serviceKey + ': usata la revisione più recente.', partial: true });
    if (d > 0) xs.set(x.serviceKey, { ...x, cents: c });
  }
  for (const [k, x] of xs) extras[k] = x.cents;
  for (const k of EXTRA_KEYS) if (!(k in extras)) { if (!xbad.has(k)) issues.push({ code: 'EXTRA_MANCANTE', msg: 'Extra senza importo: ' + k }); extras[k] = null; }
  return { fares, extras, issues };
}
export function cleanDrivers(resp) {
  const issues = [], out = [], ids = new Set(), activeRefs = new Set();
  let complete = Array.isArray(resp?.drivers);
  const list = complete ? resp.drivers : (issues.push({ code: 'AUTISTI_FORMATO', msg: 'Elenco autisti non valido.', partial: true }), []);
  if (list.length > LIMITS.drivers) { complete = false; issues.push({ code: 'AUTISTI_TRONCATI', msg: 'Oltre ' + LIMITS.drivers + ' autisti: elenco incompleto, nessun autista disattivato.', partial: true }); }
  for (const d of list.slice(0, LIMITS.drivers)) {
    if (!UUID.test(d?.id || '')) { if (d?.status === 'active') issues.push({ code: 'AUTISTA_SCARTATO', msg: 'Autista senza identificativo valido.' }); complete = false; continue; }
    if (d.status !== 'active') continue;
    if (ids.has(d.id)) { issues.push({ code: 'AUTISTA_DUPLICATO', msg: 'Identificativo duplicato.' }); continue; }
    ids.add(d.id); activeRefs.add(d.id);
    const nome = txt(d.name, 120);
    if (!nome || nome === 'Autista senza nome') { issues.push({ code: 'AUTISTA_SENZA_NOME', msg: 'Autista attivo senza nome: non importato.' }); continue; }
    out.push({ ref: d.id, nome });
  }
  const g = new Map(); for (const d of out) g.set(normKey(d.nome), (g.get(normKey(d.nome)) ?? 0) + 1);
  for (const d of out) if (g.get(normKey(d.nome)) > 1) { d.omonimo = true; d.nome += ' (' + d.ref.slice(-6) + ')'; }
  if ([...g.values()].some(n => n > 1)) issues.push({ code: 'AUTISTI_OMONIMI', msg: 'Autisti omonimi: distinti dal codice finale dell’identificativo, nessuna associazione per nome.' });
  return { drivers: out, issues, activeRefs, complete };
}
const sede = (id, nome, citta, indirizzo) => ({ id, tipo: 'cliente', nome: nome + (citta ? ' — ' + citta : ''), cliente: nome, citta, indirizzo, porto: null, fonte: 'lts' });
/** Id locali già referenziati da sedi, viaggi, sospesi, basi, annotazioni e osservazioni: non si sostituiscono mai. */
export const idUsati = (S, obs = []) => new Set([...S.locations.map(l => l.id), ...[...S.trips, ...(S.sospesi ?? [])].flatMap(ids), ...S.drivers.map(d => d.base), ...Object.keys(S.priv?.loc ?? {}), ...Object.keys(S.priv?.tt ?? {}).flatMap(k => k.split('|')), ...obs.flatMap(o => [o.sito, o.a, o.b])]);
/** Il catalogo aziendale prevale sulle grafie equivalenti degli archivi; un id già in uso resta quello in uso. */
function unisciCatalogo(sites, catalogo, usati, issues) {
  const per = new Map(), clienti = new Set();
  for (const l of sites.values()) { const k = chiaveSede(l.cliente, l.citta, l.indirizzo); (per.get(k) ?? per.set(k, []).get(k)).push(l.id); if (l.indirizzo) clienti.add(chiaveCliente(l.cliente, l.citta)); }
  for (const r of catalogo.righe) {
    r.id = siteId(r.name, r.city, r.address);
    const gruppo = per.get(r.chiave) ?? [], tenuti = gruppo.filter(id => usati.has(id));
    if (!gruppo.length && !r.via && clienti.has(r.cliente) && !usati.has(r.id)) continue;
    if (!sites.has(r.id)) sites.set(r.id, sede(r.id, r.name, r.city, r.address));
    for (const id of new Set([...gruppo, r.id])) if (tenuti.length || usati.has(r.id) ? !usati.has(id) : id !== r.id) { sites.delete(id); issues.push({ code: 'SEDE_UNIFICATA', msg: 'Grafie equivalenti unite: ' + r.name + ' — ' + r.city }); }
  }
}
export function cleanSites(states, depots = [], catalogo = null, usati = new Set()) {
  const issues = [], sites = new Map();
  for (const st of states) for (const c of st?.customers ?? []) {
    const nome = txt(c?.name, 200); if (!nome) { issues.push({ code: 'CLIENTE_SENZA_NOME', msg: 'Cliente senza nome scartato.' }); continue; }
    const citta = typeof c.city === 'string' ? c.city.trim() : '', ind = typeof c.address === 'string' ? c.address.trim() : '';
    if (!citta) issues.push({ code: 'CLIENTE_SENZA_CITTA', msg: 'Città mancante: ' + nome });
    const id = siteId(nome, citta, ind);
    if (sites.has(id)) { issues.push({ code: 'CLIENTE_DUPLICATO', msg: 'Sede duplicata fra archivi: ' + nome + (citta ? ' — ' + citta : '') }); continue; }
    sites.set(id, sede(id, nome, citta, ind));
  }
  if (catalogo) unisciCatalogo(sites, catalogo, usati, issues);
  // Solo il catalogo attiva una sede: da catalogo completo quelle dei soli archivi restano storico, altrimenti sono da verificare.
  const storiche = new Map(), righe = catalogo?.righe ?? [], completo = catalogo && !catalogo.scartate && righe.length > 0;
  for (const l of [...sites.values()]) if (!inCatalogo(l, righe)) { if (completo) { storiche.set(l.id, l); sites.delete(l.id); } else l.nonVerificata = true; }
  const cnt = new Map(); for (const l of sites.values()) cnt.set(normKey(l.nome), (cnt.get(normKey(l.nome)) ?? 0) + 1);
  for (const l of sites.values()) if (cnt.get(normKey(l.nome)) > 1) { l.nome += ' — ' + (l.indirizzo || 'sede ' + l.id.slice(2, 8)); issues.push({ code: 'SEDI_OMONIME', msg: 'Più sedi con stesso cliente e città: distinte per indirizzo (' + l.nome + ').' }); }
  const dep = depots.filter(n => txt(n)).map(n => ({ id: depotId(n), tipo: 'deposito', nome: 'Deposito ' + n, porto: null, fonte: 'lts' }));
  return { locations: [...sites.values(), ...dep], storiche, issues };
}
export function cleanHistory(rep) {
  if (!rep || !Array.isArray(rep.drivers)) return { history: null, issues: [{ code: 'STORICO_NON_DISPONIBILE', msg: 'Storico compensi non disponibile.' }] };
  const issues = [], drivers = [];
  for (const d of rep.drivers) {
    if (!UUID.test(d?.id || '') || !Number.isSafeInteger(d.days) || d.days < 0 || !Number.isSafeInteger(d.trips) || d.trips < 0 || cents(d.totalCents) === null) { issues.push({ code: 'STORICO_SCARTATO', msg: 'Riga storico non valida.' }); continue; }
    if (d.days === 0) continue;
    drivers.push({ ref: d.id, nome: String(d.name ?? '').slice(0, 120), giorni: d.days, viaggi: d.trips, totale: d.totalCents / 100, mediaGiorno: d.totalCents / 100 / d.days, tariffeMancanti: Number.isSafeInteger(d.missingTariffCount) ? d.missingTariffCount : null });
  }
  if (rep.partial) issues.push({ code: 'STORICO_PARZIALE', msg: 'Storico parziale (archivi incompleti o tariffe mancanti).', partial: true });
  if (rep.incompleteArchives > 0) issues.push({ code: 'ARCHIVI_INCOMPLETI', msg: rep.incompleteArchives + ' archivi autista non leggibili.', partial: true });
  const tot = drivers.reduce((s, d) => s + d.totale, 0), gg = drivers.reduce((s, d) => s + d.giorni, 0);
  return { history: { mese: typeof rep.month === 'string' ? rep.month : null, drivers, mediaGiornoAutista: gg ? tot / gg : null, parziale: !!rep.partial }, issues };
}

/** Raccoglie e valida tutto, senza modificare lo stato. `archiveErrors` = archivi non letti. */
export function collect({ tariffs, drivers, states, archiveErrors = 0, report = null, ports = null, catalogo: risposta, usati }) {
  const catalogo = pulisciCatalogo(risposta);
  const t = cleanTariffs(tariffs), d = cleanDrivers(drivers), s = cleanSites(catalogo ? [...states, { customers: catalogo.varianti }] : states, ports?.depositi ?? [], catalogo, usati), h = cleanHistory(report);
  const issues = [...t.issues, ...d.issues, ...s.issues, ...h.issues];
  if (archiveErrors > 0) issues.push({ code: 'ARCHIVI_NON_LETTI', msg: archiveErrors + ' archivi autista non letti: clienti/destinazioni incompleti.', partial: true });
  if (risposta !== undefined && !catalogo) issues.push({ code: 'CATALOGO_NON_DISPONIBILE', msg: 'Catalogo clienti aziendale non letto, non valido o oltre ' + LIMITE + ' schede: sedi dai soli archivi autista, da verificare e non proposte.', partial: true });
  if (catalogo?.scartate) issues.push({ code: 'CATALOGO_PARZIALE', msg: catalogo.scartate + ' schede del catalogo aziendale non valide: elenco incompleto.', partial: true });
  if (catalogo && !catalogo.righe.length && s.locations.some(l => l.nonVerificata)) issues.push({ code: 'CATALOGO_VUOTO', msg: 'Catalogo clienti aziendale vuoto ma archivi con clienti: elenco da verificare.', partial: true });
  if (catalogo?.linkNonValidi) issues.push({ code: 'LINK_MAPS_NON_VALIDO', msg: catalogo.linkNonValidi + ' link Google Maps scartati.' });
  const conflitti = new Set(t.issues.map(i => i.k).filter(Boolean));
  const tariffe = { parziale: t.issues.some(i => ['TARIFFE_FORMATO', 'TARIFFE_TRONCATE'].includes(i.code)), meta: new Map(t.fares.map(f => [f.k, { revision: Number.isSafeInteger(f.revision) ? f.revision : null, updatedAt: typeof f.updatedAt === 'string' ? f.updatedAt : null, conflitto: conflitti.has(f.k), firma: Number.isSafeInteger(f.revision) ? shash(f.id + ':' + f.revision) : null }])) };
  const idx = { fares: new Map(t.fares.map(f => [f.k, f.cents])), extras: t.extras };
  return { idx, driversNew: d.drivers, activeRefs: d.activeRefs, driversComplete: d.complete, locationsNew: s.locations, storiche: s.storiche, history: h.history, ports, catalogo, tariffe, issues, partial: issues.some(i => i.partial), blocked: issues.some(i => i.blocking), importedAt: new Date().toISOString() };
}

const same = (a, b) => normKey(a) === normKey(b);
const ids = t => [t.ritiro, t.destinazione, t.riconsegna || t.ritiro];
const finalName = (S, n) => (S.drivers.some(d => d.ref !== n.ref && same(d.nome, n.nome)) && !n.omonimo ? n.nome + ' (' + n.ref.slice(-6) + ')' : n.nome);
/** Piano di applicazione: nessun viaggio o associazione esistente viene rimosso. Gli omonimi non si associano mai per nome. */
export function plan(S, data) {
  const drv = { add: [], link: [], update: [], same: [], back: [], off: [] }, loc = { add: [], amb: [], same: [] };
  for (const n of data.driversNew) {
    const byRef = S.drivers.find(d => d.ref === n.ref), back = !byRef && (S.inattivi ?? []).find(d => d.ref === n.ref);
    const man = S.drivers.filter(d => !d.ref && same(d.nome, n.nome));
    if (byRef) (byRef.fonte !== 'lts' || byRef.nome === finalName(S, n) ? drv.same : drv.update).push({ n, d: byRef }); else if (back) drv.back.push({ n, d: back }); else if (!n.omonimo && man.length === 1) drv.link.push({ n, d: man[0] }); else drv.add.push({ n });
  }
  if (data.driversComplete) drv.off = S.drivers.filter(d => d.ref && !data.activeRefs.has(d.ref));
  for (const n of data.locationsNew) {
    const byId = S.locations.find(l => l.id === n.id), clash = !byId && S.locations.some(l => same(l.nome, n.nome));
    if (byId) loc.same.push({ n }); else { (clash ? loc.amb : loc.add).push({ n }); }
  }
  const restored = (S.sospesi ?? []).filter(t => ids(t).every(x => S.locations.some(l => l.id === x) || data.locationsNew.some(l => l.id === x))).length;
  return { drv, loc, restored, trips: S.trips.length, issues: data.issues, partial: data.partial, blocked: data.blocked, tariffs: data.idx.fares.size, extras: Object.values(data.idx.extras).filter(v => v !== null).length };
}
/** Rilettura riuscita: aggiorna solo ciò che è stato letto; un catalogo mancato conserva l'ultimo valido della sessione. */
export const verifica = (S, data) => { if (S.live) Object.assign(S.live, { tariffe: data.tariffe, verificato: data.importedAt }, data.catalogo ? { catalogo: data.catalogo, catalogoAl: data.importedAt } : {}); };
const RIMOSSA = 'Sede rimossa dal catalogo';
/** Solo da lettura completa: le sedi sparite si tolgono se nulla le cita, altrimenti restano segnate; i viaggi sospesi su sedi sparite tornano visibili con lo stesso id. */
function propagaRimozioni(S, data, obs) {
  const nuove = new Map(data.locationsNew.map(l => [l.id, l])), citati = JSON.stringify([S.trips, S.sospesi, S.drivers, S.inattivi, S.priv.loc, S.priv.tt, S.priv.prof, S.pianoApprovato, obs]), via = new Set();
  for (const l of S.locations) {
    if (l.fonte !== 'lts' || l.tipo !== 'cliente') continue;
    if (nuove.has(l.id)) { if (l.rimossa) { delete l.rimossa; Object.assign(l, nuove.get(l.id)); } } else if (!citati.includes(l.id)) via.add(l.id); else if (!inCatalogo(l, data.catalogo.righe)) { l.rimossa = true; delete l.nonVerificata; }
  }
  S.locations = S.locations.filter(l => !via.has(l.id));
  for (const [k, r] of Object.entries(S.tt)) { if (via.has(k)) delete S.tt[k]; else for (const j of Object.keys(r)) if (via.has(j)) delete r[j]; }
  for (const id of new Set((S.sospesi ?? []).flatMap(ids))) if (/^K:/.test(id ?? '') && !S.locations.some(l => l.id === id)) S.locations.push({ ...(data.storiche.get(id) ?? { ...sede(id, RIMOSSA + ' · ' + id.slice(2, 8), '', ''), cliente: '' }), rimossa: true });
  S.priv.rimosse = S.locations.filter(l => l.rimossa).map(l => l.id); if (!S.priv.rimosse.length) delete S.priv.rimosse;
}
/** Dopo un nuovo accesso l'importo torna solo se la tariffa applicata è ancora quella: mai una più recente su un viaggio già valorizzato. */
function ripristinaImporti(S, data) {
  for (const t of S.trips) {
    if (!t.tfirma || t.valore != null) continue;
    const l = sediTariffa(t).map(id => S.locations.find(x => x.id === id)).find(x => x?.cliente), k = l && normKey(l.cliente) + '|' + normKey(l.citta);
    if (data.tariffe.meta.get(k)?.firma === t.tfirma) { t.valore = data.idx.fares.get(k) / 100; t.vlts = true; }
  }
}
export function apply(S, data, obs = []) {
  if (data.blocked) throw new Error('Importazione bloccata: conflitti non risolvibili.');
  const p = plan(S, data), before = S.trips.length; S.inattivi ??= []; S.priv ??= { loc: {}, tt: {}, prof: {} };
  for (const { n, d } of p.drv.back) { S.inattivi = S.inattivi.filter(x => x !== d); S.drivers.push(d); p.drv.update.push({ n, d }); }
  for (const { n, d } of [...p.drv.update, ...p.drv.link]) { d.ref = n.ref; if (d.fonte === 'lts') d.nome = finalName(S, n); }
  for (const { n } of p.drv.add) S.drivers.push({ id: driverId(n.ref), ref: n.ref, nome: finalName(S, n), base: null, formati: [], compagnie: [], fonte: 'lts' });
  const off = new Set(p.drv.off.map(d => d.id));
  S.inattivi.push(...p.drv.off); S.drivers = S.drivers.filter(d => !off.has(d.id));
  for (const k of Object.keys(S.locks ?? {})) if (off.has(S.locks[k])) delete S.locks[k];
  for (const { n } of p.loc.amb) S.locations.push({ ...n, nome: n.nome + ' — ' + (n.indirizzo || 'sede ' + n.id.slice(2, 8)) + ' [LTS]' });
  for (const { n } of p.loc.add) S.locations.push(n);
  const verificate = new Set(data.locationsNew.filter(l => !l.nonVerificata).map(l => l.id));
  for (const l of S.locations) if (l.nonVerificata && verificate.has(l.id)) delete l.nonVerificata;
  if (data.catalogo && !data.partial) propagaRimozioni(S, data, obs);
  else for (const l of S.locations) if (S.priv.rimosse?.includes(l.id)) { l.rimossa = true; delete l.nonVerificata; }
  for (const l of S.locations) if (l.fonte === 'lts' && S.priv.loc[l.id]) Object.assign(l, S.priv.loc[l.id]);
  for (const [k, m] of Object.entries(S.priv.tt)) { const [a,b]=k.split('|'),v=valoriTrattaPrivata(m); if(v&&S.locations.some(l=>l.id===a)&&S.locations.some(l=>l.id===b)){(S.tt[a]||={})[b]=v.ab;(S.tt[b]||={})[a]=v.ba;} }
  for (const d of S.drivers) if (d.ref && S.priv.prof[d.id]) { const q = S.priv.prof[d.id]; d.formati = q.formati; d.compagnie = q.compagnie; if (!q.base || S.locations.some(l => l.id === q.base)) d.base = q.base; }
  S.live = { idx: data.idx, history: data.history, ports: data.ports, importedAt: data.importedAt, partial: data.partial, catalogo: S.live?.catalogo ?? null };
  verifica(S, data);
  const sp = S.sospesi ?? []; S.sospesi = [];
  for (const t of sp) {
    if (!ids(t).every(x => S.locations.some(l => l.id === x))) { S.sospesi.push(t); continue; }
    S.trips.push(t);
  }
  for (const t of S.trips) {
    if (t._ch === undefined) continue;
    const L = ids(t).map(x => S.locations.find(l => l.id === x)), c = L.map(l => l?.cliente).find(c => c && shash(normKey(c)) === t._ch);
    if (c) t.cliente = c;
    if (c || !L.some(l => l?.rimossa)) delete t._ch;
  }
  ripristinaImporti(S, data);
  if (S.trips.length < before) throw new Error('Invariante violata: viaggi persi.');
  return p;
}
/** Logout / sessione scaduta: rimuove ogni dato aziendale LTS dalla sessione. Il lavoro manuale resta (in sessione, senza nomi): viaggi su sedi LTS sospesi con cliente/compenso oscurati, annotazioni per id stabile. */
export function wipe(S) {
  const gone = new Set(S.locations.filter(l => l.fonte === 'lts').map(l => l.id)), clienti = new Set(S.locations.filter(l => l.fonte === 'lts' && l.cliente).map(l => normKey(l.cliente))), drivers = new Set(S.drivers.filter(d => d.fonte === 'lts').map(d => d.id)), touch = t => ids(t).some(x => gone.has(x));
  S.locations = S.locations.filter(l => !gone.has(l.id));
  const lg = new Set(S.drivers.filter(d => d.fonte === 'lts').map(d => d.id));
  S.drivers = S.drivers.filter(d => d.fonte !== 'lts'); S.inattivi = (S.inattivi ?? []).filter(d => d.fonte !== 'lts');
  for (const d of [...S.drivers, ...S.inattivi]) { delete d.ref; delete d.storico; if (d.mtd?.fonte === 'lts') delete d.mtd; }
  const red = t => { const r = { ...t }; if (r.vlts) { r.valore = null; delete r.vlts; } if (r.cliente) { r._ch = shash(normKey(r.cliente)); r.cliente = ''; } return r; };
  const keep = S.trips.filter(t => !touch(t)).map(t => { if (!t.vlts) return t; const r = { ...t, valore: null }; delete r.vlts; return r; });
  S.sospesi = [...(S.sospesi ?? []), ...S.trips.filter(touch).map(red)]; S.trips = keep;
  for (const k of Object.keys(S.tt)) { if (gone.has(k)) delete S.tt[k]; else for (const j of Object.keys(S.tt[k])) if (gone.has(j)) delete S.tt[k][j]; }
  for (const k of Object.keys(S.locks ?? {})) if (lg.has(S.locks[k]) || !S.trips.some(t => t.id === k)) delete S.locks[k];
  if (S.cfg?.navettaLts) { S.cfg.navettaValue = 0; delete S.cfg.navettaLts; }
  S.live = null; S.plan = null; S.approval = null; S.opt = null; S.assign = undefined; S.derived = {}; S.extraBlock = [];
  return { gone, clienti, drivers };
}
/** Un'anteprima si applica solo con sessione amministratore+MFA ancora valida, della stessa sessione che l'ha prodotta, e senza conflitti bloccanti. */
export const canApply = (client, prev) => !!prev && !!client?.authenticated && prev.epoch === client.epoch && !prev.data?.blocked;
/** Bozza di inserimento: toglie solo ciò che deriva da dati LTS (cliente, sedi, compenso); il resto del lavoro manuale resta. */
export function scrubForm(f, info) {
  const o = { ...f }; let lts = info.clienti.has(normKey(o.cliente));
  for (const k of ['ritiro', 'destinazione', 'riconsegna']) if (info.gone.has(o[k])) { delete o[k]; lts = true; }
  if (lts) { delete o.cliente; delete o.valore; o.prov = {}; }
  return o;
}
