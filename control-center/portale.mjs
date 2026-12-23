/** LTS Control Center — guscio unico. Monta nella stessa pagina il codice reale di LTS Admin (mai in iframe, stessa sessione e MFA) e incorpora Smart Planning senza credenziali. */
import { ADMIN, AREE, MENU, PLANNING, RUOLI, consentita, visibile } from './pagine.mjs';
import { creaAssistita, h, euro, dataIt } from './modifica-assistita.mjs';
import { ambitoValido, apriAmbitoUtente, chiudiAmbitoUtente, eccezioni, leggiBozza, leggiFoglio, leggiProgramma, revisiona, scriviBozza, scriviFoglio } from './programma.mjs';
import { pdfPiazzale } from './piazzale-pdf.mjs';
import { unisci } from './posizionamenti.mjs';
import { istantanea, numeriIn } from './controllo-container.mjs';
import { creaPosizionamenti } from './posizionamenti-ui.mjs';

const REG = '/LTS-Registro-Viaggi/', $ = id => document.getElementById(id), attesa = ms => new Promise(r => setTimeout(r, ms));
/** Stessi indirizzi usati da index.html e admin.mjs: una sola istanza del modulo sessione. */
export const MODULI = { account: REG + 'account-access.mjs?v=20261107-realtime-v1', admin: ['admin.mjs?v=20261128-role-navigation-v1', 'admin-area-choice.mjs?v=20261127-unified-login-v1', 'dashboard-mobile-nav.mjs?v=20261124-dashboard-flow-v1'] };
const chiesto = new URLSearchParams(location.search).get('ruolo'), ruolo = Object.hasOwn(RUOLI, chiesto ?? '') ? chiesto : 'admin', soloVista = ruolo !== 'admin';
let account = null, copia = null, assistita = null, posiz = null, stato = 'avvio', giro = 0, generazione = 0;
const rotta = () => decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('?')[0];
const avviso = (t, errore = false) => { const n = $('lcc-avviso'); n.textContent = t || ''; n.hidden = !t; n.classList.toggle('ko', errore); };
export async function finche(f, ms = 12000) { const fine = Date.now() + ms; for (;;) { const v = f(); if (v) return v; if (Date.now() > fine) return null; await attesa(40); } }

// ——— LTS Admin reale ———
async function montaAdmin() {
  const r = await fetch(REG + 'amministratore/index.html'); if (!r.ok) throw new Error('Modulo amministrazione non disponibile.');
  const doc = new DOMParser().parseFromString(await r.text(), 'text/html'), base = location.origin + REG + 'amministratore/';
  for (const n of doc.body.querySelectorAll('script,style')) n.remove();
  for (const a of ['src', 'href']) for (const n of doc.body.querySelectorAll(`[${a}]`)) { const v = n.getAttribute(a); if (!v.startsWith('#') && !v.startsWith('data:')) n.setAttribute(a, new URL(v, base).href); }
  const css = h('link', { rel: 'stylesheet', href: 'registro-layer.css' }), pronto = new Promise(ok => { css.onload = ok; css.onerror = ok; }); document.head.append(css); await pronto;
  $('lcc-admin').append(...[...doc.body.childNodes].map(n => document.importNode(n, true)));
  account = await import(MODULI.account); copia = await import(REG + 'account-access.mjs'); await Promise.all(MODULI.admin.map(m => import(REG + 'amministratore/' + m)));
  assistita = await creaAssistita({ account, REG, vai, finche, avviso, adminVai, programma, apriPlanning }); posiz = creaPosizionamenti({ account, avviso, planning: programma });
  const vede = id => { const n = $(id); return n && !n.hidden; }; let scelto = false;
  const aggiorna = () => {
    const s = vede('dashboard') ? 'attivo' : vede('mfa-panel') ? 'mfa' : vede('admin-area-choice') ? 'scelta' : 'login';
    if (s !== 'scelta') scelto = false; else if (!scelto) { scelto = true; $('select-area-logistica').click(); } // il portale è già la scelta dell'area
    if (s !== stato) { stato = s; generazione++; document.body.dataset.stato = s; if (s !== 'attivo') pulisci(); mostra(); }
  };
  const mo = new MutationObserver(aggiorna); for (const id of ['dashboard', 'mfa-panel', 'login-panel', 'admin-area-choice']) mo.observe($(id), { attributes: true, attributeFilter: ['hidden'] });
  $('lcc-admin').addEventListener('click', e => { const a = e.target.closest('a[href]'); if (!a) return; if (a.pathname.endsWith('/amministratore/buste-paga/')) { e.preventDefault(); vai('admin/payroll'); } else if (a.origin === location.origin) e.preventDefault(); });
  new MutationObserver(() => { if (stato === 'attivo' && rotta().startsWith('admin/')) { const v = vistaAdmin(); if (ADMIN[v] && 'admin/' + v !== rotta()) { history.replaceState(null, '', '#/admin/' + v); testata(); menu(); } } }).observe($('dashboard'), { attributes: true, attributeFilter: ['data-view', 'data-home-section'] });
  aggiorna();
}
/** Alla chiusura della sessione non resta alcun dato nel portale: pagine, ricerca, letture in corso e istanza di Planning. */
function pulisci() { chiudiPlanning();
  // clienti condivisi e documenti del Registro usano una seconda copia del modulo sessione (indirizzo senza versione): senza questa riga terrebbe il token dell'utente uscito
  if (copia && !account.hasSession()) copia.signOut();
  ultima = ''; document.title = 'LTS Control Center'; $('lcc-pagina').replaceChildren(); $('lcc-ritorno').hidden = true; $('lcc-q').value = ''; assistita?.pulisci(); posiz?.pulisci(); avviso(''); }
const vistaAdmin = () => { const d = $('dashboard').dataset; return (d.view === 'overview' && d.homeSection) || d.view; };
/** Apre una vista con il suo pulsante originale; rispetta la guardia delle bozze non salvate. */
export function adminVai(v) { if (stato !== 'attivo' || !ADMIN[v]) return false; if (vistaAdmin() !== v) $(ADMIN[v][0]).click(); if (v === 'approvals' && $('dashboard').dataset.view === 'overview') $('dashboard').dataset.homeSection = v; return vistaAdmin() === v; }

// ——— Smart Planning ———
const vuoto = () => ({ f: null, pronto: null, vista: null, ambito: null, bozza: null });
let planning = vuoto(), chiusura = Promise.resolve();
/** Account del server; le anteprime di ruolo usano un archivio dimostrativo separato: non vedono dati né bozze di un account. */
const utente = () => (soloVista ? 'demo-' + ruolo : account?.getAccountId()?.replace('account:', ''));
function montaPlanning() {
  const P = planning; return P.pronto ??= (async () => {
    await chiusura; const uid = utente(); if (P !== planning || !uid) throw new Error('Accesso richiesto.');
    // un solo portale alla volta sceglie l'archivio e apre Planning: due schede con utenti diversi non si scambiano i dati
    return navigator.locks.request('lcc-planning', async () => {
    P.ambito = await apriAmbitoUtente(uid); P.bozza = await leggiBozza(P.ambito); if (P !== planning) throw new Error('Sessione chiusa.');
    const f = P.f = h('iframe', { title: 'Smart Planning', src: '../index.html' }), doc = aggancia(P); $('lcc-planning').replaceChildren(f);
    // cambio di profilo o ripristino di un backup ricaricano Planning: il portale si riaggancia, mai su un archivio altrui
    let primo = true; f.addEventListener('load', () => { if (primo) return void (primo = false); if (P !== planning) return; P.pronto = ambitoValido(P.ambito).then(ok => { if (ok) return aggancia(P); chiudiPlanning(); throw new Error('Archivio di Planning cambiato: riapri la pagina.'); }); P.pronto.catch(() => {}); });
    try { return await doc; } catch (e) { if (P === planning) { f.remove(); P.pronto = null; } throw e; }
    });
  })();
}
async function aggancia(P) {
  const f = P.f, doc = await finche(() => { if (P !== planning) return true; const d = f.contentDocument; return d?.body?.dataset.tab && d.querySelector('#view')?.children.length ? d : null; }, 20000); if (P !== planning) throw new Error('Sessione chiusa.'); if (!doc) throw new Error('Smart Planning non disponibile. Riprova.');
  doc.head.append(Object.assign(doc.createElement('link'), { rel: 'stylesheet', href: 'control-center/planning-portale.css' })); doc.body.dataset.ruolo = ruolo;
  // l'attività in Planning conta per il blocco dopo 15 minuti di inattività dell'amministratore
  for (const t of ['pointerdown', 'keydown', 'touchstart', 'wheel']) f.contentWindow.addEventListener(t, () => window.dispatchEvent(new Event(t)), { passive: true, capture: true });
  for (const t of ['click', 'submit']) f.contentWindow.addEventListener(t, e => controllaAssegnazione(P, doc, e), true);
  for (const t of ['input', 'change', 'click', 'submit']) f.contentWindow.addEventListener(t, e => custodisci(P, doc, e), true);
  // navigazione interna di Planning: la rotta segue; le viste non previste per il ruolo tornano indietro
  new MutationObserver(() => { const k = doc.body.dataset.tab; if (P !== planning || P.muovo || k === P.vista?.split('.')[0]) return; if (k === 'lts' || !consentita(ruolo, 'planning/' + k)) { if (P.vista) void planningVai(P.vista); return; } P.vista = k; if (rotta().startsWith('planning/')) { history.replaceState(null, '', '#/planning/' + k); testata(); menu(); } }).observe(doc.body, { attributes: true, attributeFilter: ['data-tab'] });
  const alto = () => { f.style.height = Math.max(560, doc.querySelector('#view').scrollHeight + 60) + 'px'; }; new ResizeObserver(alto).observe(doc.querySelector('#view')); alto(); return doc;
}
/** Numeri che il comando sta per assegnare a un viaggio di Planning. Ingressi, uscite e altri fatti fisici non passano di qui. */
const ASSEGNA = '#add,#add2,#csvgo,#c2t,[data-rc],[data-act="agg-ok"],[data-mzo="riserva"],[data-mzo="consegna"],[data-mzo="pronto"]', CON_NUMERO = '[data-assoc],[data-bkr],[data-mzr]';
function daAssegnare(doc, e) {
  const valori = f => ['container', 'cs', 'num', 'numero'].map(k => f?.elements[k]?.value);
  if (e.type === 'submit') { const f = e.target; return !f.matches?.(CON_NUMERO) ? null : { el: f, n: numeriIn(f.dataset.mzr, ...valori(f)) }; }
  const b = e.target.closest?.(ASSEGNA); if (!b) return null; const id = b.dataset.id ?? b.closest('[data-id]')?.dataset.id;
  return { el: b, n: numeriIn(b.dataset.rc, b.closest('[data-mzc]')?.dataset.mzc, ...(/^add2?$/.test(b.id) ? valori(doc.querySelector('#tf')) : []), b.id === 'c2t' && doc.querySelector('[data-cs].on')?.dataset.cs, ...(b.id === 'csvgo' ? (doc.querySelector('#imp-t')?.value ?? '').split(/[;,\t\n"]/) : []), id && b.dataset.act ? doc.querySelector(`[data-agg-sel="${CSS.escape(id)}"]`)?.value : null) };
}
/** Prima di assegnare un container Planning lo prenota sul server, che controlla e scrive in un passo solo: se è impegnato, o se non si può verificare, il comando non parte. */
function controllaAssegnazione(P, doc, e) {
  if (!posiz || P !== planning) return; const x = daAssegnare(doc, e); if (!x?.n.length) return; if (P.passa === x.el) return void (P.passa = null);
  const chi = e.submitter; e.preventDefault(); e.stopImmediatePropagation(); if (P.controllo) return; P.controllo = true; const ferma = m => { avviso(m, true); $('lcc-avviso').scrollIntoView({ block: 'nearest' }); };
  void programma().then(p => posiz.riserva(p, x.n)).then(() => {
    if (P !== planning) return;
    if (!x.el.isConnected) return ferma('La pagina è cambiata durante il controllo: ripeti il comando.'); P.passa = x.el; try { if (e.type === 'submit') x.el.requestSubmit(chi ?? undefined); else x.el.click(); } finally { P.passa = null; }
  }, er => { if (P === planning) ferma(er.status === 409 ? er.message : 'Container non assegnato, controllo dei posizionamenti non riuscito: ' + er.message); }).finally(() => { P.controllo = false; });
}
const apriTab = (doc, v) => { const b = doc.createElement('button'); b.dataset.nav = v; b.hidden = true; doc.querySelector('#view').append(b); b.click(); b.remove(); };
async function planningVai(k) {
  const P = planning, doc = await montaPlanning(), [v, m] = k.split('.'); if (P !== planning) return false; P.muovo = true;
  try { if (doc.body.dataset.tab !== v || (v === 'torre' && !m)) apriTab(doc, v); if (m) (await finche(() => P !== planning || doc.querySelector(`[data-t8m="${m}"]`), 4000))?.click?.(); P.vista = k; } finally { P.muovo = false; }
  if (P === planning && P.bozza && v === (P.bozza.id ? 'viaggi' : 'nuovo')) { const b = P.bozza; P.bozza = null; const persi = riprendiBozza(doc, b); avviso(persi ? 'Bozza ripresa. Da ricontrollare: ' + persi + '.' : 'Bozza ripresa: controlla e salva.', !!persi); }
  return P === planning && doc.body.dataset.tab === v;
}
/** Apre un viaggio di Planning nella sua scheda originale. */
async function apriPlanning(id) { if (!(await vai('planning/viaggi'))) return false; mostraViaggio(planning.f.contentDocument, id); return true; }
function mostraViaggio(doc, id) { const E = doc.defaultView.Event, q = s => doc.querySelector(s); q('[data-vm="tutti"]').click(); const c = q('#vq'); c.value = id; c.dispatchEvent(new E('input', { bubbles: true })); const t = q(`[data-tg="${CSS.escape(id)}"]`); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); }

const TOCCATI = ['cliente', 'compagnia', 'container', 'booking', 'sigillo', 'note', 'valore', 'destinazione', 'dataIt', 'ora', 'formato', 'cs', 'aggsito'], ORDINE = ['cliente', 'compagnia', 'formato', 'cs', 'aggsito', 'portoSel', 'ritiro', 'destinazione', 'riconsegna', 'dataIt', 'ora', 'booking', 'sigillo', 'container', 'priorita', 'fin_da', 'fin_a', 'note', 'valore'];
/** Modulo «Nuovo viaggio» o modifica aperta, non ancora salvati: gli altri dati di Planning sono già nel suo archivio. */
function leggiModuli(doc, apri = true) {
  const e = doc.querySelector('[data-qe]'); if (e) { const campi = {}; for (const i of e.elements) if (i.name && i.value !== (i.tagName === 'SELECT' ? ([...i.options].find(o => o.defaultSelected) ?? i.options[0])?.value : i.defaultValue)) campi[i.name] = i.value; if (Object.keys(campi).length) return { id: e.dataset.qe, campi }; }
  if (apri && !doc.querySelector('#tf')) apriTab(doc, 'nuovo'); const f = doc.querySelector('#tf'); if (!f) return null; const campi = Object.fromEntries(new doc.defaultView.FormData(f)); return TOCCATI.some(k => String(campi[k] ?? '').trim()) ? { campi } : null;
}
/** Copia di sicurezza della bozza mentre si scrive: sopravvive a ricarica e chiusura della scheda; salvare o scartare il modulo la elimina. */
function custodisci(P, doc, e) {
  if (e.target.closest?.('#add,#add2,#vc-yes,#dr-del')) P.chiuso = true; clearTimeout(P.timer);
  P.timer = setTimeout(() => { if (P !== planning) return; const m = doc.querySelector('[data-qe]') ? 'qe' : doc.querySelector('#tf') ? 'tf' : '', fine = !m && (P.modulo === 'qe' || (P.modulo === 'tf' && P.chiuso)); if (m) P.modulo = m; else if (fine) P.modulo = ''; P.chiuso = false; if (m || fine) scriviBozza(P.ambito, leggiModuli(doc, false) ?? P.bozza).catch(() => {}); }, 400);
}
/** Ricompila i moduli originali; restituisce i campi che oggi non sono più accettati. */
function riprendiBozza(doc, { id, campi }) {
  const E = doc.defaultView.Event, sel = id ? '[data-qe]' : '#tf', campo = k => doc.querySelector(`${sel} [name="${k}"]`), metti = (k, v) => { const i = campo(k); if (!i || i.disabled || i.type === 'hidden' || i.value === v) return; i.value = v; if (!id) i.dispatchEvent(new E('change', { bubbles: true })); };
  if (id) { mostraViaggio(doc, id); if (!doc.querySelector(sel)) doc.querySelector(`[data-act="edit"][data-id="${CSS.escape(id)}"]`)?.click(); if (!doc.querySelector(sel)) return 'il viaggio ' + id + ' non è più presente'; }
  else { if (campi.operazione) doc.querySelector(`#tf .dir[data-dir="${campi.operazione}"]`)?.click(); if (campi.mode) doc.querySelector(`#tf .mode[data-mode="${campi.mode}"]`)?.click(); }
  const L = id ? Object.keys(campi) : ORDINE.filter(k => k in campi); for (let i = 0; i < 2; i++) for (const k of L) metti(k, campi[k]);
  return L.filter(k => campi[k] && campo(k)?.value !== campi[k]).map(k => campo(k)?.labels?.[0]?.childNodes[0]?.textContent.trim() || k).join(', ');
}
/** Revoca, uscita o blocco: Planning sparisce subito, completa la scrittura in corso e viene eliminato; la bozza resta nell'archivio del suo autore. */
function chiudiPlanning() {
  const P = planning; planning = vuoto(); clearTimeout(P.timer); deduplica.clear(); codaPlanning = Promise.resolve(); $('lcc-planning').hidden = true; if (!P.ambito) return;
  let bozza = P.bozza; const doc = P.f?.contentDocument; try { if (doc?.body?.dataset.tab) bozza = leggiModuli(doc) ?? bozza; } catch { /* modulo non leggibile: resta la bozza precedente */ }
  chiusura = (async () => { try { P.f?.contentWindow?.dispatchEvent(new Event('pagehide')); await attesa(80); await Promise.race([chiudiAmbitoUtente(P.ambito, bozza), attesa(3000)]); } catch (e) { avviso('Bozza di Planning non conservata: ' + e.message, true); } finally { P.f?.remove(); } })();
}
/** Programma dell'archivio personale; Planning viene aperto prima, così le sue migrazioni e verifiche restano le uniche. */
const programma = async () => { const P = planning; await montaPlanning(); const r = await leggiProgramma(P.ambito, oggi()); if (P !== planning) throw new Error('Sessione chiusa.'); return r; };
/** Programma con i posizionamenti confermati e il confronto con l'ultimo foglio scaricato. Se una fonte manca non si stampa un foglio incompleto. */
const foglio = async () => {
  const P = planning, vivo = () => { if (P !== planning) throw new Error('Sessione chiusa.'); }, chiave = p => JSON.stringify([p.revisione, istantanea(p).impegni]);
  for (let i = 0; i < 3; i++) { // le due fonti devono risultare ferme nello stesso momento: Planning si rilegge dopo i posizionamenti
    const p = await programma(), s = posiz ? await posiz.leggi(p) : null; vivo(); if (s && (!s.aggiornato || chiave(await programma()) !== chiave(p))) continue; vivo(); return revisiona(unisci(p, s, s && posiz.nome(s)), await leggiFoglio(P.ambito));
  } throw new Error('Planning è cambiato durante la lettura: riprova.');
};
/** Indicatori letti dalla schermata reale di Planning; mai valori inventati. Non si tocca una bozza aperta. */
async function indicatoriPlanning(vista) {
  const doc = await montaPlanning(); if (doc.body.dataset.tab === 'nuovo') return null; await planningVai(vista);
  if (vista === 'dash') return [...doc.querySelectorAll('#view .kpi4 > div')].slice(0, 4).map(d => [testo(d.querySelector('dt')), testo(d.querySelector('dd'))]);
  return Object.fromEntries([...doc.querySelectorAll('[data-t8m]')].map(b => [b.dataset.t8m, { testo: b.querySelector('.stb')?.textContent ?? '—', livello: /\b(ko|wa|ok|gy)\b/.exec(b.querySelector('.stb')?.className ?? '')?.[1] ?? '' }]));
}
const testo = n => { if (!n) return '—'; const c = n.cloneNode(true); c.querySelectorAll('small,.m6').forEach(x => x.remove()); return c.textContent.trim() || '—'; };

// ——— Letture amministrative per le schede: stesse API e stessa sessione ———
const oggi = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date()), ora = () => new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' }).format(new Date());
const LETTURE = {
  async autisti() { const { drivers: L } = await account.manageDrivers('list'), n = s => L.filter(d => d.status === s).length; return { kpi: [['Totale', L.length], ['Attivi', n('active')], ['In attesa', L.filter(d => ['pending', 'invited', 'processing'].includes(d.status)).length]], t: ['Autista', 'Stato'], r: L.slice(0, 4).map(d => [(d.firstName + ' ' + d.lastName).trim() || 'Autista senza nome', { active: 'Attivo', disabled: 'Disattivato', invited: 'Invitato', resetting: 'Ripristino', pending: 'In attesa' }[d.status] ?? d.status]) }; },
  async clienti() { const m = await import(REG + 'shared-maps-client.mjs'), [L, R] = await Promise.all([m.sharedMapsCustomers(), m.pendingMapsApprovals()]); return { kpi: [['Sedi', L.length], ['Google Maps', L.filter(c => c.source === 'google_maps_link').length], ['Da approvare', R.length]], t: ['Cliente', 'Località', 'Fonte'], r: L.slice(0, 4).map(c => [c.name, c.city, c.mapsUrl ? 'Google Maps' : 'Manuale']) }; },
  async tariffe() { const { tariffs: L, extraRates: E } = await account.companyTariffs('list'); return { kpi: [['Tariffe', L.length], ['Extra configurati', E.filter(e => e.cents !== null && e.serviceKey !== 'reefer').length], ['Extra mancanti', E.filter(e => e.cents === null && e.serviceKey !== 'reefer').length]], t: ['Cliente', 'Località', 'Tariffa'], r: L.slice(0, 4).map(t => [t.client, t.city, euro(t.cents)]) }; },
  async accessi() { const s = await account.verifySession(); return { kpi: [['Ruolo', 'Admin'], ['MFA', s.mfa_verified ? 'Verificata' : 'Da verificare'], ['Blocco', '15 min']], t: ['Ruolo', 'Stato server'], r: [['Amministratore', 'Attivo con MFA'], ['Programmatore', 'Facoltativo · non esistente'], ['Operatore piazzale', 'Facoltativo · non esistente'], ['Autista', 'Solo app Registro Viaggi']] }; },
  async viaggi() { const r = await account.companyReport({ month: oggi().slice(0, 7) }); return { kpi: [['Viaggi del mese', r.summary.trips], ['Autisti', r.summary.drivers], ['Tariffe mancanti', r.summary.missingTariffCount]], t: ['Data', 'Autista', 'Cliente', 'Compenso'], r: r.trips.slice(0, 4).map(t => [dataIt(t.date), t.driverName, t.client, t.missingTariff ? 'Da completare' : euro(t.totalCents)]) }; },
  async compensi() { const r = await account.companyReport({ month: oggi().slice(0, 7) }), S = r.summary; return { kpi: [['Registrati', euro(S.knownTotalCents)], ['Media viaggio', S.trips > S.missingTariffCount ? euro(Math.round(S.knownTotalCents / S.trips)) : '—'], ['Dati mancanti', S.missingTariffCount]], t: ['Autista', 'Viaggi', 'Totale'], r: r.drivers.slice(0, 4).map(d => [d.name, d.trips, euro(d.totalCents)]) }; },
  async documenti() { const m = await import(REG + 'documenti/document-api.mjs'), r = await m.documents({}), L = r.documents, n = s => L.filter(d => d.state === s).length; return { kpi: [['Bozze', n('draft')], ['Pubblicati', n('published')], ['Revocati', n('archived')]], t: ['Documento', 'Periodo', 'Stato'], r: L.slice(0, 4).map(d => [d.label, [d.document_month, d.document_year].filter(Boolean).join('/'), { draft: 'Bozza', published: 'Pubblicato', archived: 'Revocato' }[d.state]]) }; },
  async anomalie() { const A = await assistita.anomalie(true); return { kpi: [['Da verificare', A.totale], ['Risolte ora', A.risolte], ['Ultimo controllo', ora()]], t: ['Segnalazione', 'Autista', 'Data'], r: A.righe.slice(0, 4).map(a => [a.detail, a.driverName, a.date ? dataIt(a.date) : '—']) }; },
  async archivi() { const { drivers: L } = await account.adminRecords('list'); return { kpi: [['Archivi', L.filter(d => d.revision !== null).length], ['Viaggi', L.reduce((n, d) => n + (d.counts?.trips ?? 0), 0)], ['Clienti personali', L.reduce((n, d) => n + (d.counts?.customers ?? 0), 0)]], t: ['Autista', 'Viaggi', 'Revisione'], r: L.slice(0, 4).map(d => [d.name, d.counts?.trips ?? '—', d.revision ?? '—']) }; },
  async giornata() { const k = await indicatoriPlanning('dash'); return { kpi: (k ?? []).slice(0, 3) }; },
  async torre(m) { const k = await indicatoriPlanning('torre'); return { kpi: [['Stato', k?.[m]?.testo ?? '—']] }; }
};
const deduplica = new Map();
/** Letture identiche e contemporanee condivise; nulla è conservato tra una pagina e l'altra. */
const leggi = d => { const [k, a] = d.split(':'); if (!deduplica.has(d)) { const p = LETTURE[k](a).finally(() => deduplica.delete(d)); deduplica.set(d, p); } return deduplica.get(d); };
let codaPlanning = Promise.resolve();
const leggiSerie = d => (/^(giornata|torre)/.test(d) ? codaPlanning = codaPlanning.catch(() => {}).then(() => leggi(d)) : leggi(d));

// ——— Pagine ———
const link = (r, t, cls = 'lcc-btn', sel) => { const a = h('a', { class: cls, href: '#/' + r }, t); if (sel) a.addEventListener('click', e => { e.preventDefault(); void vai(r).then(ok => { if (ok) premi(sel); }); }); return a; };
function premi(sel) { const n = document.querySelector('#lcc-admin ' + sel); if (!n) return; n.scrollIntoView({ block: 'center' }); if (n.matches('input')) n.focus(); else n.click(); }
export const kpi = L => h('div', { class: 'lcc-kpi' }, ...L.map(([l, v, nota]) => h('div', {}, h('span', {}, l), h('b', { class: /^[A-Za-z]/.test(v) && 'txt' }, String(v)), nota ? h('small', {}, nota) : null)));
export const tabella = (t, r) => h('table', { class: 'lcc-tab' }, h('thead', {}, h('tr', {}, ...t.map(x => h('th', { scope: 'col' }, x)))), h('tbody', {}, ...r.map(x => h('tr', {}, ...x.map((c, i) => h('td', { 'data-l': t[i] }, c instanceof Node ? c : String(c)))))));
export const scheda = (t, s, az, corpo, p) => h('section', { class: 'lcc-card' }, h('header', {}, h('div', {}, h('h2', {}, t), h('p', {}, s)), az), h('div', { class: 'lcc-corpo' }, corpo), p ? h('footer', {}, p) : null);
function area(k) {
  const g = giro; $('lcc-pagina').replaceChildren(h('div', { class: 'lcc-griglia' }, ...AREE[k].schede.filter(s => visibile(ruolo, s)).map(s => {
    const corpo = h('div', { class: 'lcc-dati' }), perm = s.d && (stato === 'attivo' || /^(giornata|torre)/.test(s.d));
    if (perm) { corpo.append(h('p', { class: 'lcc-nota' }, 'Lettura in corso…')); leggiSerie(s.d).then(d => { if (g === giro) corpo.replaceChildren(...[d.kpi?.length ? kpi(d.kpi) : null, d.r?.length ? tabella(d.t, d.r) : d.t ? h('p', { class: 'lcc-nota' }, 'Nessun elemento.') : null].filter(Boolean)); }, e => { if (g === giro) corpo.replaceChildren(h('p', { class: 'lcc-nota ko' }, 'Dati non disponibili: ' + e.message)); }); }
    return scheda(s.t, s.s, link(s.az[1], s.az[0], 'lcc-btn', s.az[2]), h('div', {}, corpo, h('p', { class: 'lcc-az' }, link(s.vai, 'Apri ' + s.t.toLowerCase() + ' →', 'lcc-link'), ...(s.altri ?? []).filter(a => consentita(ruolo, a[1])).map(a => link(a[1], a[0], 'lcc-chip', a[2])))), s.p);
  })));
}
const RAPIDE = [['＋ Nuovo viaggio', 'planning/nuovo'], ['Assegna autisti', 'planning/turni'], ['Conferma programma', 'planning/genera'], ['Foglio piazzale di domani', 'piazzale'], ['Prepara container', 'planning/torre.piazzale'], ['Imprevisto', 'planning/torre.eventi'], ['Correggi viaggio', 'correzione'], ['Nuovo cliente', 'admin/customers']];
function panoramica() {
  const g = giro, dove = $('lcc-pagina'), nodo = c => h('div', { class: c }, h('p', { class: 'lcc-nota' }, 'Lettura in corso…')), K = nodo('lcc-kpi lcc-kpi-g'), O = nodo('lcc-lista'), sinc = h('section', { class: 'lcc-sinc', role: 'status' }, h('i', { 'aria-hidden': 'true' }, '…'), h('div', {}, h('b', {}, 'Verifica delle fonti in corso'), h('p', {}, 'Registro Viaggi e Smart Planning')));
  const A = [['organizzazione', '♟', 'Anagrafiche, clienti, autisti, tariffe e accessi.', 'Apri organizzazione'], ['amministrazione', '▤', 'Viaggi registrati, paghe, compensi e documenti.', 'Apri amministrazione'], ['logistica', '▦', 'Viaggi, assegnazioni, booking, terminal e piazzale.', 'Apri programmazione'], ['intelligence', '◇', 'Memoria, previsioni, suggerimenti ed equità.', 'Apri intelligence']].filter(a => consentita(ruolo, a[0]));
  const fonte = (t, s, c) => h('div', {}, t, h('b', { class: c }, '● ' + s)), attivo = stato === 'attivo';
  dove.replaceChildren(sinc, h('nav', { class: 'lcc-az lcc-rapide', 'aria-label': 'Azioni rapide' }, ...RAPIDE.filter(r => consentita(ruolo, r[1])).map(([t, r], i) => link(r, t, i ? 'lcc-btn alt' : 'lcc-btn'))), K,
    scheda('Da gestire, in ordine di priorità', 'Una sola coda per programmazione, piazzale e amministrazione.', null, O), h('h2', { class: 'lcc-h' }, 'Tutte le aree operative'), h('div', { class: 'lcc-aree' }, ...A.map(([r, i, s, l]) => h('a', { class: 'lcc-area', href: '#/' + r }, h('i', { 'aria-hidden': 'true' }, i), h('h3', {}, AREE[r].t), h('p', {}, s), h('span', {}, l + ' →')))),
    h('div', { class: 'lcc-due' }, scheda('Sincronizzazione e sorgenti', 'Ogni funzione usa i dati autorizzati dalla stessa fonte.', null, h('div', { class: 'lcc-fonti' }, fonte('Anagrafiche e tariffe', attivo ? 'Registro · lettura verificata' : 'Accesso richiesto', attivo ? 'ok' : 'att'), fonte('Viaggi registrati', attivo ? 'Registro · lettura verificata' : 'Accesso richiesto', attivo ? 'ok' : 'att'), fonte('Pianificazione e piazzale', 'Archivio locale di Planning', 'att'), fonte('Memoria logistica', 'Non condivisa (PR #26 non integrata)', 'att'))), scheda('Un solo responsabile basta', 'L’amministratore gestisce programma, piazzale e correzioni con il proprio accesso.', null, h('div', {}, h('p', { class: 'lcc-az' }, h('span', { class: 'lcc-chip on' }, 'Admin'), h('span', { class: 'lcc-chip' }, 'Programmatore · facoltativo'), h('span', { class: 'lcc-chip' }, 'Operatore piazzale · facoltativo'), h('span', { class: 'lcc-chip' }, 'Autista · Registro Viaggi')), h('p', { class: 'lcc-nota' }, 'I ruoli facoltativi non esistono sul server: sono solo anteprime di navigazione. L’app degli autisti resta separata e invariata.')))));
  void (async () => {
    const val = (x, f) => (x.status === 'fulfilled' ? f(x.value) ?? '—' : '—'), P0 = planning;
    const R = await Promise.allSettled([attivo ? leggi('autisti') : Promise.reject(), codaPlanning = codaPlanning.catch(() => {}).then(() => indicatoriPlanning('torre')), attivo ? assistita.anomalie() : Promise.reject(), attivo ? leggi('clienti') : Promise.reject(), attivo ? posiz.leggi() : Promise.reject()]), [d, t, a, r, q] = R, [p] = await Promise.allSettled([foglio()]); if (g !== giro) return;
    const T = p.value?.totali, n = T ? T.carica + T.attendi + T.aggancia : 0, D = p.value?.trips.filter(x => x.data === p.value.domani) ?? [], occupati = new Set(D.map(x => p.value.assegnato[x.id]).filter(Boolean)).size;
    K.replaceChildren(...kpi([['Autisti attivi', val(d, x => x.kpi[1][1]), 'Account abilitati nel Registro'], ['Viaggi di domani', T ? T.domani : '—', T ? `${T.domani - T.senzaAutista} assegnati · ${occupati} autisti` : 'Smart Planning non letto'], ['Piazzale di domani', T ? `${T.aggancia}/${n}` : '—', 'Pronti su rimorchio · solo viaggi confermati'], ['Da verificare', val(a, x => x.totale), 'Anomalie amministrative']].filter((_, i) => attivo || i === 1 || i === 2)).children);
    const ok = (!attivo || [d, a, r, q].every(x => x.status === 'fulfilled')) && [t, p].every(x => x.status === 'fulfilled'); sinc.classList.toggle('ok', ok && attivo); sinc.replaceChildren(h('i', { 'aria-hidden': 'true' }, ok && attivo ? '✓' : '!'), h('div', {}, h('b', {}, ok ? (attivo ? 'Fonti lette correttamente' : 'Anteprima di ruolo: nessun dato amministrativo') : 'Una o più fonti non sono disponibili'), h('p', {}, `${attivo ? 'Registro Viaggi e Smart Planning' : 'Smart Planning'} · Ultima lettura ${ora()}`)), h('span', { class: 'lcc-chip' }, 'Sincronizzazione H24: non attiva'));
    const [hh, mm] = ora().split(':'), E = eccezioni(p.value, { torre: t.value ?? {}, anomalie: a.value?.totale, approvazioni: r.value?.kpi[2][1], agganci: q.value?.viaggi.filter(v => v.aggancio?.stato === 'da_verificare' || v.sgancio?.daVerificare).length, bozza: P0.bozza, minuti: +hh * 60 + +mm }).filter(x => consentita(ruolo, x.vai));
    O.replaceChildren(...E.map(x => { const v = voce(x.titolo, x.dettaglio, link(x.vai, x.n + ' · Apri', 'lcc-chip')); v.dataset.peso = x.peso; v.prepend(h('span', { class: 'lcc-stato ' + ['', 'ko', 'att', 'gy'][x.peso] }, ['', 'Urgente', 'Oggi', 'Ufficio'][x.peso])); return v; }), ...(E.length ? [] : [h('p', { class: 'lcc-nota' }, ok ? 'Nessuna eccezione nelle fonti lette.' : 'Coda non verificabile: una o più fonti non sono disponibili.')]), ...(ok || !E.length ? [] : [h('p', { class: 'lcc-nota ko' }, 'Coda parziale: una o più fonti non sono disponibili.')]));
  })();
}
/** Foglio del piazzale: solo passaggi confermati di domani, con il PDF da stampare. */
async function piazzale() {
  const g = giro, dove = $('lcc-pagina'), nota = (t, c = '') => h('p', { class: 'lcc-nota ' + c }, t); dove.replaceChildren(nota('Lettura in corso…')); let P; try { P = await foglio(); } catch (e) { if (g === giro) dove.replaceChildren(nota('Programma non disponibile: ' + e.message, 'ko')); return; } if (g !== giro) return;
  const T = P.totali, giorno = new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(P.domani + 'T12:00:00Z')), pronto = P.confermato && (P.autisti.length || P.eliminati.length);
  const scarica = h('button', { type: 'button', class: 'lcc-btn', id: 'lcc-pdf', disabled: !pronto, click: () => void rigenera() }, 'Scarica PDF A4');
  // il foglio nasce da una rilettura al momento del clic: mai da una pagina rimasta aperta mentre il piano cambiava
  const rigenera = async () => { try { const A0 = planning.ambito, N = await foglio(); if (g !== giro) return; if (N.revisione !== P.revisione) { await piazzale(); return avviso('Il programma è cambiato: controlla il foglio aggiornato e scaricalo di nuovo.', true); } const url = URL.createObjectURL(new Blob([pdfPiazzale(N, { ora: new Date().toLocaleString('it-IT', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'short' }), giorno })], { type: 'application/pdf' })), a = h('a', { href: url, download: `LTS_piazzale_${N.domani}_rev${N.revisione}.pdf` }); await scriviFoglio(A0, N); if (g !== giro) return URL.revokeObjectURL(url); a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000); } catch (e) { avviso(e.message, true); } };
  const perche = !P.piazzale ? 'Sede del piazzale non indicata: impostala in Container e magazzino.' : !P.confermato ? 'La programmazione non è confermata o è cambiata dopo la conferma: approvala per ottenere il foglio.' : !P.autisti.length && !P.eliminati.length ? 'Nessun passaggio confermato al piazzale per domani.' : '';
  dove.replaceChildren(scheda('Piazzale di ' + giorno, P.confermato ? `Revisione ${P.revisione} · piano confermato il ${new Date(P.confermato).toLocaleString('it-IT', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'short' })}` : `Revisione ${P.revisione} · piano non confermato`, scarica, h('div', {}, perche ? nota(perche, 'att') : null, kpi([['AGGANCIA', T.aggancia], ['CARICA', T.carica], ['ATTENDI', T.attendi]]), T.esclusi ? nota(`${T.esclusi} passaggi di domani non sono confermati e restano fuori dal foglio.`, 'att') : null,
    P.eliminati.length ? h('section', { class: 'lcc-foglio', id: 'lcc-eliminati' }, h('h3', {}, 'Tolti dal foglio rev. ' + P.precedente + ' · non preparare'), tabella(['Ora', 'Container', 'Azione', 'Autista', 'Motivo'], P.eliminati.map(r => [r.ora, r.numero || 'Da comunicare', h('b', {}, 'ANNULLATO'), r.autista, r.nota]))) : null,
    ...P.autisti.map(a => h('section', { class: 'lcc-foglio' }, h('h3', {}, a.nome), tabella(['Seq.', 'Ora', 'Container', 'Azione', 'Nota'], a.righe.map(r => [r.seq + 'ª', r.ora, r.numero || 'Da comunicare', h('b', {}, r.azione), [r.cambiato && 'CAMBIATO', r.verso, r.nota].filter(Boolean).join(' · ')])))), h('p', { class: 'lcc-az' }, link('planning/torre.piazzale', 'Conferma i container pronti', 'lcc-chip'), link('planning/genera', 'Conferma programma', 'lcc-chip'))), 'I ritiri diretti ai terminal non compaiono. AGGANCIA solo dopo «Pronto su rimorchio». Nessun inventario rimorchi.'));
}
export const voce = (t, s, az, cls = '') => h('div', { class: 'lcc-voce' }, h('div', {}, h('b', {}, t), h('p', {}, s)), az instanceof Node ? az : h('span', { class: 'lcc-stato ' + cls }, az));

// ——— Navigazione ———
function menu() {
  const r = rotta(); $('lcc-nav').replaceChildren(...MENU.flatMap(([g, L]) => { const V = L.filter(v => consentita(ruolo, v[2])); return V.length ? [g ? h('h2', {}, g) : null, ...V.map(([i, t, v]) => h('a', { href: '#/' + v, 'aria-current': v === r ? 'page' : null }, h('i', { 'aria-hidden': 'true' }, i), t))] : []; }).filter(Boolean), h('p', { class: 'lcc-piede' }, 'Un solo accesso · ruoli separati', h('br'), 'LTS Control Center · non pubblicato'));
}
function testata() {
  const r = rotta(), [a, b] = r.split('/'), X = a === 'admin' ? ADMIN[b]?.slice(1) : a === 'planning' ? [PLANNING[b], 'Smart Planning'] : r ? [AREE[r]?.t, AREE[r]?.s] : [soloVista ? 'Anteprima · ' + RUOLI[ruolo].nome : 'Bentornato, amministratore', 'Amministrazione e programmazione dell’intera azienda, in un unico spazio.'];
  $('lcc-titolo').textContent = X?.[0] ?? 'Pagina non disponibile'; $('lcc-sotto').textContent = X?.[1] ?? ''; document.title = $('lcc-titolo').textContent + ' · LTS Control Center';
}
/** Cambia rotta; false se una bozza non salvata trattiene la pagina o la rotta non è consentita. */
export async function vai(r) { if (rotta() !== r) history.pushState(null, '', '#/' + r); return mostra(); }
let ultima = '';
async function mostra() {
  const g = ++giro, dentro = stato === 'attivo' || soloVista, r = rotta(), [a, b] = r.split('/');
  document.body.dataset.stato = dentro ? 'attivo' : stato; document.body.classList.remove('menu'); $('lcc-menu').setAttribute('aria-expanded', 'false');
  $('lcc-accesso').textContent = soloVista ? '○ Anteprima ruolo' : stato === 'attivo' ? (a === 'admin' ? '● Area amministrativa' : '● Accesso verificato') : stato === 'mfa' ? 'Verifica in due passaggi' : 'Accesso richiesto'; $('lcc-accesso').classList.toggle('ok', stato === 'attivo');
  if (!dentro) { $('lcc-admin').hidden = false; $('lcc-planning').hidden = true; $('lcc-pagina').replaceChildren(); $('lcc-titolo').textContent = 'LTS Control Center'; $('lcc-sotto').textContent = 'Accesso unico con verifica in due passaggi.'; $('lcc-nav').replaceChildren(); return false; }
  avviso(''); $('lcc-nuovo').hidden = !consentita(ruolo, 'planning/nuovo');
  if (!consentita(ruolo, r)) { $('lcc-admin').hidden = $('lcc-planning').hidden = true; $('lcc-pagina').replaceChildren(h('p', { class: 'lcc-nota ko' }, 'Sezione non prevista per questo ruolo.')); testata(); menu(); return false; }
  if (a === 'admin' && !adminVai(b)) { history.replaceState(null, '', '#/' + ultima); avviso('Navigazione annullata: ci sono modifiche non salvate.', true); $('lcc-admin').hidden = false; $('lcc-planning').hidden = true; testata(); menu(); return false; }
  ultima = r; testata(); menu(); $('lcc-admin').hidden = a !== 'admin'; $('lcc-planning').hidden = a !== 'planning'; $('lcc-pagina').replaceChildren();
  if (a === 'admin') $('lcc-pagina').append(h('nav', { class: 'lcc-pillole', 'aria-label': 'Sezioni amministrative' }, ...Object.entries(ADMIN).map(([k, v]) => h('a', { href: '#/admin/' + k, 'aria-current': k === b ? 'page' : null }, v[1].split(' · ')[0]))));
  else if (a === 'planning') { $('lcc-pagina').append(h('p', { class: 'lcc-nota' }, 'Apertura di Smart Planning…')); try { await codaPlanning.catch(() => {}); if (g !== giro) return false; if (stato === 'attivo') void account.verifySession().catch(() => {}); await planningVai(b); if (g === giro) $('lcc-pagina').replaceChildren(); } catch (e) { if (g === giro) { $('lcc-pagina').replaceChildren(h('p', { class: 'lcc-nota ko' }, e.message)); } return false; } }
  else if (r === 'correzione') await assistita.pagina($('lcc-pagina'), { kpi, tabella, scheda, voce }); else if (r === 'piazzale') await piazzale(); else if (r === 'posizionamenti') await posiz.pagina($('lcc-pagina'), { kpi, tabella, scheda, voce }); else if (r) area(r); else panoramica();
  assistita?.ritorno($('lcc-ritorno'), r); return g === giro;
}
addEventListener('hashchange', () => { scrollTo(0, 0); void mostra(); });
$('lcc-menu').onclick = () => { const on = document.body.classList.toggle('menu'); $('lcc-menu').setAttribute('aria-expanded', String(on)); };
addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('menu')) $('lcc-menu').click(); });
$('lcc-esci').onclick = () => $('logout')?.click();
$('lcc-cerca').addEventListener('submit', e => { e.preventDefault(); if (stato === 'attivo' && assistita) { assistita.cerca($('lcc-q').value); void vai('correzione'); } });
$('lcc-ruolo').textContent = RUOLI[ruolo].nome; document.body.dataset.ruolo = ruolo;
if (soloVista) { stato = 'anteprima'; $('lcc-cerca').hidden = $('lcc-esci').hidden = true; void mostra(); }
addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
if (!soloVista) montaAdmin().catch(e => { document.body.dataset.stato = 'errore'; avviso('Control Center non avviato: ' + e.message, true); });
