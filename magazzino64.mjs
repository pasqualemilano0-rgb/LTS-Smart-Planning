/** V6.4 SMART CONTAINER POOL — dominio del Magazzino (funzioni pure, nessuna posizione né GPS). Il container resta UNO nel catalogo esistente: `mag` = permanenza corrente {ciclo, n, rev, fase, intento, pren}, `magCicli` = permanenze chiuse. Stato fisico, intenzione, prenotazione e autorizzazione sono distinti; la prenotazione vale solo se il viaggio vivo la conferma. */
import { validateIso6346, normContainer, addEvent, setStato, recoveryTrip, risk, tsOf, inMagazzino } from './containers.js';
import { reuseEval, dirOf } from './flow.js';
import { travel, normalizeTrip, validateTrip, compat, evaluate, hm, DEFAULTS } from './engine.js';
import { isOpen, isStruct, orarioPiazzaleDichiarato } from './terminals.js';
import { tomba } from './lavoro.js';
import { routeCost } from './truck.js';

export { inMagazzino };
export class ErroreMag extends Error { constructor(m, extra = {}) { super(m); this.mag = true; Object.assign(this, extra); } }
export const no = (m, x) => { throw new ErroreMag(m, x); }, nz = s => String(s ?? '').trim().toUpperCase(), uuid = () => globalThis.crypto.randomUUID();
const minDi = v => (v ? tsOf(String(v).slice(0, 10), String(v).slice(11, 16)) : null);
export const FONTI_ACC = Object.freeze(['Conferma manuale', 'Porti LTS', 'Comunicazione della compagnia', 'Comunicazione del terminal']);
const CAMPI = { compagnia: 'compagnia', formato: 'formato', scadenzaRiconsegna: 'scadenza', condizioni: 'condizioni', riconsegnaA: 'terminal di restituzione', streetTurn: 'autorizzazione' };
export const INTENTI = { riutilizzo: 'Riutilizzo', riconsegna: 'Riconsegna' };
/** Etichetta del collegamento viaggio–container (gli intenti del vuoto più i due flussi dei pieni). */
export const TIPI_MAG = { ...INTENTI, consegna: 'Consegna import', porto: 'Lavorato Porto' };
const PROPRI = ['riconsegna', 'porto']; // viaggi nati dal magazzino: annullati con la prenotazione
const STATO_INT = { riutilizzo: 'vuoto_disponibile', riconsegna: 'vuoto_da_riconsegnare' };

/** Versione valida di ogni container: ultima scritta, ma mai una permanenza più vecchia (ciclo, revisione) di una già nota: importazioni e unioni non riportano indietro il magazzino. */
export function teste(obs) {
  const m = new Map(), r = d => [d?.mag?.n ?? 0, d?.mag?.rev ?? 0];
  for (const o of obs) { if (o.tipo !== 'container' || o.annullata) continue; const p = m.get(o.cid), [a, b] = r(p), [c, d] = r(o.dati); if (!p || c > a || (c === a && d >= b)) m.set(o.cid, o.dati); }
  return [...m.values()].filter(c => c?.numero);
}
export const testa = (obs, numero) => teste(obs.filter(o => o.cid === numero))[0] ?? null;

const vivi = S => [...S.trips, ...(S.sospesi ?? [])];
export const attivi = (S, numero) => vivi(S).filter(t => t.container === numero && t.esec !== 'completato');
/** Viaggio che impegna la permanenza corrente (uno solo). */
export const prenotato = (c, S) => { const a = attivi(S, c.numero).filter(t => t.mag64?.ciclo === c.mag?.ciclo); return a.find(t => t.uid === c.mag?.pren?.uid) ?? a[0] ?? null; };
const consumato = (c, S) => vivi(S).find(t => t.container === c.numero && t.esec === 'completato' && t.mag64?.ciclo === c.mag?.ciclo);
export const categoria = (c, S) => (!c.mag ? null : !inMagazzino(c) || consumato(c, S) ? 'usciti' : c.mag.fase === 'scarico' ? 'scarico' : prenotato(c, S) ? 'riservati' : c.mag.fase === 'pieno' ? (c.direzione === 'export' ? 'export' : 'consegna') : c.mag.intento === 'riconsegna' ? 'riconsegna' : 'disponibili');
export const CATEGORIE = [['scarico', 'In scarico'], ['disponibili', 'Vuoti disponibili'], ['riconsegna', 'Da riconsegnare'], ['consegna', 'Pieni import'], ['export', 'Pieni export'], ['riservati', 'Riservati'], ['usciti', 'Usciti / storico']];
export const saldo = (list, S) => { const o = Object.fromEntries(CATEGORIE.map(([k]) => [k, 0])); for (const c of list) { const k = categoria(c, S); if (k) o[k]++; } return { ...o, presenti: o.consegna + o.export + o.scarico + o.disponibili + o.riconsegna + o.riservati }; };
export const ignoti = c => [!c.compagnia && 'compagnia', !c.formato && 'formato', !c.condizioni && 'condizioni', !autorizzato(c) && 'autorizzazione al riutilizzo', !c.riconsegnaA && 'terminal di restituzione', !c.scadenzaRiconsegna && 'scadenza'].filter(Boolean);
export const autorizzato = c => !!(c.streetTurn?.autorizzato && String(c.streetTurn.riferimento || '').trim());

/** Ogni cambio di fase, destinazione o prenotazione revoca «Pronto su rimorchio». */
const tocca = (c, patch, ev, nota, now) => addEvent({ ...c, mag: { ...c.mag, ...(c.mag.pronto && ['fase', 'intento', 'pren'].some(k => k in patch) ? { pronto: null } : {}), ...patch, rev: c.mag.rev + 1 } }, 'Magazzino: ' + ev, nota, now);
const presente = c => (inMagazzino(c) ? c : no('Il container non è in magazzino.'));
const libero = (c, S, extra = '') => { const v = consumato(c, S) ?? attivi(S, c.numero)[0]; if (v) no(`Il container è ${v.esec === 'completato' ? 'già uscito con' : 'nel'} viaggio ${v.id}${extra || ': liberalo prima.'}`); return c; };
const iniziato = t => t.esec && no(`Il viaggio ${t.id} è già ${t.esec === 'completato' ? 'completato' : 'iniziato'}: nessuna modifica automatica. Correggi prima lo stato del viaggio in Viaggi.`);
const intatto = (S, t) => { if (!S.trips.some(x => x.uid === t.uid)) no(`Il viaggio ${t.id} contiene dati LTS sospesi: collega LTS prima di modificarlo.`); };
/** Effetto sul viaggio quando si libera la prenotazione: la riconsegna nata dal magazzino si annulla, l'ordine del cliente resta e perde solo il container. */
const rilascio = t => (PROPRI.includes(t.mag64.tipo) ? { elimina: [t.uid] } : { modifica: [{ uid: t.uid, patch: t.mag64.ritiroPrima !== undefined && t.ritiro === t.mag64.magazzino ? { ritiro: t.mag64.ritiroPrima } : {}, togli: ['container', 'mag64'] }] });
export const conseguenza = t => (PROPRI.includes(t.mag64.tipo) ? `Il viaggio di ${t.mag64.tipo === 'porto' ? 'consegna al porto' : 'riconsegna'} ${t.id} (${t.data} ${t.ora}) sarà annullato.` : `L’ordine ${t.id} (${t.cliente || 'cliente'} ${t.data} ${t.ora}) resta in Viaggi, senza container e con il ritiro precedente.`) + ' La programmazione andrà rigenerata.';
const libera = (c, S, conferma) => { const t = prenotato(c, S); if (!t) return null; iniziato(t); intatto(S, t); if (!conferma) no(conseguenza(t), { conferma: true }); return { t, viaggi: rilascio(t) }; };

/** Operazioni: (container corrente, stato, argomenti, contesto) → { c: nuovo container, viaggi: effetti sui viaggi, msg }. Un errore non modifica nulla. */
export const OPS = {
  ingresso(c, S, a, { now }) {
    const v = validateIso6346(a.numero); if (!v.ok) no('Numero container: ' + v.motivo); if (inMagazzino(c) && !consumato(c, S)) no(v.numero + ' è già in magazzino.'); if (c?.stato === 'bloccato') no('Container bloccato: sbloccalo prima nella scheda Container.');
    const ex = a.flusso === 'export', pieno = ex || a.flusso === 'consegna', o = vivi(S).filter(t => t.container === v.numero && !t.mag64?.uscita && (ex ? t.deposito68 : t.esec !== 'completato')).at(-1); if (a.flusso && !pieno && a.flusso !== 'scarico') no('Flusso non valido.');
    const chiuso = !c || c.mag || ['riconsegnato', 'completato'].includes(c.stato), base = chiuso ? { compagnia: c?.compagnia, formato: c?.formato, storico: c?.storico } : c, t = consumato(c ?? {}, S);
    const cicli = [...(c?.magCicli ?? []), ...(c?.mag ? [{ ...c.mag, ...(t ? { esito: 'uscito con ' + t.id } : {}) }] : [])], mag = { ciclo: uuid(), n: (c?.mag?.n ?? 0) + 1, rev: 1, fase: pieno ? 'pieno' : 'scarico', intento: null, ingresso: now, vuoto: null, uscita: null, pren: null, ...(ex ? { booking: o?.booking || nz(a.booking) || undefined, da: o?.id, acc: o?.acc68 ? { stato: o.acc68.stato, fonte: o.acc68.fonte, ts: o.acc68.ts } : null, porto: o?.deposito68?.porto } : {}) };
    const { errori, rec } = normContainer({ ...base, compagnia: a.compagnia?.trim() || base.compagnia || o?.compagnia || '', formato: a.formato || base.formato || o?.formato || '', numero: v.numero, direzione: ex ? 'export' : 'import', pienoVuoto: 'pieno', stato: pieno ? 'pieno_piazzale' : 'in_scarico', posizione: undefined, sganciatoPresso: undefined, disponibilePerAggancio: undefined, prontoConfermato: undefined, mag, magCicli: cicli }); if (errori.length) no(errori.join('; '));
    return { c: addEvent(rec, 'Magazzino: ' + (ex ? 'pieno export in ingresso' : pieno ? 'pieno import in ingresso' : 'in scarico'), c ? 'permanenza n. ' + mag.n : 'inserimento manuale', now), msg: v.numero + (ex ? ' al piazzale: pieno export.' : pieno ? ' al piazzale: pieno import da consegnare.' : ' in scarico.') };
  },
  vuoto(c, S, a, { now }) {
    presente(c); if (c.mag.fase === 'pieno') no(c.direzione === 'export' ? 'È un pieno export: non si scarica qui.' : 'Prima sposta il container in scarico.'); if (a.si === (c.mag.fase === 'vuoto')) return null;
    if (a.si) return { c: tocca(setStato({ ...c, pienoVuoto: 'vuoto' }, STATO_INT.riutilizzo, {}, '', now), { fase: 'vuoto', intento: 'riutilizzo', vuoto: now }, 'vuoto, disponibile per riutilizzo', '', now), msg: c.numero + ' vuoto: disponibile per i prossimi riutilizzi.' };
    if (consumato(c, S) || prenotato(c, S)) libero(c, S);
    return { c: tocca({ ...c, stato: 'in_scarico', pienoVuoto: 'pieno' }, { fase: 'scarico', intento: null, vuoto: null, pren: null }, 'correzione, di nuovo in scarico', '', now), msg: c.numero + ' riportato in scarico.' };
  },
  intento(c, S, a, { now }) {
    presente(c); if (c.mag.fase !== 'vuoto') no('Prima segna il container Vuoto.'); if (!INTENTI[a.intento]) no('Destinazione non valida.'); if (c.mag.intento === a.intento) return null; const x = consumato(c, S); if (x) iniziato(x);
    const l = libera(c, S, a.conferma);
    return { c: tocca(setStato(c, STATO_INT[a.intento], {}, '', now), { intento: a.intento, pren: null }, INTENTI[c.mag.intento] + ' → ' + INTENTI[a.intento], l ? 'prenotazione ' + l.t.id + ' liberata' : '', now), viaggi: l?.viaggi, msg: c.numero + ': ' + (a.intento === 'riconsegna' ? 'proposta di riconsegna pronta da confermare.' : 'di nuovo disponibile per riutilizzo.') };
  },
  rilascia(c, S, a, { now }) { presente(c); const l = libera(c, S, a.conferma); if (!l) return c.mag.pren ? { c: tocca(c, { pren: null }, 'prenotazione decaduta', 'viaggio ' + c.mag.pren.id + ' eliminato o scollegato', now), msg: c.numero + ': prenotazione decaduta, container di nuovo libero.' } : null; return { c: tocca(c, { pren: null }, 'prenotazione annullata', l.t.id, now), viaggi: l.viaggi, msg: c.numero + ': prenotazione ' + l.t.id + ' annullata.' }; },
  riserva(c, S, a, x) {
    const t = S.trips.find(y => y.uid === a.uid) ?? no('Viaggio non trovato.'), r = valutaRiuso(presente(c), t, S, x); if (r.blocchi.length) no('Riutilizzo non possibile: ' + r.blocchi.join('; ') + '.'); if (r.avvisi.length && !a.conferma) no('Da verificare: ' + r.avvisi.join('; ') + '.', { conferma: true });
    return { c: tocca(c, { pren: { uid: t.uid, id: t.id, tipo: 'riutilizzo', ts: x.now } }, 'riservato per riutilizzo', t.id + ' · autorizzazione ' + c.streetTurn.riferimento, x.now), viaggi: { modifica: [{ uid: t.uid, patch: r.patch, togli: [] }] }, msg: `${c.numero} riservato all’ordine ${t.id}.` };
  },
  riconsegna(c, S, a, x) {
    const r = valutaRiconsegna(presente(c), a, S, x); if (r.blocchi.length) no('Riconsegna non programmabile: ' + r.blocchi.join('; ') + '.'); if (r.avvisi.length && !a.conferma) no('Da verificare: ' + r.avvisi.join('; ') + '.', { conferma: true });
    let n = +S.seq || 1; const id = () => 'R' + String(n).padStart(4, '0'); while (vivi(S).some(t => t.id === id())) n++; const t = { ...r.trip, id: id(), uid: a.uid ?? uuid(), uv: 2 };
    return { c: tocca({ ...c, riconsegnaA: t.riconsegna }, { pren: { uid: t.uid, id: t.id, tipo: 'riconsegna', ts: x.now } }, 'riconsegna confermata', t.id + ' ' + t.data + ' ' + t.ora, x.now), viaggi: { aggiungi: [t], seq: n + 1 }, msg: `Viaggio di riconsegna ${t.id} creato per ${c.numero}: genera la programmazione per assegnarlo.` };
  },
  uscita(c, S, a, { now }) {
    presente(c); if (c.mag.fase === 'scarico') no('Il container è ancora in scarico.'); const t = prenotato(c, S); if (!t) libero(c, S); const tipo = t?.mag64.tipo ?? c.mag.intento ?? (c.direzione === 'export' ? 'porto' : 'consegna'), P = statoPronto(c, S, now);
    if (c.mag.fase === 'pieno' && !t) no('Pieno senza viaggio collegato: assegnalo prima dell’uscita.');
    if (!a.conferma) no(t ? `${P.ok ? '' : c.numero + ' non risulta pronto su rimorchio. '}Confermi l’uscita effettiva di ${c.numero} con il viaggio ${t.id}?` : `Nessun viaggio collegato: confermi che ${c.numero} è già uscito (${TIPI_MAG[tipo].toLowerCase()})?`, { conferma: true });
    return { c: tocca(setStato(c, t ? 'in_viaggio' : tipo === 'riconsegna' ? 'riconsegnato' : 'completato', {}, '', now), { fase: 'uscito', uscita: now, dopo: c.mag.fase, esito: TIPI_MAG[tipo] + (t ? ' con ' + t.id : ' senza viaggio registrato') }, 'uscita confermata', t?.id ?? 'senza viaggio registrato', now), msg: c.numero + ' uscito dal magazzino.' };
  },
  annullaUscita(c, S, a, { now }) {
    if (c?.mag?.fase !== 'uscito') no('Nessuna uscita da annullare.'); const x = consumato(c, S), t = prenotato(c, S); if (x) iniziato(x); if (t) iniziato(t); else libero(c, S); if (!a.conferma) no(`Correggere l’uscita di ${c.numero}? Tornerà in magazzino${t ? ', riservato a ' + t.id : ''}.`, { conferma: true });
    return { c: riapri(c, t, now), msg: c.numero + ' di nuovo in magazzino.' };
  },
  annulla(c, S, a, { now }) { presente(c); if (consumato(c, S) || prenotato(c, S)) libero(c, S); if (!a.conferma) no(`Annullare l’inserimento di ${c.numero}? Resterà nello storico.`, { conferma: true }); return { c: tocca({ ...c, stato: 'completato' }, { fase: 'annullato', uscita: now, pren: null, esito: 'inserimento annullato' }, 'inserimento annullato', '', now), msg: c.numero + ': inserimento annullato.' }; },
  modifica(c, S, a, { now }) {
    presente(c); const n = { compagnia: (a.compagnia ?? '').trim(), formato: a.formato || '', scadenzaRiconsegna: a.scadenzaRiconsegna || '', condizioni: a.condizioni || '', riconsegnaA: a.riconsegnaA || undefined, streetTurn: a.st ? { autorizzato: true, riferimento: String(a.stRif || '').trim() } : undefined }, { errori, rec } = normContainer({ ...c, ...n }); if (errori.length) no(errori.join('; '));
    const J = v => JSON.stringify(v ?? ''), diff = Object.keys(n).filter(k => J(rec[k]) !== J(c[k])); if (!diff.length) return null; const t = prenotato(c, S); if (t && diff.some(k => k !== 'scadenzaRiconsegna')) no(`Container riservato a ${t.id}: puoi cambiare solo la scadenza. Annulla prima la prenotazione.`);
    return { c: tocca(rec, {}, 'dati aggiornati', diff.map(k => CAMPI[k]).join(', '), now), msg: c.numero + ' aggiornato.' };
  }
};
const riapri = (c, t, now) => { const pieno = c.mag.dopo === 'pieno', tp = t?.mag64.tipo ?? c.mag.intento ?? (pieno ? 'consegna' : 'riutilizzo'), i = pieno ? null : tp; return tocca({ ...c, ...(c.mag.prima ? { direzione: c.mag.prima.direzione, riconsegnaA: c.mag.prima.riconsegnaA, sganciatoPresso: undefined, posizione: undefined } : {}), stato: pieno ? 'pieno_piazzale' : STATO_INT[i] }, { prima: undefined, dopo: undefined, ...(pieno ? {} : { booking: undefined }), fase: pieno ? 'pieno' : 'vuoto', intento: i, uscita: null, esito: undefined, pren: t ? { uid: t.uid, id: t.id, tipo: tp, ts: now } : null }, 'correzione, uscita annullata', t?.id ?? '', now); };
/** Viaggio completato (o completamento annullato): container aggiornato nella stessa unità di lavoro; null se la permanenza è già un'altra. */
export const chiudiConViaggio = (c, t, now = Date.now()) => (c.mag?.ciclo !== t.mag64?.ciclo ? null : tocca(t.tipo === 'sgancio' ? { ...c, stato: 'sganciato_cliente', direzione: t.mag64.tipo === 'consegna' ? 'import' : 'export', sganciatoPresso: t.destinazione, posizione: t.destinazione, riconsegnaA: t.riconsegna || undefined } : { ...c, stato: 'riconsegnato' }, { ...(t.tipo === 'sgancio' ? { prima: { direzione: c.direzione, riconsegnaA: c.riconsegnaA }, booking: t.booking } : {}), dopo: c.mag.dopo ?? c.mag.fase, fase: 'uscito', uscita: c.mag.uscita ?? now, pren: { uid: t.uid, id: t.id, tipo: t.mag64.tipo, ts: c.mag.pren?.ts ?? now }, esito: TIPI_MAG[t.mag64.tipo] + ' con ' + t.id + (t.tipo === 'sgancio' ? ', sganciato dal cliente' : '') }, t.tipo === 'sgancio' ? t.mag64.tipo === 'consegna' ? 'sganciato dal cliente, recupero da programmare' : 'sganciato dal cliente, consegna al porto da programmare' : 'viaggio completato', t.id, now));
export const riapriConViaggio = (c, t, now = Date.now()) => (c.mag?.ciclo !== t.mag64?.ciclo || c.mag.fase !== 'uscito' || c.stato !== (t.tipo === 'sgancio' ? 'sganciato_cliente' : 'riconsegnato') ? null : riapri(c, t, now));

const bloccato = (S, t) => !!(S.locks?.[t.id] || (S.approval && S.conf53?.[t.id])), motivi = e => e.map(x => x[1]);
const autisti = (t, x) => (!x.drivers?.length ? ['nessun autista in anagrafica'] : !x.drivers.some(d => compat({ ...d, formati: d.formati ?? [] }, t)) ? ['nessun autista abilitato a formato e compagnia'] : []);
const magOk = (x, b) => { const l = x.magazzino && x.env.loc[x.magazzino]; if (!l) b.push('riferimento del magazzino non configurato'); return l; };
/** Tempi reali delle tappe con il motore del pianificatore (stesse regole e pause), nel caso più favorevole: autista già in magazzino. Sgancio: il viaggio finisce dal cliente, il porto è un viaggio futuro (qui solo il limite minimo). Arrivo impossibile = blocco; dato mancante o operazione che termina oltre = conferma. */
function tempi(n, x, scad, tardi) {
  const b = [], av = [], cfg = x.cfg ?? DEFAULTS, ora = Math.floor(x.now / 6e4) - new Date(x.now).getTimezoneOffset(), z = n.acc?.z, fine = x.env.loc[n.riconsegna], sg = n.tipo === 'sgancio', e = evaluate({ base: x.magazzino, formati: [n.formato] }, [sg ? { ...n, acc: null } : n], x.env, cfg), lim = [['cut-off della nave', z], ...scad.map(([k, v]) => ['scadenza (' + k + ')', v])];
  if (n.start < ora) av.push('orario di partenza già trascorso'); if (z != null && z < ora) b.push('cut-off della nave già scaduto');
  if (sg) av.push(`sgancio presso ${x.env.loc[n.destinazione].nome}: la consegna al porto è un viaggio futuro ${fine ? 'verso ' + fine.nome + ' ' : 'senza terminal indicato, '}da programmare; arrivo, orari e cut-off non verificati`);
  if (!e.ok) { (e.code === 'PERCORRENZA' ? av : b).push(e.reason.replace(/ \+\d+g/g, '') + (e.code === 'PERCORRENZA' ? ': arrivo, orari e scadenze non verificabili' : '')); for (const [k, v] of lim) if (v != null && n.start > v) b.push('partenza oltre: ' + k); return { b, av }; }
  const arrivi = e.seg.filter(s => s.k.startsWith('guida')).map(s => [s.b, s.to]), arrivo = arrivi.at(-1)?.[1] ?? n.start, termine = e.per[0].end;
  for (const [id, m] of arrivi) { const l = x.env.loc[id]; if (id !== x.magazzino && isStruct(l) && (l.orari ? isOpen(l, m).noData : !cfg.portHours?.[l.porto])) av.push('orari di ' + l.nome + ' non disponibili'); }
  for (const s of e.seg) if (s.k === 'servizio') { const l = x.env.loc[s.a], o = isOpen(l, s.to); if (!o.ok) av.push(`operazione presso ${l.nome} fino alle ${hm(s.to % 1440)}: ${o.why}`); }
  if (sg) { const m = fine ? travel(x.env, n.destinazione, n.riconsegna) : null, min = termine + (m ?? 0); for (const [k, v] of lim) if (v != null && min > v) b.push(`${k} non rispettabile: ${m == null ? 'sgancio terminato alle' : 'arrivo a ' + fine.nome + ' non prima delle'} ${hm(min % 1440)}`); return { b, av: [...new Set(av)] }; }
  if (z != null && termine > z) av.push(`consegna a ${fine.nome} completata alle ${hm(termine % 1440)}, dopo il cut-off`);
  for (const [k, v] of scad) if (v != null) { if (arrivo > v) tardi(b, av).push(`arrivo a ${fine.nome} alle ${hm(arrivo % 1440)} oltre la scadenza (${k})`); else if (termine > v) av.push(`consegna a ${fine.nome} completata oltre la scadenza (${k})`); }
  return { b, av: [...new Set(av)] };
}
/** Accettazione nave: per ogni campo prevale il dato del booking, poi quello del viaggio. */
const accettazione = (t, x) => { const v = x.finestra?.(t) ?? x.navi?.[t.booking], a = { apertura: v?.apertura || t.accettazione?.apertura || null, cutoff: v?.cutoff || t.accettazione?.cutoff || null }; return a.apertura || a.cutoff ? a : null; };
/** Riutilizzo su un ordine EXPORT esistente: stesse regole Street Turn, con autorizzazione reale obbligatoria. */
export function valutaRiuso(c, t, S, x) {
  const b = [], av = [], acc = accettazione(t, x); magOk(x, b);
  if (!inMagazzino(c) || c.mag.fase !== 'vuoto') b.push('container non ancora vuoto'); else if (c.mag.intento !== 'riutilizzo') b.push('container destinato alla riconsegna');
  const occ = consumato(c, S) ?? attivi(S, c.numero)[0]; if (occ) b.push('container già nel viaggio ' + occ.id);
  if (t.esec) b.push('viaggio già iniziato'); if (t.container) b.push('viaggio con container già assegnato'); if (bloccato(S, t)) b.push('ordine confermato: sbloccalo o rigenera la programmazione');
  b.push(...reuseEval({ operazione: 'scarico', container: c.numero, compagnia: c.compagnia, formato: c.formato }, t, { byNum: { [c.numero]: c }, carrierAllows: x.carrierAllows }).motivi.filter(m => !/dei due viaggi/.test(m)));
  if (!c.scadenzaRiconsegna) av.push('scadenza di riconsegna non nota'); if (!acc?.cutoff) av.push('cut-off della nave non noto'); if (!acc?.apertura) av.push('apertura accettazione non nota');
  const patch = { container: c.numero, ritiro: x.magazzino, mag64: { ciclo: c.mag?.ciclo, tipo: 'riutilizzo', magazzino: x.magazzino, ritiroPrima: t.ritiro } }, n = normalizeTrip({ ...t, ...patch, accettazione: acc });
  if ((acc?.apertura && n.acc.a == null) || (acc?.cutoff && n.acc.z == null)) b.push('finestra di accettazione non leggibile');
  if (x.fermo?.(t) || x.fermo?.({ ...t, ...patch })) b.push('cliente o sede rimossi dal catalogo aziendale');
  if (x.env.loc[x.magazzino]) { const v = motivi(validateTrip(n, x.env)); b.push(...v); if (!v.length) { const r = tempi(n, x, [['riconsegna', minDi(c.scadenzaRiconsegna)], ['scadenza portuale', minDi(c.scadenzaPortuale)]], b => b); b.push(...r.b); av.push(...r.av); } }
  const a = autisti(n, x); (x.drivers?.length ? b : av).push(...a);
  return { t, blocchi: [...new Set(b)], avvisi: av, patch, ...risparmio(c, t, x) };
}
/** Evitabile = riconsegna del vuoto + ritiro alternativo − tratta diretta dal magazzino. Solo valori noti: null = non misurabile. */
export function risparmio(c, t, x) {
  const M = x.magazzino, tre = f => { const v = [f(M, c.riconsegnaA), f(t.ritiro, t.destinazione), f(M, t.destinazione)]; return !M || !c.riconsegnaA || !t.ritiro || v.some(y => y == null) ? null : Math.round((v[0] + v[1] - v[2]) * 10) / 10; };
  const minuti = tre((a, b) => travel(x.env, a, b)), km = x.km ? tre(x.km) : null, k = x.costi ?? {}, p = km > 0 && k.consumoVuoto && k.prezzoGasolio ? routeCost({ kmPieno: 0, kmVuoto: km, consumoPieno: k.consumoPieno ?? k.consumoVuoto, consumoVuoto: k.consumoVuoto, prezzoGasolio: k.prezzoGasolio, pedaggio: 0 }) : null;
  return { minuti, km, costo: p?.carburante ?? null };
}
export function suggerimenti(c, S, x) {
  const all = S.trips.filter(t => dirOf(t) === 'export' && !t.recupero && !t.esec && !t.container).map(t => valutaRiuso(c, t, S, x)), k = r => (r.minuti == null ? -Infinity : r.minuti);
  return { ok: all.filter(r => !r.blocchi.length).sort((a, b) => a.avvisi.length - b.avvisi.length || k(b) - k(a) || (a.t.data + a.t.ora).localeCompare(b.t.data + b.t.ora)), no: all.filter(r => r.blocchi.length) };
}
/** Priorità: scadenza più vicina, poi fattibilità e risparmio. */
export const ordina = (list, now) => { const z = c => minDi(c.scadenzaRiconsegna) ?? Infinity, l = { bad: 0, warn: 1, ok: 2 }; return [...list].sort((a, b) => l[risk(a, now).level] - l[risk(b, now).level] || (z(a) === z(b) ? 0 : z(a) - z(b)) || a.numero.localeCompare(b.numero)); };
/** Proposta di riconsegna: una sola per container (derivata, mai salvata né programmata da sola). */
export function valutaRiconsegna(c, a, S, x) {
  const b = [], av = [], T = a.terminal || c.riconsegnaA || '', L = x.env.loc[T], M = magOk(x, b), start = tsOf(a.data, a.ora), z = minDi(c.scadenzaRiconsegna);
  if (c.mag?.fase !== 'vuoto' || c.mag.intento !== 'riconsegna') b.push('container non destinato alla riconsegna'); const occ = consumato(c, S) ?? attivi(S, c.numero)[0]; if (occ) b.push('container già nel viaggio ' + occ.id);
  if (!T) b.push('terminal o deposito di restituzione da confermare'); else if (!L) b.push('terminal di restituzione non in anagrafica'); if (c.depositiAutorizzati?.length && T && !c.depositiAutorizzati.includes(T)) b.push('deposito non autorizzato per il container');
  if (!a.data || !a.ora || start == null) b.push('data e ora da indicare');
  const trip = { ...recoveryTrip(c, 0, { data: a.data, ora: a.ora }), cliente: M?.cliente || M?.nome || '', ritiro: x.magazzino, destinazione: T, riconsegna: T, mag64: { ciclo: c.mag?.ciclo, tipo: 'riconsegna', magazzino: x.magazzino } };
  if (x.fermo?.(trip)) b.push('cliente o sede rimossi dal catalogo aziendale');
  if (M && L && start != null) { const n = normalizeTrip(trip), v = motivi(validateTrip(n, x.env)); b.push(...v); if (!v.length) { const r = tempi(n, x, [['riconsegna', z]], (b, av) => av); b.push(...r.b); av.push(...r.av); } if (!(L.compagnie ?? []).some(q => nz(q) === nz(c.compagnia)) && !c.depositiAutorizzati?.length) av.push('deposito non verificato come autorizzato per la compagnia'); av.push(...autisti(trip, x)); }
  if (z == null) av.push('scadenza di riconsegna non nota');
  return { blocchi: [...new Set(b)], avvisi: av, trip };
}
/** Incoerenze da risolvere a mano (importazioni, modifiche dirette): nessuna cancellazione automatica. */
export function anomalie(list, S) {
  const out = []; for (const c of list) { if (!c.mag) continue; const a = attivi(S, c.numero), g = a.filter(t => t.mag64); if (g.length && a.length > 1) out.push({ numero: c.numero, uid: (g.find(t => t.uid !== c.mag.pren?.uid && !t.esec) ?? g[0]).uid, motivo: `${c.numero} in ${a.length} viaggi attivi (${a.map(t => t.id).join(', ')})` });
    else for (const t of g) if (t.mag64.ciclo !== c.mag.ciclo) out.push({ numero: c.numero, uid: t.uid, motivo: `${t.id} usa una permanenza chiusa di ${c.numero}` }); else if (t.mag64.tipo === 'riutilizzo' && (nz(t.compagnia) !== nz(c.compagnia) || t.formato !== c.formato || !autorizzato(c) || c.condizioni !== 'idoneo')) out.push({ numero: c.numero, uid: t.uid, motivo: `${t.id} non è più compatibile con ${c.numero}` }); }
  return out;
}
OPS.risolvi = (c, S, a, { now }) => { const t = S.trips.find(y => y.uid === a.uid && y.mag64) ?? no('Viaggio non trovato.'); iniziato(t); if (!a.conferma) no(conseguenza(t), { conferma: true }); return { c: tocca(c, c.mag.pren?.uid === t.uid && inMagazzino(c) ? { pren: null } : {}, 'incoerenza risolta', t.id, now), viaggi: rilascio(t), msg: 'Viaggio ' + t.id + ' scollegato da ' + c.numero + '.' }; };
/** Dopo un'importazione: i viaggi APPENA aggiunti non duplicano un container già impegnato né riaprono permanenze chiuse. */
export function filtraImportati(S, prima, list) {
  const by = Object.fromEntries(list.map(c => [c.numero, c])), tolti = []; for (const t of [...S.trips]) { const c = by[t.container]; if (!t.mag64 || prima.has(t.uid) || t.esec || !c?.mag) continue; if (t.mag64.ciclo === c.mag.ciclo && (inMagazzino(c) || c.mag.pren?.uid === t.uid) && attivi(S, c.numero).length === 1 && !consumato(c, S)) continue; applica(S, rilascio(t)); tolti.push(t.id); }
  return tolti;
}

/* ——— V6.8 PIAZZALE: pieni, preparazione entro la chiusura, viste per ruolo. Movimenti solo confermati: un piano non sposta nulla. ——— */
export const RUOLI68 = { programmatore: null, operatore: ['ingresso', 'vuoto', 'scarico', 'pronto', 'aTerra', 'uscita', 'annullaUscita'], autista: [] };
const locale = now => Math.floor(now / 6e4) - new Date(now).getTimezoneOffset(), giorno = m => new Date(m * 6e4).toISOString().slice(0, 10), firmaPr = t => [t.uid, t.data, t.ora, t.ritiro, t.destinazione, t.riconsegna, t.container].join('|');
/** Il piazzale unico configurato dall'operatore, non altri depositi.
 * Orari ordinari dichiarati; chiusure/straordinarie specifiche non si
 * deducono. L'istante segue lo stesso fuso locale del planner esistente. */
export function statoOrarioPiazzale(S, now, magazzino) {
  const local=locale(now),data=giorno(local),tod=local%1440,loc=S.locations?.find(l=>l.id===magazzino);
  const iv=loc?orarioPiazzaleDichiarato(data):null;
  // A special site calendar must be reviewed rather than overwritten.
  const dow=String(new Date(data+'T00:00:00Z').getUTCDay()),dichiarato=loc?.orari?.[dow]??loc?.orari?.['*'];
  const speciale=loc?.chiusure?.some(c=>c.data===data)||loc?.straordinarie?.some(c=>c.data===data)||(iv&&dichiarato&&JSON.stringify(dichiarato)!==JSON.stringify([iv]));
  if(!iv||speciale)return {data,stato:'da_verificare',chiuso:null,apertura:null,chiusura:null,minutiAllaChiusura:null};
  const [apertura,chiusura]=iv,stato=tod<apertura?'prima_apertura':tod>=chiusura?'chiuso':'aperto';
  return {data,stato,chiuso:stato!=='aperto',apertura,chiusura,minutiAllaChiusura:stato==='aperto'?chiusura-tod:stato==='chiuso'?0:null};
}
/** «Pronto su rimorchio» vale solo per lo stesso viaggio, invariato, con il container ancora presente. */
export function statoPronto(c, S) { const t = inMagazzino(c) ? prenotato(c, S) : null, ok = !!(t && c.mag.pronto && c.mag.pronto.firma === firmaPr(t)); return { ok, t, ts: ok ? c.mag.pronto.ts : null, testo: ok ? 'Pronto su rimorchio' : 'Da preparare' }; }
Object.assign(OPS, {
  /** Pieno import da scaricare qui invece che consegnare. */
  scarico(c, S, a, { now }) { presente(c); if (c.mag.fase === 'scarico') return null; if (c.mag.fase !== 'pieno' || c.direzione !== 'import') no('Solo un pieno import può andare in scarico.'); libero(c, S); return { c: tocca({ ...c, stato: 'in_scarico' }, { fase: 'scarico' }, 'spostato in scarico', '', now), msg: c.numero + ' in scarico.' }; },
  pronto(c, S, a, { now, magazzino }) {
    presente(c); if (c.mag.fase === 'scarico') no('Il container è ancora in scarico.'); const p = statoPronto(c, S); if (p.ok) return null; const t = p.t ?? no(`${c.numero} non ha un viaggio assegnato: nulla da preparare.`); iniziato(t);
    const o=statoOrarioPiazzale(S,now,t.mag64?.magazzino===magazzino?magazzino:null);
    if(o.stato!=='aperto'&&!a.conferma)no(`Piazzale: ${o.stato==='da_verificare'?'orario da verificare':o.stato==='prima_apertura'?'apre alle '+hm(o.apertura):'chiude alle '+hm(o.chiusura)}. ${c.numero} è già fisicamente sul rimorchio?`,{conferma:true});
    return { c: tocca(c, { pronto: { ts: now, viaggio: t.id, firma: firmaPr(t) } }, 'pronto su rimorchio', t.id, now), msg: `${c.numero} pronto su rimorchio per ${t.id}.` };
  },
  aTerra(c, S, a, { now }) { presente(c); if (!c.mag.pronto) return null; return { c: tocca(c, { pronto: null }, 'tolto dal rimorchio', '', now), msg: c.numero + ' a terra: da preparare.' }; },
  /** Accettazione del pieno depositato: sempre con fonte. */
  accettaPieno(c, S, a, { now }) { presente(c); if (c.mag.fase !== 'pieno' || c.direzione !== 'export') no('Non è un pieno export.'); if (!['accettato', 'non_accettato'].includes(a.stato)) no('Stato non valido.'); if (!FONTI_ACC.includes(a.fonte)) no('Indica la fonte della conferma.'); if (c.mag.acc?.stato === a.stato && c.mag.acc.fonte === a.fonte) return null; const t = prenotato(c, S); if (t && a.stato !== 'accettato') no(`Già nel viaggio ${t.id}: annulla prima la prenotazione.`); return { c: tocca(c, { acc: { stato: a.stato, fonte: a.fonte, ts: now } }, 'pieno ' + a.stato.replace('_', ' '), a.fonte, now), msg: `${c.numero}: ${a.stato.replace('_', ' ')}.` }; },
  consegna(c, S, a, x) { const t = S.trips.find(y => y.uid === a.uid) ?? no('Viaggio non trovato.'), r = valutaConsegna(presente(c), t, S, x); if (r.blocchi.length) no('Consegna non possibile: ' + r.blocchi.join('; ') + '.'); if (r.avvisi.length && !a.conferma) no('Da verificare: ' + r.avvisi.join('; ') + '.', { conferma: true }); return { c: tocca(c, { pren: { uid: t.uid, id: t.id, tipo: 'consegna', ts: x.now } }, 'assegnato alla consegna', t.id, x.now), viaggi: { modifica: [{ uid: t.uid, patch: r.patch, togli: [] }] }, msg: `${c.numero} assegnato a ${t.id}.` }; },
  /** Lavorato Porto: servizio distinto dall'export, compenso mai copiato né stimato. */
  porto(c, S, a, x) {
    const r = valutaPorto(presente(c), a, S, x); if (r.blocchi.length) no('Consegna al porto non programmabile: ' + r.blocchi.join('; ') + '.'); if (r.avvisi.length && !a.conferma) no('Da verificare: ' + r.avvisi.join('; ') + '.', { conferma: true });
    let n = +S.seq || 1; const id = () => 'R' + String(n).padStart(4, '0'); while (vivi(S).some(t => t.id === id())) n++; const t = { ...r.trip, id: id(), uid: a.uid ?? uuid(), uv: 2 };
    return { c: tocca(c, { pren: { uid: t.uid, id: t.id, tipo: 'porto', ts: x.now } }, 'Lavorato Porto programmato', t.id + ' ' + t.data + ' ' + t.ora, x.now), viaggi: { aggiungi: [t], seq: n + 1 }, msg: `Viaggio ${t.id} «Lavorato Porto» creato: compenso da fonte ufficiale.` };
  }
});
export function valutaConsegna(c, t, S, x) {
  const b = [], av = [], occ = consumato(c, S) ?? attivi(S, c.numero).find(y => y.uid !== t.uid || y.mag64); magOk(x, b); if (c.mag?.fase !== 'pieno' || c.direzione !== 'import') b.push('non è un pieno import'); if (occ) b.push('container già nel viaggio ' + occ.id);
  if (dirOf(t) !== 'import' || t.recupero) b.push('il viaggio non è una consegna import'); if (t.esec) b.push('viaggio già iniziato'); if (t.container && t.container !== c.numero) b.push('viaggio con un altro container'); if (bloccato(S, t)) b.push('viaggio confermato: sbloccalo prima'); if (!c.compagnia || !c.formato) b.push('compagnia o formato non noti'); else { if (nz(c.compagnia) !== nz(t.compagnia)) b.push('compagnia diversa'); if (c.formato !== t.formato) b.push('formato diverso'); }
  const patch = { container: c.numero, ritiro: x.magazzino, mag64: { ciclo: c.mag?.ciclo, tipo: 'consegna', magazzino: x.magazzino, ritiroPrima: t.ritiro } }; if (x.fermo?.({ ...t, ...patch })) b.push('cliente o sede rimossi dal catalogo aziendale');
  if (x.env.loc[x.magazzino]) { const n = normalizeTrip({ ...t, ...patch }), v = motivi(validateTrip(n, x.env)); b.push(...v); if (!v.length) { const r = tempi({ ...n, acc: null }, x, [['riconsegna', minDi(c.scadenzaRiconsegna)]], (b, av) => av); b.push(...r.b); av.push(...(n.tipo === 'sgancio' ? r.av.filter(s => !/consegna al porto/.test(s)) : r.av)); } }
  return { t, blocchi: [...new Set(b)], avvisi: av, patch };
}
export function valutaPorto(c, a, S, x) {
  const b = [], av = [], T = a.terminal || c.mag?.porto || '', L = x.env.loc[T], M = magOk(x, b), nv = x.finestra?.({ booking: c.mag?.booking, compagnia: c.compagnia, riconsegna: T }) ?? x.navi?.[c.mag?.booking], occ = consumato(c, S) ?? attivi(S, c.numero).find(t => !t.deposito68); if (c.mag?.fase !== 'pieno' || c.direzione !== 'export') b.push('non è un pieno export'); if (occ) b.push('container già nel viaggio ' + occ.id); if (attivi(S, c.numero).some(t => t.deposito68)) b.push('viaggio di deposito non ancora completato');
  if (c.mag?.acc?.stato !== 'accettato' || !FONTI_ACC.includes(c.mag.acc.fonte)) b.push(c.mag?.acc?.stato === 'non_accettato' ? 'pieno non accettato: resta in attesa' : 'accettazione del pieno da verificare'); if (!T || !L) b.push('terminal portuale da indicare'); if (!c.compagnia || !c.formato) b.push('compagnia o formato non noti'); if (!a.data || !a.ora || tsOf(a.data, a.ora) == null) b.push('data e ora da indicare');
  const acc = nv?.apertura || nv?.cutoff ? { apertura: nv.apertura || null, cutoff: nv.cutoff || null } : null, trip = { ...recoveryTrip({ ...c, sganciatoPresso: x.magazzino, riconsegnaA: T }, 0, { data: a.data, ora: a.ora }), cliente: M?.cliente || M?.nome || '', ...(c.mag?.booking ? { booking: c.mag.booking } : {}), valore: null, servizio: 'Lavorato Porto', mag64: { ciclo: c.mag?.ciclo, tipo: 'porto', magazzino: x.magazzino } }; if (x.fermo?.(trip)) b.push('cliente o sede rimossi dal catalogo aziendale');
  if (M && L && a.data && a.ora) { const n = normalizeTrip({ ...trip, ...(acc ? { accettazione: acc } : {}) }), v = motivi(validateTrip(n, x.env)); b.push(...v); if (!v.length) { const r = tempi(n, x, [], (b, av) => b); b.push(...r.b); av.push(...r.av); } } if (!acc?.cutoff) av.push('cut-off non noto');
  return { blocchi: [...new Set(b)], avvisi: av, trip };
}
/** Lista «da preparare» per il prossimo giorno di lavoro con viaggi (entro 3 giorni): chi parte dal piazzale, con o senza numero. */
export function preparazione(list, S, { now, magazzino, assign = {}, nome = x => x }) {
  const ora = locale(now), oggi = giorno(ora), lim = giorno(ora + 3 * 1440), V = S.trips.filter(t => t.mag64 && !t.esec && t.ritiro === t.mag64.magazzino && t.data > oggi && t.data <= lim), data = V.map(t => t.data).sort()[0] ?? null, by = Object.fromEntries(list.map(c => [c.numero, c]));
  const voci = data ? V.filter(t => t.data === data).sort((a, b) => a.ora.localeCompare(b.ora)).map(t => { const c = by[t.container], p = c && statoPronto(c, S); return { id: t.id, uid: t.uid, ora: t.ora, numero: t.container, autista: assign[t.id] ? nome(assign[t.id]) : null, destinazione: t.destinazione, tipo: t.mag64.tipo, pronto: !!p?.ok, presente: !!c && inMagazzino(c) && c.mag.ciclo === t.mag64.ciclo }; }) : [];
  const orario=statoOrarioPiazzale(S,now,V.some(t=>t.mag64.magazzino!==magazzino)?null:magazzino);
  return {data,voci,pronti:voci.filter(v=>v.pronto).length,orario,chiuso:orario.chiuso,minutiAllaChiusura:orario.minutiAllaChiusura,minutiAlleDiciotto:orario.minutiAllaChiusura};
}
/** Risposta all'autista che cerca il container per numero, anche a piazzale chiuso. */
export function cercaNumero(list, S, numero) { const v = validateIso6346(numero), c = v.ok && list.find(q => q.numero === v.numero); if (!v.ok) return { ok: false, testo: 'Numero non valido' }; if (!c || !inMagazzino(c)) return { ok: false, testo: 'Non presente al piazzale' }; const p = statoPronto(c, S); return { ok: p.ok, numero: c.numero, viaggio: p.t?.id ?? null, testo: p.t ? p.testo : 'Nessun viaggio assegnato' }; }
/** Contratto interoperabile (predisposto, non trasmesso): evento idempotente per container, permanenza e revisione. */
export const evento68 = (op, c, ruolo = 'programmatore') => ({ v: 1, id: c.mag.ciclo + '#' + c.mag.rev, op, ruolo, numero: c.numero, ciclo: c.mag.ciclo, rev: c.mag.rev, fase: c.mag.fase, pronto: c.mag.pronto?.viaggio ?? null, ts: c.storico.at(-1)?.ts ?? null, stato: 'locale' });

/** Applica gli effetti ai viaggi e restituisce l'annullamento esatto (solo ciò che è stato toccato). */
export function applica(S, v) {
  const u = []; if (!v) return () => {}; const pos = uid => S.trips.findIndex(t => t.uid === uid);
  for (const uid of v.elimina ?? []) { const i = pos(uid), t = S.trips[i]; if (!t) continue; const L = S.locks?.[t.id]; tomba(S, 't', t.uid, t.id); S.trips.splice(i, 1); if (L !== undefined) delete S.locks[t.id]; u.push(() => { delete S.tomb['u:' + t.uid]; delete S.tomb['i:' + t.id]; S.trips.splice(Math.min(i, S.trips.length), 0, t); if (L !== undefined) S.locks[t.id] = L; }); }
  for (const m of v.modifica ?? []) { const i = pos(m.uid), t = S.trips[i]; if (!t) continue; const p = structuredClone(t); Object.assign(t, m.patch); for (const k of m.togli) delete t[k]; u.push(() => { const y = S.trips.find(q => q.uid === m.uid); if (!y) return; for (const k of Object.keys(y)) delete y[k]; Object.assign(y, p); }); }
  for (const t of v.aggiungi ?? []) { const q = S.seq; S.trips.push(t); S.seq = Math.max(+S.seq || 1, v.seq ?? 1); u.push(() => { const i = pos(t.uid); if (i >= 0) S.trips.splice(i, 1); S.seq = q; }); }
  return () => u.reverse().forEach(f => f());
}
export const nuovaObs = (obs, c, now, tipo = 'container', cid = c.numero) => ({ id: 'M' + (obs.reduce((m, o) => Math.max(m, parseInt(String(o.id).slice(1), 10) || 0), 0) + 1) + '-' + uuid().slice(0, 8), tipo, origine: 'reale', cid, dati: c, ts: now });
export const versione = c => (c?.mag ? c.mag.ciclo + '#' + c.mag.rev : '');
/** Esecuzione atomica: viaggi e container in UNA transazione. `atteso` = versione mostrata all'operatore: se un'altra scheda o un doppio clic l'ha già cambiata, nulla viene scritto. */
export async function esegui({ S, ses, mem, ctx }, op, numero, args = {}) {
  const R = RUOLI68[args.ruolo ?? 'programmatore']; if (R === undefined || (R && !R.includes(op))) no('Operazione non prevista per questo ruolo.');
  numero = validateIso6346(numero).numero; await ses.aggiorna(); await mem.sync(); let esito = null, base = null; const x = ctx(), CONFL = 'Il container è stato aggiornato nel frattempo: controlla e ripeti.';
  const calcola = () => { const c = testa(mem.obs, numero); if (args.atteso !== undefined && args.atteso !== versione(c)) no(CONFL, { conflitto: true }); base = JSON.stringify(c); return OPS[op](c, S, { ...args, numero }, x); };
  if (!calcola()) return { invariato: true };
  try { await ses.unita({ prima: () => { esito = calcola(); return applica(S, esito.viaggi); }, f: o => { const obs = o ?? []; if (JSON.stringify(testa(obs, numero)) !== base) no(CONFL, { conflitto: true }); return [...obs, nuovaObs(obs, esito.c, x.now)]; } }); } finally { await mem.sync(); }
  return { ...esito, viaggiCambiati: !!esito.viaggi };
}
