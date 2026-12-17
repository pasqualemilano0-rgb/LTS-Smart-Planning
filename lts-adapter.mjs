/** Proiezioni minime di sola lettura dai payload LTS. Nessuna regola economica duplicata: gli importi arrivano dalle API LTS. */
export const normKey = v => String(v ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleUpperCase('it-IT');
const cents = c => (Number.isSafeInteger(c) && c >= 0 ? c : null);

export function tariffIndex(resp) {
  const fares = new Map(), extras = {};
  for (const t of resp?.tariffs ?? []) { const c = cents(t.cents); if (c !== null) fares.set(normKey(t.client) + '|' + normKey(t.city), c); }
  for (const x of resp?.extraRates ?? []) extras[x.serviceKey] = cents(x.cents);
  return { fares, extras };
}
export const fareOf = (idx, client, city) => idx.fares.get(normKey(client) + '|' + normKey(city)) ?? null;

/** Valore € di un viaggio: tariffa LTS (+ seconda presa + extra per viaggio). null se anche solo un importo manca: mai inventato. */
export function tripValue(idx, { client, city, secondClient, secondCity, services = [] }) {
  let c = fareOf(idx, client, city); if (c === null) return null;
  if (secondCity) { const s = fareOf(idx, secondClient, secondCity); if (s === null) return null; c += s; }
  for (const k of services) { if (k === 'sabatoTrasferta') continue; const e = idx.extras[k]; if (e == null) return null; c += e; }
  return c / 100;
}
/** SABATO TRASFERTA è, in LTS, l'unica indennità "una volta al giorno": candidato (da confermare) per il valore navetta. */
export const navettaCandidate = idx => (idx.extras.sabatoTrasferta == null ? null : idx.extras.sabatoTrasferta / 100);

export function customerSites(states) {
  const seen = new Map();
  for (const st of states) for (const c of st?.customers ?? []) {
    const k = JSON.stringify([normKey(c.name), normKey(c.city), normKey(c.address)]);
    if (!seen.has(k)) seen.set(k, { cliente: c.name, citta: c.city || '', indirizzo: c.address || '' });
  }
  return [...seen.values()].sort((a, b) => a.cliente.localeCompare(b.cliente, 'it') || a.citta.localeCompare(b.citta, 'it'));
}
export function driversFrom(list) {
  return (list?.drivers ?? []).filter(d => d.status === 'active').map((d, i) => ({ id: 'L' + String(i + 1).padStart(2, '0'), ref: d.id, nome: d.name, base: null, formati: [], compagnie: [] }));
}
/** Storico compensi: solo aggregati (€/giorno per autista, mese). Nessun contenitore, nota o telefono. */
export function history(overview) {
  const drivers = (overview?.drivers ?? []).filter(d => d.days > 0).map(d => ({ nome: d.name, giorni: d.days, viaggi: d.trips, totale: d.totalCents / 100, mediaGiorno: d.totalCents / 100 / d.days, tariffeMancanti: d.missingTariffCount }));
  const tot = drivers.reduce((s, d) => s + d.totale, 0), gg = drivers.reduce((s, d) => s + d.giorni, 0);
  return { mese: overview?.month ?? null, drivers, mediaGiornoAutista: gg ? tot / gg : null, parziale: !!overview?.partial };
}
const KEYS = { conateco: { carrier: 'carrier', open: 'opening', close: 'closing', depot: 'external_depot' }, sct: { close: 'closing' }, tfg: { close: 'custom_close_time' } };
export function portsInfo({ conateco, sct, tfg }) {
  const rows = (x, k) => (x?.rows ?? []).map(r => ({ nave: r.vessel, compagnia: r[KEYS[k].carrier] || '', apertura: r[KEYS[k].open] || '', chiusura: r[KEYS[k].close] || '', deposito: r[KEYS[k].depot] || '' }));
  const all = { conateco: rows(conateco, 'conateco'), sct: rows(sct, 'sct'), tfg: rows(tfg, 'tfg') };
  const compagnie = [...new Set(all.conateco.map(r => r.compagnia).filter(Boolean))].sort();
  const depositi = [...new Set(all.conateco.map(r => r.deposito).filter(Boolean))].sort();
  return { terminal: { conateco: 'Napoli (Conateco)', tfg: 'Napoli (TFG)', sct: 'Salerno (SCT)' }, compagnie, depositi, righe: all };
}
