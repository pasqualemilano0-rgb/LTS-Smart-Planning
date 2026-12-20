/** V5.3 — Drop & Hook dinamico. Aggancio programmabile senza targa del semirimorchio né numero container (stato AGGANCIO DA CONFERMARE); l'identificazione effettiva avviene solo all'arrivo presso il cliente. La disponibilità stimata non è mai trattata come confermata. Nessuna tariffa o dato inventato: ciò che non è noto resta vuoto. */
import { travel } from './engine.js';
import { roles } from './flow.js';
import { valutaCoppia } from './multiday53.mjs';
import { sganciaAggancia, haSemirimorchio } from './autisti.js';

export const STATO_AGG = 'AGGANCIO DA CONFERMARE';
export const RECUPERABILI = ['sganciato_cliente', 'vuoto_da_riconsegnare'];
const nz = s => String(s ?? '').trim().toUpperCase().replace(/\s+/g, ' '), DAY = 864e5;
export const isAgg = t => !!t?.agg53;
export const inAttesa = t => isAgg(t) && t.agg53.stato === 'da_confermare';
export const statoAgg = t => !isAgg(t) ? null : t.agg53.stato === 'da_confermare' ? STATO_AGG : 'Aggancio confermato';

/** Aggancio presso uno stabilimento cliente: nessun container, nessuna targa, nessuna compagnia/formato/destinazione obbligatori. */
export const nuovoAggancio = (n, { sito, cliente, data, ora, note, priorita }) => ({ id: 'A' + String(n).padStart(4, '0'), cliente: cliente ?? '', data, ora, tipo: 'diretto', priorita: priorita || 'normale', ritiro: sito, destinazione: '', riconsegna: '', valore: null, recupero: true, agg53: { stato: 'da_confermare', sito }, ...(note ? { note } : {}) });

/** Container già agganciati e riconsegnati da un viaggio completato: il catalogo può ancora indicarli presso il cliente, ma non sono più disponibili (nessun doppio ritiro) salvo un nuovo sgancio registrato dopo il completamento. */
const consumati = (containers, trips) => { const m = new Map(); for (const t of trips) if (t.esec === 'completato' && t.container && (t.recupero || t.agg53)) m.set(t.container, Math.max(m.get(t.container) ?? 0, t.tsFine ?? Date.parse(t.data + 'T' + (t.ora || '00:00') + ':00Z') ?? 0)); return new Set(containers.filter(c => m.has(c.numero) && !((c.ultimoSgancioTs ?? 0) > m.get(c.numero))).map(c => c.numero)); };
const rivendicati = (trips, escludi) => new Set(trips.filter(t => t.id !== escludi && t.esec !== 'completato' && t.container).map(t => t.container));
/** Semirimorchi/container sganciati presso lo stabilimento. `pronto` solo se confermato esplicitamente (prontoConfermato); date passate o future = `stimato`; mai presunto. Gli già impegnati in altri viaggi sono esclusi (`occupati`). */
export function disponibili(containers, trips, sito, now = Date.now(), escludi = null) {
  const claimed = rivendicati(trips, escludi), usati = consumati(containers, trips), all = containers.filter(c => RECUPERABILI.includes(c.stato) && (c.sganciatoPresso || c.posizione) === sito && !usati.has(c.numero)), out = { pronti: [], stimati: [], sconosciuti: [], occupati: [] };
  for (const c of all) { if (claimed.has(c.numero)) { out.occupati.push(c); continue; } const d = c.disponibilePerAggancio ? Date.parse(String(c.disponibilePerAggancio).length === 16 ? c.disponibilePerAggancio + ':00Z' : c.disponibilePerAggancio) : null; (c.prontoConfermato === true ? out.pronti : d != null && !Number.isNaN(d) ? out.stimati : out.sconosciuti).push({ ...c, _stima: d }); }
  return out;
}
/** Richieste di aggancio aperte presso lo stesso stabilimento contro i semirimorchi realmente pronti: nessuna assegnazione presunta. */
export function bilancio(containers, trips, sito, now = Date.now()) {
  const richieste = trips.filter(t => inAttesa(t) && t.agg53.sito === sito && t.esec !== 'completato'), d = disponibili(containers, trips, sito, now), tot = d.pronti.length + d.stimati.length + d.sconosciuti.length;
  return { sito, richiesti: richieste.length, pronti: d.pronti.length, stimati: d.stimati.length, sconosciuti: d.sconosciuti.length, totali: tot, scoperti: Math.max(0, richieste.length - d.pronti.length), oltreDisponibili: Math.max(0, richieste.length - tot), disponibili: d };
}
/** Alternative se non c'è un semirimorchio pronto: attendere la disponibilità stimata (non confermata), altro stabilimento con semirimorchi pronti, riprogrammare. */
export function alternative(containers, trips, sito, now = Date.now(), { nomeSito = x => x } = {}) {
  const b = bilancio(containers, trips, sito, now), out = [];
  if (b.scoperti === 0) return out;
  const prossimo = b.disponibili.stimati.map(c => c._stima).filter(Number.isFinite).sort((a, c) => a - c)[0];
  if (prossimo != null) out.push({ tipo: 'attendi', quando: new Date(prossimo).toISOString().slice(0, 16), conferma: false, msg: 'Disponibilità stimata (non confermata): ripetere il controllo prima della partenza.' });
  const altri = [...new Set(containers.filter(c => RECUPERABILI.includes(c.stato)).map(c => c.sganciatoPresso || c.posizione))].filter(x => x && x !== sito && disponibili(containers, trips, x, now).pronti.length > 0); for (const s of altri) out.push({ tipo: 'altro_stabilimento', sito: s, msg: 'Semirimorchio pronto presso ' + nomeSito(s) + '.' });
  out.push({ tipo: 'riprogramma', msg: 'Nessun semirimorchio pronto: spostare l\'aggancio o chiedere conferma al cliente.' });
  if (b.oltreDisponibili) out.push({ tipo: 'sovrapprenotazione', msg: b.oltreDisponibili + ' richieste in più dei semirimorchi presenti: ritiri duplicati da evitare.' });
  return out;
}
/** Arrivo presso il cliente: da qui, e solo da qui, si può identificare il semirimorchio. */
export function segnaArrivo(t, now = Date.now()) { if (!inAttesa(t)) return { error: 'Non è un aggancio da confermare.' }; t.agg53.arrivato = true; t.agg53.arrivoTs = now; return { ok: true }; }
/** Conferma dell'aggancio con il container effettivamente presente. Aggiorna container, compagnia, formato, direzione e destinazione; valore e percorrenza vanno ricalcolati dal chiamante (nessuna stima qui). */
export function confermaAggancio(trips, id, numero, { containers, now = Date.now(), riconsegna = null } = {}) {
  const t = trips.find(x => x.id === id); if (!t) return { error: 'Viaggio non trovato.' };
  if (!inAttesa(t)) return { error: 'Il viaggio non è un aggancio da confermare.' };
  if (!t.agg53.arrivato) return { error: 'L\'identificazione è possibile solo all\'arrivo presso il cliente: segna prima l\'arrivo.' };
  const c = containers.find(x => x.numero === numero); if (!c) return { error: 'Container non trovato tra quelli sganciati.' };
  if (!RECUPERABILI.includes(c.stato) || (c.sganciatoPresso || c.posizione) !== t.agg53.sito) return { error: 'Il container non risulta sganciato presso questo stabilimento.' };
  const dup = trips.find(x => x.id !== id && x.container === numero && x.esec !== 'completato'); if (dup) return { error: 'Il container ' + numero + ' è già nel viaggio ' + dup.id + ': doppia assegnazione evitata.' };
  if (consumati(containers, trips).has(numero)) return { error: 'Il container ' + numero + ' è già stato agganciato e riconsegnato: doppio ritiro evitato.' };
  const dest = c.riconsegnaA || riconsegna; if (!dest) return { error: 'Indica la riconsegna: non è presente nel container.' };
  const pool = disponibili(containers, trips, t.agg53.sito, now, id), tot = pool.pronti.length + pool.stimati.length + pool.sconosciuti.length;
  Object.assign(t, { container: numero, compagnia: c.compagnia, formato: c.formato, operazione: c.direzione === 'import' ? 'scarico' : 'carico', destinazione: dest, riconsegna: dest, valore: null }); delete t.vlts;
  t.agg53 = { ...t.agg53, stato: 'confermato', numero, confermatoTs: now, pronti: Math.max(1, pool.pronti.length), totali: Math.max(1, tot) };
  return { ok: true, trip: t, daAggiornare: ['valore', 'percorrenza'] };
}
/** All'arrivo nessun semirimorchio è pronto: la disponibilità dichiarata presso lo stabilimento viene invalidata (`invalida` = numeri da aggiornare nel catalogo: prontoConfermato false), l'aggancio torna da riprogrammare, esito appreso con pronti = 0. Le alternative sono calcolate dopo l'invalidazione e non sono mai vuote. */
export function nessunPronto(t, { containers = [], trips = [], now = Date.now() } = {}) {
  if (!inAttesa(t) || !t.agg53.arrivato) return { error: 'Segna prima l\'arrivo presso il cliente.' };
  const sito = t.agg53.sito, pool = disponibili(containers, trips, sito, now, t.id), invalida = pool.pronti.map(c => c.numero), agg = containers.map(c => invalida.includes(c.numero) ? { ...c, prontoConfermato: false, verificaTs: now } : c);
  t.agg53 = { ...t.agg53, stato: 'da_confermare', nessunPronto: true, pronti: 0, totali: pool.pronti.length + pool.stimati.length + pool.sconosciuti.length, arrivato: false, verificaTs: now };
  const alt = alternative(agg, trips, sito, now); if (!alt.length) alt.push({ tipo: 'riprogramma', msg: 'Nessun semirimorchio pronto: spostare l\'aggancio o chiedere conferma al cliente.' });
  return { ok: true, trip: t, invalida, containers: agg, alternative: alt };
}
/** Ciclo di vita del semirimorchio: sganciato → disponibilità da verificare → pronto → impegnato → agganciato → in viaggio → riconsegnato. */
export function statoSemirimorchio(c, trips = [], now = Date.now()) {
  const own = trips.filter(t => t.container === c.numero && (t.recupero || t.agg53)).sort((a, b) => String(a.data).localeCompare(String(b.data))), ult = own.at(-1);
  if (c.stato === 'riconsegnato' || (ult?.esec === 'completato' && !((c.ultimoSgancioTs ?? 0) > (ult.tsFine ?? 0)))) return 'riconsegnato';
  if (ult && ult.esec && ult.esec !== 'completato') return 'in_viaggio';
  if (ult && ult.agg53?.stato === 'confermato') return 'agganciato';
  if (ult) return 'impegnato';
  if (!RECUPERABILI.includes(c.stato)) return 'altro';
  return c.prontoConfermato === true ? 'pronto' : c.disponibilePerAggancio || c.verificaTs ? 'da_verificare' : 'sganciato';
}
/** Duplicati: più aggancio da confermare identici (stesso stabilimento, data e ora) o container già in un altro viaggio. */
export const duplicati = trips => { const seen = new Map(), out = []; for (const t of trips.filter(x => inAttesa(x) && x.esec !== 'completato')) { const k = [t.agg53.sito, t.data, t.ora].join('|'); if (seen.has(k)) out.push([seen.get(k), t.id]); else seen.set(k, t.id); } return out; };

/** Vista per il motore (interna, mai salvata): compagnia, formato e destinazione stimati solo dal pool presente o dall'appreso; nessun valore economico. */
export function vistaMotore(t, { containers = [], trips = [], appreso = null, driver = null, env = null, now = Date.now() } = {}) {
  if (!inAttesa(t)) return t;
  const pool = [...Object.values(disponibili(containers, trips, t.agg53.sito, now, t.id)).flat()], un = k => { const v = [...new Set(pool.map(c => c[k]).filter(Boolean))]; return v.length === 1 ? v[0] : null; };
  const formato = un('formato') ?? appreso?.formato ?? driver?.formati?.[0] ?? '40', compagnia = un('compagnia') ?? appreso?.compagnia ?? driver?.compagnie?.[0] ?? pool.find(c => c.compagnia)?.compagnia ?? 'DA CONFERMARE';
  const operazione = pool.length && pool.every(c => c.direzione === 'export') ? 'carico' : 'scarico', k = roles({ recupero: true, operazione }).destinazione.k;
  const vicino = env ? Object.values(env.loc).filter(l => k.includes(l.tipo)).map(l => [l.id, travel(env, t.agg53.sito, l.id)]).filter(x => x[1] != null).sort((a, b) => a[1] - b[1])[0]?.[0] : null, dest = un('riconsegnaA') ?? appreso?.riconsegna ?? vicino ?? t.agg53.sito;
  return { ...t, compagnia, formato, operazione, destinazione: t.destinazione || dest, riconsegna: t.riconsegna || dest, _stima: true };
}

/* ——— apprendimento per cliente ——— */
export const chiaveAgg = cliente => 'AGG:' + nz(cliente);
const med = v => { const s = [...v].sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
/** Registra (idempotente per id; riscrive lo stesso id) un esito: semirimorchi pronti/totali all'arrivo e permanenza in minuti. */
export function registraAgg(e, { cliente, id, pronti, totali, permanenzaMin = null, data, riconsegna = null, compagnia = null, formato = null }) {
  if (!cliente || !id || !Number.isFinite(pronti) || !Number.isFinite(totali)) return null;
  const cur = e && !e.eliminato ? e : { k: chiaveAgg(cliente), cliente: nz(cliente), es: [] };
  return { ...cur, es: [...cur.es.filter(x => x.id !== id), { id, pronti, totali, perm: Number.isFinite(permanenzaMin) ? Math.round(permanenzaMin) : null, d: data, rc: riconsegna, cp: compagnia, f: formato }].slice(-120) };
}
export const dimenticaAgg = (e, ids) => e && e.es?.some(x => ids.includes(x.id)) ? { ...e, es: e.es.filter(x => !ids.includes(x.id)) } : e;
/** Probabilità che almeno un semirimorchio sia pronto all'arrivo (Laplace); affidabile da 3 osservazioni; permanenza mediana; frequenza = agganci per settimana. */
export function statAgg(e, now = Date.now()) {
  const es = e?.es ?? [], n = es.length; if (!n) return { n: 0, stato: 'mancante' };
  const ok = es.filter(x => x.pronti >= 1).length, ds = es.map(x => Date.parse(x.d)).filter(Number.isFinite), span = ds.length > 1 ? Math.max(7, (Math.max(...ds) - Math.min(...ds)) / DAY) : 7;
  const cnt = a => { const m = new Map(); for (const x of a) m.set(x, (m.get(x) ?? 0) + 1); return [...m.entries()].sort((p, q) => q[1] - p[1])[0]?.[0] ?? null; };
  return { n, probPronto: +((ok + 1) / (n + 2)).toFixed(3), pronti: ok, permanenzaMediana: med(es.map(x => x.perm).filter(Number.isFinite)), frequenzaSettimana: +(n / (span / 7)).toFixed(2), riconsegna: cnt(es.map(x => x.rc).filter(Boolean)), compagnia: cnt(es.map(x => x.cp).filter(Boolean)), formato: cnt(es.map(x => x.f).filter(Boolean)), stato: n >= 3 ? 'confermato' : 'stimato', affidabilita: n >= 8 ? 'alta' : n >= 4 ? 'media' : n >= 3 ? 'bassa' : 'insufficiente' };
}

/* ——— valutazione economica e di guida ——— */
/** Combinazione di un viaggio precedente con l'aggancio (vista motore): ore di guida, pernotto, compenso (solo da LTS) e confronto Napoli/Salerno. */
export function valutaAggancio(prev, hook, ctx) {
  if (haSemirimorchio(ctx.driver) && (sganciaAggancia(prev) || sganciaAggancia(hook))) return { fattibile: false, motivi: ['autista con semirimorchio fisso: sgancio/aggancio escluso'] };
  const r = valutaCoppia(prev, vistaMotore(hook, ctx), ctx), p = id => ctx.env?.loc?.[id]?.porto ?? null, a = p(prev.ritiro) ?? p(prev.destinazione), b = p(hook.ritiro) ?? p(hook.destinazione);
  return { ...r, naSa: !!(a && b && a !== b), stimaNonConfermata: inAttesa(hook) };
}
/** Una sola trasferta per sgancio+aggancio dello stesso cliente, stesso autista e stesso giorno (regola LTS drop & hook); le altre restano singole. */
export function trasferte(trips, assign = {}) {
  const dh = trips.filter(t => sganciaAggancia(t) && t.esec !== 'annullato'), used = new Set(); let n = 0;
  for (const s of dh.filter(t => !t.recupero)) { const h = dh.find(x => x.recupero && !used.has(x.id) && nz(x.cliente) === nz(s.cliente) && x.data === s.data && (assign[x.id] ?? x.autista) === (assign[s.id] ?? s.autista)); if (h) used.add(h.id); n++; }
  for (const h of dh.filter(t => t.recupero && !used.has(t.id))) n++;
  return n;
}
