/** Programma letto dall'archivio di Smart Planning dell'account collegato (sola lettura) e passaggi effettivi al piazzale. Nessuna copia: ogni pagina rilegge.
 * L'ambito (account, profilo) è quello già previsto da core60: due utenti sullo stesso dispositivo non aprono mai lo stesso archivio. */
import { AMBITO, AMBITO_BASE, NS, chiaveAmbito, idAmbito, idbCore, scegliAmbito, vista } from '../core60.mjs';
import { carica } from '../lavoro.js';
import { firma } from '../assign53.mjs';
import { inMagazzino, statoPronto, teste } from '../magazzino64.mjs';

const PROFILO = uid => NS.meta + 'cc-profilo:' + uid, BOZZA = NS.meta + 'cc-bozza', ARCHIVIO = NS.meta + 'cc-archivio';
/** Rende attivo l'archivio dell'utente prima di aprire Planning; il profilo di memoria è quello usato l'ultima volta dallo stesso utente. */
export async function apriAmbitoUtente(uid) {
  const reg = idbCore(), att = await reg.get(AMBITO), a = { account: uid, profilo: att?.account === uid ? att.profilo : (await reg.get(PROFILO(uid))) ?? '' };
  await scegliAmbito(reg, a); return { reg, uid, a };
}
/** Archivio dell'utente: segue un suo cambio di profilo, mai l'ambito attivato da un altro utente in un'altra scheda. */
const nucleo = async A => { const { reg } = A, att = await reg.get(AMBITO), a = att?.account === A.uid ? (A.a = att) : A.a; return { a, core: chiaveAmbito(a) === chiaveAmbito((await reg.get(AMBITO_BASE)) ?? { account: null, profilo: '' }) ? reg : idbCore('lts-sp-a-' + (await idAmbito(a))) }; };
export const ambitoValido = async A => (await A.reg.get(AMBITO))?.account === A.uid;
/** Uscita: la bozza resta nell'archivio del suo autore e nessun archivio personale rimane attivo per chi apre dopo. */
export async function chiudiAmbitoUtente(A, bozza) {
  await scriviBozza(A, bozza); const { a } = await nucleo(A);
  await A.reg.put([[PROFILO(A.uid), a.profilo]]); if (await ambitoValido(A)) await scegliAmbito(A.reg, { account: null, profilo: (await A.reg.get(AMBITO_BASE))?.profilo ?? '' });
}
export const leggiBozza = async A => (await (await nucleo(A)).core.get(BOZZA)) ?? null;
export const scriviBozza = async (A, b) => { const { core } = await nucleo(A); await (b ? core.put([[BOZZA, b]]) : core.del(BOZZA)); };

export const giornoDopo = (oggi, n = 1) => new Date(Date.parse(oggi + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export async function leggiProgramma(A, oggi) {
  const { a, core } = await nucleo(A), s = await carica(vista(core, NS.lavoro)), obs = (await core.get(NS.memoria + 'reale' + (a.profilo ? '-' + a.profilo : '') + ':obs')) ?? []; let archivio = await core.get(ARCHIVIO); if (!archivio) { await core.tx([ARCHIVIO], c => (c[ARCHIVIO] ? null : [[ARCHIVIO, crypto.randomUUID()]])); archivio = await core.get(ARCHIVIO); } return { ...riepiloga(s, obs, giornoDopo(oggi)), archivio };
}

/** Passaggi al piazzale del giorno `domani`: solo dal piano approvato e solo per viaggi rimasti identici dopo la conferma. */
export function riepiloga(s, obs, domani) {
  const trips = s?.trips ?? [], prog = s?.prog ?? {}, piano = prog.approval && prog.piano?.hash === prog.approval.hash ? prog.piano.plan : null, contenitori = teste(obs), per = new Map(contenitori.map(c => [c.numero, c]));
  const mag = obs.filter(o => o.tipo === 'config' && o.cid === 'magazzino' && !o.annullata).at(-1)?.dati?.struttura || '', nome = id => s.locations.find(l => l.id === id)?.nome ?? 'sede da catalogo LTS', S = { trips, sospesi: s?.sospesi ?? [] }, vivi = new Map(trips.map(t => [t.id, t]));
  // `firma` di Planning non comprende container e booking: si confrontano con la copia nel piano approvato. Un viaggio completato non è mai da preparare.
  const vivo = (i, d) => { const v = vivi.get(i); return v && v.esec !== 'completato' && (prog.assign?.[i] ?? d) === d ? v : null; }, pari = (v, t, campi) => campi.every(k => (v[k] ?? '') === (t[k] ?? ''));
  const intatto = (t, d) => {
    if (!t.merged) { const v = vivo(t.id, d); return !!v && prog.conf53?.[t.id] === firma(v) && pari(v, t, ['uid', 'container', 'booking']); }
    // combinato: Planning non salva la firma dei singoli viaggi e nel piano resta solo il primo. Il secondo vale se non è stato toccato dopo la conferma (`mod`, scritto a ogni modifica); senza prova serve una nuova conferma
    const L = t.merged.map(i => vivo(i, d)); if (L.some(v => !v || !v.mod || v.mod > prog.approval.at || (prog.conf53?.[v.id] ?? firma(v)) !== firma(v))) return false; const [x, y] = [L[0], L.at(-1)];
    return pari(x, t, ['uid', 'data', 'ora', 'ritiro', 'destinazione', 'compagnia', 'formato', 'container', 'booking']) && pari(y, t, ['riconsegna', 'compagnia', 'formato']) && (!t.via?.length || y.destinazione === t.via.at(-1).sito);
  };
  const autisti = [], confermati = new Set(), diDomani = trips.filter(t => t.data === domani && t.esec !== 'completato');
  for (const b of piano?.byDriver ?? []) {
    const righe = []; let n = 0;
    for (const p of b.trips) {
      if (p.data !== domani) continue; n++; if (!intatto(p, b.driver.id)) continue; for (const i of p.merged ?? [p.id]) confermati.add(i);
      const t = p.merged ? p : { ...p, ...vivi.get(p.id), ora: p.ora }, riga = { seq: n, id: p.id, ora: p.ora, numero: t.container || '', tipo: [t.formato, t.compagnia].filter(Boolean).join(' · ') };
      if (mag && p.ritiro === mag) righe.push({ ...riga, verso: nome(p.destinazione), ...azione(per.get(t.container), t, S) });
      if (mag && (p.riconsegna === mag || p.destinazione === mag)) righe.push({ ...riga, verso: '', azione: 'RIENTRO', nota: 'Arriva al piazzale' });
    }
    if (righe.length) autisti.push({ id: b.driver.id, nome: b.driver.nome, righe });
  }
  autisti.sort((x, y) => x.righe[0].ora.localeCompare(y.righe[0].ora) || x.nome.localeCompare(y.nome, 'it'));
  const passa = t => mag && [t.ritiro, t.destinazione, t.riconsegna].includes(mag), R = autisti.flatMap(a => a.righe), n = k => R.filter(r => r.azione === k).length;
  return { domani, revisione: s?.rev ?? 0, confermato: piano ? prog.approval.at : null, piazzale: mag, autisti, trips, sospesi: S.sospesi, assegnato: prog.assign ?? {}, nomi: Object.fromEntries((s?.drivers ?? []).map(d => [d.id, d.nome])), contenitori, inMagazzino,
    totali: { domani: diDomani.length, senzaAutista: diDomani.filter(t => !assegnatoA(prog.assign, piano, t.id)).length, daConfermare: diDomani.filter(t => !confermati.has(t.id)).length, esclusi: diDomani.filter(t => passa(t) && !confermati.has(t.id)).length, aggancia: n('AGGANCIA'), carica: n('CARICA'), attendi: n('ATTENDI'), rientri: n('RIENTRO') } };
}
/** Foglio sostitutivo: confronto con l'ultimo foglio scaricato per lo stesso giorno. Un passaggio sparito resta visibile come ANNULLATO, uno cambiato è segnato. */
const passo = r => r.id + (r.azione === 'RIENTRO' ? '|R' : '');
export function revisiona(P, prec) {
  if (!prec || prec.giorno !== P.domani) return { ...P, eliminati: [] };
  const ora = new Set(P.autisti.flatMap(a => a.righe.map(passo))), prima = new Map(prec.righe.map(r => [passo(r), r])), T = new Map(P.trips.map(t => [t.id, t]));
  const perche = id => { const L = id.split('+').map(i => T.get(i)); return L.some(t => t?.esec === 'completato') ? 'Completato' : L.every(t => t?.data === P.domani) ? 'Cambiato: da riconfermare' : 'Annullato o spostato'; };
  const eliminati = [...new Map([...prec.eliminati, ...prec.righe].filter(r => !ora.has(passo(r))).map(r => [passo(r), { ...r, nota: perche(r.id) }])).values()], cambiato = (r, nome) => { const v = prima.get(passo(r)); return v && (v.ora !== r.ora || v.numero !== r.numero || v.autista !== nome || (r.azione === 'ATTENDI' && v.azione !== 'ATTENDI')); };
  return { ...P, precedente: prec.revisione, eliminati, autisti: P.autisti.map(a => ({ ...a, righe: a.righe.map(r => (cambiato(r, a.nome) ? { ...r, cambiato: true } : r)) })) };
}
const FOGLIO = NS.meta + 'cc-foglio';
export const leggiFoglio = async A => (await (await nucleo(A)).core.get(FOGLIO)) ?? null;
export const scriviFoglio = async (A, P) => (await nucleo(A)).core.put([[FOGLIO, { giorno: P.domani, revisione: P.revisione, righe: P.autisti.flatMap(a => a.righe.map(({ id, seq, ora, numero, tipo, azione }) => ({ id, seq, ora, numero, tipo, azione, autista: a.nome }))), eliminati: P.eliminati ?? [] }]]);
const assegnatoA = (assign, piano, id) => assign?.[id] ?? piano?.byDriver.find(b => b.trips.some(t => t.id === id || t.merged?.includes(id)))?.driver.id;
/** AGGANCIA solo con «Pronto su rimorchio» confermato per questo stesso viaggio; CARICA solo se è a terra; ATTENDI se non è disponibile o se è già su rimorchio per un altro viaggio (VERIFICA). Nessun rimorchio è nominato o contato. */
function azione(c, t, S) {
  if (!t.container) return { azione: 'ATTENDI', nota: 'Numero da comunicare' };
  if (!inMagazzino(c) || (t.mag64 && t.mag64.ciclo !== c.mag.ciclo)) return { azione: 'ATTENDI', nota: 'Non ancora al piazzale' };
  if (c.mag.fase === 'scarico') return { azione: 'ATTENDI', nota: 'In scarico' };
  const p = statoPronto(c, S); return p.ok && p.t.uid === t.uid ? { azione: 'AGGANCIA', nota: 'Pronto su rimorchio' } : c.mag.pronto ? { azione: 'ATTENDI', nota: p.ok ? 'VERIFICA: per altro viaggio' : 'VERIFICA: pronto superato' } : { azione: 'CARICA', nota: 'A terra, da preparare' };
}

/** Coda unica delle eccezioni: 1 = blocca la giornata di domani, 2 = da fare oggi, 3 = amministrativo. */
export function eccezioni(P, { torre = {}, anomalie = null, approvazioni = null, agganci = null, bozza = null, minuti = 0 } = {}) {
  const out = [], T = P?.totali, su = (peso, n, titolo, dettaglio, vai) => { if (n) out.push({ peso, n, titolo, dettaglio, vai }); };
  if (T) {
    su(1, T.senzaAutista, 'Viaggi di domani senza autista', 'Controlla disponibilità e compatibilità.', 'planning/turni'); su(1, T.daConfermare, 'Viaggi di domani da confermare', 'Il piano va approvato: il foglio del piazzale usa solo viaggi confermati.', 'planning/genera');
    su(minuti >= 1020 ? 1 : 2, T.carica, 'Container da caricare per domani', 'A terra: prepararli entro le 18:00.', 'planning/torre.piazzale'); su(2, T.attendi, 'Container non ancora disponibili per domani', 'In scarico, non arrivati o senza numero.', 'planning/torre.piazzale');
  }
  for (const [m, t, d] of [['margini', 'Tempi e margini', 'Appuntamenti a rischio nel piano.'], ['booking', 'Booking e accettazioni', 'Pieni o finestre da verificare.'], ['eventi', 'Imprevisti aperti', 'Viaggi colpiti da un imprevisto.']]) if (/^(ko|wa)$/.test(torre[m]?.livello)) su(torre[m].livello === 'ko' ? 1 : 2, torre[m].testo, t, d, 'planning/torre.' + m);
  su(1, P?.doppi?.length, 'Container assegnati due volte', 'In due viaggi di Planning o dei posizionamenti: liberane uno.', 'posizionamenti'); su(1, agganci, 'Agganci e consegne da verificare', 'Fatto registrato, posizione del container non confermata.', 'posizionamenti');
  if (bozza) su(2, 1, 'Bozza da riprendere', 'Conservata alla chiusura della sessione, visibile solo a te.', bozza.id ? 'planning/viaggi' : 'planning/nuovo');
  su(3, anomalie, 'Anomalie viaggi registrati', 'Tariffe mancanti, duplicati, archivi non aggiornati.', 'correzione'); su(3, approvazioni, 'Clienti Google Maps da approvare', 'Proposte degli autisti con tariffa da confermare.', 'admin/approvals');
  return out.sort((a, b) => a.peso - b.peso);
}
/** Viaggi e container di Planning che rispondono alla ricerca unica. */
export function cercaProgramma(P, trova) {
  if (!P) return { viaggi: [], contenitori: [] }; const usati = new Set(P.trips.map(t => t.container).filter(Boolean));
  return { viaggi: P.trips.map(t => ({ ...t, autista: P.nomi[P.assegnato[t.id]] ?? '' })).filter(t => trova(t.id, t.container, t.booking, t.cliente, t.autista, t.data)).sort((a, b) => (b.data + b.ora).localeCompare(a.data + a.ora)), contenitori: P.contenitori.filter(c => P.inMagazzino(c) && !usati.has(c.numero) && trova(c.numero, c.compagnia)) };
}
