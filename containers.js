const V = c => { const n = c.charCodeAt(0); if (n >= 48 && n <= 57) return n - 48; let v = n - 55; v += Math.floor((v - 1) / 10); return v; };
/** Cifra di controllo ISO 6346 (10→A … saltando i multipli di 11). */
export function iso6346Check(first10) { let s = 0; for (let i = 0; i < 10; i++) s += V(first10[i]) * 2 ** i; return (s % 11) % 10; }
export function validateIso6346(num) {
  const n = String(num ?? '').toUpperCase().replace(/[\s-]/g, '');
  if (!/^[A-Z]{3}[UJZ]\d{7}$/.test(n)) return { ok: false, motivo: 'formato non valido (3 lettere proprietario + U/J/Z + 6 cifre + cifra di controllo)', numero: n };
  const d = iso6346Check(n.slice(0, 10)); return +n[10] === d ? { ok: true, numero: n } : { ok: false, motivo: 'cifra di controllo errata (attesa ' + d + ')', numero: n };
}
export const STATI = ['in_terminal', 'disponibile_ritiro', 'in_transito', 'presso_cliente', 'sganciato_cliente', 'vuoto_da_riconsegnare', 'riconsegnato'];
export const STATO_LABEL = { in_terminal: 'in terminal', disponibile_ritiro: 'disponibile al ritiro', in_transito: 'in transito', presso_cliente: 'presso cliente (in carico/scarico)', sganciato_cliente: 'sganciato presso cliente', vuoto_da_riconsegnare: 'vuoto da riconsegnare', riconsegnato: 'riconsegnato' };
const NEXT = { in_terminal: ['disponibile_ritiro', 'in_transito'], disponibile_ritiro: ['in_transito', 'in_terminal'], in_transito: ['presso_cliente', 'sganciato_cliente', 'vuoto_da_riconsegnare', 'riconsegnato', 'in_terminal'], presso_cliente: ['sganciato_cliente', 'vuoto_da_riconsegnare', 'in_transito'], sganciato_cliente: ['in_transito', 'vuoto_da_riconsegnare'], vuoto_da_riconsegnare: ['in_transito', 'riconsegnato'], riconsegnato: [] };
export const canMove = (da, a) => !!NEXT[da]?.includes(a);
export const tsOf = (d, o) => { const t = Date.parse(String(d) + 'T' + (o || '00:00') + ':00Z'); return Number.isNaN(t) ? null : Math.floor(t / 60000); };
export function normContainer(c) {
  const v = validateIso6346(c.numero); const e = [];
  if (!v.ok) e.push('Numero container: ' + v.motivo);
  if (!String(c.compagnia || '').trim()) e.push('Compagnia mancante');
  if (!['20', '40', '40HC', '45'].includes(c.formato)) e.push('Formato non valido');
  if (!['import', 'export'].includes(c.direzione)) e.push('Import/export non indicato');
  if (!['pieno', 'vuoto'].includes(c.pienoVuoto)) e.push('Pieno/vuoto non indicato');
  if (!STATI.includes(c.stato)) e.push('Stato operativo non valido');
  if (!c.posizione) e.push('Posizione attuale mancante');
  if (c.stato === 'sganciato_cliente' && !c.sganciatoPresso) e.push('Sgancio: indicare il cliente');
  for (const k of ['disponibileDal', 'disponibilePerAggancio', 'scadenzaRiconsegna', 'scadenzaPortuale']) if (c[k] && tsOf(c[k].slice(0, 10), c[k].slice(11, 16)) == null) e.push('Data non valida: ' + k);
  if (c.penaleGiornaliera != null && c.penaleGiornaliera !== '' && !(+c.penaleGiornaliera >= 0)) e.push('Penale non valida');
  if (c.streetTurn?.autorizzato && !String(c.streetTurn.riferimento || '').trim()) e.push('Street Turn: indicare il riferimento dell’autorizzazione della compagnia');
  return { errori: e, rec: { ...c, numero: v.numero, penaleGiornaliera: c.penaleGiornaliera === '' || c.penaleGiornaliera == null ? null : +c.penaleGiornaliera, storico: c.storico || [] } };
}
export function addEvent(c, ev, nota = '', now = Date.now()) { return { ...c, storico: [...(c.storico || []), { ts: Math.floor(now / 60000), ev, nota }] }; }
export function setStato(c, stato, extra = {}, nota = '', now = Date.now()) {
  if (stato !== c.stato && !canMove(c.stato, stato)) throw new Error('Transizione non consentita: ' + STATO_LABEL[c.stato] + ' → ' + STATO_LABEL[stato]);
  return addEvent({ ...c, ...extra, stato }, STATO_LABEL[c.stato] + ' → ' + STATO_LABEL[stato] + (extra.posizione ? ' @' + extra.posizione : ''), nota, now);
}
/** Rischio scadenze: penale quantificata solo se inserita; mai stimata. now in minuti. */
export function risk(c, nowMin, plannedEnd = null) {
  const why = []; let level = 'ok', expo = 0, unknown = false;
  if (c.stato === 'riconsegnato') return { level, why, expo, unknown };
  const lim = [['scadenzaRiconsegna', 'riconsegna'], ['scadenzaPortuale', 'scadenza portuale']];
  for (const [k, lab] of lim) {
    if (!c[k]) continue; const t = tsOf(c[k].slice(0, 10), c[k].slice(11, 16)); if (t == null) continue;
    const h = (t - nowMin) / 60;
    if (h < 0) { level = 'bad'; why.push(lab + ' scaduta da ' + Math.round(-h) + ' h'); } else if (h < 48) { if (level !== 'bad') level = 'warn'; why.push(lab + ' tra ' + Math.round(h) + ' h'); }
    if (plannedEnd != null && plannedEnd > t) { level = 'bad'; const g = Math.ceil((plannedEnd - t) / 1440); why.push(lab + ': consegna pianificata oltre la scadenza (' + g + ' g)'); if (c.penaleGiornaliera != null) expo += g * c.penaleGiornaliera; else unknown = true; }
    else if (h < 0) { if (c.penaleGiornaliera != null) expo += Math.ceil(-h / 24) * c.penaleGiornaliera; else unknown = true; }
  }
  if (unknown) why.push('penale non quantificabile: valore giornaliero non inserito');
  return { level, why, expo, unknown };
}
/** Container sganciati da recuperare, in ordine di urgenza. `stima(cliente)` = giorni medi appresi (facoltativo). */
export function recoveries(list, nowMin, locName = x => x) {
  return list.filter(c => c.stato === 'sganciato_cliente' || c.stato === 'vuoto_da_riconsegnare').map(c => {
    const r = risk(c, nowMin), da = c.disponibilePerAggancio ? tsOf(c.disponibilePerAggancio.slice(0, 10), c.disponibilePerAggancio.slice(11, 16)) : null;
    const ready = da == null ? null : da <= nowMin;
    return { c, r, ready, presso: locName(c.sganciatoPresso || c.posizione), score: (r.level === 'bad' ? 2 : r.level === 'warn' ? 1 : 0) * 1e6 - (tsOf((c.scadenzaRiconsegna || '9999-12-31').slice(0, 10), (c.scadenzaRiconsegna || '').slice(11, 16)) ?? 1e9) / 1e3 + (ready ? 1 : 0) };
  }).sort((a, b) => b.score - a.score);
}
/** Viaggio di recupero: ritiro presso il cliente (aggancio) → riconsegna al terminal/deposito indicato. Nessun dato inventato: mancanti = null. */
export function recoveryTrip(c, n, { data, ora }) {
  return { id: 'R' + String(n).padStart(4, '0'), cliente: c.sganciatoPresso, compagnia: c.compagnia, formato: c.formato, data, ora, tipo: 'diretto', operazione: 'carico', priorita: 'alta', ritiro: c.sganciatoPresso || c.posizione, destinazione: c.riconsegnaA, riconsegna: c.riconsegnaA, valore: null, container: c.numero, recupero: true };
}
export function tripFromContainer(c, n, { data, ora, destinazione }) {
  const imp = c.direzione === 'import';
  return { id: 'V' + String(n).padStart(4, '0'), cliente: '', compagnia: c.compagnia, formato: c.formato, data, ora, tipo: 'sgancio', operazione: imp ? 'scarico' : 'carico', priorita: 'normale', ritiro: c.posizione, destinazione: destinazione || '', riconsegna: c.riconsegnaA || '', valore: null, container: c.numero };
}
