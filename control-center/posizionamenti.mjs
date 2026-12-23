/** Posizionamenti con sgancio e aggancio (tavola 12): regole pure, nessuna rete e nessun archivio. Il container da agganciare lo comunica SOLO il cliente: qui non esiste alcuna scelta, prenotazione o ordine suggerito.
 * Un viaggio, due identità fisiche, una trasferta. Ogni operazione è atomica (copia → esito), ripetibile con lo stesso `requestId` e protetta dalla revisione dell'oggetto. */
import { FORMATI, dayIndex, parseTime } from '../engine.js';
import { validateIso6346 } from '../containers.js';
import { alPiazzale, controlla, impegno, impegnoPlanning } from './controllo-container.mjs';

export const PERMANENZA_LUNGA = { min: 240, centrale: 300, prudenziale: 360 }, CHIUSURA_PIAZZALE = 1080;
export const STATI_AGGANCIO = { da_comunicare: 'DA COMUNICARE DAL CLIENTE', comunicato: 'Comunicato, non ancora agganciato', agganciato: 'Agganciato', da_verificare: 'Da verificare', nessuno_pronto: 'Nessun container pronto' };
export const vuoto = () => ({ rev: 0, seq: 1, sedi: [], viaggi: [], contenitori: {}, eventi: [], archivi: {}, ricevute: {} });
const no = (status, m) => { throw Object.assign(new Error(m), { status }); }, iso = t => new Date(t).toISOString(), testo = (v, max = 80) => String(v ?? '').trim().slice(0, max), copia = x => (x ? structuredClone(x) : null);
const motivo = a => (testo(a.motivo, 300).length >= 8 ? testo(a.motivo, 300) : no(422, 'Indica un motivo di almeno 8 caratteri.'));
const numeroOk = n => { const v = validateIso6346(n); return v.ok ? v.numero : no(422, `Numero container non valido: ${v.motivo}.`); };
const minutiRoma = t => { const [h, m] = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(t)).split(':'); return +h * 60 + +m; };
const quando = (a, x, dopo = null, che = '') => { const t = a.quando ? Date.parse(a.quando) : x.ora; if (Number.isNaN(t)) no(422, 'Orario dell’evento non valido.'); if (t > x.ora + 3e5) no(422, 'L’orario dell’evento è nel futuro.'); if (dopo && t < Date.parse(dopo)) no(422, `L’orario precede ${che}.`); return iso(t); };
const evento = (S, x, tipo, d) => S.eventi.push({ id: 'E' + (S.eventi.length + 1), tipo, origine: x.simulazione ? 'simulazione' : 'osservato', registrato: iso(x.ora), ...d });
/** Storico del container: ogni cambio di posizione o di pieno/vuoto nasce insieme al cambio stesso. */
const traccia = (c, x, tipo, quando, viaggio) => (c.storico ??= []).push({ tipo, quando, registrato: iso(x.ora), viaggio, pos: { tipo: c.pos.tipo, id: c.pos.id }, pv: c.pv }), PV_IGNOTO = 'Pieno/vuoto non indicato: da verificare.';
const sedeDi = (S, id) => S.sedi.find(s => s.id === id) ?? no(422, 'Sede non trovata.');

/** Booking e terminal sono autorizzati solo con un riferimento di accettazione ancora valido: il programma nave non basta. */
export const autorizzata = (c, ora) => !!(c?.booking && c.destinazione && c.verifica && (!c.verifica.fino || Date.parse(c.verifica.fino) >= ora));
export const presso = (S, sede) => Object.values(S.contenitori).filter(c => c.pos.tipo === 'sede' && c.pos.id === sede).sort((a, b) => a.numero.localeCompare(b.numero));

/** Abbina il numero COMUNICATO al container esistente. `blocchi`: l'aggancio non è confermabile, il fatto resta segnalato (`fissi`: neppure il responsabile può superarli, va prima corretto l'altro dato); `avvisi`: aggancio certo, dati da completare. */
export function abbina(S, v, numero, { ora, pv = null, planning }) {
  const n = validateIso6346(numero), R = { numero: n.numero, valido: n.ok, c: null, blocchi: [], fissi: [], tardiva: false, avvisi: [], autorizzata: false }, su = (m, fisso = true) => { R.blocchi.push(m); if (fisso) R.fissi.push(m); }, av = m => R.avvisi.push(m);
  if (!n.ok) { su('Numero errato: ' + n.motivo + '.'); return R; }
  if (n.numero === (v.sgancio?.numero ?? v.portare)) su('È il container portato in questo stesso viaggio.');
  const c = R.c = S.contenitori[n.numero] ?? null, pl = planning?.(n.numero); if (pl?.viaggi.length) su(`In Planning è assegnato al viaggio ${pl.viaggi[0]}: liberalo prima.`); if (pl?.qui && !(c && pl.dal <= Date.parse(c.pos.dal))) su('In Planning risulta al piazzale: registra prima l’uscita.'); if (planning === null) su('Planning non disponibile o non aggiornato: aggancio da verificare.', false);
  const sede = S.sedi.find(s => s.id === v.sede), nome = id => { const s = S.sedi.find(q => q.id === id); return s ? `${s.cliente} · ${s.citta}` : id; }; if (!c) { su('Container mai registrato: booking e destinazione sconosciuti.', false); return R; }
  R.tardiva = !!c.pos.dal && ora < Date.parse(c.pos.dal); if (c.pos.tipo === 'viaggio' && c.pos.id !== v.id) su(`Doppio aggancio: risulta già agganciato nel viaggio ${c.pos.id}.`); else if (c.pos.tipo === 'sede' && c.pos.id !== v.sede) su(`Risulta presso un’altra sede: ${nome(c.pos.id)}.`); else if (['piazzale', 'terminal'].includes(c.pos.tipo)) su(ora <= Date.parse(c.pos.dal) ? `Posizione più recente: ${c.pos.tipo}.` : `Risulta al ${c.pos.tipo}, non presso il cliente.`, ora <= Date.parse(c.pos.dal));
  else if (c.pos.tipo === 'sede' && ora < Date.parse(c.pos.dal)) su('Orario precedente alla consegna di questo container.');
  if (c.fermo) su('Non disponibile: ' + c.fermo + '.');
  const conteso = S.viaggi.find(t => t.id !== v.id && t.aggancio?.stato === 'da_verificare' && t.aggancio.numero === c.numero); if (conteso) su(`Segnalato anche nel viaggio ${conteso.id}, da verificare.`, false);
  const altro = S.viaggi.find(t => t.id !== v.id && t.stato !== 'annullato' && (t.aggancio?.stato === 'comunicato' && t.aggancio.numero === c.numero || t.stato === 'pianificato' && t.portare === c.numero)); if (altro) av(`Numero presente anche nel viaggio ${altro.id}.`);
  if (c.pos.tipo === 'sede' && sede?.permanenza && !c.pronto && ora - Date.parse(c.pos.dal) < sede.permanenza.min * 6e4) av(`Permanenza inferiore a ${sede.permanenza.min / 60} h: controlla il numero.`);
  if (v.formato && c.formato && v.formato !== c.formato) av(`Formato ${c.formato}, diverso dal ${v.formato} portato.`); if (pv && pv === c.pv) av(`Stato «${pv}» uguale a quello della consegna: lavorazione da verificare.`);
  R.autorizzata = autorizzata(c, ora); if (!c.booking) av('Booking sconosciuto: da verificare.'); if (!c.destinazione) av('Destinazione sconosciuta: da verificare.'); else if (!R.autorizzata) av('Accettazione del terminal non confermata: da verificare.'); return R;
}
/** Permanenza della sede: osservata solo da 3 prontezze comunicate dal cliente, altrimenti la conoscenza iniziale. Simulazioni escluse; l'attesa del ritiro non è tempo di lavorazione. */
export function permanenza(S, sede) {
  const m = S.eventi.filter(e => e.tipo === 'prontezza' && e.sede === sede && e.origine === 'osservato' && !e.annullato).map(e => e.minuti).sort((a, b) => a - b), n = m.length, p = S.sedi.find(s => s.id === sede)?.permanenza;
  return n >= 3 ? { fonte: 'osservata', n, min: m[0], centrale: m[n >> 1], prudenziale: m[Math.ceil(n * .9) - 1] } : p ? { fonte: 'iniziale', n, ...p } : null;
}
/** Una riga per movimento consegnato: l'aggancio non genera mai un compenso. Tariffa assente ≠ zero. */
export const compensi = S => { const L = S.viaggi.filter(v => v.compenso).map(v => ({ ...v.compenso, viaggio: v.id, autista: v.autista, data: v.data, container: v.sgancio.numero })); return { righe: L, totale: L.reduce((n, r) => n + (r.cents ?? 0), 0), mancanti: L.filter(r => r.cents === null).length }; };

/** Un container già assegnato in Planning non si programma, conferma o prepara qui; Planning non leggibile = non verificato. */
const libero = (n, x) => { if (!n) return; if (x.planning === null) no(409, 'Controllo con Planning non disponibile: container non assegnato, riprova.'); const p = x.planning?.(n); if (p?.viaggi.length) no(409, `${n} è già assegnato in Planning al viaggio ${p.viaggi[0]}.`); };
const CAMPI = ['autista', 'sede', 'data', 'ora', 'origine', 'direzione', 'formato', 'booking', 'destinazione', 'portare'];
function valida(S, d, x, id) {
  const s = sedeDi(S, d.sede); if (!x.autisti.has(d.autista)) no(422, 'Autista non attivo o inesistente.'); if (dayIndex(d.data) === null || iso(Date.parse(d.data)).slice(0, 10) !== d.data || parseTime(d.ora) === null) no(422, 'Data o ora dell’appuntamento non valide.');
  if (!['piazzale', 'terminal'].includes(d.origine)) no(422, 'Indica l’origine: piazzale o terminal.'); if (!['import', 'export'].includes(d.direzione)) no(422, 'Indica import o export.'); if (d.formato && !FORMATI.includes(d.formato)) no(422, 'Formato non valido.');
  const o = { autista: d.autista, sede: s.id, data: d.data, ora: d.ora.padStart(5, '0'), origine: d.origine, direzione: d.direzione, formato: d.formato || null, booking: testo(d.booking, 40).toUpperCase() || null, destinazione: testo(d.destinazione) || null, portare: d.portare ? numeroOk(d.portare) : null }, vivi = S.viaggi.filter(v => v.id !== id && v.stato === 'pianificato');
  if (o.portare) { const p = vivi.find(v => v.portare === o.portare), c = S.contenitori[o.portare]; if (p) no(409, `${o.portare} è già da portare nel viaggio ${p.id}.`); if (['sede', 'viaggio'].includes(c?.pos.tipo)) no(409, `${o.portare} risulta ancora ${c.pos.tipo === 'sede' ? 'presso un cliente' : 'in viaggio con ' + c.pos.id}.`); const i = impegno(S, o.portare, id); if (i) no(409, `${o.portare} non assegnato: ${i.testo}.`); libero(o.portare, x); }
  if (vivi.some(v => ['autista', 'data', 'ora'].every(k => v[k] === o[k]))) no(409, 'L’autista ha già un posizionamento a quest’ora.'); return o;
}
const agganciabile = v => { if (!v.aggancio) no(409, 'Sede con consegna diretta: nessun aggancio previsto.'); if (v.stato === 'annullato') no(409, 'Viaggio annullato.'); if (v.aggancio.stato === 'agganciato') no(409, `Aggancio già registrato con ${v.aggancio.numero}: usa «Correggi numero».`); };
/** Perché la consegna non può diventare la posizione attuale: null = può. `tardiva` = esiste già un movimento più recente, che non si sovrascrive mai. */
function ostacolo(S, v, numero, t, x) {
  const p = S.contenitori[numero], pl = x.planning?.(numero), k = Date.parse(t), i = impegno(S, numero, v.id); if (p?.pos.dal && k < Date.parse(p.pos.dal)) return { tardiva: true, m: `Comunicazione tardiva: ${numero} ha un movimento più recente, che resta valido.` };
  if (i) return { m: `${numero} risulta ${i.testo}.` }; return pl?.qui && pl.dal > k ? { tardiva: true, m: `Comunicazione tardiva: in Planning ${numero} è entrato al piazzale dopo questa consegna.` } : null;
}
function deposita(S, v, numero, t, x) {
  const p = S.contenitori[numero] ?? null;
  S.contenitori[numero] = { numero, rev: (p?.rev ?? 0) + 1, ciclo: (p?.ciclo ?? 0) + 1, formato: v.formato ?? p?.formato ?? null, direzione: v.direzione, pv: v.direzione === 'export' ? 'vuoto' : 'pieno', booking: v.booking, destinazione: v.destinazione, verifica: null, fermo: p?.fermo ?? null, pronto: null, pos: { tipo: 'sede', id: v.sede, dal: t }, consegna: v.id, storico: [...(p?.storico ?? [])] }; traccia(S.contenitori[numero], x, 'sgancio', t, v.id);
  v.sgancio = { numero, quando: t, ciclo: S.contenitori[numero].ciclo, prima: copia(p) }; v.portare = numero;
}
const collocaChiuso = (c, v, x) => { c.pos = { tipo: v.chiusura.luogo, id: null, dal: v.chiusura.quando }; traccia(c, x, 'arrivo_finale', v.chiusura.quando, v.id); };
/** Unico punto in cui un container diventa agganciato: posizione, pieno/vuoto e storico cambiano insieme e solo per lui; gli altri restano presso il cliente. Stato non osservato = ignoto, mai quello della consegna. */
function prendi(S, v, c, t, pv, avvisi, x) { v.aggancio = { stato: 'agganciato', numero: c.numero, quando: t, pv, ciclo: c.ciclo, da: copia(c.pos), pvPrima: c.pv, avvisi: pv ? avvisi : [...avvisi, PV_IGNOTO], blocchi: [] }; c.rev++; c.pv = pv; c.pos = { tipo: 'viaggio', id: v.id, dal: t }; traccia(c, x, 'aggancio', t, v.id); if (v.chiusura) collocaChiuso(c, v, x); }
function registraAggancio(S, v, a, x, t) {
  const numero = a.numero || v.aggancio.numero; if (!numero) no(422, 'Numero da comunicare dal cliente: nessun aggancio registrato.'); const pv = ['pieno', 'vuoto'].includes(a.pv) ? a.pv : null, R = abbina(S, v, numero, { ora: Date.parse(t), pv, planning: x.planning });
  if (R.blocchi.length) v.aggancio = { stato: 'da_verificare', tardiva: R.tardiva, numero: R.numero, quando: t, pv, avvisi: R.avvisi, blocchi: R.blocchi }; else prendi(S, v, R.c, t, pv, R.avvisi, x);
  evento(S, x, R.tardiva ? 'comunicazione_tardiva' : R.blocchi.length ? 'aggancio_da_verificare' : 'aggancio', { viaggio: v.id, sede: v.sede, numero: R.numero, quando: t, fonte: 'autista', nota: [...R.blocchi, ...R.avvisi].join(' ') });
}
/** [insieme dell'oggetto, operazione]. */
const OPS = {
  programma: [null, (S, _, a, x) => {
    if ('agganciare' in a) no(422, 'Il container da agganciare lo comunica il cliente: non si programma.'); const d = valida(S, a, x), v = { id: 'P' + String(S.seq++).padStart(4, '0'), rev: 1, ...d, stato: 'pianificato', conferma: null, preparato: false, eventi: {}, sgancio: null, compenso: null, chiusura: null, aggancio: sedeDi(S, d.sede).modalita === 'aggancio' ? { stato: 'da_comunicare', numero: null, avvisi: [], blocchi: [] } : null };
    S.viaggi.push(v); evento(S, x, 'programmato', { viaggio: v.id, sede: v.sede, numero: v.portare, quando: iso(x.ora), fonte: 'responsabile' }); return v;
  }],
  modifica: ['viaggi', (S, v, a, x) => {
    if (v.stato !== 'pianificato') no(409, 'Consegna già registrata: usa «Correggi numero».'); if ('agganciare' in a) no(422, 'Il container da agganciare lo comunica il cliente.'); const d = valida(S, { ...Object.fromEntries(CAMPI.map(k => [k, v[k]])), ...a }, x, v.id);
    if (d.sede !== v.sede) v.aggancio = sedeDi(S, d.sede).modalita === 'aggancio' ? { stato: 'da_comunicare', numero: null, avvisi: [], blocchi: [] } : null; Object.assign(v, d, { conferma: null, preparato: false }); evento(S, x, 'modificato', { viaggio: v.id, sede: v.sede, numero: v.portare, quando: iso(x.ora), fonte: 'responsabile' });
  }],
  conferma: ['viaggi', (S, v, a, x) => { if (v.stato !== 'pianificato') no(409, 'Solo un viaggio pianificato si conferma.'); valida(S, v, x, v.id); v.conferma = iso(x.ora); }],
  prepara: ['viaggi', (S, v, a, x) => { if (v.stato !== 'pianificato' || v.origine !== 'piazzale' || !v.portare) no(409, 'Serve un container del piazzale ancora da portare.'); if (a.pronto && S.contenitori[v.portare] && S.contenitori[v.portare].pos.tipo !== 'piazzale') no(409, 'Il container non risulta al piazzale.'); if (a.pronto) { libero(v.portare, x); if (S.contenitori[v.portare]?.fermo) no(409, 'Non disponibile: ' + S.contenitori[v.portare].fermo + '.'); } v.preparato = !!a.pronto; }],
  annulla: ['viaggi', (S, v, a, x) => { if (v.stato !== 'pianificato') no(409, 'Consegna già registrata: il viaggio non si annulla.'); v.stato = 'annullato'; evento(S, x, 'annullato', { viaggio: v.id, sede: v.sede, numero: v.portare, quando: iso(x.ora), fonte: 'responsabile', nota: motivo(a) }); }],
  tappa: ['viaggi', (S, v, a, x) => { if (!['arrivo', 'partenza'].includes(a.tipo) || v.stato === 'annullato') no(422, 'Evento non valido.'); if (v.eventi[a.tipo]) no(409, 'Evento già registrato.'); const t = quando(a, x, a.tipo === 'partenza' ? v.eventi.arrivo : null, 'l’arrivo'); v.eventi[a.tipo] = t; evento(S, x, a.tipo, { viaggio: v.id, sede: v.sede, numero: null, quando: t, fonte: 'autista' }); }],
  sgancio: ['viaggi', (S, v, a, x) => {
    if (v.stato !== 'pianificato') no(409, 'Consegna già registrata.'); const n = a.portato ? numeroOk(a.portato) : v.portare; if (!n) no(422, 'Indica il numero del container portato.'); if (v.portare && n !== v.portare) no(409, `Il viaggio prevede ${v.portare}: modificalo prima della consegna.`);
    const t = quando(a, x), o = ostacolo(S, v, n, t, x); if (o) { v.sgancio = { numero: n, quando: t, ciclo: null, daVerificare: o.m, tardiva: !!o.tardiva }; v.portare = n; } else deposita(S, v, n, t, x); v.stato = 'consegnato'; const r = x.tariffa(sedeDi(S, v.sede)); v.compenso = { movimento: v.id + '#trasferta', cents: r?.cents ?? null, tariffa: r ? { id: r.id, revisione: r.revision } : null, quando: iso(x.ora) }; evento(S, x, !o ? 'sgancio' : o.tardiva ? 'comunicazione_tardiva' : 'sgancio_da_verificare', { viaggio: v.id, sede: v.sede, numero: n, quando: t, fonte: 'autista', nota: o?.m });
  }],
  comunica: ['viaggi', (S, v, a, x) => { agganciabile(v); if (!testo(a.numero)) no(422, 'Indica il numero comunicato.'); const t = quando(a, x), R = abbina(S, v, a.numero, { ora: Date.parse(t), planning: x.planning }); v.aggancio = { stato: 'comunicato', numero: R.numero, comunicato: t, avvisi: [...R.blocchi, ...R.avvisi], blocchi: [] }; evento(S, x, 'numero_comunicato', { viaggio: v.id, sede: v.sede, numero: R.numero, quando: t, fonte: 'cliente tramite autista' }); }],
  aggancia: ['viaggi', (S, v, a, x) => { agganciabile(v); if (v.stato === 'pianificato') { if (!a.sgancio) no(409, 'Registra prima la consegna del container portato.'); OPS.sgancio[1](S, v, a, x); } registraAggancio(S, v, a, x, quando(a, x, v.sgancio.quando, 'la consegna')); }],
  risolvi: ['viaggi', (S, v, a, x) => {
    if (a.campo === 'portato') { // consegna dubbia: se nel frattempo il container si è mosso, il fatto entra nello storico e la posizione resta quella più recente
      const g = v.sgancio, m = motivo(a); if (!g?.daVerificare) no(409, 'Nessuna consegna da verificare.'); if (x.planning === null) no(409, 'Planning non disponibile o non aggiornato: il fatto resta da verificare.'); const o = ostacolo(S, v, g.numero, g.quando, x), c = S.contenitori[g.numero]; if (o && !o.tardiva) no(409, o.m + ' Il fatto resta da verificare.');
      if (!o) deposita(S, v, g.numero, g.quando, x); else { v.sgancio = { numero: g.numero, quando: g.quando, ciclo: null, tardiva: true, verificata: m }; if (c) { c.rev++; c.storico.push({ tipo: 'sgancio', tardivo: true, quando: g.quando, registrato: iso(x.ora), viaggio: v.id, pos: { tipo: 'sede', id: v.sede }, pv: null }); } } evento(S, x, 'sgancio', { viaggio: v.id, sede: v.sede, numero: g.numero, quando: g.quando, fonte: 'responsabile', nota: m }); return;
    }
    if (v.aggancio?.stato !== 'da_verificare') no(409, 'Nessun aggancio da verificare.'); const m = motivo(a), g = v.aggancio, R = abbina(S, v, g.numero, { ora: Date.parse(g.quando), pv: g.pv, planning: x.planning }); if (!R.valido || g.numero === v.sgancio.numero) no(409, 'Serve il numero corretto: ' + R.blocchi[0]); if (R.fissi.length) no(409, R.fissi.join(' ') + ' Il fatto resta da verificare.'); if (x.planning === null) no(409, 'Controllo con Planning non disponibile: il fatto resta da verificare.');
    const c = R.c ?? (S.contenitori[g.numero] = { numero: g.numero, rev: 0, ciclo: 1, formato: null, direzione: null, pv: null, booking: null, destinazione: null, verifica: null, fermo: null, pronto: null, pos: { tipo: 'ignota', id: null, dal: null }, consegna: null, storico: [] });
    prendi(S, v, c, g.quando, g.pv, [...(R.c ? R.avvisi : ['Booking sconosciuto: da verificare.', 'Destinazione sconosciuta: da verificare.']), 'Confermato dal responsabile: ' + m], x); evento(S, x, 'aggancio', { viaggio: v.id, sede: v.sede, numero: c.numero, quando: g.quando, fonte: 'responsabile', nota: m });
  }],
  nessunPronto: ['viaggi', (S, v, a, x) => { agganciabile(v); if (v.stato !== 'consegnato') no(409, 'Registra prima la consegna.'); const t = quando(a, x, v.sgancio.quando, 'la consegna'); v.aggancio = { stato: 'nessuno_pronto', numero: null, quando: t, avvisi: [], blocchi: [] }; evento(S, x, 'nessun_container_pronto', { viaggio: v.id, sede: v.sede, numero: null, quando: t, fonte: 'cliente tramite autista' }); }],
  /** Cambia l'identità, mai il movimento: compenso, orari e viaggio restano gli stessi. */
  correggi: ['viaggi', (S, v, a, x) => {
    const m = motivo(a), n = numeroOk(a.numero);
    if (a.campo === 'portato' && v.sgancio) { const o = n !== v.sgancio.numero && ostacolo(S, v, n, v.sgancio.quando, x); if (o) no(409, o.m); }
    if (a.campo === 'portato' && v.sgancio?.daVerificare) { const g = v.sgancio; if (n === g.numero) no(409, 'Il numero è già questo.'); deposita(S, v, n, g.quando, x); evento(S, x, 'sgancio', { viaggio: v.id, sede: v.sede, numero: n, quando: g.quando, fonte: 'responsabile', nota: `Corregge ${g.numero}: ${m}` }); }
    else if (a.campo === 'portato') {
      const c = S.contenitori[v.sgancio?.numero]; if (!c) no(409, v.sgancio ? 'Consegna da verificare: container sconosciuto.' : 'Consegna non ancora registrata.'); if (n === c.numero) no(409, 'Il numero è già questo.'); if (c.ciclo !== v.sgancio.ciclo || c.pos.tipo !== 'sede' || c.consegna !== v.id) no(409, `${c.numero} è già ripartito dal cliente: correggi prima quel viaggio.`);
      const vecchio = v.sgancio, dati = { booking: c.booking, destinazione: c.destinazione, verifica: null, pronto: c.pronto }; if (vecchio.prima) { const p = S.contenitori[c.numero] = { ...vecchio.prima, rev: c.rev + 1, fermo: c.fermo, storico: c.storico }; traccia(p, x, 'correzione_sgancio', vecchio.quando, v.id); } else delete S.contenitori[c.numero]; deposita(S, v, n, vecchio.quando, x); Object.assign(S.contenitori[n], dati, { fermo: c.fermo ?? S.contenitori[n].fermo });
      for (const e of S.eventi) if (e.numero === c.numero && ['sgancio', 'prontezza'].includes(e.tipo) && e.quando >= vecchio.quando) e.annullato = true; evento(S, x, 'sgancio', { viaggio: v.id, sede: v.sede, numero: n, quando: vecchio.quando, fonte: 'responsabile', nota: 'Corregge ' + c.numero + ': ' + m });
    } else {
      const g = v.aggancio, c = S.contenitori[g?.numero]; if (g?.stato !== 'agganciato') no(409, 'Nessun aggancio da correggere.'); if (n === g.numero) no(409, 'Il numero è già questo.'); if (c.ciclo !== g.ciclo || !(c.pos.id === v.id || (v.chiusura && c.pos.tipo === v.chiusura.luogo && c.pos.dal === v.chiusura.quando))) no(409, `${c.numero} ha già un movimento successivo: correggi prima quello.`);
      c.pos = g.da; c.pv = g.pvPrima; c.rev++; traccia(c, x, 'correzione_aggancio', g.quando, v.id); for (const e of S.eventi) if (e.viaggio === v.id && e.tipo === 'aggancio') e.annullato = true; evento(S, x, 'correzione_aggancio', { viaggio: v.id, sede: v.sede, numero: c.numero, quando: g.quando, fonte: 'responsabile', nota: `Rimesso presso il cliente: ${m}` }); registraAggancio(S, v, { numero: n, pv: g.pv }, x, g.quando);
    }
  }],
  chiudi: ['viaggi', (S, v, a, x) => {
    if (v.stato !== 'consegnato') no(409, v.stato === 'concluso' ? 'Viaggio già concluso.' : 'Consegna non ancora registrata.'); const g = v.aggancio, senza = g?.stato === 'nessuno_pronto'; if (g && !senza && g.stato !== 'agganciato') no(409, 'Aggancio non confermato: il viaggio resta aperto.'); if (!g && v.sgancio.daVerificare) no(409, 'Consegna da verificare: il viaggio resta aperto.'); if (!senza && !['piazzale', 'terminal'].includes(a.luogo)) no(422, 'Indica piazzale o terminal.');
    const t = quando(a, x, g?.quando ?? v.sgancio.quando, 'l’ultimo evento'), n = senza ? null : g?.numero ?? v.sgancio.numero, c = S.contenitori[n], avvisi = [], mio = c && (g ? c.pos.id === v.id : c.pos.tipo === 'sede' && c.consegna === v.id && c.ciclo === v.sgancio.ciclo); if (c && !mio) avvisi.push('Il container ha un movimento più recente: posizione non aggiornata, da verificare.'); if (c && a.luogo === 'terminal' && !autorizzata(c, Date.parse(t))) avvisi.push('Arrivo al terminal registrato senza accettazione confermata.'); if (c && a.luogo === 'piazzale' && minutiRoma(t) > CHIUSURA_PIAZZALE) avvisi.push('Rientro dopo la chiusura del piazzale (18:00).');
    v.stato = 'concluso'; v.chiusura = { luogo: senza ? null : a.luogo, quando: t, avvisi }; if (mio) { c.rev++; collocaChiuso(c, v, x); } evento(S, x, 'arrivo_finale', { viaggio: v.id, sede: null, numero: n, quando: t, fonte: 'autista', nota: senza ? 'Senza container' : a.luogo });
  }],
  tariffa: ['viaggi', (S, v, a, x) => { if (!v.compenso || v.compenso.cents !== null) no(409, 'Il compenso è già fissato alla consegna.'); const r = x.tariffa(sedeDi(S, v.sede)) ?? no(422, 'Tariffa aziendale ancora assente.'); Object.assign(v.compenso, { cents: r.cents, tariffa: { id: r.id, revisione: r.revision } }); }],
  prontezza: ['contenitori', (S, c, a, x) => { if (c.pos.tipo !== 'sede') no(409, 'Il container non è presso un cliente.'); if (c.pronto) no(409, 'Prontezza già comunicata.'); const t = quando(a, x, c.pos.dal, 'la consegna'); c.pronto = t; evento(S, x, 'prontezza', { viaggio: c.consegna, sede: c.pos.id, numero: c.numero, quando: t, fonte: 'cliente', minuti: Math.round((Date.parse(t) - Date.parse(c.pos.dal)) / 6e4) }); }],
  fermo: ['contenitori', (S, c, a, x) => { c.fermo = testo(a.motivo) || null; evento(S, x, 'disponibilita', { viaggio: null, sede: c.pos.id, numero: c.numero, quando: iso(x.ora), fonte: 'responsabile', nota: c.fermo ?? 'Disponibile' }); }],
  carico: ['contenitori', (S, c, a, x) => { const v = S.viaggi.findLast(q => q.aggancio?.stato === 'agganciato' && q.aggancio.numero === c.numero && q.aggancio.ciclo === c.ciclo); if (!['pieno', 'vuoto'].includes(a.pv)) no(422, 'Indica pieno o vuoto.'); if (!v || c.pv) no(409, 'Pieno/vuoto già registrato.'); c.pv = v.aggancio.pv = a.pv; v.aggancio.avvisi = v.aggancio.avvisi.filter(m => m !== PV_IGNOTO); v.rev++; traccia(c, x, 'pieno_vuoto', iso(x.ora), v.id); evento(S, x, 'pieno_vuoto', { viaggio: v.id, sede: null, numero: c.numero, quando: iso(x.ora), fonte: 'autista', nota: a.pv }); }],
  verifica: ['contenitori', (S, c, a, x) => { const b = testo(a.booking, 40).toUpperCase(), d = testo(a.destinazione), r = testo(a.riferimento), f = a.fino ? Date.parse(a.fino) : null; if (!b || !d || r.length < 3) no(422, 'Servono booking, terminal e riferimento dell’accettazione.'); if (Number.isNaN(f) || (f && f < x.ora)) no(422, 'Accettazione scaduta o non valida.'); Object.assign(c, { booking: b, destinazione: d, verifica: { riferimento: r, fino: f ? iso(f) : null, quando: iso(x.ora) } }); evento(S, x, 'destinazione_verificata', { viaggio: c.pos.tipo === 'viaggio' ? c.pos.id : null, sede: null, numero: c.numero, quando: iso(x.ora), fonte: 'responsabile', nota: `${b} · ${d} · ${r}` }); }],
  sede: ['sedi', (S, s, a) => { const p = a.permanenza; if (!['aggancio', 'diretta'].includes(a.modalita)) no(422, 'Modalità della sede non valida.'); if (p && !(['min', 'centrale', 'prudenziale'].every(k => Number.isInteger(p[k]) && p[k] > 0 && p[k] <= 2880) && p.min <= p.centrale && p.centrale <= p.prudenziale)) no(422, 'Permanenza: minimo ≤ centrale ≤ prudenziale.'); Object.assign(s, { modalita: a.modalita, permanenza: p ? { min: p.min, centrale: p.centrale, prudenziale: p.prudenziale } : null }); }]
};
/** Esegue una richiesta su una COPIA: errore = nessun effetto; stesso `requestId` = stessa risposta, nessun secondo effetto. x: { ora, autisti:Set, tariffa(sede), simulazione, planning(numero) dallo stato noto al server | null se non disponibile o superato } */
export function esegui(S0, { op, id = null, args, expectedRevision = null, requestId }, x) {
  if (!/^[\w-]{8,100}$/.test(requestId || '') || !Object.hasOwn(OPS, op ?? '')) no(400, 'Richiesta non valida.'); const a = args && typeof args === 'object' ? args : {}, impronta = JSON.stringify([op, id, a]), gia = Object.hasOwn(S0.ricevute, requestId) && S0.ricevute[requestId];
  if (gia) { if (gia.impronta !== impronta) no(409, 'Identificativo già usato per un’altra richiesta.'); return { S: S0, esito: { ...gia.esito, ripetuta: true } }; }
  const S = structuredClone(S0), [dove, f] = OPS[op]; let o = null; if (dove) { o = dove === 'contenitori' ? (Object.hasOwn(S.contenitori, id ?? '') ? S.contenitori[id] : null) : S[dove].find(q => q.id === id); if (!o) no(404, 'Elemento non trovato: aggiorna la pagina.'); if (o.rev !== expectedRevision) no(409, 'Dato cambiato su un altro dispositivo: aggiornato, ricontrolla e ripeti.'); }
  const nuovo = f(S, o, a, x) ?? o; if (o) o.rev++; S.rev++; const esito = { id: nuovo.id ?? nuovo.numero, rev: nuovo.rev, stato: nuovo.sgancio?.daVerificare ? 'da_verificare' : nuovo.aggancio?.stato ?? null }; S.ricevute[requestId] = { impronta, esito }; return { S, esito };
}

/** Passaggi FISICI al piazzale del giorno: solo viaggi confermati con origine piazzale. Ritiri al terminal e agganci dal cliente restano fuori. `planning(numero)`: vedi `impegnoPlanning`. */
export function passaggiPiazzale(S, giorno, nome, planning = () => null) {
  const per = new Map(); let esclusi = 0;
  for (const v of S.viaggi.filter(q => q.data === giorno && q.stato === 'pianificato').sort((a, b) => a.ora.localeCompare(b.ora))) {
    const g = per.get(v.autista) ?? { n: 0, righe: [] }; per.set(v.autista, g); g.n++; if (v.origine !== 'piazzale') continue; if (!v.conferma) { esclusi++; continue; } const s = S.sedi.find(q => q.id === v.sede), pl = v.portare ? planning(v.portare) : null, qui = v.portare && alPiazzale(S.contenitori[v.portare], pl);
    g.righe.push({ seq: g.n, id: v.id, ora: v.ora, numero: v.portare ?? '', tipo: [v.formato, v.direzione].filter(Boolean).join(' · '), verso: `${s.cliente} · ${s.citta}`, ...(!v.portare ? { azione: 'ATTENDI', nota: 'Numero da comunicare' } : !qui ? { azione: 'ATTENDI', nota: 'Non ancora al piazzale' } : pl?.scarico ? { azione: 'ATTENDI', nota: 'In scarico' } : pl?.pronto ? { azione: 'ATTENDI', nota: 'VERIFICA: per altro viaggio' } : v.preparato ? { azione: 'AGGANCIA', nota: 'Pronto su rimorchio' } : { azione: 'CARICA', nota: 'A terra, da preparare' }) });
  }
  return { esclusi, autisti: [...per].filter(([, g]) => g.righe.length).map(([id, g]) => ({ id: 'pos:' + id, nome: nome(id) + ' · posizionamenti', righe: g.righe })), conferma: S.viaggi.filter(v => v.data === giorno && v.conferma && v.origine === 'piazzale' && v.stato === 'pianificato').map(v => v.conferma).sort().at(-1) ?? null };
}
/** Unisce i passaggi al programma di Planning senza toccarne i viaggi; il controllo unico decide per ultimo. */
export function unisci(P, S, nome) {
  if (!S) return controlla(P, null); const Q = passaggiPiazzale(S, P.domani, nome, n => impegnoPlanning(P, n)); if (!Q.autisti.length && !Q.esclusi) return controlla(P, S); const T = P.totali;
  return controlla({ ...P, revisione: P.revisione + '-P' + S.rev, confermato: P.confermato ?? Q.conferma, autisti: [...P.autisti, ...Q.autisti], totali: { ...T, esclusi: T.esclusi + Q.esclusi } }, S);
}
