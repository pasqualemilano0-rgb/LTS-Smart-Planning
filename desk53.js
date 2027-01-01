/** Interfaccia V6.3 (solo presentazione): menu comprimibile, elementi grafici e viste delle tavole approvate. Nessun salvataggio, nessun calcolo del motore. */
import { ico } from './icons.js';
import { dirOf, DIRL } from './flow.js';
import { stateOf } from './trips.js';
import { tripStateP } from './pending.js';
import { dayIndex, dayToDate, weekKey } from './engine.js';
import { dayEarn, dayWindow, driversFree, urgentAcceptances } from './v40.js';
import { inventory, tsOf } from './containers.js';
import { sectionOf, hoursText } from './ports.js';
import { isoToIt } from './v47.js';
import { economia, targets } from './assign53.mjs';
import { compensi } from './sostituzioni53.mjs';
/** Menu laterale comprimibile (solo presentazione; stato solo in memoria, nessun salvataggio). */
const b = document.getElementById('navtoggle');
if (b) { const set = on => { document.body.classList.toggle('nav-min', on); b.setAttribute('aria-expanded', String(!on)); b.title = on ? 'Espandi menu' : 'Comprimi menu'; b.setAttribute('aria-label', b.title); }; b.onclick = () => set(!document.body.classList.contains('nav-min')); set(false); }

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const NI = { dots: '<g fill="currentColor" stroke="none"><circle cx="6.5" cy="6.5" r="4.5"/><circle cx="17.5" cy="6.5" r="4.5"/><circle cx="6.5" cy="17.5" r="4.5"/><circle cx="17.5" cy="17.5" r="4.5"/></g>', list: '<rect x="2.5" y="3" width="19" height="18" rx="2"/><path d="M7 9.5h10M7 14.5h10"/>', cal: '<rect x="2.5" y="4.5" width="19" height="17" rx="2"/><path d="M2.5 11h19M7.5 1.5v6M16.5 1.5v6"/>', user: '<circle cx="12" cy="7.5" r="4.5" fill="currentColor" stroke="none"/><path d="M2.5 20c3-7 16-7 19 0"/>', ring: '<circle cx="12" cy="12" r="7"/>' };
export const nico = k => `<svg class="ni" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true">${NI[k]}</svg>`;
/** Testo diverso su PC e telefono, secondo le tavole approvate. */
export const dm = (d, m) => (m == null || m === d ? d : `<span class="d6">${d}</span><span class="m6">${m}</span>`);
export const pri = (attr, n, c = 'pri') => `<button type="button" class="btn ${c}" ${attr}>${n}</button>`;
export const k46 = L => `<dl class="kpi4">${L.map(([l, v, sub, ml]) => `<div><dt>${dm(l, ml)}</dt><dd>${v}<small>${sub}</small></dd></div>`).join('')}</dl>`;
export const chip6 = (c, t) => `<span class="stb ${c}">${t}</span>`;
/** Tabella delle tavole: ultima colonna = stato. */
export const tb6 = (heads, rows, vuoto) => (rows.length ? `<table class="t6"><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>` : `<p class="note">${vuoto}</p>`);
export const bar6 = (v, max, c = '', l = '') => `<progress class="${c}" max="${max || 1}" value="${v ?? 0}" aria-label="${l}"></progress>`;
export const eur0 = v => (v == null ? '—' : '€ ' + Math.round(v).toLocaleString('it-IT'));
export const PER6 = { g: ['Oggi', 'Obiettivo giornaliero'], s: ['Settimana', 'Media per giornata nella settimana'], m: ['Mese', 'Maturato e programmato'] };
export const navBtn = (k, n) => `<button class="btn alt" data-nav="${k}">${esc(n)}</button>`;
export const navBox = (t, items, nota = '') => `<section class="card"><h2>${t}</h2>${nota ? `<p class="note">${nota}</p>` : ''}<div class="row">${items.map(([k, n]) => navBtn(k, n)).join('')}</div></section>`;
export const secDi = r => (r.k === 'compagnia' ? 'cliente' : r.k === 'destinazione' ? 'terminal' : r.sec);
/** Passaggi guidati: ancore del modulo unico e avanzamento dai dati ancora mancanti. */
export function passi6(C, mode, fine) {
  const agg = mode === 'aggancio', L = agg ? [['modo', 'Tipo'], ['container', 'Container'], ['quando', 'Data e ora'], ['riepilogo', 'Riepilogo']] : [['modo', 'Tipo'], ['cliente', 'Cliente e compagnia'], ['container', 'Container'], ['terminal', 'Itinerario'], ['riepilogo', 'Riepilogo']];
  const M = C.rows.filter(r => r.st === 'mancante').map(r => ({ ...r, sec: secDi(r) })), at = M.map(r => L.findIndex(x => x[0] === (!agg && r.sec === 'quando' ? 'terminal' : r.sec))), i = M.length ? Math.max(0, Math.min(...at)) : L.length - 1;
  if (!fine) return `<div id="st6"><nav class="pl6 d6" aria-label="Passaggi">${L.map(([k, n], x) => `<button type="button" data-go="${k}"${x === i ? ' class="on" aria-current="step"' : ''}>${x + 1}&nbsp; ${n}</button>`).join('')}</nav><progress class="m6 te" max="${L.length}" value="${i + 1}" aria-label="Avanzamento"></progress></div>`;
  const nx = M.filter((_, x) => at[x] === i);
  return `<section class="card np6" id="np6"><div><h2>Prossimo passaggio</h2><p class="s6">${nx.length ? esc(nx.map(r => r.label).join(', ')) : C.errors.length ? esc(C.errors[0]) : 'Dati richiesti completi: controlla il riepilogo e salva'}</p></div><button type="button" class="btn pri" data-go="${nx[0]?.sec ?? 'riepilogo'}" data-k="${nx[0]?.k ?? ''}">Continua →</button></section>`;
}
export const menu6 = () => `<nav class="me6" aria-label="Tutte le sezioni">${[['clitar', 'Clienti e compagnie'], ['aut', 'Autisti'], ['terminal', 'Porti e terminal'], ['risorse', 'Risorse e container'], ['compensi', 'Compensi autisti'], ['appren', 'Apprendimento'], ['arch', 'Archivio viaggi'], ['sett', 'Impostazioni e backup'], ['lts', 'Collegamento LTS']].map(([k, n]) => `<button type="button" data-nav="${k}">${n}<i aria-hidden="true">›</i></button>`).join('')}</nav>`;

/** Recupero dei dati LTS prima che siano disponibili: { k: 'corso' | 'errore', t, d } oppure null (dati presenti, o app non collegata). Solo testi di stato, mai dati. */
export function recuperoLts({ live, stato, client, avviando, occupato, tentato, esito, offline, modifica }) {
  const err = (t, d) => ({ k: 'errore', t, d }), corso = { k: 'corso', t: 'Sincronizzazione in corso…', d: 'I dati compaiono da soli al termine.' }; if (live) return null;
  if (!client) return stato === 'sessione terminata' ? err('Sessione LTS terminata.', 'Accedi di nuovo da Impostazioni → Collegamento LTS.') : avviando ? corso : null;
  if (!client.authenticated && !client.inRipresa) return null;
  if (offline) return err('Rete assente.', 'La sincronizzazione LTS riprende da sola con la connessione.');
  if (client.inRipresa) return /ripresa automatica/.test(stato) ? err('LTS non raggiungibile.', 'Nuovo tentativo automatico. I dati tornano solo dopo la verifica della sessione.') : corso;
  if (occupato) return corso; if (tentato) return err('Sincronizzazione non riuscita.', esito || 'Riprova da Impostazioni → Collegamento LTS.');
  return modifica ? err('Sincronizzazione in attesa.', 'Riparte quando chiudi la modifica in corso.') : corso;
}
/** Viste che leggono lo stato dell’app: X espone stato e funzioni di app.js (tab, ltsState e client sempre aggiornati). */
export function creaViste(X) {
  const { $, CONT, D1, NAVI, S, SES, alerts, blockers, cfgEff, doneTrips, dt, fdate, flashMsg, hd, nowMin, recupero, render, torre68, status, tbl, today, trCtx, tripOf, vw } = X;
  /** Schede di sezione: [vista[#ancora], etichetta, etichetta telefono]. */
  const PILLS = {
    turni: [['turni', 'Timeline', 'Piano'], ['cal', 'Calendario'], ['mappa', 'Mappa'], ['opt', 'Ottimizzatore'], ['abbin', 'Abbinamenti'], ['genera', 'Imprevisti']],
    abbin: [['abbin', 'Suggerimenti'], ['opt', 'Ottimizzatore'], ['cal', 'Calendario'], ['mappa', 'Mappa'], ['genera', 'Imprevisti']],
    clitar: [['clitar', 'Clienti'], ['clienti', 'Stabilimenti'], ['clitar#adv-cli', 'Tariffe'], ['comp', 'Compagnie'], ['intel', 'Customer Intelligence']],
    terminal: [['terminal', 'Terminal'], ['porti', 'Porti'], ['terminal#fin6', 'Accettazione nave'], ['terminal#adv-term', 'Orari e chiusure', 'Orari']],
    risorse: [['risorse', 'Semirimorchi'], ['risorse#dh6', 'Drop &amp; Hook'], ['cont', 'Container'], ['inv', 'Inventario'], ['recup', 'Recuperi']],
    sett: [['sett', 'Collegamento LTS'], ['d1', 'Archivio D1'], ['bk', 'Backup'], ['imp', 'Impostazioni'], ['norm', 'Normativa']]
  };
  const pills = (L, on = X.tab) => `<nav class="pl6" aria-label="Viste della sezione">${L.map(([k, n, m]) => { const [v, j] = k.split('#'), o = k === on; return `<button type="button" data-nav="${v}"${j ? ` data-jump="${j}"` : ''}${o ? ' class="on" aria-current="page"' : ''}>${dm(n, m)}</button>`; }).join('')}</nav>`;
  const giorno6 = () => (dashDay() === today() ? 'di oggi' : esc(fdate(dashDay())));
  const VIAGGI_T = () => 'Viaggi' + (vw.mode === 'giorno' && vw.date === today() ? ' di oggi' : '');
  /** Intestazione di pagina: [titolo, sottotitolo, azioni, schede, titolo telefono, sottotitolo telefono]. */
  const HEAD = {
    dash: () => ['Pianificazione ' + giorno6(), 'Riepilogo operativo e assegnazioni della flotta', pri('data-nav="nuovo"', '+ Nuovo viaggio', 'pri nomob'), '', 'Home', 'Pianificazione ' + giorno6()],
    torre: () => ['Torre di controllo', 'Priorità, ritardi e situazioni da verificare', pri('data-nav="turni"', 'Apri piano')],
    viaggi: () => [VIAGGI_T(), 'Cerca, filtra e gestisci gli ordini di lavoro', pri('id="vnew"', '+ Nuovo viaggio'), '', null, 'Filtra e gestisci gli ordini'],
    nuovo: () => ['Nuovo viaggio', 'Inserimento guidato · niente campi inutili', pri('id="vcancel"', 'Annulla', 'alt') + pri('id="vback" title="Conserva la bozza e torna ai viaggi"', 'Salva bozza'), '', null, 'Passaggi guidati<span id="st6n"></span>'],
    turni: () => ['Programmazione autisti', 'Piano di lavoro · seleziona la giornata', pri('id="as-ric" title="Ricalcola mantenendo le assegnazioni bloccate"' + (S.plan ? '' : ' disabled'), 'Ricalcola', 'alt nomob') + pri('id="genT"' + (S.trips.length ? '' : ' disabled'), 'Genera piano'), PILLS.turni, 'Programmazione', 'Piano di lavoro · seleziona la giornata'],
    abbin: () => ['Abbinamenti intelligenti', 'Proposte compatibili con vincoli operativi da verificare', pri('id="recalc"' + (S.trips.length ? '' : ' disabled'), 'Ricalcola'), PILLS.abbin, 'Abbinamenti'],
    cal: () => ['Calendario', 'Viaggi assegnati per giorno e per settimana', '', PILLS.turni],
    mappa: () => ['Mappa operativa', 'Strutture, clienti e percorsi assegnati', '', PILLS.turni],
    opt: () => ['Ottimizzatore', 'Confronto delle strategie di programmazione', '', PILLS.turni],
    genera: () => ['Imprevisti e indisponibilità', 'Ricalcolo, congestione portuale e approvazione', '', PILLS.turni, 'Imprevisti'],
    clitar: () => ['Clienti e stabilimenti', 'Anagrafiche e tariffe importate in sola lettura dal Registro Viaggi', pri('data-jump="sf"', '+ Nuovo cliente'), PILLS.clitar, 'Clienti', 'Anagrafiche, sedi e tariffe'],
    clienti: () => ['Clienti e stabilimenti', 'Sedi, città e indirizzi degli stabilimenti', pri('data-jump="sf"', '+ Nuovo stabilimento'), PILLS.clitar, 'Stabilimenti'],
    comp: () => ['Compagnie marittime', 'Codici, terminal serviti e regole di ritiro e riconsegna', '', PILLS.clitar, 'Compagnie'],
    intel: () => ['Customer Intelligence', 'Sedi, coordinate e tempi medi registrati', '', PILLS.clitar],
    aut: () => ['Anagrafica autisti', 'Flotta, disponibilità e assegnazioni', pri('data-jump="drv"', '+ Nuovo autista'), '', 'Autisti'],
    terminal: () => ['Porti e terminal', 'Orari, chiusure, booking e cut-off', pri('data-jump="sec-v"', '+ Aggiungi terminal', 'pri nomob'), PILLS.terminal, null, 'Orari e cut-off da verificare'],
    porti: () => ['Porti e terminal', 'Terminal portuali di ritiro e consegna del pieno', pri('data-jump="sec-p"', '+ Aggiungi terminal', 'pri nomob'), PILLS.terminal, null, 'Orari e cut-off da verificare'],
    term: () => ['Porti e terminal', 'Orari, chiusure, booking e cut-off', pri('data-jump="sec-v"', '+ Aggiungi terminal', 'pri nomob'), PILLS.terminal],
    risorse: () => ['Risorse logistiche', 'Semirimorchi, container, recuperi e scadenze', pri('data-jump="sr6"', '+ Nuova risorsa'), PILLS.risorse, 'Risorse', 'Semirimorchi e container'],
    cont: () => ['Container', 'Ciclo di vita, posizione e scadenze', '', PILLS.risorse],
    inv: () => ['Inventario container', 'Disponibilità prevista e confermata', '', PILLS.risorse, 'Inventario'],
    recup: () => ['Recupero e scadenze', 'Container sganciati da recuperare e penali', '', PILLS.risorse, 'Recuperi'],
    compensi: () => ['Monitoraggio economico', 'Equilibrio dei compensi per giorno e per autista', pri('id="rep6"' + (S.drivers.length ? '' : ' disabled'), 'Esporta report', 'pri nomob') + `<button type="button" class="btn alt m6" data-nav="econ">Vedi report</button>`, '', 'Compensi', PER6[vw.per6 || 'g'][1]],
    econ: () => ['Monitoraggio economico', 'Obiettivi, fabbisogno e scostamenti', '', [['compensi', 'Compensi previsti'], ['econ', 'Monitoraggio economico']], 'Report economico'],
    appren: () => ['Apprendimento', 'Osservazioni confermate, durate e strutture per compagnia', pri('data-nav="memv"', 'Memoria logistica')],
    appr: () => ['Apprendimento e strategie', 'Regole apprese dalle operazioni confermate'], memv: () => ['Memoria logistica', 'Osservazioni reali salvate su questo dispositivo'], stat: () => ['Statistiche', 'Tempi, affidabilità e misure registrate'], ind: () => ['Indicatori avanzati', 'Stato dell’applicazione e del piano'],
    arch: () => ['Archivio viaggi', 'Viaggi completati e registrazioni reali', pri('data-nav="reg"', 'Registra arrivo e partenza'), '', 'Archivio'],
    reg: () => ['Arrivo e partenza', 'Registrazione dei tempi reali'], truck: () => ['Truck Intelligence', 'Mezzi, restrizioni e costi'],
    sett: () => ['Archivio e collegamento LTS', 'Memoria logistica, sincronizzazione, backup e controllo locale', pri('data-nav="arch"', 'Apri archivio'), PILLS.sett, 'Impostazioni', 'Backup, sincronizzazione e controllo'],
    d1: () => ['Archivio D1', 'Sincronizzazione cloud facoltativa', '', PILLS.sett], bk: () => ['Backup e ripristino', 'Integrità, versioni e conservazione dei dati', '', PILLS.sett], imp: () => ['Autisti e impostazioni', 'Configurazione tecnica', '', PILLS.sett, 'Impostazioni'], norm: () => ['Monitoraggio normativo', 'Regole applicate e controlli non verificabili', '', PILLS.sett, 'Normativa'],
    lts: () => ['Collegamento LTS', 'Accesso in sola lettura ai dati autorizzati', '', PILLS.sett.map((x, i) => (i ? x : ['lts', x[1]]))],
    menu: () => ['Menu', 'Tutte le sezioni']
  };
  const head6 = () => { if (!HEAD[X.tab] || (X.tab === 'lts' && !X.client?.authenticated)) return ''; const [t, s, a = '', p, mt, ms] = HEAD[X.tab](); return `<header class="hd6"><div><h1>${dm(t, mt)}</h1><p>${dm(s, ms)}</p></div><img src="icons/lts-logo.png" alt="" width="1000" height="394"></header>${a ? `<div class="ha6">${a}</div>` : ''}${p ? pills(p) : ''}`; };
  /** Compenso per autista: g = giorno mostrato, s = media per giornata della settimana, m = maturato + programmato del mese. */
  function comp6(per = 'g') {
    const p = S.plan, c = cfgEff(), T = targets(c), t = per === 'm' ? T.mensile : T.feriale, d = dayIndex(dashDay()), wk = weekKey(d), eco = per === 'm' ? economia({ drivers: S.drivers, trips: doneTrips(), cfg: c, oggi: today() }) : [];
    const L = S.drivers.map(a => {
      const b = p?.byDriver.find(x => x.driver.id === a.id), g = x => (b ? dayEarn(b.ev.per, id => tripOf(id)?.valore, b.ev.navs, x, p.cfg.navettaValue) : 0), w = per === 's' ? Array.from({ length: 7 }, (_, i) => g(wk + i)).filter(Boolean) : [];
      return { a, v: per === 'm' ? (eco.find(e => e.id === a.id)?.maturato ?? 0) + (b?.ev.earn ?? 0) : !p ? null : per === 's' ? (w.length ? w.reduce((x, y) => x + y, 0) / w.length : 0) : g(d) };
    });
    const has = L.some(x => x.v != null), ok = has ? L.filter(x => x.v >= t).length : null;
    return { L, t, T, n: L.length, ok, no: has ? L.length - ok : null, media: has ? L.reduce((x, y) => x + y.v, 0) / L.length : null };
  }
  const dcls = t => (dirOf(t) === 'export' ? 'ex' : 'im');
  const luogo = id => { const l = S.locations.find(x => x.id === id); return String((l?.cliente && l.citta) || l?.nome || id || '—').replace(/^Porto di /, ''); };
  const itin = t => [t.ritiro, t.destinazione, t.riconsegna !== t.ritiro ? t.riconsegna : ''].filter(Boolean).map(luogo).join(' → ');
  const statoB = k => { const s = stateOf(k); return `<span class="stb ${{ ok: 'ok', prog: 'ok', run: 'te', done: 'gy', info: 'inf' }[s.c] || 'wa'}" title="${esc(s.d)}">${k === 'programmato' ? 'Assegnato' : esc(s.t)}</span>`; };
  /** Giorno mostrato in dashboard: oggi se ha viaggi, altrimenti il primo giorno successivo con viaggi aperti. */
  const dashDay = () => { const o = today(), g = S.trips.map(t => t.data).filter(d => d >= o).sort(); return g[0] ?? o; };
  const dashLab = d => (d === today() ? 'Oggi' : fdate(d));
  function dashTl(p, giorno, vuoto) {
    const d = dayIndex(giorno), d0 = d * 1440, on = x => x.end > d0 && x.begin < d0 + 1440, rows = (p?.byDriver ?? []).map(b => ({ b, per: b.ev.per.filter(on) })).filter(r => r.per.length);
    const W = dayWindow(rows.flatMap(r => r.per.map(x => ({ from: x.begin, to: x.end }))), d0); W.a = Math.min(W.a, d0 + 360); W.z = Math.max(W.z, d0 + 1080); const w = W.z - W.a, step = 240, ticks = Array.from({ length: Math.floor(w / step) + 1 }, (_, i) => i * step);
    const pos = (v, z) => `left:${((Math.max(v, W.a) - W.a) / w * 100).toFixed(2)}%;width:${((Math.min(z, W.z) - Math.max(v, W.a)) / w * 100).toFixed(2)}%`, ora = (a, z) => hd(a) + '–' + hd(z);
    return `<section class="card dtl"><h2>Timeline operativa</h2><p class="s6">Viaggi, attese e margini del piano proposto</p>${rows.length ? `<div class="dscr"><div class="dtr dax" aria-hidden="true"><span></span><div>${ticks.map(k => `<i style="left:${(k / w * 100).toFixed(2)}%">${hd(W.a + k)}</i>`).join('')}</div></div>${rows.map(({ b, per }) => `<div class="dtr"><span>${esc(b.driver.nome)}</span><div class="dbar" style="--st:${(step / w * 100).toFixed(3)}%">${b.ev.seg.filter(g => (g.k === 'attesa' || g.k === 'pausa') && g.to > W.a && g.from < W.z).map(g => { const l = g.k === 'attesa' ? 'ATTESA' : 'PAUSA'; return `<i class="wt" role="img" aria-label="${l} ${ora(g.from, g.to)}" title="${l} ${ora(g.from, g.to)}" style="${pos(g.from, g.to)}">${l}</i>`; }).join('')}${per.map(x => { const t = tripOf(x.id), l = `${DIRL[dirOf(t)]} ${ora(x.begin, x.end)} ${t.cliente}`; return `<i class="${dcls(t)}" role="img" aria-label="${esc(l)}" title="${esc(l)}" style="${pos(x.begin, x.end)}">${DIRL[dirOf(t)]}</i>`; }).join('')}</div></div>`).join('')}</div>` : `<p class="note">${vuoto || 'Genera la programmazione per vedere viaggi, attese e assegnazioni.'}</p>`}</section>`;
  }
  function dashEco() {
    const E = comp6();
    return `<section class="card deco"><h2>Equità economica</h2><p class="s6 d6">Obiettivo per autista</p><p class="dob d6">${eur0(E.t).replace(' ', '')}</p>${bar6(E.ok, E.n, '', 'Autisti in obiettivo')}<p class="g d6">${E.ok == null ? '—' : E.ok + ' / ' + E.n} in obiettivo</p><p class="d6">${E.no ?? '—'} da riequilibrare</p><p class="m6">${E.ok == null ? '—' : E.ok + ' / ' + E.n} autisti in obiettivo</p></section>`;
  }
  function dashTrips(L, vuoto) {
    return `<section class="card dtb"><h2>Viaggi da seguire</h2>${tb6(['Tipo', 'Cliente', 'Itinerario', 'Ora', 'Stato'], L.slice(0, 8).map(t => `<tr><td><span class="dtag ${dcls(t)}">${DIRL[dirOf(t)]}</span></td><td><button class="dop" data-open="${esc(t.id)}">${esc(t.cliente)}</button></td><td>${esc(itin(t))}</td><td>${esc(t.ora || '—')}</td><td>${statoB(tripStateP(t, trCtx(t)))}</td></tr>`), vuoto || 'Nessun viaggio inserito. Premi <b>Nuovo viaggio</b> per iniziare.')}${L.length > 8 ? `<p><button class="lnk" data-t2="viaggi">Vedi tutti (${L.length}) →</button></p>` : ''}</section>`;
  }
  function home3() {
    const R = recupero(), corso = R?.k === 'corso', nd = R && (corso ? 'In attesa dei dati LTS.' : 'Dati LTS non disponibili.'), q = v => (R && (corso || !v) ? '—' : v);
    const p = S.plan, st = status(), bl = p ? blockers(S) : [], A = alerts().filter(a => a.lv !== 'ok'), open = S.trips.filter(t => t.esec !== 'completato');
    const toPlan = open.filter(t => !S.assign?.[t.id]).length, free = driversFree(S.drivers, vw.date).length, cd = inventory(CONT(), nowMin()).oggi.length, urg = urgentAcceptances(Object.values(NAVI()), nowMin(), tsOf).length;
    const stat = (b, l, go, w, sub = '') => `<button class="hs${w ? ' w' : ''}" data-t2="${go}"><small>${l}</small><b>${b}${sub ? ` <i>${sub}</i>` : ''}</b></button>`;
    const al = a => `<div class="al ${a.lv}">${ico('triangle-alert', 18)}<span><b>${esc(a.msg)}</b><small>${esc(a.cat)}</small></span><button class="btn alt sm" data-t2="${a.go}"${a.m ? ` data-m68="${a.m}"` : ''}>Apri</button></div>`;
    const items = [...(bl.length ? [{ lv: 'bad', msg: 'Approvazione bloccata: ' + bl[0], cat: 'Programmazione', go: 'turni' }] : []), ...A];
    const g = dashDay(), L = S.trips.filter(t => t.data === g).sort((x, y) => String(x.ora ?? '').localeCompare(String(y.ora ?? ''))), as = p ? L.filter(t => S.assign?.[t.id]).length : 0, lib = driversFree(S.drivers, g).length;
    const da = L.filter(t => !S.assign?.[t.id]).length, an = A.filter(a => a.lv === 'bad').length;
    return `${flashMsg()}
    ${R ? `<p class="al ${corso ? 'inf' : 'warn'}" id="h-lts" role="status">${ico('info', 18)}<span><b>${esc(R.t)}</b><small>${esc(R.d)}${corso ? '' : ' Qui sotto solo i dati salvati su questo dispositivo.'}</small></span></p>` : S.drivers.length || S.live ? '' : `<p class="al warn">${ico('info', 18)}<span><b>Nessun dato caricato.</b><small>Collega LTS (Impostazioni) o inserisci autisti, tariffe e percorrenze a mano.</small></span></p>`}
    ${k46([['Viaggi totali', q(L.length), esc(dashLab(g)), 'Viaggi'], ['Assegnati', p ? q(as) : '—', nd ? nd : p && L.length ? (as / L.length * 100).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + '% del totale' : 'Da programmare'], ['Autisti', q(lib), 'Disponibili'], ['Media autista', corso ? '—' : eur0(comp6().media), 'Obiettivo giornaliero ' + eur0(targets(cfgEff()).feriale), 'Media']])}
    <div class="dgrid">${dashTl(corso ? null : p, g, nd)}${corso ? '' : dashEco()}</div>
    <section class="card m6 seg6"><h2>Da seguire</h2><p>${nd && (corso || !L.length) ? nd : chip6('wa', da + ' da assegnare')} ${corso || (nd && !an) ? '' : chip6(an ? 'ko' : 'ok', an + (an === 1 ? ' anomalia' : ' anomalie'))}</p><button class="btn pri" data-t2="turni">Apri programmazione</button> <button class="btn alt" data-t2="torre">Centro operativo</button></section>
    ${dashTrips(corso ? [] : L, nd)}
    <h3 class="l">Azioni e indicatori operativi</h3>
    <div class="hact"><button class="btn ok" id="gen2"${S.trips.length ? '' : ' disabled'}>${ico('zap', 16)} Genera programmazione</button>${p && st !== 'approvata' ? `<button class="btn alt" id="apr2">${ico('circle-check', 16)} Approva</button>` : ''}<button class="btn alt t8-dsk" data-t2="torre">Centro operativo</button><span class="note">${q(S.trips.length)} viaggi inseriti${p ? ' · programmazione ' + st : ''}</span></div>
    <div class="hstat">${stat(q(toPlan), 'Viaggi da programmare', 'viaggi')}${stat(q(free), 'Autisti disponibili', 'imp', 0, '/ ' + q(S.drivers.length))}${stat(q(cd), 'Container disponibili', 'inv')}${stat(q(urg), 'Accettazioni urgenti', 'viaggi', !corso && urg)}${stat(q(A.length), 'Criticità', 'torre', !corso && A.length)}</div>
    <h3 class="l">Richiede attenzione</h3>${(corso ? '' : items.slice(0, 6).map(al).join('')) || `<p class="empty">${nd || 'Nessuna criticità rilevata.'}</p>`}${!corso && items.length > 6 ? `<p><button class="btn alt sm" data-t2="torre">Vedi tutte (${items.length})</button></p>` : ''}`;
  }
  function aut6() {
    const g = dashDay(), d = dayIndex(g), E = comp6(), lib = driversFree(S.drivers, g), p = S.plan;
    return `${k46([['Autisti totali', S.drivers.length, 'Flotta'], ['Disponibili', lib.length, esc(dashLab(g))], ['Indisponibili', S.drivers.length - lib.length, 'Da pianificare'], ['In obiettivo', E.ok ?? '—', 'Compensi stimati']])}
    <section class="card dtb"><h2>Autisti e disponibilità</h2>${tb6(['Autista', 'Disponibilità', 'Viaggi', 'Compenso stimato', 'Stato'], E.L.map(({ a, v }) => { const ok = lib.includes(a), n = p?.byDriver.find(b => b.driver.id === a.id)?.ev.per.filter(x => Math.floor(x.begin / 1440) === d).length ?? 0; return `<tr><td><b>${esc(a.nome)}</b></td><td>${ok ? chip6('ok', 'Disponibile') : chip6('gy', 'Indisponibile')}</td><td>${n || '—'}</td><td>${n ? eur0(v) : '—'}</td><td>${!ok ? chip6('gy', 'Assente') : !n ? chip6('wa', 'Da assegnare') : v >= E.t ? chip6('te', 'Assegnato') : chip6('wa', 'Da riequilibrare')}</td></tr>`; }), 'Nessun autista: aggiungilo qui sotto o importa da LTS.')}</section>
    <button type="button" class="card lk6" data-nav="genera"><h2>Gestisci turni e indisponibilità</h2></button>`;
  }
  function term6(kind) {
    const L = kind === 'vuoti' ? [...new Set([...sectionOf(S.locations, 'pieni'), ...sectionOf(S.locations, 'vuoti')])] : sectionOf(S.locations, kind), pn = l => S.locations.find(x => x.porto === l.porto && /^Porto di /.test(x.nome))?.nome || (l.porto ? 'Porto ' + l.porto : 'Porto non indicato'), N = Object.values(NAVI()).filter(n => n.apertura || n.cutoff).sort((a, b) => String(b.cutoff).localeCompare(String(a.cutoff))).slice(0, 20);
    return `${L.length ? `<div class="tc6">${L.map(l => `<section class="card"><h2>${esc(l.nome)}</h2><p class="s6">${esc(pn(l))}</p>${l.verificatoIl ? chip6('ok', 'Verificato ' + esc(isoToIt(l.verificatoIl))) : chip6('wa', 'Da verificare')}<div><span>${l.orari ? esc(hoursText(l)) : 'Orari e cut-off'}</span><button type="button" class="lnk" data-tc="${esc(l.id)}" aria-label="Apri ${esc(l.nome)}">Apri →</button></div></section>`).join('')}</div>` : '<section class="card"><p class="note">Nessuna struttura in anagrafica: aggiungila qui sotto.</p></section>'}
    <section class="card dtb" id="fin6"><h2>Finestre operative</h2>${tb6(['Terminal', 'Operazione', 'Finestra', 'Booking', 'Stato'], N.map(n => `<tr><td><b>${esc(n.terminal || '—')}</b></td><td>Export</td><td>${dt(n.apertura)} → ${dt(n.cutoff)}</td><td>${esc(n.booking || '—')}</td><td>${n.stato === 'confermato' ? chip6('ok', 'Confermata') : chip6('wa', 'Verifica')}</td></tr>`), 'Nessuna accettazione nave registrata: si inserisce dal viaggio EXPORT con booking.')}</section>
    <section class="card at6"><h2>Attenzione: orari e accettazione reali devono essere confermati</h2></section>`;
  }
  function torre() {
    const A = alerts(), n = lv => A.filter(a => a.lv === lv).length, open = S.trips.filter(t => t.esec !== 'completato'), st = open.map(t => tripStateP(t, trCtx(t))), as = open.filter(t => S.assign?.[t.id]).length, no = open.length - as;
    return `${flashMsg()}${k46([['In corso', st.filter(k => stateOf(k).c === 'run').length, 'Viaggi attivi'], ['Da assegnare', no, no ? 'Richiedono attenzione' : 'Tutti assegnati'], ['In attesa', st.filter(k => k === 'attesa_disp').length, 'Aggiornamenti da verificare'], ['Anomalie', n('bad'), n('warn') + ' avvisi · ' + n('ok') + ' opportunità']])}
    ${torre68()}
    <div class="dgrid g3"><section class="card pr6"><h2>Attività prioritarie</h2>${A.length ? `<ul>${A.map(a => `<li><button data-t2="${a.go}"${a.m ? ` data-m68="${a.m}"` : ''}><i class="${a.lv}"></i><span><b>${esc(a.cat)}</b><small>${esc(a.msg)}</small></span>${chip6({ bad: 'ko', warn: 'wa', ok: 'ok' }[a.lv], { bad: 'Critico', warn: 'Attenzione', ok: 'Opportunità' }[a.lv])}</button></li>`).join('')}</ul>` : '<p class="note">Nessun avviso.</p>'}</section>
    <section class="card sp6"><h2>Stato programmazione</h2><p class="s6">${S.plan ? 'Programmazione ' + esc(status()) : 'Programmazione non generata'}</p><p class="dob">${as} / ${open.length}</p>${bar6(as, open.length, 'te', 'Viaggi assegnati')}<p>${no} viaggi senza assegnazione</p><button class="btn pri" id="gen2"${S.trips.length ? '' : ' disabled'}>Genera programmazione</button></section></div>
    <section class="card"><h2>Controllo prima della conferma</h2><p class="s6">Calendario • vincoli di guida • disponibilità autisti • finestre terminal</p><p class="ch6">${chip6('wa', 'Verifica manuale anomalie')}${chip6('gy', 'Nessun invio al Registro Viaggi')}</p><p class="note">Solo suggerimenti: le assegnazioni approvate non vengono modificate automaticamente.</p></section>`;
  }
  function sett53() {
    const on = X.ltsState === 'connesso', sv = SES.st.saved;
    return `${flashMsg()}<div class="qd6"><section class="card"><h2>Collegamento Registro Viaggi</h2><p class="s6">Accesso in sola lettura ai dati autorizzati</p>${chip6(on ? 'ok' : 'gy', 'LTS ' + esc(X.ltsState))}<p>Clienti · Tariffe · Compagnie · Porti</p><button class="btn pri" data-nav="lts">${on ? 'Apri collegamento LTS' : 'Collega LTS'}</button></section>
    <section class="card"><h2>Archivio D1</h2><p class="s6">${D1.configurato() ? 'Sincronizzazione facoltativa' : 'Sincronizzazione non attiva'}</p>${D1.configurato() ? chip6('gy', 'Configurato') : chip6('wa', 'D1 OFF')}<p>Dati conservati sul dispositivo</p><button class="btn alt" data-nav="d1">Verifica stato</button></section>
    <section class="card"><h2>Apprendimento e memoria</h2><p class="s6">Osservazioni, durate e strategie</p><p class="lk"><button class="lnk" data-nav="stat">Statistiche</button> · <button class="lnk" data-nav="ind">Indicatori avanzati</button></p><p>Archivio viaggi e arrivo/partenza</p><button class="btn alt" data-nav="memv">Apri memoria logistica</button></section>
    <section class="card"><h2>Backup e ripristino</h2><p class="s6">Controllo integrità e conservazione dati</p>${sv ? chip6('ok', 'Ultimo salvataggio: ' + esc(sv.slice(0, 16).replace('T', ' '))) : chip6('wa', 'Ultimo salvataggio: da verificare')}<p>Ripristino solo dopo conferma</p><button class="btn alt" data-nav="bk">Gestisci backup</button></section></div>
    ${navBox('Dati e collegamenti', [['bk', 'Backup e ripristino'], ['d1', 'Archivio D1'], ['lts', 'Collegamento LTS'], ['imp', 'Configurazione tecnica']])}
    ${navBox('Diagnostica e controlli', [['norm', 'Monitoraggio normativo'], ['reg', 'Arrivo e partenza'], ['stat', 'Statistiche'], ['ind', 'Indicatori avanzati']])}
    ${navBox('Container e mezzi', [['cont', 'Container'], ['inv', 'Inventario e Magazzino'], ['recup', 'Recupero e scadenze'], ['risorse', 'Semirimorchi e Drop & Hook'], ['truck', 'Truck Intelligence']])}`;
  }
  function compensi53() {
    const c = cfgEff(), T = targets(c), eco = economia({ drivers: S.drivers, trips: doneTrips(), cfg: c, oggi: today() }), p = S.plan;
    const rows = eco.map(e => { const b = p?.byDriver.find(x => x.driver.id === e.id), k = compensi(e, b?.ev.earn ?? 0, new Set((b?.trips ?? []).map(t => t.data)).size), base = k.stimato ?? e.maturato + k.programmato; return `<tr><td>${esc(k.nome)}</td><td>${k.maturato.toFixed(2)}</td><td>${k.programmato.toFixed(2)}</td><td>${k.stimato == null ? '—' : k.stimato.toFixed(2)}</td><td>${T.mensile}</td><td><span class="tag ${base >= T.mensile ? 'ok' : 'warn'}">${(base - T.mensile).toFixed(2)}</span></td><td>${esc(k.stimaStato)}</td><td>${k.senzaTariffa || ''}</td></tr>`; }).join('');
    const per = vw.per6 || 'g', E = comp6(per), max = Math.max(E.t * 1.286, ...E.L.map(x => x.v ?? 0));
    return `${flashMsg()}<nav class="pl6 cp6" aria-label="Periodo">${Object.entries(PER6).map(([k, [n]]) => `<button type="button" data-per="${k}" aria-pressed="${k === per}"${k === per ? ' class="on"' : ''}>${n}</button>`).join('')}<button type="button" data-nav="econ">Monitoraggio economico</button></nav>
    ${k46([[per === 'm' ? 'Media mensile' : 'Media giornaliera', eur0(E.media), `<span class="d6">Obiettivo ${eur0(E.t)}</span><span class="m6 g">${E.ok ?? '—'} / ${E.n} in obiettivo</span>`, 'Media prevista'], ['In obiettivo', (E.ok ?? '—') + ' / ' + E.n, 'Autisti'], ['Da riequilibrare', E.no ?? '—', 'Da valutare'], ['Target mensile', eur0(T.mensile), 'Con ' + (c.saturdaysWorked ?? 0) + ' sabati']])}
    <div class="dgrid g5"><section class="card br6"><h2>${dm('Compensi previsti', 'Equità per autista')}</h2><p class="s6 d6">${esc(PER6[per][1])} per autista</p>${E.L.map(({ a, v }) => `<div><span>${esc(a.nome)}</span>${bar6(v, max, v >= E.t ? '' : 'am', esc(a.nome))}<b>${eur0(v)}</b></div>`).join('') || '<p class="note">Nessun autista.</p>'}${S.plan || per === 'm' ? '' : '<p class="note">Genera la programmazione per calcolare i compensi previsti.</p>'}</section>
    <section class="card eq6 d6"><h2>Equità</h2><p class="s6">Scostamento da obiettivo</p><p class="dob">${E.ok == null || !E.n ? '—' : Math.round(E.ok / E.n * 100) + '%'}</p>${bar6(E.ok, E.n, '', 'Autisti in obiettivo')}<p class="g">${E.ok ?? '—'} autisti in obiettivo</p><p>${E.no ?? '—'} da riequilibrare</p></section></div>
    <button type="button" class="card lk6" data-nav="stat"><h2>Statistiche e tempi reali</h2><p class="s6">Permanenze, percorrenze e affidabilità registrate</p></button>
    <p class="note">Maturato = viaggi completati · Programmato = piano corrente non ancora eseguito · Stimato = proiezione di fine mese solo se esiste una media reale. Obiettivo mensile ${T.mensile} € (feriale ${T.feriale} €, sabato ${T.sabato} €). Fonte storico: LTS Registro Viaggi, sola lettura.</p>
    ${tbl(['Autista', 'Maturato €', 'Programmato €', 'Stimato fine mese €', 'Obiettivo €', 'Scostamento obiettivo €', 'Stato stima', 'Viaggi senza tariffa'], rows ? [rows] : [])}${eco.length ? '' : '<p class="note">Nessun autista.</p>'}
  `;
  }
  function bindCompensi() {
    document.querySelectorAll('[data-per]').forEach(b => b.onclick = () => { vw.per6 = b.dataset.per; render(); });
    $('#rep6').onclick = () => {
      const per = vw.per6 || 'g', E = comp6(per), q = x => '"' + String(x).replace(/^[=+\-@\t]/, "'$&").replace(/"/g, '""') + '"', n = v => (v == null ? '' : v.toFixed(2).replace('.', ','));
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + [['Autista', PER6[per][0] + ' €', 'Obiettivo €', 'In obiettivo'].map(q).join(';'), ...E.L.map(x => [q(x.a.nome), n(x.v), n(E.t), x.v == null ? '' : x.v >= E.t ? 'sì' : 'no'].join(';'))].join('\r\n')], { type: 'text/csv' })); a.download = `compensi-${today()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
  }
  return { head6, luogo, itin, statoB, dashDay, dashLab, home3, aut6, term6, torre, sett53, compensi53, bindCompensi };
}

/** Plancia V7.1: solo presentazione, nessun accesso allo stato persistente. */
const queueLabel18={non_assegnato:'Non assegnato',fuori_piano:'Fuori dal piano · verifica',da_programmare:'Da programmare',incoerente:'Dati incoerenti'};
export function renderCodaPlancia18(c,{cutOf,pendingContainer,locName,dt,selected}){
 const {data,haPiano:p}=c;
 const content=c.coda.map(e=>{const t=e.trip,exported=t.operazione==='carico',cut=cutOf(t);
 const cont=pendingContainer(t)?'Container da ritirare':t.container?'Numero indicato (disponibilità da verificare)':'Container non indicato';
 const action=e.modifica?`<button class="btn alt sm" data-un="${esc(e.id)}">${selected===e.id?'Dettaglio selezionato':'Vedi motivo e modifica data'}</button>`:e.originale&&e.tipo!=='incoerente'?`<button class="btn alt sm" data-p18-open="${esc(e.id)}">Apri viaggio</button>`:'';
 return `<article class="p18-order"><div class="p18-top"><span class="dtag ${exported?'ex':'im'}">${exported?'EXPORT':'IMPORT'}</span><b>${esc(t.ora||'Orario da indicare')}</b></div><b>${esc(t.cliente||'Cliente da indicare')}</b><small>${esc(e.id||'ID mancante')} · ${esc(locName(t.ritiro)||'Ritiro da definire')} → ${esc(locName(t.destinazione)||'Destinazione da definire')}</small><small>${esc(cont)}${exported?' · '+(cut?'Cut-off registrato: '+dt(cut):'Cut-off da verificare'):''}</small><span class="stb ${e.tipo==='incoerente'?'ko':'wa'}">${queueLabel18[e.tipo]}</span>${e.reason||e.code?`<small class="p18-reason">${esc(e.reason||e.code)}</small>`:''}${action}</article>`;}).join('');
 return `<aside class="p18-queue" aria-label="Coda della programmazione"><h3>Coda operativa <span class="p18-count">${c.coda.length}</span></h3><p class="s6">${c.richieste} richieste aperte con data ${esc(data)} · ${p?'piano corrente':'prima della generazione'}${c.inizioAltraData?' · '+c.inizioAltraData+' con inizio previsto in altra data':''}</p>${c.anomalie.length?`<p class="err">${c.anomalie.length} riferimenti da verificare. ${esc(c.anomalie.slice(0,2).join(' · '))}</p>`:''}<div class="p18-orders">${content||'<p class="note">Nessun elemento in coda per questa data. Non certifica la copertura della flotta.</p>'}</div></aside>`;
}
export function renderBoardPlancia18({p,stats,a,z,pos,wd,hd,tripOf,tripStat,locName,sel,locks,dcOpen,dayDetail,dEarn,d0,selDay,verd,statusValue,days,bl,eq18,euro18,preface,queue,allDrv,detail,assistantView}){
  const cls = id => (dirOf(tripOf(id)) === 'export' ? 'ex' : 'im'), short = t => `${esc(locName(t.ritiro))} → ${esc(t.cliente)} → ${esc(locName(t.riconsegna || t.destinazione))}`;
  const hours = Array.from({ length: Math.floor((z - a) / 240) + 1 }, (_, i) => `<span style="left:${(i * 24000 / (z - a)).toFixed(2)}%">${hd(a + i * 240)}</span>`).join('');
  const gantt = `<div class="gnt-w"><div class="gnt"><div class="gh"><span></span><div class="hr">${hours}</div></div>${stats.map(({ b, per, warn }) => `<div class="gr tl-r" data-drv="${esc(b.driver.id)}"><span class="gn"><b>${esc(b.driver.nome)}</b><small>${warn ? `<span class="cr">${ico('triangle-alert', 13)} criticità</span> ` : ''}${esc(dayDetail(b))}<br>Compenso stimato: ${dEarn(per,b)}</small></span><div class="gt" data-span="${z - a}" style="--st:${(24000 / (z - a)).toFixed(3)}%">${b.ev.seg.filter(s => s.to > a && s.from < z && s.k !== 'servizio').map(s => `<i class="sg g-${s.k.replace('guida-', '')}" style="left:${pos(Math.max(s.from, a))}%;width:${wd(s.from, s.to)}%" title="${esc(s.k)} ${esc(hd(s.from))}–${esc(hd(s.to))}">${s.k === 'attesa' || s.k === 'pausa' ? s.k.toUpperCase() : ''}</i>`).join('')}${per.map(x => { const t = tripOf(x.id), st = tripStat(b, x, t); return `<button class="tb ${cls(x.id)}${st.s !== 'ok' ? ' w' : ''}${sel === x.id ? ' on' : ''}" data-trip="${esc(x.id)}" style="left:${pos(Math.max(x.begin - x.empty, a))}%;width:${wd(x.begin - x.empty, x.end)}%" aria-label="${esc(t.cliente)} ${esc(hd(x.begin))}–${esc(hd(x.end))}, ${esc(DIRL[dirOf(t)])}${locks[x.id] ? ', bloccato' : ''}. Frecce destra e sinistra: sposta di 30 minuti" title="${esc(t.cliente)} ${esc(hd(x.begin))}–${esc(hd(x.end))} · orario richiesto ${esc(t.ora||'n.d.')}"><b>${locks[x.id] ? ico('lock', 11) + ' ' : ''}${esc(t.cliente||'Cliente n.d.')}</b> <small class="p18-dir" aria-hidden="true">${dirOf(t)==='export'?'E':'I'}</small></button>`; }).join('')}</div></div>`).join('') || '<p class="note">Nessun viaggio in questo giorno.</p>'}</div><p class="hint">${ico('info', 14)} Trascina un viaggio per spostarlo (30 minuti per passo, o su un altro autista) oppure usa le frecce. Ogni modifica ricalcola e riverifica compensi, orari e vincoli.</p><div class="lg"><span><i style="background:var(--ex)"></i>EXPORT</span><span><i style="background:var(--im)"></i>IMPORT</span><span><i style="background:var(--warn)"></i>criticità</span></div></div>`;
  const cards = `<div class="dcs">${stats.map(({ b, per, warn }) => `<article class="dc${dcOpen.has(b.driver.id) ? ' open' : ''}" data-dc="${esc(b.driver.id)}"><button class="dh2" aria-expanded="${dcOpen.has(b.driver.id)}"><span class="mn"><b>${esc(b.driver.nome)}</b><small class="dx6">${per.length} ${per.length === 1 ? "viaggio" : "viaggi"} · ${esc(dayDetail(b))}${warn ? ' · ⚠ criticità' : ''}</small></span><span class="eu">${dEarn(per,b)}</span>${ico('chevron-down', 18)}</button><ul class="sq">${per.map(x => { const t = tripOf(x.id); return `<li class="${cls(x.id)}" style="order:${x.begin - d0}"><button class="opb${sel === x.id ? ' on' : ''}" data-trip="${esc(x.id)}" aria-pressed="${sel === x.id}"><span class="tm">${esc(hd(x.begin))}</span><span class="mn"><b>${esc(t.cliente)}</b><small>${short(t)} · Orario richiesto: ${esc(t.ora||'n.d.')}</small></span><span class="dtag ${cls(x.id)}">${DIRL[dirOf(t)]}</span></button></li>`; }).join('')}${b.ev.seg.filter(s => s.k === 'attesa' && s.to - s.from >= 15 && s.to > d0 && s.from < d0 + 1440).map(s => `<li class="wt" style="order:${s.from - d0}"><span class="opb"><span class="tm">${esc(hd(s.from))}</span><span class="dtag wt">ATTESA</span></span></li>`).join('')}</ul><div class="dcd">${esc(dayDetail(b))} · Compenso del giorno (stima): ${dEarn(per,b)}. Non sono ore tachigrafiche.<br>Tocca un viaggio per modificarlo o vedere le alternative.</div></article>`).join('') || '<p class="note">Nessun viaggio in questo giorno.</p>'}</div>`;
  return `${preface}<section class="card tl6"><div class="th6"><div><h2>Plancia operativa</h2><p class="s6">Timeline, viaggi e coda per la data selezionata</p></div><div class="tx6"><span class="stb ${{ ok: 'ok', warn: 'wa', bad: 'ko' }[verd]}">${verd === 'ok' ? 'controlli del motore' : verd === 'warn' ? 'con criticità' : p.unassigned.length ? p.unassigned.length + ' non assegnati nel piano' : 'approvazione bloccata'}</span><span class="stb ${statusValue === 'approvata' ? 'ok' : 'wa'}">${statusValue}</span><select id="day" aria-label="Giorno">${days.map(d => `<option value="${d}"${d === selDay ? ' selected' : ''}>${dayToDate(d)}</option>`).join('')}</select><button class="btn alt sm" id="aprT"${statusValue==='approvata'||bl.length?' disabled':''}${bl.length?' title="Approvazione bloccata: consulta le criticità"':''}>${ico('circle-check', 16)} Approva</button></div></div>
  <div class="p18-equita" aria-label="Equità compensi stimati"><b>Equità compensi del giorno</b><span>Stime note: ${eq18.noti} · non determinabili: ${eq18.incerti} · senza inizi nel piano: ${eq18.senzaInizio}</span><span>${eq18.delta===null?'Differenza non valutabile': 'Min '+euro18(eq18.min)+' · Max '+euro18(eq18.max)+' · Divario '+euro18(eq18.delta)}</span><small>Solo stime note, non guadagni effettivi. Navetta e importi mancanti non stimati.</small></div>
  <div class="p18-work"><div class="p18-timeline">${gantt}${cards}</div>${queue}</div><label class="ck"><input type="checkbox" id="alld"${allDrv ? ' checked' : ''}> mostra tutti gli autisti</label></section>
  ${bl.length ? `<p class="al bad">${ico('triangle-alert', 18)}<span><b>Approvazione bloccata</b><small>${esc(bl.slice(0, 3).join(' · '))}</small></span></p>` : ''}
  ${detail}<div class="ctx">${[['econ', 'Compensi'], ['norm', 'Normativa']].map(([k, n]) => `<button class="btn alt sm" data-t2="${k}">${n}</button>`).join('')}</div>${assistantView}`;
}
