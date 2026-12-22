/** V4.7 — helper puri dell'inserimento guidato: date italiane, orario 24 ore, regole per tipologia, riepilogo. Nessuna logica del motore. */
import { validateIso6346, inMagazzino } from './containers.js';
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
/** Cliente e stabilimento coerenti: lo stabilimento di un altro cliente è un'incongruenza bloccante. */
export const siteMismatch = (cliente, loc) => !!(loc && loc.tipo === 'cliente' && loc.cliente && String(cliente || '').trim() && nz(loc.cliente) !== nz(cliente));
export const RECSTATI = ['sganciato_cliente', 'vuoto_da_riconsegnare'];
/** Aggancio: direzione e ruoli dal container (come il motore: ritiro dal cliente, riconsegna per direzione). */
export const recoveryRoles = c => roles({ operazione: c?.direzione === 'import' ? 'scarico' : 'carico', recupero: true });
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
  if (mode === 'aggancio' && !f.cs && f.aggsito) {
    const sl = L(f.aggsito); row('ritiro', 'container', 'Aggancio presso (semirimorchio da identificare all\'arrivo)', f.aggsito, { shown: sl?.nome }); if (!sl || sl.tipo !== 'cliente') errors.push('L\'aggancio si programma presso uno stabilimento cliente.');
  } else if (mode === 'aggancio') {
    const c = containers.find(x => x.numero === f.cs), Rr = recoveryRoles(c);
    row('cs', 'container', 'Container da agganciare', f.cs, { shown: c ? c.numero + ' · ' + c.compagnia + ' · ' + c.formato + ' · ' + (c.direzione === 'import' ? 'IMPORT' : 'EXPORT') : f.cs });
    if (f.cs && !c) errors.push('Container non trovato tra quelli sganciati.');
    if (c && !RECSTATI.includes(c.stato)) errors.push('Il container non risulta sganciato presso un cliente.');
    if (c) { const rit = c.sganciatoPresso || c.posizione, rl = L(rit); row('ritiro', 'container', 'Ritiro presso (container sganciato)', rit, { shown: rl?.nome }); if (!rl || !Rr.ritiro.k.includes(rl.tipo)) errors.push('Il container non risulta sganciato presso uno stabilimento cliente.'); }
    const dest = c?.riconsegnaA || f.riconsegna; row('riconsegna', 'container', c?.direzione === 'import' ? 'Riconsegna vuoto a' : 'Consegna pieno al terminal', dest, { shown: L(dest)?.nome });
    if (c && !c.riconsegnaA && !f.riconsegna) errors.push('Indica ' + Rr.riconsegna.lab + ': non è presente nel container.');
    if (dest && (!L(dest) || !Rr.riconsegna.k.includes(L(dest).tipo))) errors.push((L(dest)?.nome || 'Destinazione') + ' non è ammesso come ' + Rr.riconsegna.lab + '.');
  } else {
    row('operazione', 'modo', 'Import / Export', f.operazione, { shown: f.operazione === 'carico' ? 'EXPORT — carico' : 'IMPORT — scarico' });
    const cl = String(f.cliente || '').trim();
    row('cliente', 'cliente', 'Cliente', cl);
    if (cl && structNames(locations).has(nz(cl))) errors.push('«' + cl + '» è un porto, terminal o deposito: non può essere un cliente.');
    const d = L(f.destinazione); row('destinazione', 'cliente', 'Stabilimento cliente', f.destinazione, { shown: d?.nome });
    if (f.destinazione && !d) errors.push('Stabilimento non valido.'); else if (d && d.tipo !== 'cliente') errors.push(d.nome + ' non è uno stabilimento cliente.');
    else if (siteMismatch(cl, d)) errors.push('Incongruenza: lo stabilimento appartiene a «' + d.cliente + '», non a «' + cl + '».');
    row('compagnia', 'container', 'Compagnia marittima', f.compagnia); row('formato', 'container', 'Formato container', f.formato);
    if (f.formato && !FORMATI.includes(f.formato)) errors.push('Formato non valido.');
    const ct = String(f.container || '').trim();
    row('container', 'container', 'Numero container', ct, { req: false });
    if (ct) { const v = validateIso6346(ct); if (!v.ok) errors.push('Container ' + v.numero + ': ' + v.motivo + '.'); const k = containers.find(x => x.numero === v.numero); if (inMagazzino(k) && op === 'carico') errors.push('Il container ' + k.numero + ' è in magazzino: salva l’ordine senza numero e riservalo da Inventario → Magazzino.'); if (k?.formato && f.formato && k.formato !== f.formato) errors.push('Il container ' + k.numero + ' è di formato ' + k.formato + ', non ' + f.formato + '.'); if (k?.compagnia && f.compagnia && nz(k.compagnia) !== nz(f.compagnia)) warnings.push('Il container risulta della compagnia ' + k.compagnia + '.'); }
    row('booking', 'container', 'Booking', f.booking, { req: false }); if (op === 'carico' && !String(f.booking || '').trim()) warnings.push('Booking mancante: nave e accettazione non verificabili.');
    row('sigillo', 'container', 'Sigillo', f.sigillo, { req: false });
    if (f.sigillo && !/^[A-Za-z0-9-]{4,20}$/.test(String(f.sigillo).trim())) errors.push('Sigillo non valido (4-20 caratteri alfanumerici).');
    const r1 = L(f.ritiro), r2 = L(f.riconsegna);
    row('ritiro', 'terminal', R.ritiro.lab[0].toUpperCase() + R.ritiro.lab.slice(1), f.ritiro, { shown: r1?.nome });
    if (f.ritiro && (!r1 || !R.ritiro.k.includes(r1.tipo))) errors.push((r1?.nome || 'Ritiro') + ': struttura non ammessa per «' + R.ritiro.lab + '».');
    if (R.riconsegna) { row('riconsegna', 'terminal', op === 'carico' ? 'Consegna pieno al terminal' : 'Riconsegna vuoto', f.riconsegna, { req: mode !== 'sgancio', shown: r2?.nome }); if (f.riconsegna && (!r2 || !R.riconsegna.k.includes(r2.tipo))) errors.push((r2?.nome || 'Riconsegna') + ': struttura non ammessa per «' + R.riconsegna.lab + '».'); }
  }
  const val = String(f.valore ?? '').trim(); if (val && !(Number.isFinite(+val) && +val >= 0)) errors.push('Compenso non valido: indica un importo uguale o maggiore di zero.');
  const open = trips.filter(t => t.esec !== 'completato'), numC = mode === 'aggancio' ? f.cs : String(f.container || '').trim() && validateIso6346(f.container).numero, dup = numC ? open.find(t => t.container === numC && (mode !== 'aggancio' || t.recupero)) : null;
  if (dup) (mode === 'aggancio' ? errors : warnings).push('Il container ' + numC + ' è già nel viaggio ' + dup.id + (mode === 'aggancio' ? ': non si crea un secondo aggancio.' : '.'));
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

/** Cambio di operazione/modalità: azzera i campi non più coerenti e li elenca. */
export function reconcile(f, locations) {
  const o = { ...f, prov: { ...(f.prov || {}) } }, out = [], mode = modeOf(o), L = id => locations.find(l => l.id === id), drop = (k, lab) => { if (o[k] != null && String(o[k]).trim() !== '') { out.push(lab); } delete o[k]; delete o.prov[k]; };
  if (mode === 'aggancio') drop('riconsegna', 'Riconsegna');
  else {
    drop('cs', 'Container sganciato');
    const R = roles({ operazione: o.operazione === 'carico' ? 'carico' : 'scarico', tipo: mode === 'sgancio' ? 'sgancio' : 'diretto', dh: mode === 'dh' });
    for (const [k, lab] of [['ritiro', 'Ritiro'], ['riconsegna', 'Riconsegna']]) if (o[k] && (!R[k] || !L(o[k]) || !R[k].k.includes(L(o[k]).tipo))) drop(k, lab);
    if (o.operazione !== 'carico') drop('booking', 'Booking');
  }
  return { form: o, cleared: out };
}
export const NV = 'Non valutabile';
/** Verifiche con stato ok / bad / nv (non valutabile per mancanza di dati): mai un esito positivo senza dati. */
export function verifiche(f, { tariff, travel, legs, compat = {}, nave } = {}) {
  const v = [], has = x => x != null && x !== '';
  v.push(has(tariff) ? { k: 'tariffa', label: 'Tariffa', st: 'ok', txt: '€ ' + Number(tariff).toFixed(2).replace('.', ',') } : { k: 'tariffa', label: 'Tariffa', st: 'nv', txt: NV + ': nessuna tariffa disponibile' });
  const L = legs ?? [{ label: '', min: travel }], miss = L.filter(x => !has(x.min));
  v.push(L.length && !miss.length ? { k: 'percorrenza', label: 'Percorrenza', st: 'ok', txt: L.map(x => (x.label ? x.label + ': ' : '') + x.min + ' min').join(' · ') } : { k: 'percorrenza', label: 'Percorrenza', st: 'nv', txt: NV + ': tempo non registrato per ' + (miss.map(x => x.label).filter(Boolean).join(', ') || 'il percorso') });
  for (const [slot, lab] of [['ritiro', 'Ritiro'], ['riconsegna', 'Riconsegna']]) if (f[slot]) { const s = compat[slot]; v.push(s === 'compatibile' ? { k: 'compat-' + slot, label: 'Compagnia · ' + lab, st: 'ok', txt: 'compatibile' } : s === 'incompatibile' ? { k: 'compat-' + slot, label: 'Compagnia · ' + lab, st: 'bad', txt: 'incompatibile con la compagnia' } : { k: 'compat-' + slot, label: 'Compagnia · ' + lab, st: 'nv', txt: NV + ': compatibilità non verificata' }); }
  if (f.operazione === 'carico' && String(f.booking || '').trim()) { const n = typeof nave === 'string' ? { nave, apertura: true, cutoff: true } : nave, miss = !n?.nave ? 'nave non associata al booking' : !n.apertura && !n.cutoff ? 'accettazione e cut-off mancanti' : !n.apertura ? 'apertura accettazione mancante' : !n.cutoff ? 'cut-off mancante' : ''; v.push(miss ? { k: 'nave', label: 'Nave e accettazione', st: 'nv', txt: NV + ': ' + miss } : { k: 'nave', label: 'Nave e accettazione', st: 'ok', txt: n.nave }); }
  return v;
}
