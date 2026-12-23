/** LTS Control Center — guscio unico. Monta nella stessa pagina il codice reale di LTS Admin (mai in iframe, stessa sessione e MFA) e incorpora Smart Planning senza credenziali. */
import { ADMIN, AREE, MENU, PLANNING, RUOLI, consentita, visibile } from './pagine.mjs';
import { creaAssistita, h, euro, dataIt } from './modifica-assistita.mjs';

const REG = '/LTS-Registro-Viaggi/', $ = id => document.getElementById(id), attesa = ms => new Promise(r => setTimeout(r, ms));
/** Stessi indirizzi usati da index.html e admin.mjs: una sola istanza del modulo sessione. */
export const MODULI = { account: REG + 'account-access.mjs?v=20261107-realtime-v1', admin: ['admin.mjs?v=20261128-role-navigation-v1', 'admin-area-choice.mjs?v=20261127-unified-login-v1', 'dashboard-mobile-nav.mjs?v=20261124-dashboard-flow-v1'] };
const chiesto = new URLSearchParams(location.search).get('ruolo'), ruolo = Object.hasOwn(RUOLI, chiesto ?? '') ? chiesto : 'admin', soloVista = ruolo !== 'admin';
let account = null, assistita = null, stato = 'avvio', giro = 0, generazione = 0;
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
  account = await import(MODULI.account); await Promise.all(MODULI.admin.map(m => import(REG + 'amministratore/' + m)));
  assistita = await creaAssistita({ account, REG, vai, finche, avviso, adminVai, pianificazione: () => planning.pronto });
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
/** Alla chiusura della sessione non resta alcun dato amministrativo nel portale. */
function pulisci() { $('lcc-pagina').replaceChildren(); $('lcc-ritorno').hidden = true; $('lcc-q').value = ''; assistita?.pulisci(); avviso(''); }
const vistaAdmin = () => { const d = $('dashboard').dataset; return (d.view === 'overview' && d.homeSection) || d.view; };
/** Apre una vista con il suo pulsante originale; rispetta la guardia delle bozze non salvate. */
export function adminVai(v) { if (stato !== 'attivo' || !ADMIN[v]) return false; if (vistaAdmin() !== v) $(ADMIN[v][0]).click(); if (v === 'approvals' && $('dashboard').dataset.view === 'overview') $('dashboard').dataset.homeSection = v; return vistaAdmin() === v; }

// ——— Smart Planning ———
const planning = { f: null, pronto: null, vista: null };
function montaPlanning() {
  return planning.pronto ??= (async () => {
    const f = planning.f = h('iframe', { title: 'Smart Planning', src: '../index.html' }); $('lcc-planning').append(f);
    const doc = await finche(() => { const d = f.contentDocument; return d?.body?.dataset.tab && d.querySelector('#view')?.children.length ? d : null; }, 20000); if (!doc) { f.remove(); planning.pronto = null; throw new Error('Smart Planning non disponibile. Riprova.'); }
    doc.head.append(Object.assign(doc.createElement('link'), { rel: 'stylesheet', href: 'control-center/planning-portale.css' })); doc.body.dataset.ruolo = ruolo;
    // l'attività in Planning conta per il blocco dopo 15 minuti di inattività dell'amministratore
    for (const t of ['pointerdown', 'keydown', 'touchstart', 'wheel']) f.contentWindow.addEventListener(t, () => window.dispatchEvent(new Event(t)), { passive: true, capture: true });
    // navigazione interna di Planning: la rotta segue; le viste non previste per il ruolo tornano indietro
    new MutationObserver(() => { const k = doc.body.dataset.tab; if (planning.muovo || k === planning.vista?.split('.')[0]) return; if (k === 'lts' || !consentita(ruolo, 'planning/' + k)) { if (planning.vista) void planningVai(planning.vista); return; } planning.vista = k; if (rotta().startsWith('planning/')) { history.replaceState(null, '', '#/planning/' + k); testata(); menu(); } }).observe(doc.body, { attributes: true, attributeFilter: ['data-tab'] });
    const alto = () => { f.style.height = Math.max(560, doc.querySelector('#view').scrollHeight + 60) + 'px'; }; new ResizeObserver(alto).observe(doc.querySelector('#view')); alto(); return doc;
  })();
}
async function planningVai(k) {
  const doc = await montaPlanning(), [v, m] = k.split('.'); planning.muovo = true;
  try { if (doc.body.dataset.tab !== v || (v === 'torre' && !m)) { const b = doc.createElement('button'); b.dataset.nav = v; b.hidden = true; doc.querySelector('#view').append(b); b.click(); b.remove(); } if (m) (await finche(() => doc.querySelector(`[data-t8m="${m}"]`), 4000))?.click(); planning.vista = k; } finally { planning.muovo = false; }
  return doc.body.dataset.tab === v;
}
/** Indicatori letti dalla schermata reale di Planning; mai valori inventati. Non si tocca una bozza aperta. */
async function indicatoriPlanning(vista) {
  const doc = await montaPlanning(); if (doc.body.dataset.tab === 'nuovo') return null; await planningVai(vista);
  if (vista === 'dash') return [...doc.querySelectorAll('#view .kpi4 > div')].slice(0, 4).map(d => [testo(d.querySelector('dt')), testo(d.querySelector('dd'))]);
  return Object.fromEntries([...doc.querySelectorAll('[data-t8m]')].map(b => [b.dataset.t8m, b.querySelector('.stb')?.textContent ?? '—']));
}
const testo = n => { if (!n) return '—'; const c = n.cloneNode(true); c.querySelectorAll('small,.m6').forEach(x => x.remove()); return c.textContent.trim() || '—'; };

// ——— Letture amministrative per le schede: stesse API e stessa sessione ———
const oggi = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date()), ora = () => new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' }).format(new Date());
const LETTURE = {
  async autisti() { const { drivers: L } = await account.manageDrivers('list'), n = s => L.filter(d => d.status === s).length; return { kpi: [['Totale', L.length], ['Attivi', n('active')], ['In attesa', L.filter(d => ['pending', 'invited', 'processing'].includes(d.status)).length]], t: ['Autista', 'Stato'], r: L.slice(0, 4).map(d => [(d.firstName + ' ' + d.lastName).trim() || 'Autista senza nome', { active: 'Attivo', disabled: 'Disattivato', invited: 'Invitato', resetting: 'Ripristino', pending: 'In attesa' }[d.status] ?? d.status]) }; },
  async clienti() { const m = await import(REG + 'shared-maps-client.mjs'), [L, R] = await Promise.all([m.sharedMapsCustomers(), m.pendingMapsApprovals()]); return { kpi: [['Sedi', L.length], ['Google Maps', L.filter(c => c.source === 'google_maps_link').length], ['Da approvare', R.length]], t: ['Cliente', 'Località', 'Fonte'], r: L.slice(0, 4).map(c => [c.name, c.city, c.mapsUrl ? 'Google Maps' : 'Manuale']) }; },
  async tariffe() { const { tariffs: L, extraRates: E } = await account.companyTariffs('list'); return { kpi: [['Tariffe', L.length], ['Extra configurati', E.filter(e => e.cents !== null && e.serviceKey !== 'reefer').length], ['Extra mancanti', E.filter(e => e.cents === null && e.serviceKey !== 'reefer').length]], t: ['Cliente', 'Località', 'Tariffa'], r: L.slice(0, 4).map(t => [t.client, t.city, euro(t.cents)]) }; },
  async accessi() { const s = await account.verifySession(); return { kpi: [['Ruolo', 'Admin'], ['MFA', s.mfa_verified ? 'Verificata' : 'Da verificare'], ['Blocco', '15 min']], t: ['Ruolo', 'Stato server'], r: [['Amministratore', 'Attivo con MFA'], ['Programmatore', 'Non esistente · proposta'], ['Operatore piazzale', 'Non esistente · proposta'], ['Autista', 'Solo app Registro Viaggi']] }; },
  async viaggi() { const r = await account.companyReport({ month: oggi().slice(0, 7) }); return { kpi: [['Viaggi del mese', r.summary.trips], ['Autisti', r.summary.drivers], ['Tariffe mancanti', r.summary.missingTariffCount]], t: ['Data', 'Autista', 'Cliente', 'Compenso'], r: r.trips.slice(0, 4).map(t => [dataIt(t.date), t.driverName, t.client, t.missingTariff ? 'Da completare' : euro(t.totalCents)]) }; },
  async compensi() { const r = await account.companyReport({ month: oggi().slice(0, 7) }), S = r.summary; return { kpi: [['Registrati', euro(S.knownTotalCents)], ['Media viaggio', S.trips > S.missingTariffCount ? euro(Math.round(S.knownTotalCents / S.trips)) : '—'], ['Dati mancanti', S.missingTariffCount]], t: ['Autista', 'Viaggi', 'Totale'], r: r.drivers.slice(0, 4).map(d => [d.name, d.trips, euro(d.totalCents)]) }; },
  async documenti() { const m = await import(REG + 'documenti/document-api.mjs'), r = await m.documents({}), L = r.documents, n = s => L.filter(d => d.state === s).length; return { kpi: [['Bozze', n('draft')], ['Pubblicati', n('published')], ['Revocati', n('archived')]], t: ['Documento', 'Periodo', 'Stato'], r: L.slice(0, 4).map(d => [d.label, [d.document_month, d.document_year].filter(Boolean).join('/'), { draft: 'Bozza', published: 'Pubblicato', archived: 'Revocato' }[d.state]]) }; },
  async anomalie() { const A = await assistita.anomalie(true); return { kpi: [['Da verificare', A.totale], ['Risolte ora', A.risolte], ['Ultimo controllo', ora()]], t: ['Segnalazione', 'Autista', 'Data'], r: A.righe.slice(0, 4).map(a => [a.detail, a.driverName, a.date ? dataIt(a.date) : '—']) }; },
  async archivi() { const { drivers: L } = await account.adminRecords('list'); return { kpi: [['Archivi', L.filter(d => d.revision !== null).length], ['Viaggi', L.reduce((n, d) => n + (d.counts?.trips ?? 0), 0)], ['Clienti personali', L.reduce((n, d) => n + (d.counts?.customers ?? 0), 0)]], t: ['Autista', 'Viaggi', 'Revisione'], r: L.slice(0, 4).map(d => [d.name, d.counts?.trips ?? '—', d.revision ?? '—']) }; },
  async giornata() { const k = await indicatoriPlanning('dash'); return { kpi: (k ?? []).slice(0, 3) }; },
  async torre(m) { const k = await indicatoriPlanning('torre'); return { kpi: [['Stato', k?.[m] ?? '—']] }; }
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
function panoramica() {
  const g = giro, dove = $('lcc-pagina'), nodo = c => h('div', { class: c }, h('p', { class: 'lcc-nota' }, 'Lettura in corso…')), K = nodo('lcc-kpi lcc-kpi-g'), O = nodo('lcc-lista'), sinc = h('section', { class: 'lcc-sinc', role: 'status' }, h('i', { 'aria-hidden': 'true' }, '…'), h('div', {}, h('b', {}, 'Verifica delle fonti in corso'), h('p', {}, 'Registro Viaggi e Smart Planning')));
  const A = [['organizzazione', '♟', 'Anagrafiche, clienti, autisti, tariffe e accessi.', 'Apri organizzazione'], ['amministrazione', '▤', 'Viaggi registrati, paghe, compensi e documenti.', 'Apri amministrazione'], ['logistica', '▦', 'Viaggi, assegnazioni, booking, terminal e piazzale.', 'Apri programmazione'], ['intelligence', '◇', 'Memoria, previsioni, suggerimenti ed equità.', 'Apri intelligence']].filter(a => consentita(ruolo, a[0]));
  const fonte = (t, s, c) => h('div', {}, t, h('b', { class: c }, '● ' + s)), attivo = stato === 'attivo';
  dove.replaceChildren(sinc, K, h('h2', { class: 'lcc-h' }, 'Tutte le aree operative'), h('div', { class: 'lcc-aree' }, ...A.map(([r, i, s, l]) => h('a', { class: 'lcc-area', href: '#/' + r }, h('i', { 'aria-hidden': 'true' }, i), h('h3', {}, AREE[r].t), h('p', {}, s), h('span', {}, l + ' →')))),
    h('div', { class: 'lcc-due' }, scheda('Oggi da gestire', 'Priorità condivise per amministrazione e programmazione.', null, O), scheda('Intelligence · Suggerimenti', 'Proposte motivate, senza assegnazioni automatiche.', null, h('div', { class: 'lcc-lista' }, voce('Suggerimenti automatici', 'Richiedono memoria condivisa e PR #26/#27: non integrate.', 'In attesa', 'att'), consentita(ruolo, 'planning/torre.equita') ? voce('Equità compensi', 'Obiettivi e residui stimati.', link('planning/torre.equita', 'Apri', 'lcc-chip')) : null))),
    h('div', { class: 'lcc-due' }, scheda('Sincronizzazione e sorgenti', 'Ogni funzione usa i dati autorizzati dalla stessa fonte.', null, h('div', { class: 'lcc-fonti' }, fonte('Anagrafiche e tariffe', attivo ? 'Registro · lettura verificata' : 'Accesso richiesto', attivo ? 'ok' : 'att'), fonte('Viaggi registrati', attivo ? 'Registro · lettura verificata' : 'Accesso richiesto', attivo ? 'ok' : 'att'), fonte('Pianificazione e piazzale', 'Archivio locale di Planning', 'att'), fonte('Memoria logistica', 'Non condivisa (PR #26 non integrata)', 'att'))), scheda('Accesso unico, permessi distinti', 'Le sezioni visibili dipendono dal ruolo assegnato.', null, h('div', {}, h('p', { class: 'lcc-az' }, h('span', { class: 'lcc-chip on' }, 'Admin'), h('span', { class: 'lcc-chip' }, 'Programmatore · proposta'), h('span', { class: 'lcc-chip' }, 'Operatore piazzale · proposta'), h('span', { class: 'lcc-chip' }, 'Autista · Registro Viaggi')), h('p', { class: 'lcc-nota' }, 'L’app degli autisti rimane separata e invariata.')))));
  void (async () => {
    const [d, v, t, a, r] = await Promise.allSettled([attivo ? leggi('autisti') : Promise.reject(), leggiSerie('giornata'), leggiSerie('torre:piazzale'), attivo ? assistita.anomalie() : Promise.reject(), attivo ? leggi('clienti') : Promise.reject()]); if (g !== giro) return; const val = (x, f) => (x.status === 'fulfilled' ? f(x.value) ?? '—' : '—');
    K.replaceChildren(...kpi([['Autisti attivi', val(d, x => x.kpi[1][1]), 'Account abilitati nel Registro'], ['Viaggi programmati', val(v, x => x.kpi[0]?.[1]), 'Giornata in Smart Planning'], ['Piazzale', val(t, x => x.kpi[0][1]), 'Stato del modulo in Planning'], ['Da verificare', val(a, x => x.totale), 'Anomalie amministrative']].filter((_, i) => attivo || i === 1 || i === 2)).children);
    const ok = (!attivo || [d, a, r].every(x => x.status === 'fulfilled')) && [v, t].every(x => x.status === 'fulfilled'); sinc.classList.toggle('ok', ok && attivo); sinc.replaceChildren(h('i', { 'aria-hidden': 'true' }, ok && attivo ? '✓' : '!'), h('div', {}, h('b', {}, ok ? (attivo ? 'Fonti lette correttamente' : 'Anteprima di ruolo: nessun dato amministrativo') : 'Una o più fonti non sono disponibili'), h('p', {}, `${attivo ? 'Registro Viaggi e Smart Planning' : 'Smart Planning'} · Ultima lettura ${ora()}`)), h('span', { class: 'lcc-chip' }, 'Sincronizzazione H24: non attiva'));
    O.replaceChildren(...[attivo ? voce('Anomalie viaggi registrati', 'Controllo amministrativo da completare.', link('correzione', val(a, x => x.totale) + ' da verificare', 'lcc-chip')) : null, attivo ? voce('Clienti Google Maps da approvare', 'Proposte degli autisti con tariffa da confermare.', link('admin/approvals', val(r, x => x.kpi[2][1]) + ' richieste', 'lcc-chip')) : null, consentita(ruolo, 'planning/turni') ? voce('Viaggi ancora da assegnare', 'Controlla disponibilità e compatibilità.', link('planning/turni', 'Apri', 'lcc-chip')) : null, consentita(ruolo, 'planning/torre.piazzale') ? voce('Preparazione piazzale', 'Entro la chiusura delle 18:00.', link('planning/torre.piazzale', 'Apri', 'lcc-chip')) : null, attivo ? voce('Documenti e scadenze', 'Consulta con i permessi previsti.', link('admin/payroll', 'Apri', 'lcc-chip')) : null].filter(Boolean));
  })();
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
  else if (a === 'planning') { $('lcc-pagina').append(h('p', { class: 'lcc-nota' }, 'Apertura di Smart Planning…')); try { await codaPlanning.catch(() => {}); if (g !== giro) return false; await planningVai(b); if (g === giro) $('lcc-pagina').replaceChildren(); } catch (e) { if (g === giro) { $('lcc-pagina').replaceChildren(h('p', { class: 'lcc-nota ko' }, e.message)); } return false; } }
  else if (r === 'correzione') await assistita.pagina($('lcc-pagina'), { kpi, tabella, scheda, voce }); else if (r) area(r); else panoramica();
  assistita?.ritorno($('lcc-ritorno'), r); return g === giro;
}
addEventListener('hashchange', () => { scrollTo(0, 0); void mostra(); });
$('lcc-menu').onclick = () => { const on = document.body.classList.toggle('menu'); $('lcc-menu').setAttribute('aria-expanded', String(on)); };
addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('menu')) $('lcc-menu').click(); });
$('lcc-esci').onclick = () => $('logout')?.click();
$('lcc-cerca').addEventListener('submit', e => { e.preventDefault(); if (stato === 'attivo' && assistita) { assistita.cerca($('lcc-q').value); void vai('correzione'); } });
$('lcc-ruolo').textContent = RUOLI[ruolo].nome; document.body.dataset.ruolo = ruolo;
if (soloVista) { stato = 'anteprima'; $('lcc-cerca').hidden = $('lcc-esci').hidden = true; void mostra(); }
else montaAdmin().catch(e => { document.body.dataset.stato = 'errore'; avviso('Control Center non avviato: ' + e.message, true); });
