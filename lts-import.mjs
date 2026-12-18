/** Integrazione LTS V4.6: validazione risposte, id stabili, anteprima, applicazione senza perdite, pulizia al logout. Solo dati ricevuti: nessun valore stimato. */
import { normKey } from './lts-adapter.mjs';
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
  const issues = [], fares = [], seen = new Map();
  const list = Array.isArray(resp?.tariffs) ? resp.tariffs : (issues.push({ code: 'TARIFFE_FORMATO', msg: 'Risposta tariffe non valida.' }), []);
  if (list.length >= LIMITS.tariffs) issues.push({ code: 'TARIFFE_TRONCATE', msg: 'Raggiunto il limite di ' + LIMITS.tariffs + ' tariffe: elenco possibilmente incompleto.', partial: true });
  for (const t of list) {
    const client = txt(t?.client), city = txt(t?.city), c = cents(t?.cents);
    if (!UUID.test(t?.id || '') || !client || !city) { issues.push({ code: 'TARIFFA_SCARTATA', msg: 'Tariffa senza id, cliente o città validi.' }); continue; }
    if (c === null) { issues.push({ code: 'TARIFFA_MANCANTE', msg: 'Importo mancante: ' + client + ' — ' + city }); continue; }
    const k = normKey(client) + '|' + normKey(city);
    if (seen.has(k)) { issues.push({ code: 'TARIFFA_DUPLICATA', msg: 'Duplicata: ' + client + ' — ' + city + (seen.get(k) !== c ? ' (importi diversi: esclusa)' : '') }); if (seen.get(k) !== c) fares.splice(fares.findIndex(f => f.k === k), 1); seen.set(k, -1); continue; }
    seen.set(k, c); fares.push({ id: t.id, k, client, city, cents: c });
  }
  const extras = {}, rawX = Array.isArray(resp?.extraRates) ? resp.extraRates : [];
  for (const x of rawX) if (EXTRA_KEYS.includes(x?.serviceKey)) { const c = cents(x.cents); if (c !== null && !(x.serviceKey in extras)) extras[x.serviceKey] = c; else if (x.serviceKey in extras) issues.push({ code: 'EXTRA_DUPLICATO', msg: 'Extra duplicato: ' + x.serviceKey }); }
  for (const k of EXTRA_KEYS) if (!(k in extras)) { issues.push({ code: 'EXTRA_MANCANTE', msg: 'Extra senza importo: ' + k }); extras[k] = null; }
  return { fares, extras, issues };
}
export function cleanDrivers(resp) {
  const issues = [], out = [], ids = new Set(), names = new Map();
  const list = Array.isArray(resp?.drivers) ? resp.drivers : (issues.push({ code: 'AUTISTI_FORMATO', msg: 'Elenco autisti non valido.' }), []);
  if (list.length > LIMITS.drivers) issues.push({ code: 'AUTISTI_TRONCATI', msg: 'Oltre ' + LIMITS.drivers + ' autisti: elenco incompleto.', partial: true });
  for (const d of list.slice(0, LIMITS.drivers)) {
    if (d?.status !== 'active') continue;
    const nome = txt(d.name, 120);
    if (!UUID.test(d.id || '')) { issues.push({ code: 'AUTISTA_SCARTATO', msg: 'Autista senza identificativo valido.' }); continue; }
    if (ids.has(d.id)) { issues.push({ code: 'AUTISTA_DUPLICATO', msg: 'Identificativo duplicato: ' + (nome || '?') }); continue; }
    ids.add(d.id);
    if (!nome || nome === 'Autista senza nome') { issues.push({ code: 'AUTISTA_SENZA_NOME', msg: 'Autista attivo senza nome: non importato.' }); continue; }
    const k = normKey(nome); if (names.has(k)) issues.push({ code: 'NOME_AUTISTA_DUPLICATO', msg: 'Nome duplicato: ' + nome + ' (la memoria logistica è associata per nome).' }); names.set(k, d.id);
    out.push({ ref: d.id, nome });
  }
  return { drivers: out, issues };
}
export function cleanSites(states, depots = []) {
  const issues = [], sites = new Map();
  for (const st of states) for (const c of st?.customers ?? []) {
    const nome = txt(c?.name, 200); if (!nome) { issues.push({ code: 'CLIENTE_SENZA_NOME', msg: 'Cliente senza nome scartato.' }); continue; }
    const citta = typeof c.city === 'string' ? c.city.trim() : '', ind = typeof c.address === 'string' ? c.address.trim() : '';
    if (!citta) issues.push({ code: 'CLIENTE_SENZA_CITTA', msg: 'Città mancante: ' + nome });
    const id = siteId(nome, citta, ind);
    if (sites.has(id)) { issues.push({ code: 'CLIENTE_DUPLICATO', msg: 'Sede duplicata fra archivi: ' + nome + (citta ? ' — ' + citta : '') }); continue; }
    sites.set(id, { id, tipo: 'cliente', nome: nome + (citta ? ' — ' + citta : ''), cliente: nome, citta, porto: null, fonte: 'lts' });
  }
  const dep = depots.filter(n => txt(n)).map(n => ({ id: depotId(n), tipo: 'deposito', nome: 'Deposito ' + n, porto: null, fonte: 'lts' }));
  return { locations: [...sites.values(), ...dep], issues };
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
export function collect({ tariffs, drivers, states, archiveErrors = 0, report = null, ports = null }) {
  const t = cleanTariffs(tariffs), d = cleanDrivers(drivers), s = cleanSites(states, ports?.depositi ?? []), h = cleanHistory(report);
  const issues = [...t.issues, ...d.issues, ...s.issues, ...h.issues];
  if (archiveErrors > 0) issues.push({ code: 'ARCHIVI_NON_LETTI', msg: archiveErrors + ' archivi autista non letti: clienti/destinazioni incompleti.', partial: true });
  const idx = { fares: new Map(t.fares.map(f => [f.k, f.cents])), extras: t.extras };
  return { idx, driversNew: d.drivers, locationsNew: s.locations, history: h.history, ports, issues, partial: issues.some(i => i.partial), importedAt: new Date().toISOString() };
}

const same = (a, b) => normKey(a) === normKey(b);
/** Piano di applicazione: nessun viaggio o associazione esistente viene rimosso. */
export function plan(S, data) {
  const drv = { add: [], link: [], update: [], same: [] }, loc = { add: [], link: [], same: [] };
  for (const n of data.driversNew) {
    const byRef = S.drivers.find(d => d.ref === n.ref), byName = !byRef && S.drivers.find(d => !d.ref && same(d.nome, n.nome));
    if (byRef) (byRef.nome === n.nome ? drv.same : drv.update).push({ n, d: byRef }); else if (byName) drv.link.push({ n, d: byName }); else drv.add.push({ n });
  }
  for (const n of data.locationsNew) {
    const byId = S.locations.find(l => l.id === n.id), byName = !byId && S.locations.find(l => same(l.nome, n.nome));
    if (byId) loc.same.push({ n }); else if (byName) loc.link.push({ n, l: byName }); else loc.add.push({ n });
  }
  const restored = (S.sospesi ?? []).filter(t => [t.ritiro, t.destinazione, t.riconsegna || t.ritiro].every(x => S.locations.some(l => l.id === x) || data.locationsNew.some(l => l.id === x))).length;
  return { drv, loc, restored, trips: S.trips.length, issues: data.issues, partial: data.partial, tariffs: data.idx.fares.size, extras: Object.values(data.idx.extras).filter(v => v !== null).length };
}
export function apply(S, data) {
  const p = plan(S, data), before = S.trips.length;
  for (const { n, d } of [...p.drv.update, ...p.drv.link]) { d.ref = n.ref; d.nome = n.nome; }
  for (const { n } of p.drv.add) S.drivers.push({ id: driverId(n.ref), ref: n.ref, nome: n.nome, base: null, formati: [], compagnie: [], fonte: 'lts' });
  for (const { n } of p.loc.add) S.locations.push(n);
  S.live = { idx: data.idx, history: data.history, ports: data.ports, importedAt: data.importedAt, partial: data.partial };
  const sp = S.sospesi ?? []; S.sospesi = [];
  for (const t of sp) (([t.ritiro, t.destinazione, t.riconsegna || t.ritiro].every(x => S.locations.some(l => l.id === x))) ? S.trips : S.sospesi).push(t);
  if (S.trips.length < before) throw new Error('Invariante violata: viaggi persi.');
  return p;
}
/** Logout / sessione scaduta: rimuove i dati aziendali LTS dalla sessione. Viaggi con sedi rimosse sono sospesi (non cancellati) e tornano con le stesse sedi. */
export function wipe(S) {
  const gone = new Set(S.locations.filter(l => l.fonte === 'lts').map(l => l.id));
  S.locations = S.locations.filter(l => !gone.has(l.id));
  S.drivers = S.drivers.filter(d => d.fonte !== 'lts'); S.drivers.forEach(d => { delete d.ref; });
  const hit = t => [t.ritiro, t.destinazione, t.riconsegna || t.ritiro].some(x => gone.has(x));
  S.sospesi = [...(S.sospesi ?? []), ...S.trips.filter(hit)]; S.trips = S.trips.filter(t => !hit(t));
  for (const k of Object.keys(S.tt)) { if (gone.has(k)) delete S.tt[k]; else for (const j of Object.keys(S.tt[k])) if (gone.has(j)) delete S.tt[k][j]; }
  S.live = null; S.plan = null; S.approval = null; S.opt = null; S.assign = {}; S.locks = {};
  return S;
}
