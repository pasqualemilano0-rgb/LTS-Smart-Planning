/** V4.7 — helper puri dell'inserimento guidato: date italiane, orario 24 ore, regole per tipologia, riepilogo. Nessuna logica del motore. */
import { validateIso6346 } from './containers.js';
import { roles } from './flow.js';
import { FORMATI } from './engine.js';
const pad = n => String(n).padStart(2, '0');
const nz = s => String(s ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleUpperCase('it-IT');
export const isoToIt = iso => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.slice(8) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '');
/** GG/MM/AAAA (anche G/M/AAAA, con - o .) → AAAA-MM-GG; null se non è una data reale. */
export function itToIso(s) {
  const m = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/.exec(String(s ?? '').trim()); if (!m) return null;
  const [d, mo, y] = [+m[1], +m[2], +m[3]], t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d && y >= 2000 && y <= 2100 ? `${y}-${pad(mo)}-${pad(d)}` : null;
}
/** HH:MM (24 ore; anche H:MM, HH.MM); nessun AM/PM. */
export function parseHm(s) { const m = /^(\d{1,2})[:.](\d{2})$/.exec(String(s ?? '').trim()); return m && +m[1] < 24 && +m[2] < 60 ? `${pad(+m[1])}:${m[2]}` : null; }
export const isStruct = l => l && l.tipo !== 'cliente';
export const structNames = locs => new Set(locs.filter(isStruct).map(l => nz(l.nome)));
export const MODES = [['diretto', 'Diretto', 'Ritiro, consegna al cliente e riconsegna'], ['dh', 'Diretto con sgancio e aggancio', 'Sgancio e aggancio presso il cliente'], ['sgancio', 'Sgancio', 'Il container resta dal cliente'], ['aggancio', 'Aggancio', 'Recupero di un container già sganciato']];
export const modeOf = f => (MODES.some(m => m[0] === f.mode) ? f.mode : f.tipo === 'sgancio' ? 'sgancio' : f.dh === 'on' ? 'dh' : 'diretto');
export const STEPS = { aggancio: [['modo', 'Tipo'], ['container', 'Container'], ['quando', 'Data e ora'], ['riepilogo', 'Riepilogo']], altri: [['modo', 'Tipo'], ['cliente', 'Cliente'], ['quando', 'Data e ora'], ['container', 'Container'], ['terminal', 'Terminal'], ['riepilogo', 'Riepilogo']] };
export const stepsOf = f => (modeOf(f) === 'aggancio' ? STEPS.aggancio : STEPS.altri);
/** Campi di bozza che contano come lavoro svolto (per Annulla). */
export const isDirty = f => ['cliente', 'compagnia', 'container', 'booking', 'sigillo', 'note', 'valore', 'ritiro', 'destinazione', 'riconsegna', 'dataIt', 'ora', 'formato', 'cs', 'fin_da', 'fin_a'].some(k => f?.[k] != null && String(f[k]).trim() !== '' && f.prov?.[k === 'dataIt' ? 'data' : k] !== 'suggerito');
/** Valuta la bozza: errori bloccanti, avvisi, righe di riepilogo con stato confermato/suggerito/mancante e sezione di appartenenza. */
export function check(f, { locations, containers = [], today = '', trips = [] }) {
  const mode = modeOf(f), op = f.operazione === 'carico' ? 'carico' : 'scarico', R = roles({ operazione: op, tipo: mode === 'sgancio' ? 'sgancio' : 'diretto', dh: mode === 'dh' }), L = id => locations.find(l => l.id === id);
  const prov = f.prov || {}, errors = [], warnings = [], rows = [], miss = new Set();
  const row = (k, sec, label, val, { req = true, shown = val } = {}) => { const has = val != null && String(val).trim() !== ''; const st = !has ? (req ? 'mancante' : 'non indicato') : prov[k] === 'suggerito' ? 'suggerito' : 'confermato'; if (!has && req) miss.add(sec); rows.push({ k, sec, label, val: has ? shown : '—', st }); return has; };
  const iso = itToIso(f.dataIt ?? isoToIt(f.data)) ?? (f.data && /^\d{4}-\d{2}-\d{2}$/.test(f.data) ? f.data : null), hm = parseHm(f.ora);
  if (mode === 'aggancio') {
    const c = containers.find(x => x.numero === f.cs);
    row('cs', 'container', 'Container da agganciare', f.cs, { shown: c ? c.numero + ' · ' + c.compagnia + ' · ' + c.formato : f.cs });
    if (f.cs && !c) errors.push('Container non trovato tra quelli sganciati.');
    const dest = c?.riconsegnaA || f.riconsegna, Rr = roles({ operazione: 'scarico', tipo: 'diretto' }).riconsegna; row('riconsegna', 'container', 'Riconsegna a', dest, { shown: L(dest)?.nome });
    if (c && !c.riconsegnaA && !f.riconsegna) errors.push('Indica il terminal o deposito di riconsegna: non è presente nel container.');
    if (dest && L(dest) && !Rr.k.includes(L(dest).tipo)) errors.push(L(dest).nome + ' non è ammesso come riconsegna.');
  } else {
    row('operazione', 'modo', 'Import / Export', f.operazione, { shown: f.operazione === 'carico' ? 'EXPORT — carico' : 'IMPORT — scarico' });
    const cl = String(f.cliente || '').trim();
    row('cliente', 'cliente', 'Cliente', cl);
    if (cl && structNames(locations).has(nz(cl))) errors.push('«' + cl + '» è un porto, terminal o deposito: non può essere un cliente.');
    const d = L(f.destinazione); row('destinazione', 'cliente', 'Stabilimento cliente', f.destinazione, { shown: d?.nome });
    if (f.destinazione && !d) errors.push('Stabilimento non valido.'); else if (d && d.tipo !== 'cliente') errors.push(d.nome + ' non è uno stabilimento cliente.');
    else if (d?.cliente && cl && nz(d.cliente) !== nz(cl)) warnings.push('Lo stabilimento appartiene a «' + d.cliente + '», non a «' + cl + '».');
    row('compagnia', 'container', 'Compagnia marittima', f.compagnia); row('formato', 'container', 'Formato container', f.formato);
    if (f.formato && !FORMATI.includes(f.formato)) errors.push('Formato non valido.');
    const ct = String(f.container || '').trim();
    row('container', 'container', 'Numero container', ct, { req: false });
    if (ct) { const v = validateIso6346(ct); if (!v.ok) errors.push('Container ' + v.numero + ': ' + v.motivo + '.'); const k = containers.find(x => x.numero === v.numero); if (k && f.formato && k.formato !== f.formato) errors.push('Il container ' + k.numero + ' è di formato ' + k.formato + ', non ' + f.formato + '.'); if (k && f.compagnia && nz(k.compagnia) !== nz(f.compagnia)) warnings.push('Il container risulta della compagnia ' + k.compagnia + '.'); }
    row('booking', 'container', 'Booking', f.booking, { req: false }); if (op === 'carico' && !String(f.booking || '').trim()) warnings.push('Booking mancante: nave e accettazione non verificabili.');
    row('sigillo', 'container', 'Sigillo', f.sigillo, { req: false });
    if (f.sigillo && !/^[A-Za-z0-9-]{4,20}$/.test(String(f.sigillo).trim())) errors.push('Sigillo non valido (4-20 caratteri alfanumerici).');
    const r1 = L(f.ritiro), r2 = L(f.riconsegna);
    row('ritiro', 'terminal', R.ritiro.lab[0].toUpperCase() + R.ritiro.lab.slice(1), f.ritiro, { shown: r1?.nome });
    if (f.ritiro && (!r1 || !R.ritiro.k.includes(r1.tipo))) errors.push((r1?.nome || 'Ritiro') + ': struttura non ammessa per «' + R.ritiro.lab + '».');
    if (R.riconsegna) { row('riconsegna', 'terminal', op === 'carico' ? 'Consegna pieno al terminal' : 'Riconsegna vuoto', f.riconsegna, { req: mode !== 'sgancio', shown: r2?.nome }); if (f.riconsegna && (!r2 || !R.riconsegna.k.includes(r2.tipo))) errors.push((r2?.nome || 'Riconsegna') + ': struttura non ammessa per «' + R.riconsegna.lab + '».'); }
  }
  const dOk = row('data', 'quando', 'Data', iso, { shown: isoToIt(iso) }); const hOk = row('ora', 'quando', 'Orario (24 ore)', hm);
  if (f.dataIt && !itToIso(f.dataIt)) errors.push('Data non valida: usa GG/MM/AAAA.'); if (f.ora && !hm) errors.push('Orario non valido: usa HH:MM (24 ore).');
  if (dOk && today && iso < today) warnings.push('La data è nel passato.');
  return { mode, errors, warnings, rows, missing: [...miss], iso, hm, complete: !errors.length && !rows.some(r => r.st === 'mancante') };
}
/** Nuova sede cliente inserita a mano: id stabile, nessun duplicato. */
export function newSite({ cliente, citta = '', indirizzo = '' }, locations) {
  const sp = x => String(x || '').trim().replace(/\s+/g, ' '), c = sp(cliente), city = sp(citta), a = sp(indirizzo);
  if (!c) return { error: 'Indica il nome del cliente.' };
  if (structNames(locations).has(nz(c))) return { error: '«' + c + '» è un porto, terminal o deposito: non può essere un cliente.' };
  const nome = c + (city ? ' — ' + city : '') + (a ? ' — ' + a : ''), id = 'M:' + [...nz([c, city, a].join('|'))].reduce((h, ch) => (Math.imul(h, 31) + ch.codePointAt(0)) >>> 0, 7).toString(36);
  if (locations.some(l => l.id === id || nz(l.nome) === nz(nome))) return { error: 'Stabilimento già presente.' };
  return { site: { id, tipo: 'cliente', nome, cliente: c, citta: city, indirizzo: a, porto: null, fonte: 'manuale' } };
}
