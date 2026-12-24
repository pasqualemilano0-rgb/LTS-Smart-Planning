/** LTS Smart Planning V6.1 — Worker API protetta su Cloudflare D1 (archivio autorevole). DISABILITATO finché D1_ATTIVO !== '1'. Nessun cron, nessuna risorsa creata da questo file. */
const TAB = { viaggi: 'uid', autisti: 'id', strutture: 'id', assegnazioni: 'viaggio_uid', osservazioni: 'id', config: 'id', lapidi: 'id' };
const ORDINE = ['autisti', 'strutture', 'viaggi', 'assegnazioni', 'osservazioni', 'config', 'lapidi'];
/** Piano Workers Free: 100.000 richieste, 5 M righe lette, 100.000 righe scritte al giorno; 500 MB per database (5 GB è il totale dell'account); 50 query per invocazione (una `DB.batch()` conta come una). */
export const LIMITI = { richieste: 100000, righe_lette: 5000000, righe_scritte: 100000, archivio_byte: 500e6, query_invocazione: 50 };
const PAGINA = 2000, SOGLIA_ATTENZIONE = 0.8, SOGLIA_BLOCCO = 0.9, MAX_CORPO = 1 << 20, MAX_CAMBI = 200, MAX_BODY = 256 * 1024, PARTE = 90000, MAX_CATENA = 7, OPERAZIONI_GIORNI = 30;
const enc = new TextEncoder(), hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
export const sha = async t => hex(await crypto.subtle.digest('SHA-256', enc.encode(t)));
const risp = (stato, o, extra = {}) => new Response(JSON.stringify(o), { status: stato, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra } });
const oggi = () => new Date().toISOString().slice(0, 10), ora = () => new Date().toISOString();
const sano = m => String(m ?? '').replace(/[^\w .:,'()-]/g, '').slice(0, 120);

function valida(c) {
  if (!c || typeof c !== 'object' || !(c.t in TAB) || typeof c.k !== 'string' || !c.k.length || c.k.length > 200) return 'cambiamento non valido';
  if (!['put', 'del'].includes(c.op) || !Number.isInteger(c.base) || c.base < 0) return 'operazione o revisione non valida';
  if (c.t === 'osservazioni' || c.t === 'lapidi') { if (c.op !== 'put' || c.base !== 0) return c.t + ': solo inserimento'; }
  if (c.body === undefined || JSON.stringify(c.body).length > MAX_BODY) return 'corpo assente o troppo grande';
  if (c.body && typeof c.body === 'object' && (c.body.fonte === 'lts' || c.body.vlts)) return 'dati LTS non ammessi: il Registro Viaggi resta isolato';
  if (c.t === 'viaggi' && (typeof c.body?.id !== 'string' || (c.sosp !== undefined && c.sosp !== 0 && c.sosp !== 1))) return 'viaggio senza numero';
  if (c.t === 'assegnazioni' && typeof c.body?.autista !== 'string') return 'assegnazione senza autista';
  return null;
}
/** V6.9 spazio condiviso: permessi lato server per ruolo (la UI locale non è un controllo di sicurezza). Allowlist per tabella e ruolo in lettura; validazione profonda in scrittura. */
const EVENTI = ['arrivo', 'sgancio', 'aggancio', 'disponibile', 'attesa', 'consegna', 'pronto_rimorchio'], ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/;
/** ISO 6346: proprietario + categoria U/J/Z + 6 cifre + cifra di controllo (stessa regola di containers.js). */
const VAL = c => { const n = c.charCodeAt(0); if (n < 65) return n - 48; const v = n - 55; return v + Math.floor((v - 1) / 10); };
export const iso6346 = x => typeof x === 'string' && /^[A-Z]{3}[UJZ]\d{7}$/.test(x) && [...x.slice(0, 10)].reduce((t, c, i) => t + VAL(c) * 2 ** i, 0) % 11 % 10 === +x[10];
const VIETATO = { programmatore: /^\/v1\/(ripristino\/|manutenzione|spazio)/, piazzale: /^\/v1\/(ripristino\/|manutenzione|backup|riepilogo|spazio)/ };
const LEGGI = {
  piazzale: { viaggi: ['id', 'container', 'formato', 'tipo', 'data', 'ora', 'booking', 'compagnia', 'riconsegna', 'ritiro', 'esec'], osservazioni: ['tipo', 'container', 'ts', 'conferma', 'sede', 'origine'] },
  programmatore: { viaggi: '*', assegnazioni: '*', strutture: '*', osservazioni: '*', config: '*', lapidi: '*', autisti: ['id', 'nome', 'nomeP', 'cognome', 'targa', 'semirimorchio', 'fonte', 'ref', 'attivo'] },
};
const SCRIVE = { programmatore: ['viaggi', 'assegnazioni', 'strutture', 'osservazioni', 'config', 'lapidi'], piazzale: ['osservazioni'] };
/** Proiezione per ruolo: tabella fuori allowlist ⇒ riga esclusa; campi fuori allowlist ⇒ rimossi (anche annidati: si copiano solo i campi ammessi, per intero solo con '*'). */
function proietta(ruolo, r) {
  const L = LEGGI[ruolo]; if (!L) return r; const a = L[r.t]; if (!a) return null; if (a === '*') return r;
  if (r.t === 'osservazioni' && !EVENTI.includes(r.body?.tipo)) return null;
  const b = {}; for (const k of a) { const v = r.body?.[k]; if (v !== undefined && (v === null || typeof v !== 'object')) b[k] = v; } return { ...r, body: b };
}
const SEGRETO_K = /^(token|segreto|secret|password|passwd|pwd|jwt|authorization|apikey|api_key|access_token|refresh_token|cookie|otp|pin)$/i, SEGRETO_V = /\beyJ[\w-]{8,}\.[\w-]{8,}\.|^(bearer|basic)\s|sb_secret_|sk_live_|-----BEGIN/i, SIMULATO = /^(sim|simulat[oa]|simulazione|sintetic[oa]|fixture|lab)$/i;
/** Validazione profonda (oggetti e array annidati): profondità, dimensioni, tipi, nessuna credenziale, nessun dato simulato nello spazio reale. */
function profondo(v, d = 0) {
  if (d > 8) return 'struttura troppo profonda';
  if (v === null || typeof v === 'boolean') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? null : 'numero non valido';
  if (typeof v === 'string') return v.length > 4000 ? 'testo troppo lungo' : SEGRETO_V.test(v) ? 'credenziale non ammessa' : null;
  if (Array.isArray(v)) { if (v.length > 2000) return 'elenco troppo lungo'; for (const x of v) { const e = profondo(x, d + 1); if (e) return e; } return null; }
  if (typeof v !== 'object') return 'tipo non ammesso';
  for (const [k, x] of Object.entries(v)) { if (k.length > 80 || SEGRETO_K.test(k)) return 'campo non ammesso: ' + sano(k); if (SIMULATO.test(k) && x) return 'dato simulato non ammesso nello spazio reale'; const e = profondo(x, d + 1); if (e) return e; }
  return null;
}
function permesso(ses, c) {
  if (!ses.ruolo) return null;
  if (ses.ruolo !== 'admin' && !SCRIVE[ses.ruolo].includes(c.t)) return ses.ruolo + ': scrittura non consentita su ' + c.t;
  const e = profondo(c.body); if (e) return e;
  if (c.t === 'osservazioni' && !['reale', 'pubblica'].includes(c.body?.origine)) return 'osservazione simulata o senza origine reale: usare un laboratorio separato';
  if (c.t === 'viaggi' && c.op !== 'del' && CONT(c.body) && !iso6346(CONT(c.body))) return 'container non valido (ISO 6346)';
  if (c.t === 'osservazioni' && c.body?.tipo === 'booking') { const d = c.body.dati, rit = d?.ritiri ?? [];
    if (typeof d?.id !== 'string' || !d.id || d.id.length > 200 || !Number.isSafeInteger(d.rev) || d.rev < 1) return 'booking: identificativo o revisione (intero ≥ 1) non validi';
    if (d.qta != null && !(Number.isSafeInteger(d.qta) && d.qta >= 0 && d.qta <= 9999)) return 'booking: quantità non valida (intero da 0 a 9999)';
    if (!Array.isArray(rit) || rit.some(r => !r || typeof r.uid !== 'string' || !r.uid)) return 'booking: ritiri non validi';
    if (d.riusi != null && (typeof d.riusi !== 'object' || Array.isArray(d.riusi) || Object.values(d.riusi).some(v => typeof v !== 'boolean'))) return 'booking: riutilizzi non validi';
    if (d.qta != null && new Set(rit.map(x => x?.uid ?? x?.numero)).size > d.qta) return 'booking: quantità inferiore ai container già ritirati'; }
  if (ses.ruolo !== 'piazzale') return null;
  const b = c.body, extra = Object.keys(b).filter(k => !LEGGI.piazzale.osservazioni.includes(k));
  if (extra.length) return 'piazzale: campi non ammessi (' + sano(extra.join(' ')) + ')';
  if (!EVENTI.includes(b.tipo) || !iso6346(b.container) || b.origine !== 'reale' || !ISO.test(b.ts ?? '') || new Date(Date.parse(b.ts) || 0).toISOString().slice(0, 16) !== b.ts.slice(0, 16)) return 'piazzale: evento, container, origine o orario non valido';
  if (b.conferma !== undefined && b.conferma !== true || b.sede !== undefined && (typeof b.sede !== 'string' || b.sede.length > 80)) return 'piazzale: valore non valido';
  return ['aggancio', 'pronto_rimorchio'].includes(b.tipo) && b.conferma !== true ? 'piazzale: serve la conferma fisica' : null;
}
/** Atomicità tra dispositivi nello spazio condiviso: un container su un solo viaggio vivo e non completato (dopo il completamento è riusabile, lo storico resta); viaggi di un booking entro la quantità autorizzata (ultima revisione, anche se ridotta nella stessa operazione). Valutato nella stessa DB.batch, quindi serializzato. */
const FINITO = b => b?.esec === 'completato', VIVO = "eliminato = 0 AND COALESCE(json_extract(body, '$.esec'), '') <> 'completato'";
const CONT = b => (typeof b?.container === 'string' && b.container ? b.container : null), BK = b => (typeof b?.bk68 === 'string' && b.bk68 ? b.bk68 : null);
/** Booking nello spazio condiviso: revisioni immutabili (stessa chiave con contenuto diverso = conflitto, mai ignorata in silenzio); una revisione annullata (osservazione «correzione» con a.annullata) non conta, vale la precedente. */
const ANNULLATA = "EXISTS (SELECT 1 FROM osservazioni x WHERE substr(x.id, 1, ?) = ? AND json_extract(x.body, '$.tipo') = 'correzione' AND json_extract(x.body, '$.rif') = substr(o.id, ? + 1) AND json_extract(x.body, '$.a.annullata'))";
const BOOKING = `FROM osservazioni o WHERE substr(o.id, 1, ?) = ? AND json_extract(o.body, '$.tipo') = 'booking' AND json_extract(o.body, '$.dati.id') = ? AND COALESCE(json_extract(o.body, '$.annullata'), 0) = 0 AND NOT ${ANNULLATA}`;
// Stesso elenco delle fonti ammesse in booking68/magazzino64; non basta una stringa non vuota.
const FONTI_ACC = ['Conferma manuale', 'Porti LTS', 'Comunicazione della compagnia', 'Comunicazione del terminal'];
const exportProtetto = t => t?.esec === 'completato' && t.operazione === 'carico' && t.tipo !== 'sgancio' && !t.deposito68 && !!t.riconsegna && !!(t.booking || t.bk68 || t.mag64?.tipo === 'porto');
const improntaAcc = t => [t.booking, t.compagnia, t.riconsegna, t.container ?? ''].join('|');
const firmaAcc = t => JSON.stringify([t.operazione, t.tipo, t.booking, t.bk68, t.compagnia, t.riconsegna, t.container, t.mag64?.tipo, t.mag64?.ciclo, t.acc68?.stato, t.acc68?.fonte, t.acc68?.k]);
const accDiretta = t => !!t.container && t.acc68?.stato === 'accettato' && FONTI_ACC.includes(t.acc68.fonte) && t.acc68.k === improntaAcc(t);
const accMag = (t, d) => !!t.container && !!t.mag64?.ciclo && d?.numero === t.container && d.mag?.ciclo === t.mag64.ciclo && (d.mag.booking ?? '') === (t.booking ?? '') && d.mag.acc?.stato === 'accettato' && FONTI_ACC.includes(d.mag.acc.fonte);
/** Viaggi nuovi/completati ora o con gli elementi della conferma modificati. Le note dello storico già completato non richiedono una nuova accettazione. La guardia di revisione nella batch convalida la lettura. */
async function exportDaVerificare(DB, ext) {
  const candidati = ext.filter(c => c.t === 'viaggi' && c.op !== 'del' && exportProtetto(c.body));
  if (!candidati.length) return [];
  const esistenti = candidati.filter(c => c.base > 0), prima = esistenti.length ? (await DB.prepare('SELECT uid, rev, eliminato, body FROM viaggi WHERE uid IN (SELECT value FROM json_each(?))').bind(JSON.stringify(esistenti.map(c => c.k))).all()).results : [];
  const noti = new Map(prima.map(r => [r.uid, r]));
  return candidati.filter(c => { const r = noti.get(c.k); if (c.base === 0) return true; if (!r || r.rev !== c.base || r.eliminato) return false; const t = JSON.parse(r.body); return t.esec !== 'completato' || firmaAcc(t) !== firmaAcc(c.body); });
}
/** Ultima permanenza/revisione valida, come magazzino64.teste. Le correzioni annullano l'osservazione, non tutto il container. rowid risolve pari revisione nell'ordine d'inserimento. */
const ULTIMA_MAG = `SELECT o.body FROM osservazioni o WHERE substr(o.id, 1, ?) = ? AND json_extract(o.body, '$.tipo') = 'container' AND json_extract(o.body, '$.cid') = ? AND COALESCE(json_extract(o.body, '$.annullata'), 0) = 0 AND NOT ${ANNULLATA} AND o.id NOT IN (SELECT value FROM json_each(?)) ORDER BY COALESCE(json_extract(o.body, '$.dati.mag.n'), 0) DESC, COALESCE(json_extract(o.body, '$.dati.mag.rev'), 0) DESC, o.rowid DESC LIMIT 1`;
const argMag = (P, numero, ann = []) => [P.length, P, numero, P.length, P, P.length, JSON.stringify(ann)];
const conflittoAcc = (P, c) => ({ t: 'viaggi', k: c.k.slice(P.length), impegno: 'accettazione' });
/** Esito anticipato per un errore specifico e per diagnosticare un rollback di batch. Include osservazioni della stessa operazione. */
async function erroriAcc(DB, P, candidati, ext) {
  const errori = candidati.filter(c => c.body.mag64?.tipo !== 'porto' && !accDiretta(c.body)).map(c => conflittoAcc(P, c));
  const porti = candidati.filter(c => c.body.mag64?.tipo === 'porto');
  if (!porti.length) return errori;
  const ann = new Set(ext.filter(c => c.t === 'osservazioni' && c.body?.tipo === 'correzione' && c.body.a?.annullata).map(c => P + c.body.rif));
  const proposte = ext.filter(c => c.t === 'osservazioni' && c.body?.tipo === 'container' && !c.body.annullata && !ann.has(c.k));
  // Una ripetizione idempotente non diventa l'ultima osservazione per il semplice fatto che è stata reinviata.
  const presenti = proposte.length ? new Set((await DB.prepare('SELECT id FROM osservazioni WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(proposte.map(c => c.k))).all()).results.map(r => r.id)) : new Set();
  const nuove = proposte.filter(c => !presenti.has(c.k));
  const righe = await DB.batch(porti.map(c => DB.prepare(ULTIMA_MAG).bind(...argMag(P, c.body.container ?? '', [...ann]))));
  porti.forEach((c, i) => { let d = righe[i].results[0] ? JSON.parse(righe[i].results[0].body).dati : null;
    for (const o of nuove.filter(x => x.body.cid === c.body.container)) { const a = d?.mag, b = o.body.dati?.mag; if (!d || (b?.n ?? 0) > (a?.n ?? 0) || ((b?.n ?? 0) === (a?.n ?? 0) && (b?.rev ?? 0) >= (a?.rev ?? 0))) d = o.body.dati; }
    if (!accMag(c.body, d)) errori.push(conflittoAcc(P, c));
  }); return errori;
}
/** Il controllo decisivo di Lavorato Porto gira DOPO tutte le scritture, nella stessa batch: una revoca o un nuovo ciclo concorrente non possono essere ignorati. */
const vincoloAccMag = (DB, P, t) => DB.prepare(`WITH ultima AS (${ULTIMA_MAG}) INSERT INTO ${P.startsWith('S:') ? 'vincoli' : 'guardia'} (ok) SELECT CASE WHEN EXISTS (SELECT 1 FROM ultima WHERE json_extract(body, '$.dati.numero') = ? AND json_extract(body, '$.dati.mag.ciclo') = ? AND COALESCE(json_extract(body, '$.dati.mag.booking'), '') = ? AND json_extract(body, '$.dati.mag.acc.stato') = 'accettato' AND json_extract(body, '$.dati.mag.acc.fonte') IN (SELECT value FROM json_each(?))) THEN 1 END`).bind(...argMag(P, t.container ?? ''), t.container ?? '', t.mag64?.ciclo ?? '', t.booking ?? '', JSON.stringify(FONTI_ACC));
/** Quantità vigente: ultima revisione valida (quantità assente = non specificata, senza limite); nessuna revisione valida (booking inesistente o tutte annullate) = 0. */
const qp = (N, P, b) => [N, P, b, N, P, N];
/** Parità con booking68.contatori: viaggio ordinario, ritiro storico non trasferito e riutilizzo esplicitamente consumato. */
function usatiBooking(b, viaggi, id) {
  const T = viaggi.filter(t => t.bk68 === id), altrove = new Set(viaggi.filter(t => t.bk68 && t.bk68 !== id).map(t => t.uid));
  const ordinari = new Set([...T.filter(t => t.mag64?.tipo !== 'riutilizzo').map(t => t.uid), ...(b?.ritiri ?? []).map(r => r.uid).filter(u => !altrove.has(u))]);
  return ordinari.size + T.filter(t => t.mag64?.tipo === 'riutilizzo' && b?.riusi?.[t.uid] === true).length;
}
/** Booking toccati da un cambiamento: viaggio che lo usa, nuova revisione, annullamento di una revisione (booking letto dalla revisione archiviata, `annBk`). */
const BKDI = c => (c.t === 'viaggi' ? (c.op === 'del' ? null : BK(c.body)) : c.t !== 'osservazioni' ? null : c.body?.tipo === 'booking' ? c.body.dati?.id : c.annBk) || null;
function vincoli(DB, P, c) {
  const out = [], N = P.length; if (!P.startsWith('S:')) return out;
  /** Osservazioni immutabili: stessa chiave con contenuto diverso = conflitto (mai ignorata in silenzio, mai sostituita nei controlli). */
  if (c.t === 'osservazioni') out.push(DB.prepare("INSERT INTO vincoli (ok) SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM osservazioni WHERE id = ? AND body <> ?) THEN 1 END").bind(c.k, JSON.stringify(c.body)));
  if (c.t === 'osservazioni' && c.body?.tipo === 'booking') out.push(DB.prepare(`INSERT INTO vincoli (ok) SELECT CASE WHEN NOT EXISTS (SELECT 1 ${BOOKING} AND (o.id <> ? OR o.body <> ?) AND json_extract(o.body, '$.dati.rev') >= ?) THEN 1 END`).bind(...qp(N, P, c.body.dati.id), c.k, JSON.stringify(c.body), c.body.dati.rev));
  return out;
}
/** Container sullo stato FINALE dell'operazione (indipendente dall'ordine: completamento + nuovo viaggio, scambi): al più un viaggio vivo e non completato. */
const unico = (DB, P, ct) => DB.prepare(`INSERT INTO vincoli (ok) SELECT CASE WHEN (SELECT COUNT(*) FROM viaggi WHERE substr(uid, 1, ?) = ? AND ${VIVO} AND json_extract(body, '$.container') = ?) <= 1 THEN 1 END`).bind(P.length, P, ct);
const TIENE = c => (c.t === 'viaggi' && c.op !== 'del' && !FINITO(c.body) ? CONT(c.body) : null);
/** Invariante atomico sullo stato finale: stessa capienza del client, inclusi ritiri storici e riusi confermati. */
const capienza = (DB, P, b) => DB.prepare(`WITH ultimo AS (SELECT o.body ${BOOKING} ORDER BY json_extract(o.body, '$.dati.rev') DESC LIMIT 1),
  vivi AS (SELECT substr(uid, ? + 1) AS uid, json_extract(body, '$.bk68') AS bk, json_extract(body, '$.mag64.tipo') AS tipo FROM viaggi WHERE substr(uid, 1, ?) = ? AND eliminato = 0),
  dati AS (SELECT (SELECT body FROM ultimo) AS body, ? AS bk),
  ordinari AS (SELECT v.uid FROM vivi v, dati d WHERE v.bk = d.bk AND COALESCE(v.tipo, '') <> 'riutilizzo'
    UNION SELECT json_extract(r.value, '$.uid') FROM dati d, json_each(d.body, '$.dati.ritiri') r
    WHERE NOT EXISTS (SELECT 1 FROM vivi v WHERE v.uid = json_extract(r.value, '$.uid') AND v.bk <> '' AND v.bk <> d.bk)),
  riusi AS (SELECT v.uid FROM vivi v, dati d, json_each(d.body, '$.dati.riusi') r WHERE v.bk = d.bk AND v.tipo = 'riutilizzo' AND r.key = v.uid AND r.type = 'true'),
  qta AS (SELECT CASE WHEN body IS NULL THEN 0 ELSE json_extract(body, '$.dati.qta') END AS q FROM dati)
  INSERT INTO vincoli (ok) SELECT CASE WHEN q IS NULL OR (SELECT COUNT(*) FROM ordinari) + (SELECT COUNT(*) FROM riusi) <= q THEN 1 END FROM qta`).bind(...qp(P.length, P, b), P.length, P.length, P, b);
/** Se un viaggio esce da tutti i booking, può far rientrare un ritiro storico di un altro booking.
 * Lettura per chiave prima della batch: il controllo di revisione nella stessa batch impedisce che una lettura obsoleta autorizzi una modifica. */
async function liberaStorico(DB, P, ext) {
  const candidati = ext.filter(c => c.t === 'viaggi' && c.base > 0 && (c.op === 'del' || !BK(c.body)));
  if (!candidati.length) return [];
  const base = new Map(candidati.map(c => [c.k, c.base]));
  const { results } = await DB.prepare("SELECT uid, rev FROM viaggi WHERE uid IN (SELECT value FROM json_each(?)) AND eliminato = 0 AND COALESCE(json_extract(body, '$.bk68'), '') <> ''").bind(JSON.stringify([...base.keys()])).all();
  return results.filter(r => r.rev === base.get(r.uid)).map(r => r.uid.slice(P.length));
}
/** Ultime revisioni valide che contengono davvero un ritiro storico toccato: un'altra revisione vecchia o annullata non basta. */
const STORICI = `toccati AS (SELECT value AS uid FROM json_each(?)),
  possibili AS (SELECT DISTINCT json_extract(o.body, '$.dati.id') AS bk FROM osservazioni o, json_each(o.body, '$.dati.ritiri') r
    WHERE substr(o.id, 1, ?) = ? AND json_extract(o.body, '$.tipo') = 'booking' AND json_extract(r.value, '$.uid') IN (SELECT uid FROM toccati)),
  valide AS (SELECT p.bk, o.body, ROW_NUMBER() OVER (PARTITION BY p.bk ORDER BY json_extract(o.body, '$.dati.rev') DESC) AS rn FROM osservazioni o JOIN possibili p ON json_extract(o.body, '$.dati.id') = p.bk
    WHERE substr(o.id, 1, ?) = ? AND json_extract(o.body, '$.tipo') = 'booking' AND COALESCE(json_extract(o.body, '$.annullata'), 0) = 0 AND NOT ${ANNULLATA}),
  storici AS (SELECT v.bk, v.body FROM valide v WHERE v.rn = 1 AND EXISTS (SELECT 1 FROM json_each(v.body, '$.dati.ritiri') r WHERE json_extract(r.value, '$.uid') IN (SELECT uid FROM toccati)))`;
const sp = (P, uids) => [JSON.stringify(uids), P.length, P, P.length, P, P.length, P, P.length];
/** Sullo stato FINALE atomico, ricontrolla anche i booking storici indirettamente coinvolti. */
const capienzaStorici = (DB, P, uids) => DB.prepare(`WITH ${STORICI},
  vivi AS (SELECT substr(uid, ? + 1) AS uid, json_extract(body, '$.bk68') AS bk, json_extract(body, '$.mag64.tipo') AS tipo FROM viaggi WHERE substr(uid, 1, ?) = ? AND eliminato = 0),
  ordinari AS (SELECT d.bk, v.uid FROM storici d JOIN vivi v ON v.bk = d.bk WHERE COALESCE(v.tipo, '') <> 'riutilizzo'
    UNION SELECT d.bk, json_extract(r.value, '$.uid') FROM storici d, json_each(d.body, '$.dati.ritiri') r
    WHERE NOT EXISTS (SELECT 1 FROM vivi v WHERE v.uid = json_extract(r.value, '$.uid') AND v.bk <> '' AND v.bk <> d.bk)),
  riusi AS (SELECT d.bk, v.uid FROM storici d JOIN vivi v ON v.bk = d.bk, json_each(d.body, '$.dati.riusi') r WHERE v.tipo = 'riutilizzo' AND r.key = v.uid AND r.type = 'true'),
  eccessi AS (SELECT d.bk FROM storici d WHERE json_extract(d.body, '$.dati.qta') IS NOT NULL AND
    (SELECT COUNT(*) FROM ordinari o WHERE o.bk = d.bk) + (SELECT COUNT(*) FROM riusi r WHERE r.bk = d.bk) > json_extract(d.body, '$.dati.qta'))
  INSERT INTO vincoli (ok) SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM eccessi) THEN 1 END`).bind(...sp(P, uids), P.length, P.length, P);
/** Quali cambiamenti violano un impegno, ricostruendo lo stato finale dell'operazione (che è stata annullata per intero). */
async function impegnati(DB, P, ext, uidsStorici = []) {
  const storico = uidsStorici.length ? (await DB.prepare(`WITH ${STORICI} SELECT bk FROM storici`).bind(...sp(P, uidsStorici)).all()).results.map(r => r.bk) : [];
  const N = P.length, out = [], bk = [...new Set([...ext.map(BKDI).filter(Boolean), ...storico])], ob = ext.filter(c => c.t === 'osservazioni' && c.body?.tipo === 'booking'), oc = ext.filter(c => c.t === 'osservazioni' && c.body?.tipo !== 'booking');
  const ct = [...new Set(ext.map(TIENE).filter(Boolean))], tocca = new Set(ext.map(c => c.k));
  const rr = await DB.batch([...ct.map(x => DB.prepare(`SELECT uid FROM viaggi WHERE substr(uid, 1, ?) = ? AND ${VIVO} AND json_extract(body, '$.container') = ?`).bind(N, P, x)),
    ...ob.map(c => DB.prepare(`SELECT (SELECT COUNT(*) ${BOOKING} AND (o.id <> ? OR o.body <> ?) AND json_extract(o.body, '$.dati.rev') >= ?) + (SELECT COUNT(*) FROM osservazioni WHERE id = ? AND body <> ?) AS n`).bind(...qp(N, P, c.body.dati.id), c.k, JSON.stringify(c.body), c.body.dati.rev, c.k, JSON.stringify(c.body))),
    ...(bk.length ? [DB.prepare('SELECT uid, body FROM viaggi WHERE substr(uid, 1, ?) = ? AND eliminato = 0').bind(N, P)] : []),
    ...bk.map(b => DB.prepare(`SELECT json_extract(o.body, '$.dati.rev') AS rev, o.body AS body, substr(o.id, ? + 1) AS k ${BOOKING} ORDER BY rev DESC`).bind(N, ...qp(N, P, b))),
    ...oc.map(c => DB.prepare('SELECT COUNT(*) AS n FROM osservazioni WHERE id = ? AND body <> ?').bind(c.k, JSON.stringify(c.body)))]);
  /** Chi resta: chi lo aveva già (fuori dall'operazione, poi dentro); gli altri nuovi possessori sono in conflitto. */
  ct.forEach((x, i) => { const prima = rr[i].results.map(y => y.uid), altri = prima.filter(u => !tocca.has(u)).length, miei = ext.filter(c => TIENE(c) === x).sort((a, b) => prima.includes(b.k) - prima.includes(a.k)); if (altri + miei.length > 1) for (const c of miei.slice(altri ? 0 : 1)) out.push({ t: 'viaggi', k: c.k.slice(N), impegno: 'container' }); });
  ob.forEach((c, i) => { if (rr[ct.length + i].results[0].n) out.push({ t: 'osservazioni', k: c.k.slice(N), impegno: 'revisione-booking' }); });
  oc.forEach((c, i) => { if (rr[ct.length + ob.length + (bk.length ? 1 : 0) + bk.length + i].results[0].n) out.push({ t: 'osservazioni', k: c.k.slice(N), impegno: 'chiave-osservazione' }); });
  const off = ct.length + ob.length, annullate = new Set(ext.filter(c => c.t === 'osservazioni' && c.body?.tipo === 'correzione' && c.body.a?.annullata).map(c => c.body.rif));
  const finali = bk.length ? new Map(rr[off].results.map(x => [x.uid, { ...JSON.parse(x.body), uid: x.uid.slice(N) }])) : new Map();
  for (const c of ext) if (c.t === 'viaggi') { if (c.op === 'del') finali.delete(c.k); else finali.set(c.k, { ...c.body, uid: c.k.slice(N) }); }
  bk.forEach((b, j) => {
    const nuovi = ob.filter(c => c.body.dati.id === b && !c.body.annullata).map(c => ({ rev: c.body.dati.rev, body: JSON.stringify(c.body), k: c.k.slice(N) })), revs = [...rr[off + 1 + j].results, ...nuovi].filter(x => !annullate.has(x.k)).sort((x, y) => y.rev - x.rev), dati = revs.length ? JSON.parse(revs[0].body).dati : null, q = dati ? dati.qta ?? null : 0;
    if (q == null || usatiBooking(dati, [...finali.values()], b) <= q) return; const colpa = ext.filter(c => c.t === 'viaggi' && (BKDI(c) === b || (dati?.ritiri ?? []).some(r => r.uid === c.k.slice(N)))); for (const c of colpa.length ? colpa : ext.filter(c => BKDI(c) === b)) out.push({ t: c.t, k: c.k.slice(N), impegno: 'booking' });
  });
  return out;
}
const SCRIVI = {
  viaggi: [c => `INSERT INTO viaggi (uid, id, sospeso, rev, eliminato, body) VALUES (?, ?, ?, 1, ?, ?)`, c => [c.k, c.num, c.sosp ?? 0, c.op === 'del' ? 1 : 0, JSON.stringify(c.body)], c => `UPDATE viaggi SET id = ?, sospeso = ?, eliminato = ?, body = ?, rev = rev + 1 WHERE uid = ?`, c => [c.num, c.sosp ?? 0, c.op === 'del' ? 1 : 0, JSON.stringify(c.body), c.k]],
  assegnazioni: [c => `INSERT INTO assegnazioni (viaggio_uid, autista_id, rev, eliminato, body) VALUES (?, ?, 1, ?, ?)`, c => [c.k, c.aut, c.op === 'del' ? 1 : 0, JSON.stringify(c.body)], c => `UPDATE assegnazioni SET autista_id = ?, eliminato = ?, body = ?, rev = rev + 1 WHERE viaggio_uid = ?`, c => [c.aut, c.op === 'del' ? 1 : 0, JSON.stringify(c.body), c.k]],
};
for (const t of ['autisti', 'strutture']) SCRIVI[t] = [c => `INSERT INTO ${t} (id, rev, eliminato, body) VALUES (?, 1, ?, ?)`, c => [c.k, c.op === 'del' ? 1 : 0, JSON.stringify(c.body)], c => `UPDATE ${t} SET eliminato = ?, body = ?, rev = rev + 1 WHERE id = ?`, c => [c.op === 'del' ? 1 : 0, JSON.stringify(c.body), c.k]];
SCRIVI.config = [c => `INSERT INTO config (id, rev, body) VALUES (?, 1, ?)`, c => [c.k, JSON.stringify(c.body)], c => `UPDATE config SET body = ?, rev = rev + 1 WHERE id = ?`, c => [JSON.stringify(c.body), c.k]];

async function quotaOggi(DB) { return (await DB.prepare('SELECT richieste, righe_lette, righe_scritte FROM quota WHERE giorno = ?').bind(oggi()).first()) ?? { richieste: 0, righe_lette: 0, righe_scritte: 0 }; }
const perc = u => Object.fromEntries(['richieste', 'righe_lette', 'righe_scritte'].map(k => [k, +(u[k] / LIMITI[k]).toFixed(4)]));
const statoQuota = p => { const m = Math.max(...Object.values(p)); return m >= SOGLIA_BLOCCO ? 'critico' : m >= SOGLIA_ATTENZIONE ? 'attenzione' : 'ok'; };
const contaQuota = (DB, richieste, lette, scritte) => DB.prepare('INSERT INTO quota (giorno, richieste, righe_lette, righe_scritte) VALUES (?, ?, ?, ?) ON CONFLICT(giorno) DO UPDATE SET richieste = richieste + excluded.richieste, righe_lette = righe_lette + excluded.righe_lette, righe_scritte = righe_scritte + excluded.righe_scritte').bind(oggi(), richieste, lette, scritte).run().catch(() => {});
/** Limite di spazio applicato: 500 MB per database; un ambiente di prova può solo ABBASSARLO (LIMITE_ARCHIVIO_BYTE), mai alzarlo. */
const limiteArchivio = env => Math.min(+env.LIMITE_ARCHIVIO_BYTE || LIMITI.archivio_byte, LIMITI.archivio_byte);
/** Dimensione del database da `meta.size_after` di D1 (PRAGMA page_count non è autorizzato in D1: restituiva sempre null). */
async function archivioByte(DB) { try { return (await DB.prepare('SELECT 1').run())?.meta?.size_after ?? null; } catch { return null; } }

const formato = (t, r, n = 0) => ({ t, k: r[TAB[t]].slice(n), rev: r.rev, eliminato: r.eliminato ?? 0, ...(t === 'viaggi' ? { sosp: r.sospeso } : {}), body: JSON.parse(r.body) });

async function push(env, ses, corpo) {
  const { DB } = env, P = ses.scope + '|', N = P.length; if (typeof corpo?.client !== 'string' || corpo.client.length > 64 || !corpo.client) return risp(400, { errore: 'client non valido' });
  if (typeof corpo.opid !== 'string' || corpo.opid.length < 8 || corpo.opid.length > 100) return risp(400, { errore: 'opid non valido' });
  const cambi = corpo.changes; if (!Array.isArray(cambi) || !cambi.length || cambi.length > MAX_CAMBI) return risp(400, { errore: 'da 1 a ' + MAX_CAMBI + ' cambiamenti' });
  const viste = new Set(); for (const c of cambi) { const e = valida(c) ?? permesso(ses, c); if (e) return risp(400, { errore: e }); const id = c.t + '|' + c.k, rb = ses.ruolo && c.t === 'osservazioni' && c.body?.tipo === 'booking' ? 'bk|' + c.body.dati.id + '|' + c.body.dati.rev : null; if (viste.has(id) || (rb && viste.has(rb))) return risp(400, { errore: rb && viste.has(rb) ? 'revisione del booking ripetuta nella stessa operazione' : 'chiave ripetuta nella stessa operazione' }); viste.add(id); if (rb) viste.add(rb); }
  const opid = P + corpo.opid, gia = await DB.prepare('SELECT esito FROM operazioni WHERE opid = ?').bind(opid).first(); if (gia) return risp(200, { ...JSON.parse(gia.esito), replay: true });
  const q = await quotaOggi(DB), p = perc(q); if (p.righe_scritte >= SOGLIA_BLOCCO || p.richieste >= SOGLIA_BLOCCO) return risp(429, { errore: 'quota gratuita quasi esaurita: scritture sospese', quota: p }, { 'retry-after': '3600' });
  const revs = {}, st = [], orig = cambi, ext = cambi.map(c => ({ ...c, k: P + c.k, num: c.t === 'viaggi' ? P + c.body.id : undefined, aut: c.t === 'assegnazioni' ? P + c.body.autista : undefined }));
  if (P.startsWith('S:')) {
    /** Annullamento: deve riferirsi a un'osservazione esistente (archiviata o nella stessa operazione); il booking si ricava da quella, mai dal campo `da` inviato. */
    const ann = ext.filter(c => c.t === 'osservazioni' && c.body?.tipo === 'correzione' && c.body.a?.annullata), nuove = new Map(ext.filter(c => c.t === 'osservazioni').map(c => [c.k, c.body]));
    if (ann.some(c => typeof c.body.rif !== 'string' || !c.body.rif || c.body.rif.length > 200)) return risp(400, { errore: 'annullamento senza riferimento valido' });
    const rr = ann.length ? await DB.batch(ann.map(c => DB.prepare('SELECT body FROM osservazioni WHERE id = ?').bind(P + c.body.rif))) : [];
    for (const [i, c] of ann.entries()) { const o = (rr[i].results[0] && JSON.parse(rr[i].results[0].body)) ?? nuove.get(P + c.body.rif); if (!o) return risp(400, { errore: 'annullamento di un’osservazione inesistente' }); if (o.tipo === 'booking') c.annBk = o.dati?.id; }
  }
  const exportCandidati = await exportDaVerificare(DB, ext);
  const accErr = await erroriAcc(DB, P, exportCandidati, ext);
  if (accErr.length) return risp(409, { errore: 'accettazione del pieno da verificare: serve una fonte valida per il booking o ciclo corrente', conflitti: accErr });
  const uidsStorici = P.startsWith('S:') ? await liberaStorico(DB, P, ext) : [];
  for (const c of [...ext].sort((a, b) => (b.t === 'osservazioni') - (a.t === 'osservazioni'))) {
    const T = c.t, K = TAB[T], id = T + '|' + c.k.slice(N);
    if (T === 'osservazioni') { st.push(...vincoli(DB, P, c)); st.push(DB.prepare('INSERT OR IGNORE INTO osservazioni (id, rev, eliminato, body) VALUES (?, 1, 0, ?)').bind(c.k, JSON.stringify(c.body))); revs[id] = 1; continue; }
    if (T === 'lapidi') { st.push(DB.prepare('INSERT INTO lapidi (id, rev, body) VALUES (?, 1, ?) ON CONFLICT(id) DO UPDATE SET body = excluded.body, rev = lapidi.rev + 1 WHERE excluded.body > lapidi.body').bind(c.k, JSON.stringify(c.body))); continue; }
    st.push(DB.prepare(c.base === 0 ? `INSERT INTO guardia (ok) SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM ${T} WHERE ${K} = ?) THEN 1 END` : `INSERT INTO guardia (ok) SELECT CASE WHEN EXISTS (SELECT 1 FROM ${T} WHERE ${K} = ? AND rev = ?) THEN 1 END`).bind(...(c.base === 0 ? [c.k] : [c.k, c.base])));
    st.push(...vincoli(DB, P, c)); const [ins, bi, upd, bu] = SCRIVI[T]; st.push(c.base === 0 ? DB.prepare(ins(c)).bind(...bi(c)) : DB.prepare(upd(c)).bind(...bu(c))); revs[id] = c.base + 1;
  }
  if (P.startsWith('S:')) { for (const x of new Set(ext.map(TIENE).filter(Boolean))) st.push(unico(DB, P, x)); for (const b of new Set(ext.map(BKDI).filter(Boolean))) st.push(capienza(DB, P, b)); if (uidsStorici.length) st.push(capienzaStorici(DB, P, uidsStorici)); }
  for (const c of exportCandidati.filter(c => c.body.mag64?.tipo === 'porto')) st.push(vincoloAccMag(DB, P, c.body));
  st.push(DB.prepare('INSERT INTO operazioni (opid, client, ts, esito) VALUES (?, ?, ?, ?)').bind(opid, corpo.client, ora(), JSON.stringify({ ok: true, revs })));
  let res; try { res = await DB.batch(st); } catch (e) {
    const m = String(e?.message ?? e);
    if (/operazioni|guardia|UNIQUE|PRIMARY KEY/.test(m)) { const g = await DB.prepare('SELECT esito FROM operazioni WHERE opid = ?').bind(opid).first(); if (g) return risp(200, { ...JSON.parse(g.esito), replay: true }); }
    if (/vincoli|viaggi_container_s/.test(m)) {
      const acc = await erroriAcc(DB, P, exportCandidati, ext);
      if (acc.length) return risp(409, { errore: 'accettazione del pieno non più valida', conflitti: acc });
      const conflitti = await impegnati(DB, P, ext, uidsStorici);
      // Se la permanenza è cambiata ancora tra rollback e diagnosi, non perdere la modifica: scarto esplicito, non retry cieco.
      if (!conflitti.length) conflitti.push(...exportCandidati.filter(c => c.body.mag64?.tipo === 'porto').map(c => conflittoAcc(P, c)));
      return risp(409, { errore: 'container o booking già impegnato, quantità insufficiente, revisione o accettazione superata', conflitti });
    }
    if (/guardia/.test(m) && !P.startsWith('S:') && exportCandidati.length) {
      const acc = await erroriAcc(DB, P, exportCandidati, ext);
      if (acc.length) return risp(409, { errore: 'accettazione del pieno non più valida', conflitti: acc });
    }
    if (/guardia/.test(m) || /UNIQUE constraint failed: (viaggi\.id|autisti\.id|strutture\.id|config\.id|viaggi\.uid|assegnazioni\.viaggio_uid)/.test(m)) {
      /** V6.2.1: righe in conflitto lette in UNA `DB.batch()` (una sola query per il limite di 50 per invocazione, qualunque sia il numero di cambiamenti). */
      const conflitti = [], cc = ext.filter(c => TAB[c.t] && c.t !== 'osservazioni' && c.t !== 'lapidi'), cv = /viaggi\.id/.test(m) ? ext.filter(x => x.t === 'viaggi') : [];
      const rr = await DB.batch([...cc.map(c => DB.prepare(`SELECT * FROM ${c.t} WHERE ${TAB[c.t]} = ?`).bind(c.k)), ...cv.map(c => DB.prepare('SELECT * FROM viaggi WHERE id = ? AND eliminato = 0 AND sospeso = 0 AND uid <> ?').bind(c.num, c.k))]);
      cc.forEach((c, i) => { const x = rr[i].results[0], r = x && formato(c.t, x, N); if (r && r.rev !== c.base) conflitti.push(r); else if (!r && c.base > 0) conflitti.push({ t: c.t, k: c.k.slice(N), rev: 0, eliminato: 1, body: null }); });
      cv.forEach((c, i) => { const r = rr[cc.length + i].results[0]; if (r) conflitti.push({ ...formato('viaggi', r, N), numero: true, per: c.k.slice(N) }); });
      return risp(409, { errore: 'conflitto di revisione', conflitti });
    }
    if (/FOREIGN KEY|CHECK constraint|RAISE|abort|eliminat|UNIQUE/i.test(m)) return risp(422, { errore: 'vincolo di integrità violato', dettaglio: sano(m) });
    return risp(500, { errore: 'errore interno' });
  }
  return risp(200, { ok: true, revs, seq: (await DB.prepare('SELECT COALESCE(MAX(seq), 0) AS s FROM registro').first()).s });
}

async function pull(env, ses, url) {
  const { DB } = env, P = ses.scope + '|', N = P.length, da = Math.max(0, parseInt(url.searchParams.get('since') ?? '0', 10) || 0), lim = Math.min(500, Math.max(1, parseInt(url.searchParams.get('limit') ?? '200', 10) || 200)), mem = url.searchParams.get('canale') === 'm';
  // Vista piazzale: ultimi eventi realmente visibili, senza rileggere tutta la cronologia.
  if (mem && ses.ruolo === 'piazzale' && url.searchParams.get('recenti') === '1') {
    const { results } = await DB.prepare(`SELECT o.*, r.seq FROM registro r NOT INDEXED CROSS JOIN osservazioni o ON o.id = r.chiave
      WHERE r.tabella = 'osservazioni' AND substr(r.chiave, 1, ?) = ? AND o.eliminato = 0 AND json_extract(o.body, '$.tipo') IN (${EVENTI.map(() => '?').join(',')}) ORDER BY r.seq DESC LIMIT ?`).bind(N, P, ...EVENTI, lim).all();
    const righe = results.reverse().map(r => proietta(ses.ruolo, { ...formato('osservazioni', r, N), seq: r.seq }));
    return risp(200, { righe, seq: righe.at(-1)?.seq ?? da, altri: false, recenti: true });
  }
  const { results } = await DB.prepare(`SELECT tabella, chiave, MAX(seq) AS seq FROM registro WHERE seq > ? AND substr(chiave, 1, ?) = ? AND tabella ${mem ? '=' : '<>'} 'osservazioni' GROUP BY tabella, chiave ORDER BY seq LIMIT ?`).bind(da, N, P, lim + 1).all();
  const altri = results.length > lim, pagina = results.slice(0, lim), righe = [];
  if (pagina.length) { const rr = await DB.batch(pagina.map(x => DB.prepare(`SELECT * FROM ${x.tabella} WHERE ${TAB[x.tabella]} = ?`).bind(x.chiave))); pagina.forEach((x, i) => { const r = rr[i].results[0]; if (r) righe.push({ ...formato(x.tabella, r, N), seq: x.seq }); }); }
  const noti = new Set(righe.filter(r => r.t === 'viaggi').map(r => r.k)), manca = [...new Set(righe.filter(r => r.t === 'assegnazioni' && !noti.has(r.k)).map(r => r.k))];
  if (manca.length) { const rr = await DB.batch(manca.map(k => DB.prepare('SELECT * FROM viaggi WHERE uid = ?').bind(P + k))); rr.forEach(x => { if (x.results[0]) righe.push({ ...formato('viaggi', x.results[0], N), seq: 0, contesto: true }); }); }
  const vis = righe.map(r => proietta(ses.ruolo, r)).filter(Boolean);
  return risp(200, { righe: vis, seq: pagina.length ? pagina[pagina.length - 1].seq : da, altri });
}

async function tutto(DB, P) { const r = await DB.batch(ORDINE.map(t => DB.prepare(`SELECT * FROM ${t} WHERE substr(${TAB[t]}, 1, ?) = ? ORDER BY ${TAB[t]}`).bind(P.length, P))); return Object.fromEntries(ORDINE.map((t, i) => [t, r[i].results])); }
export async function riepilogo(DB, scope) {
  const P = scope + '|', N = P.length, dati = await tutto(DB, P), out = {};
  for (const t of ORDINE) { const vive = dati[t].filter(r => !r.eliminato).sort((a, b) => (a[TAB[t]] < b[TAB[t]] ? -1 : a[TAB[t]] > b[TAB[t]] ? 1 : 0)); out[t] = { n: vive.length, eliminati: dati[t].length - vive.length, sum: await sha(vive.map(r => r[TAB[t]].slice(N) + '\n' + r.body).join('\n')) }; }
  return out;
}
/** Backup INCREMENTALI: il primo (e uno ogni MAX_CATENA) è completo, gli altri contengono solo le righe modificate dall'ultimo (registro). Ogni parte è un documento JSON autonomo {t, r:[righe]}; la somma copre tutte le parti. Conservate le ultime 2 catene complete. */
async function creaBackup(DB, scope, motivo, completo = false) {
  const P = scope + '|', N = P.length, prev = await DB.prepare('SELECT id, a_seq, catena FROM backup WHERE profilo = ? ORDER BY id DESC LIMIT 1').bind(scope).first();
  const prevOk = prev && !completo && prev.catena < MAX_CATENA ? await anelloOk(DB, prev.id) : false, intero = completo || !prev || !prevOk, aSeq = (await DB.prepare('SELECT COALESCE(MAX(seq), 0) AS s FROM registro').first()).s, da = intero ? 0 : prev.a_seq, parti = []; let righe = 0;
  /** V6.2.1: letture a pagine di PAGINA righe per tabella, tutte le tabelle ancora aperte in UNA `DB.batch()` per giro (≈ righe/PAGINA query, entro il limite di 50 per invocazione anche con 18.200 viaggi). */
  const stato = Object.fromEntries(ORDINE.map(t => [t, { dopo: '', righe: [] }])), chiudi = t => { const x = stato[t]; if (x.righe.length) { parti.push(JSON.stringify({ t, r: x.righe })); x.righe = []; } };
  for (let aperte = [...ORDINE]; aperte.length; ) {
    const rr = await DB.batch(aperte.map(t => { const K = TAB[t]; return intero ? DB.prepare(`SELECT * FROM ${t} WHERE substr(${K}, 1, ?) = ? AND ${K} > ? ORDER BY ${K} LIMIT ${PAGINA}`).bind(N, P, stato[t].dopo) : DB.prepare(`SELECT * FROM ${t} WHERE ${K} IN (SELECT chiave FROM registro WHERE tabella = ? AND seq > ? AND substr(chiave, 1, ?) = ?) AND ${K} > ? ORDER BY ${K} LIMIT ${PAGINA}`).bind(t, da, N, P, stato[t].dopo); }));
    aperte = aperte.filter((t, i) => { const { results } = rr[i], x = stato[t]; for (const r of results) { x.righe.push(r); righe++; if (JSON.stringify(x.righe).length > PARTE) { const u = x.righe.pop(); chiudi(t); x.righe.push(u); } } if (results.length < PAGINA) { chiudi(t); return false; } x.dopo = results[results.length - 1][TAB[t]]; return true; });
  }
  if (!intero && !righe) return { id: prev.id, nessuna_modifica: true, righe: 0, parti: 0, tipo: 'incrementale' };
  const sum = await sha(parti.join('\n')), r = await DB.prepare('INSERT INTO backup (ts, motivo, sum, righe, parti, profilo, tipo, base_id, da_seq, a_seq, catena) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(ora(), motivo, sum, righe, parti.length, scope, intero ? 'completo' : 'incrementale', intero ? null : prev.id, da, aSeq, intero ? 0 : prev.catena + 1).run(), id = r.meta.last_row_id;
  try { for (let i = 0; i < parti.length; i += 20) await DB.batch(parti.slice(i, i + 20).map((b, n) => DB.prepare('INSERT INTO backup_parti (backup_id, n, body) VALUES (?, ?, ?)').bind(id, i + n, b))); } catch (e) { await DB.prepare('DELETE FROM backup WHERE id = ?').bind(id).run(); throw e; }
  const [qb, qr] = await DB.batch([DB.prepare('SELECT id, base_id FROM backup WHERE profilo = ? ORDER BY id').bind(scope), DB.prepare("SELECT piano FROM ripristini WHERE profilo = ? AND stato = 'staging'").bind(scope)]), tutti = qb.results, radice = new Map(); for (const b of tutti) radice.set(b.id, b.base_id ? radice.get(b.base_id) ?? b.base_id : b.id);
  /** Conservate le ultime 2 catene e, sempre, quelle di un ripristino in corso (le sue parti non spariscono a metà). */
  const inUso = new Set(qr.results.flatMap(r => JSON.parse(r.piano).map(([b]) => radice.get(b)))), tieni = new Set([...[...new Set(tutti.map(b => radice.get(b.id)))].sort((a, b) => b - a).slice(0, 2), ...inUso]), via = tutti.filter(b => !tieni.has(radice.get(b.id))).map(b => b.id);
  if (via.length) await DB.batch(via.map(x => DB.prepare('DELETE FROM backup WHERE id = ?').bind(x)));
  return { id, sum, righe, parti: parti.length, tipo: intero ? 'completo' : 'incrementale', a_seq: aSeq };
}
async function anelloOk(DB, id) { const b = await DB.prepare('SELECT parti, sum FROM backup WHERE id = ?').bind(id).first(); if (!b) return false; const { results } = await DB.prepare('SELECT n, body FROM backup_parti WHERE backup_id = ? ORDER BY n').bind(id).all(); return results.length === b.parti && results.every((x, i) => x.n === i) && (await sha(results.map(x => x.body).join('\n'))) === b.sum; }
/** Catena verificata (radice → backup richiesto): ogni anello deve esistere, essere completo nelle parti e con somma valida. */
async function catena(DB, scope, id) {
  const out = []; for (let cur = id; cur; ) {
    const b = await DB.prepare('SELECT * FROM backup WHERE id = ? AND profilo = ?').bind(cur, scope).first(); if (!b) return { errore: out.length ? 'catena di backup incompleta' : 'backup inesistente' };
    const { results } = await DB.prepare('SELECT n, body FROM backup_parti WHERE backup_id = ? ORDER BY n').bind(cur).all(); if (results.length !== b.parti || results.some((x, i) => x.n !== i)) return { errore: 'backup incompleto' };
    if ((await sha(results.map(x => x.body).join('\n'))) !== b.sum) return { errore: 'somma di controllo non valida' };
    out.unshift({ ...b, nparti: results.length, hp: await Promise.all(results.map(x => sha(x.body))) }); cur = b.base_id; if (out.length > 200) return { errore: 'catena troppo lunga' };
  }
  return out[0].tipo === 'completo' ? { catena: out } : { errore: 'catena senza backup completo' };
}
const STAGE = {
  viaggi: ["'$.uid'", "json_extract(value, '$.eliminato')", "json_extract(value, '$.sospeso')", "json_extract(value, '$.id')", 'NULL'],
  assegnazioni: ["'$.viaggio_uid'", "json_extract(value, '$.eliminato')", '0', 'NULL', "json_extract(value, '$.autista_id')"],
};
const stageSql = t => { const [k, el, so, nu, au] = STAGE[t] ?? [`'$.${TAB[t]}'`, "COALESCE(json_extract(value, '$.eliminato'), 0)", '0', 'NULL', 'NULL']; return `INSERT INTO staging (rid, tabella, chiave, eliminato, sosp, num, aut, body) SELECT ?1, '${t}', json_extract(value, ${k}), COALESCE(${el}, 0), COALESCE(${so}, 0), ${nu}, ${au}, json_extract(value, '$.body') FROM json_each(?2, '$.r') WHERE substr(json_extract(value, ${k}), 1, ?3) = ?4 ON CONFLICT (rid, tabella, chiave) DO UPDATE SET eliminato = excluded.eliminato, sosp = excluded.sosp, num = excluded.num, aut = excluded.aut, body = excluded.body`; };
const KW = 6, KS = 2;
/** Controllo PREVENTIVO delle quote: stima righe scritte/lette del ripristino e le confronta con il margine rimasto oggi (soglia di blocco). */
async function margine(DB) { const u = await quotaOggi(DB); return { scritte: Math.floor(LIMITI.righe_scritte * SOGLIA_BLOCCO) - u.righe_scritte, lette: Math.floor(LIMITI.righe_lette * SOGLIA_BLOCCO) - u.righe_lette }; }
const troppo = (st, m) => st.scritte > m.scritte || st.lette > m.lette ? risp(429, { errore: 'quota-insufficiente', stima: st, disponibile: m, nota: 'nessuna modifica eseguita: riprovare quando la quota giornaliera lo consente' }, { 'retry-after': '3600' }) : null;
async function stimaConvalida(DB, r, P) {
  const n = async (sql, ...b) => (await DB.prepare(sql).bind(...b).first()).n, N = P.length;
  const [vc, vd, so, vv, ad] = await Promise.all([
    n("SELECT COUNT(*) n FROM staging s LEFT JOIN viaggi v ON v.uid = s.chiave WHERE s.rid = ?1 AND s.tabella = 'viaggi' AND (v.uid IS NULL OR v.eliminato <> s.eliminato OR json_remove(v.body, '$.mod') <> json_remove(s.body, '$.mod') OR v.id <> s.num OR v.sospeso <> s.sosp)", r.id),
    n("SELECT COUNT(*) n FROM viaggi v WHERE substr(v.uid, 1, ?2) = ?3 AND v.eliminato = 0 AND NOT EXISTS (SELECT 1 FROM staging s WHERE s.rid = ?1 AND s.tabella = 'viaggi' AND s.chiave = v.uid)", r.id, N, P),
    n("SELECT COUNT(*) n FROM staging WHERE rid = ? AND tabella <> 'viaggi'", r.id),
    n("SELECT COUNT(*) n FROM viaggi WHERE substr(uid, 1, ?1) = ?2", N, P),
    n("SELECT COUNT(*) n FROM assegnazioni WHERE substr(viaggio_uid, 1, ?1) = ?2 AND eliminato = 0 AND NOT EXISTS (SELECT 1 FROM staging s WHERE s.rid = ?3 AND s.tabella = 'assegnazioni' AND s.chiave = assegnazioni.viaggio_uid)", N, P, r.id)]);
  const tot = so + (await n('SELECT COUNT(*) n FROM staging WHERE rid = ? AND tabella = \'viaggi\'', r.id));
  return { viaggi_da_modificare: vc, viaggi_da_eliminare: vd, altre_righe: so, scritte: KW * (vc + vd + so + ad) + tot + 100, lette: 30 * (tot + vv) + 2000 };
}
async function ripInizia(env, ses, corpo) {
  const { DB } = env; if (!Number.isInteger(corpo?.id)) return risp(400, { errore: 'serve {id}' });
  const c = await catena(DB, ses.scope, corpo.id); if (c.errore) return risp(409, { errore: c.errore });
  { const righe = c.catena.reduce((a, b) => a + b.righe, 0), rif = troppo({ scritte: KS * righe + 50, lette: 3 * righe + 200 }, await margine(DB)); if (rif) return rif; }
  const piano = c.catena.flatMap(b => Array.from({ length: b.nparti }, (_, n) => [b.id, n, b.hp[n]])), seq = (await DB.prepare('SELECT COALESCE(MAX(seq), 0) AS s FROM registro').first()).s;
  await DB.prepare("UPDATE ripristini SET stato = 'annullato' WHERE profilo = ? AND stato = 'staging'").bind(ses.scope).run();
  const r = await DB.prepare("INSERT INTO ripristini (profilo, backup_id, seq_inizio, stato, totale, fatti, piano, creato) VALUES (?, ?, ?, 'staging', ?, 0, ?, ?)").bind(ses.scope, corpo.id, seq, piano.length, JSON.stringify(piano), ora()).run();
  return risp(200, { ok: true, rid: r.meta.last_row_id, blocchi: piano.length, seq_inizio: seq });
}
async function ripBlocco(env, ses, corpo) {
  const { DB } = env, r = await DB.prepare("SELECT * FROM ripristini WHERE id = ? AND profilo = ? AND stato = 'staging'").bind(corpo?.rid, ses.scope).first(); if (!r) return risp(404, { errore: 'ripristino inesistente o chiuso' });
  if (!Number.isInteger(corpo.i) || corpo.i > r.fatti || corpo.i < 0) return risp(409, { errore: 'blocco fuori sequenza', atteso: r.fatti }); if (corpo.i < r.fatti) return risp(200, { ok: true, replay: true, fatti: r.fatti });
  const [bid, n, hp] = JSON.parse(r.piano)[corpo.i], p = await DB.prepare('SELECT body FROM backup_parti WHERE backup_id = ? AND n = ?').bind(bid, n).first(); if (!p) return risp(409, { errore: 'parte di backup mancante' });
  /** V6.2.1: ogni blocco deve avere l'hash verificato all'inizio (catena integra): una parte alterata o sostituita annulla il ripristino. */
  if (!hp || (await sha(p.body)) !== hp) return risp(409, { errore: 'parte di backup alterata: integrità non verificata' });
  let doc; try { doc = JSON.parse(p.body); } catch { return risp(409, { errore: 'parte non leggibile' }); } if (!TAB[doc.t]) return risp(409, { errore: 'parte non valida' });
  const P = ses.scope + '|', res = await DB.batch([DB.prepare(stageSql(doc.t)).bind(r.id, p.body, P.length, P), DB.prepare("UPDATE ripristini SET fatti = fatti + 1 WHERE id = ? AND fatti = ?").bind(r.id, corpo.i)]);
  return risp(200, { ok: true, fatti: corpo.i + 1, righe: res[0].meta.changes ?? 0 });
}
/** Applicazione FINALE in un'unica batch atomica, solo set-based: salta le righe toccate dopo l'inizio del ripristino (registro), le lapidi, i numeri già occupati e i genitori mancanti. Prima di essa nulla è visibile. */
/** V6.2.1: esito della convalida registrato in `operazioni` NELLA STESSA batch atomica dell'applicazione: un nuovo tentativo dopo una risposta persa restituisce l'esito originale (somme per tabella verificabili con `GET /v1/riepilogo`) senza ripetere backup di sicurezza né applicazione. */
const opRip = rid => '#ripristino|' + rid;
async function esitoRip(DB, r) { if (r?.stato !== 'applicato') return null; const g = await DB.prepare('SELECT esito FROM operazioni WHERE opid = ?').bind(opRip(r.id)).first(); return risp(200, { ...(g ? JSON.parse(g.esito) : { ok: true }), replay: true }); }
async function ripConvalida(env, ses, corpo) {
  const { DB } = env, leggi = () => DB.prepare('SELECT * FROM ripristini WHERE id = ? AND profilo = ?').bind(corpo?.rid, ses.scope).first(), r = await leggi();
  { const g = await esitoRip(DB, r); if (g) return g; } if (r?.stato !== 'staging') return risp(404, { errore: 'ripristino inesistente o chiuso' });
  if (r.fatti !== r.totale) return risp(409, { errore: 'blocchi incompleti', fatti: r.fatti, totale: r.totale });
  const stima = await stimaConvalida(DB, r, ses.scope + '|'), rif = troppo(stima, await margine(DB)); if (rif) return rif;
  const sicurezza = await creaBackup(DB, ses.scope, 'prima-ripristino'), P = ses.scope + '|', N = P.length, nc = (t, ch) => `NOT EXISTS (SELECT 1 FROM registro r WHERE r.seq > ?4 AND r.tabella = '${t}' AND r.chiave = ${ch})`, st = [], tag = [];
  const aggiungi = (nome, sql, ...extra) => { tag.push(nome); st.push(DB.prepare(sql).bind(r.id, P, N, r.seq_inizio, ...extra)); };
  st.push(DB.prepare("INSERT INTO guardia (ok) SELECT CASE WHEN EXISTS (SELECT 1 FROM ripristini WHERE id = ?1 AND stato = 'staging' AND fatti = totale) THEN 1 END").bind(r.id)); tag.push('guardia');
  for (const t of ['assegnazioni', 'viaggi', 'autisti', 'strutture']) { const K = TAB[t]; aggiungi('del:' + t, `UPDATE ${t} SET eliminato = 1, rev = rev + 1 WHERE substr(${K}, 1, ?3) = ?2 AND eliminato = 0 AND NOT EXISTS (SELECT 1 FROM staging s WHERE s.rid = ?1 AND s.tabella = '${t}' AND s.chiave = ${t}.${K}) AND ${nc(t, `${t}.${K}`)}`); }
  aggiungi('del:lapidi', `UPDATE viaggi SET eliminato = 1, rev = rev + 1 WHERE substr(uid, 1, ?3) = ?2 AND eliminato = 0 AND ?4 >= 0 AND ?1 > 0 AND EXISTS (SELECT 1 FROM lapidi l WHERE l.id = ?2 || 'u:' || substr(viaggi.uid, ?3 + 1))`);
  const sel = (t, extra = '') => `FROM staging s WHERE s.rid = ?1 AND s.tabella = '${t}' AND ${nc(t, 's.chiave')}${extra}`;
  for (const t of ['autisti', 'strutture']) aggiungi('up:' + t, `INSERT INTO ${t} (id, rev, eliminato, body) SELECT s.chiave, 1, s.eliminato, s.body ${sel(t)} ON CONFLICT (id) DO UPDATE SET eliminato = excluded.eliminato, body = excluded.body, rev = ${t}.rev + 1 WHERE ${t}.eliminato <> excluded.eliminato OR ${t}.body <> excluded.body`);
  aggiungi('up:viaggi', `INSERT INTO viaggi (uid, id, sospeso, rev, eliminato, body) SELECT s.chiave, s.num, s.sosp, 1, s.eliminato, json_set(s.body, '$.mod', ?5) ${sel('viaggi', ` AND (s.eliminato = 1 OR NOT EXISTS (SELECT 1 FROM lapidi l WHERE l.id = ?2 || 'u:' || substr(s.chiave, ?3 + 1))) AND (s.eliminato = 1 OR s.sosp = 1 OR NOT EXISTS (SELECT 1 FROM viaggi v WHERE v.id = s.num AND v.eliminato = 0 AND v.sospeso = 0 AND v.uid <> s.chiave))`)} ON CONFLICT (uid) DO UPDATE SET id = excluded.id, sospeso = excluded.sospeso, eliminato = excluded.eliminato, body = excluded.body, rev = viaggi.rev + 1 WHERE viaggi.eliminato <> excluded.eliminato OR json_remove(viaggi.body, '$.mod') <> json_remove(excluded.body, '$.mod') OR viaggi.id <> excluded.id OR viaggi.sospeso <> excluded.sospeso`, ora());
  aggiungi('up:assegnazioni', `INSERT INTO assegnazioni (viaggio_uid, autista_id, rev, eliminato, body) SELECT s.chiave, s.aut, 1, s.eliminato, s.body ${sel('assegnazioni', ` AND EXISTS (SELECT 1 FROM viaggi v WHERE v.uid = s.chiave AND (s.eliminato = 1 OR v.eliminato = 0)) AND EXISTS (SELECT 1 FROM autisti a WHERE a.id = s.aut AND (s.eliminato = 1 OR a.eliminato = 0))`)} ON CONFLICT (viaggio_uid) DO UPDATE SET autista_id = excluded.autista_id, eliminato = excluded.eliminato, body = excluded.body, rev = assegnazioni.rev + 1 WHERE assegnazioni.eliminato <> excluded.eliminato OR assegnazioni.body <> excluded.body`);
  aggiungi('up:osservazioni', `INSERT OR IGNORE INTO osservazioni (id, rev, eliminato, body) SELECT s.chiave, 1, 0, s.body FROM staging s WHERE s.rid = ?1 AND s.tabella = 'osservazioni' AND ?4 >= 0`);
  aggiungi('up:config', `INSERT INTO config (id, rev, body) SELECT s.chiave, 1, s.body ${sel('config')} ON CONFLICT (id) DO UPDATE SET body = excluded.body, rev = config.rev + 1 WHERE config.body <> excluded.body`);
  aggiungi('up:lapidi', `INSERT INTO lapidi (id, rev, body) SELECT s.chiave, 1, s.body FROM staging s WHERE s.rid = ?1 AND s.tabella = 'lapidi' AND ?4 >= 0 ON CONFLICT (id) DO UPDATE SET body = excluded.body, rev = lapidi.rev + 1 WHERE excluded.body > lapidi.body`);
  st.push(DB.prepare("UPDATE ripristini SET stato = 'applicato' WHERE id = ?1").bind(r.id)); tag.push('fine'); st.push(DB.prepare('DELETE FROM staging WHERE rid = ?1').bind(r.id)); tag.push('pulizia');
  st.push(DB.prepare("INSERT INTO operazioni (opid, client, ts, esito) VALUES (?, 'ripristino', ?, ?)").bind(opRip(r.id), ora(), JSON.stringify({ ok: true, sicurezza: sicurezza.id, stima }))); tag.push('esito');
  let res; try { res = await DB.batch(st); } catch (e) { const g = await esitoRip(DB, await leggi()); return g ?? risp(422, { errore: 'ripristino annullato (stato invariato)', dettaglio: sano(e?.message), sicurezza: sicurezza.id }); }
  const conta = {}; tag.forEach((t, i) => { conta[t] = res[i].meta.changes ?? 0; }); const esito = { ok: true, rid: r.id, sicurezza: sicurezza.id, applicate: conta, stima, riepilogo: await riepilogo(DB, ses.scope) };
  await DB.prepare('UPDATE operazioni SET esito = ? WHERE opid = ?').bind(JSON.stringify(esito), opRip(r.id)).run(); return risp(200, esito);
}
async function ripAnnulla(env, ses, corpo) { const { DB } = env; await DB.batch([DB.prepare("UPDATE ripristini SET stato = 'annullato' WHERE id = ? AND profilo = ? AND stato = 'staging'").bind(corpo?.rid, ses.scope), DB.prepare('DELETE FROM staging WHERE rid = ? AND rid IN (SELECT id FROM ripristini WHERE profilo = ? AND stato <> \'staging\')').bind(corpo?.rid, ses.scope)]); return risp(200, { ok: true }); }
/** Potatura: registro compattato all'ultima voce per chiave (il cursore resta valido e il pull non perde nulla), operazioni vecchie rimosse (l'idempotenza resta garantita dai controlli di revisione), staging e audit scaduti. */
async function manutenzione(env, ses) {
  const { DB } = env, P = ses.scope + '|', N = P.length, ts = Date.now(), lim = new Date(ts - OPERAZIONI_GIORNI * 864e5).toISOString();
  const [a, b, c, d] = await DB.batch([
    DB.prepare('DELETE FROM registro WHERE substr(chiave, 1, ?1) = ?2 AND seq < (SELECT MAX(r2.seq) FROM registro r2 WHERE r2.tabella = registro.tabella AND r2.chiave = registro.chiave)').bind(N, P),
    DB.prepare('DELETE FROM operazioni WHERE substr(opid, 1, ?1) = ?2 AND ts < ?3').bind(N, P, lim),
    DB.prepare("DELETE FROM staging WHERE rid IN (SELECT id FROM ripristini WHERE profilo = ?1 AND (stato <> 'staging' OR creato < ?2))").bind(ses.scope, new Date(ts - 864e5).toISOString()),
    DB.prepare('DELETE FROM audit WHERE ts < ?1').bind(new Date(ts - 90 * 864e5).toISOString()),
  ]);
  await DB.prepare("UPDATE ripristini SET stato = 'annullato' WHERE profilo = ?1 AND stato = 'staging' AND creato < ?2").bind(ses.scope, new Date(ts - 864e5).toISOString()).run();
  return risp(200, { ok: true, registro: a.meta.changes, operazioni: b.meta.changes, staging: c.meta.changes, audit: d.meta.changes });
}

/** Contabilità COMPLETA delle quote: ogni istruzione D1 eseguita da una richiesta somma righe lette e scritte (meta di D1), compresi login, sessioni, audit, registro e indici. */
function contabile(DB, c) {
  const tot = r => { c.l += r?.meta?.rows_read ?? 0; c.s += r?.meta?.rows_written ?? 0; return r; }, q = f => (...a) => { c.q = (c.q ?? 0) + 1; return f(...a); };
  const wrap = s => ({ s, bind: (...a) => wrap(s.bind(...a)), run: q(async () => tot(await s.run())), all: q(async () => tot(await s.all())), first: q(async () => (await tot(await s.all())).results[0] ?? null) });
  return { prepare: sql => wrap(DB.prepare(sql)), batch: q(async l => { const r = await DB.batch(l.map(x => x.s)); r.forEach(tot); return r; }) };
}
const SESSIONE_MS = 8 * 3600e3, RIVERIFICA_MS = 10 * 60e3, PROFILO = /^[a-z0-9_-]{1,40}$/, hash = t => sha('lts-d1-sessione:' + t);
const token = () => { const b = crypto.getRandomValues(new Uint8Array(32)); return [...b].map(x => x.toString(16).padStart(2, '0')).join(''); };
const audit = (DB, utente, evento, dettaglio = '') => DB.prepare('INSERT INTO audit (ts, utente_id, evento, dettaglio) VALUES (?, ?, ?, ?)').bind(ora(), utente ?? '', evento, sano(dettaglio)).run().catch(() => {});
/** Verifica presso LTS (sorgente dell'identità e della revoca) il token di accesso personale: amministratore attivo con Authenticator confermato. Nessun segreto condiviso: solo l'identificatore pubblico del gateway. */
async function verificaLts(env, lts) {
  if (typeof lts !== 'string' || lts.length < 8 || lts.length > 4096 || !/^[\w.~+/-]+=*$/.test(lts)) return { ok: false, motivo: 'credenziale LTS non valida' };
  let r, d; try { r = await fetch(env.LTS_AUTH_URL, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', apikey: env.LTS_AUTH_KEY ?? '', authorization: 'Bearer ' + lts }, body: JSON.stringify({ action: 'session' }), signal: AbortSignal.timeout(8000) }); d = await r.json(); } catch { return { ok: false, motivo: 'LTS non raggiungibile', transitorio: true }; }
  if (!r.ok || d?.active !== true || d.role !== 'admin' || d.mfa_enrolled !== true || d.mfa_verified !== true || typeof d.user_id !== 'string' || !d.user_id) return { ok: false, motivo: 'sessione LTS non valida o Authenticator non confermato' };
  return { ok: true, utente: d.user_id };
}
async function accedi(env, corpo) {
  const { DB } = env, v = await verificaLts(env, corpo?.lts_token); if (!v.ok) return risp(v.transitorio ? 503 : 401, { errore: v.motivo });
  const spazio = typeof corpo?.spazio === 'string' ? corpo.spazio.toLowerCase() : null, prof = spazio ?? String(corpo.profilo || 'base').toLowerCase(), u = await DB.prepare('SELECT id, profili, attivo FROM utenti WHERE id = ?').bind(v.utente).first();
  if (!u || !u.attivo) { await audit(DB, v.utente, 'accesso-negato', 'utente non abilitato'); return risp(403, { errore: 'utente non abilitato a D1' }); }
  let profili; try { profili = JSON.parse(u.profili); } catch { profili = []; }
  const ruolo = spazio && PROFILO.test(spazio) ? (await DB.prepare('SELECT ruolo FROM ruoli WHERE spazio = ? AND utente_id = ? AND attivo = 1').bind(spazio, v.utente).first())?.ruolo ?? null : null;
  if (spazio ? !ruolo : !PROFILO.test(prof) || !profili.includes(prof)) { await audit(DB, v.utente, 'accesso-negato', 'profilo non consentito'); return risp(403, { errore: 'profilo non consentito' }); }
  const t = token(), ts = Date.now();
  await DB.batch([DB.prepare('INSERT INTO sessioni (hash, utente_id, profilo, creata, scade, ultimo_uso, lts_verificato, revocata, ruolo) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)').bind(await hash(t), v.utente, prof, ts, ts + SESSIONE_MS, ts, ts, ruolo), DB.prepare('DELETE FROM sessioni WHERE scade < ? OR revocata = 1 AND ultimo_uso < ?').bind(ts - 86400e3, ts - 86400e3)]);
  await audit(DB, v.utente, 'accesso', prof + (ruolo ? ':' + ruolo : '')); return risp(200, { ok: true, sessione: t, scade: ts + SESSIONE_MS, profilo: prof, ...(ruolo ? { ruolo } : {}), scopo: (await sha('scope|' + (ruolo ? 'S:' + prof : v.utente + '|' + prof))).slice(0, 24) });
}
/** Sessione individuale: hash del token (mai il token), scadenza, revoca, utente ancora abilitato; ogni RIVERIFICA_MS serve una nuova prova LTS (revoca LTS ⇒ sessione chiusa). */
async function sessione(env, req) {
  const a = req.headers.get('authorization') ?? ''; if (!a.startsWith('Bearer ') || a.length < 40 || a.length > 200) return { err: risp(401, { errore: 'non autorizzato' }) };
  const { DB } = env, h = await hash(a.slice(7)), s = await DB.prepare('SELECT s.*, u.attivo, r.ruolo AS attuale, d.id AS disp FROM sessioni s JOIN utenti u ON u.id = s.utente_id LEFT JOIN ruoli r ON s.ruolo IS NOT NULL AND r.spazio = s.profilo AND r.utente_id = s.utente_id AND r.attivo = 1 LEFT JOIN dispositivi d ON d.id = s.utente_id AND d.spazio = s.profilo WHERE s.hash = ?').bind(h).first(), ts = Date.now();
  if (!s || s.revocata || !s.attivo || s.scade < ts || s.ruolo && s.attuale !== s.ruolo) return { err: risp(401, { errore: 'sessione non valida, scaduta o revocata' }) };
  if (!s.disp && ts - s.lts_verificato > RIVERIFICA_MS) return { err: risp(401, { errore: 'rinnovo-lts-richiesto' }) };
  if (ts - s.ultimo_uso > 300e3) await DB.prepare('UPDATE sessioni SET ultimo_uso = ? WHERE hash = ?').bind(ts, h).run();
  return { s: { hash: h, utente: s.utente_id, profilo: s.profilo, ruolo: s.ruolo, scope: s.ruolo ? 'S:' + s.profilo : s.utente_id + '|' + s.profilo } };
}
/** Postazione piazzale senza account LTS: il responsabile (admin) la abilita e riceve un segreto individuale, revocabile, mostrato una sola volta (conservato solo come hash). */
async function accediDispositivo(env, corpo) {
  const { DB } = env, seg = corpo?.segreto; if (typeof seg !== 'string' || !/^[a-f0-9]{64}$/.test(seg)) return risp(401, { errore: 'postazione non valida' });
  const d = await DB.prepare("SELECT d.id, d.spazio FROM dispositivi d JOIN utenti u ON u.id = d.id AND u.attivo = 1 JOIN ruoli r ON r.utente_id = d.id AND r.spazio = d.spazio AND r.attivo = 1 AND r.ruolo = 'piazzale' WHERE d.segreto = ?").bind(await hash(seg)).first();
  if (!d) return risp(401, { errore: 'postazione non abilitata o revocata' });
  const t = token(), ts = Date.now();
  await DB.prepare("INSERT INTO sessioni (hash, utente_id, profilo, creata, scade, ultimo_uso, lts_verificato, revocata, ruolo) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'piazzale')").bind(await hash(t), d.id, d.spazio, ts, ts + SESSIONE_MS, ts, ts).run();
  await audit(DB, d.id, 'accesso-postazione', d.spazio); return risp(200, { ok: true, sessione: t, scade: ts + SESSIONE_MS, profilo: d.spazio, ruolo: 'piazzale', scopo: (await sha('scope|S:' + d.spazio)).slice(0, 24) });
}
/** Gestione dello spazio riservata al responsabile (admin): membri, ruoli, postazioni piazzale. Nessuna modifica dei permessi del Registro. */
async function spazio(env, ses, p, corpo) {
  const { DB } = env;
  if (p === '/v1/spazio' && !corpo) return risp(200, { spazio: ses.profilo, membri: (await DB.prepare('SELECT r.utente_id AS id, u.nome, r.ruolo, r.attivo, d.id IS NOT NULL AS postazione FROM ruoli r JOIN utenti u ON u.id = r.utente_id LEFT JOIN dispositivi d ON d.id = r.utente_id WHERE r.spazio = ? ORDER BY r.ruolo, u.nome').bind(ses.profilo).all()).results });
  if (p === '/v1/spazio/ruolo') {
    const { utente, ruolo } = corpo ?? {}; if (typeof utente !== 'string' || utente === ses.utente || !(ruolo === null || ['admin', 'programmatore', 'piazzale'].includes(ruolo))) return risp(400, { errore: 'utente o ruolo non valido (non si modifica il proprio ruolo)' });
    const u = await DB.prepare('SELECT u.id, d.id AS disp FROM utenti u LEFT JOIN dispositivi d ON d.id = u.id WHERE u.id = ?').bind(utente).first(); if (!u) return risp(404, { errore: 'utente non abilitato a D1' });
    if (u.disp && ruolo && ruolo !== 'piazzale') return risp(400, { errore: 'una postazione può avere solo il ruolo piazzale' });
    await DB.batch(ruolo ? [/* Cambio effettivo: chiuse TUTTE le sessioni di ruolo, anche quelle scritte da un accesso già in corso durante il cambio precedente. */ DB.prepare('UPDATE sessioni SET revocata = 1 WHERE utente_id = ?1 AND profilo = ?2 AND ruolo IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ruoli WHERE spazio = ?2 AND utente_id = ?1 AND attivo = 1 AND ruolo = ?3)').bind(utente, ses.profilo, ruolo), DB.prepare('INSERT INTO ruoli (spazio, utente_id, ruolo, attivo) VALUES (?, ?, ?, 1) ON CONFLICT (spazio, utente_id) DO UPDATE SET ruolo = excluded.ruolo, attivo = 1').bind(ses.profilo, utente, ruolo)]
      : [DB.prepare('UPDATE ruoli SET attivo = 0 WHERE spazio = ? AND utente_id = ?').bind(ses.profilo, utente), DB.prepare('UPDATE sessioni SET revocata = 1 WHERE utente_id = ? AND profilo = ? AND ruolo IS NOT NULL').bind(utente, ses.profilo)]);
    await audit(DB, ses.utente, ruolo ? 'ruolo-assegnato' : 'ruolo-revocato', utente.slice(0, 40) + ' ' + (ruolo ?? '')); return risp(200, { ok: true });
  }
  if (p === '/v1/spazio/postazione') {
    const nome = String(corpo?.nome ?? '').trim().slice(0, 60); if (!nome) return risp(400, { errore: 'nome postazione richiesto' });
    const id = 'disp-' + token().slice(0, 24), seg = token();
    await DB.batch([DB.prepare("INSERT INTO utenti (id, nome, profili, attivo) VALUES (?, ?, '[]', 1)").bind(id, nome), DB.prepare("INSERT INTO ruoli (spazio, utente_id, ruolo, attivo) VALUES (?, ?, 'piazzale', 1)").bind(ses.profilo, id), DB.prepare('INSERT INTO dispositivi (id, spazio, segreto, creato_da, creato) VALUES (?, ?, ?, ?, ?)').bind(id, ses.profilo, await hash(seg), ses.utente, ora())]);
    await audit(DB, ses.utente, 'postazione-creata', id); return risp(200, { ok: true, id, segreto: seg });
  }
  return risp(404, { errore: 'percorso inesistente' });
}
async function rinnova(env, req, corpo) {
  const { DB } = env, a = req.headers.get('authorization') ?? '', h = a.startsWith('Bearer ') ? await hash(a.slice(7)) : '', s = await DB.prepare('SELECT s.*, u.attivo FROM sessioni s JOIN utenti u ON u.id = s.utente_id WHERE s.hash = ?').bind(h).first(), ts = Date.now();
  if (!s || s.revocata || !s.attivo || s.scade < ts) return risp(401, { errore: 'sessione non valida, scaduta o revocata' });
  const v = await verificaLts(env, corpo?.lts_token);
  if (!v.ok || v.utente !== s.utente_id) { if (!v.transitorio) { await DB.prepare('UPDATE sessioni SET revocata = 1 WHERE utente_id = ?').bind(s.utente_id).run(); await audit(DB, s.utente_id, 'revoca-lts', 'verifica LTS fallita'); } return risp(v.transitorio ? 503 : 401, { errore: v.motivo ?? 'identità LTS non corrispondente' }); }
  await DB.prepare('UPDATE sessioni SET lts_verificato = ?, ultimo_uso = ? WHERE hash = ?').bind(ts, ts, h).run(); return risp(200, { ok: true });
}

export default {
  async fetch(req, env0) {
    if (env0.D1_ATTIVO !== '1') return risp(503, { errore: 'D1 disabilitato: attivazione consentita solo dopo il GO indipendente' });
    if (!env0.DB || !env0.LTS_AUTH_URL || !/^https:\/\//.test(env0.LTS_AUTH_URL) && !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(env0.LTS_AUTH_URL)) return risp(503, { errore: 'configurazione incompleta' });
    const url = new URL(req.url), origine = req.headers.get('origin'), cors = origine && origine === env0.ORIGINE_CONSENTITA ? { 'access-control-allow-origin': origine, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST', 'access-control-expose-headers': 'x-d1-righe, x-d1-query, retry-after', vary: 'origin' } : {};
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const cnt = { l: 0, s: 0, q: 0 }, env = { ...env0, DB: contabile(env0.DB, cnt) }, p = url.pathname;
    const conCors = r => { for (const [k, v] of Object.entries(cors)) r.headers.set(k, v); return r; };
    let r; try { r = await instrada(req, env, url, p, cnt); } catch (e) { r = risp(500, { errore: 'errore interno' }); }
    try { await contaQuota(env0.DB, 1, cnt.l, cnt.s + 3); r.headers.set('x-d1-righe', cnt.l + '/' + (cnt.s + 3)); r.headers.set('x-d1-query', String(cnt.q + 1)); } catch {}
    return conCors(r);
  },
};
async function instrada(req, env, url, p) {
  let corpo = null; if (req.method === 'POST') { const testo = await req.text(); if (testo.length > MAX_CORPO) return risp(413, { errore: 'corpo troppo grande' }); try { corpo = JSON.parse(testo); } catch { return risp(400, { errore: 'JSON non valido' }); } }
  if (req.method === 'POST' && p === '/v1/auth/login') return accedi(env, corpo);
  if (req.method === 'POST' && p === '/v1/auth/rinnova') return rinnova(env, req, corpo);
  if (req.method === 'POST' && p === '/v1/auth/postazione') return accediDispositivo(env, corpo);
  const { s: ses, err } = await sessione(env, req); if (err) return err; const DB = env.DB;
  if (req.method === 'POST' && p === '/v1/auth/logout') { await DB.prepare('UPDATE sessioni SET revocata = 1 WHERE hash = ?').bind(ses.hash).run(); await audit(DB, ses.utente, 'uscita'); return risp(200, { ok: true }); }
  if (p.startsWith('/v1/spazio') && ses.ruolo === 'admin') return spazio(env, ses, p, req.method === 'POST' ? corpo : null);
  if (VIETATO[ses.ruolo]?.test(p) || !ses.ruolo && p.startsWith('/v1/spazio')) { await audit(DB, ses.utente, 'ruolo-negato', ses.ruolo + ' ' + p); return risp(403, { errore: 'operazione non consentita al ruolo ' + ses.ruolo }); }
  const q = perc(await quotaOggi(DB)), scrittura = req.method === 'POST' && !['/v1/ripristino/annulla', '/v1/manutenzione'].includes(p);
  if (scrittura && (q.righe_scritte >= SOGLIA_BLOCCO || q.richieste >= SOGLIA_BLOCCO)) return risp(429, { errore: 'quota gratuita quasi esaurita: scritture sospese', quota: q }, { 'retry-after': '3600' });
  if (scrittura) { const b = await archivioByte(DB); if (b != null && b >= limiteArchivio(env) * SOGLIA_BLOCCO) return risp(507, { errore: 'archivio D1 quasi pieno (limite 500 MB per database): scritture sospese', archivio_byte: b }); }
  if (req.method === 'GET' && (p === '/v1/pull' || p === '/v1/riepilogo') && q.righe_lette >= SOGLIA_BLOCCO) return risp(429, { errore: 'quota gratuita quasi esaurita: letture sospese', quota: q }, { 'retry-after': '3600' });
  if (req.method === 'GET') {
    if (p === '/v1/pull') return pull(env, ses, url);
    if (p === '/v1/riepilogo') return risp(200, await riepilogo(DB, ses.scope));
    if (p === '/v1/quota') { const u = await quotaOggi(DB), pc = perc(u), b = await archivioByte(DB); return risp(200, { giorno: oggi(), usati: u, limiti: LIMITI, percentuali: pc, archivio_byte: b, archivio_limite: limiteArchivio(env), archivio_perc: b == null ? null : +(b / limiteArchivio(env)).toFixed(6), stato: statoQuota(b == null ? pc : { ...pc, archivio: b / limiteArchivio(env) }) }); }
    if (p === '/v1/backup') return risp(200, (await DB.prepare('SELECT id, ts, motivo, sum, righe, parti, tipo, base_id, a_seq FROM backup WHERE profilo = ? ORDER BY id DESC').bind(ses.scope).all()).results);
    const m = /^\/v1\/backup\/(\d+)\/verifica$/.exec(p); if (m) { const c = await catena(DB, ses.scope, +m[1]); return c.errore ? risp(409, { ok: false, errore: c.errore }) : risp(200, { ok: true, anelli: c.catena.length, righe: c.catena.at(-1).righe, sum: c.catena.at(-1).sum }); }
  } else if (req.method === 'POST') {
    if (p === '/v1/push') return push(env, ses, corpo);
    if (p === '/v1/backup') {
      /** V6.2.1: con `opid` il backup è idempotente: un nuovo tentativo dopo una risposta persa restituisce lo stesso backup invece di crearne un altro. */
      const op = typeof corpo?.opid === 'string' && corpo.opid.length >= 8 && corpo.opid.length <= 60 ? ses.scope + '|backup:' + corpo.opid : null, gia = op && await DB.prepare('SELECT esito FROM operazioni WHERE opid = ?').bind(op).first(); if (gia) return risp(200, { ...JSON.parse(gia.esito), replay: true });
      const e = { ok: true, ...(await creaBackup(DB, ses.scope, 'manuale', corpo?.completo === true)) }; if (op) await DB.prepare("INSERT OR IGNORE INTO operazioni (opid, client, ts, esito) VALUES (?, 'backup', ?, ?)").bind(op, ora(), JSON.stringify(e)).run(); return risp(200, e);
    }
    if (p === '/v1/ripristino/inizia') { await audit(DB, ses.utente, 'ripristino-inizio', String(corpo?.id)); return ripInizia(env, ses, corpo); }
    if (p === '/v1/ripristino/blocco') return ripBlocco(env, ses, corpo);
    if (p === '/v1/ripristino/convalida') { await audit(DB, ses.utente, 'ripristino-convalida', String(corpo?.rid)); return ripConvalida(env, ses, corpo); }
    if (p === '/v1/ripristino/annulla') return ripAnnulla(env, ses, corpo);
    if (p === '/v1/manutenzione') return manutenzione(env, ses);
  }
  return risp(404, { errore: 'percorso inesistente' });
}
