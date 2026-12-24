/** Cinque potenziamenti ADDITIVI attorno all'editor reale di LTS Admin: ricerca universale, anomalia → viaggio esatto, anteprima prima/dopo, storico con proposta di ripristino, stato di acquisizione.
 * Nessun salvataggio proprio: scrive solo l'editor originale, con il suo controllo di revisione. Dati soltanto in memoria, cancellati alla chiusura della sessione. */
import { cercaProgramma } from './programma.mjs';
export function h(tag, attr = {}, ...figli) {
  const n = document.createElement(tag); for (const [k, v] of Object.entries(attr)) if (v !== null && v !== undefined && v !== false) { if (typeof v === 'function') n.addEventListener(k, v); else n.setAttribute(k, v === true ? '' : v); }
  n.append(...figli.flat().filter(x => x !== null && x !== undefined && x !== false)); return n;
}
export const euro = c => (c === null || c === undefined ? '—' : new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(c / 100));
export const dataIt = d => (/^\d{4}-\d\d-\d\d$/.test(d || '') ? d.split('-').reverse().join('/') : '—');
const norm = v => String(v ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLocaleUpperCase('it-IT').trim(), compatto = v => norm(v).replace(/[^A-Z0-9]/g, '');
const CAMPI = [['date', 'Data', dataIt], ['client', 'Cliente'], ['city', 'Località'], ['container', 'Container'], ['fareCents', 'Tariffa del viaggio', euro], ['secondClient', 'Cliente seconda presa'], ['secondCity', 'Località seconda presa'], ['secondFareCents', 'Tariffa seconda presa', euro], ['sumPickupFares', 'Somma le due prese', v => (v ? 'Sì' : 'No')], ['adminNote', 'Nota per l’amministrazione']];

/** Differenze fra due viaggi: solo campi amministrativi, mai la nota privata. */
export function differenze(prima, dopo, SERVICES) {
  const out = CAMPI.filter(([k]) => (prima[k] ?? '') !== (dopo[k] ?? '')).map(([k, n, f = v => v || '—']) => ({ k, campo: n, prima: f(prima[k]), dopo: f(dopo[k]) }));
  for (const s of SERVICES) { const v = t => (t.services?.includes(s.key) ? 'Sì · ' + euro(t.extraCents?.[s.key]) : t.extraCents?.[s.key] != null ? 'No · ' + euro(t.extraCents[s.key]) : 'No'); if (v(prima) !== v(dopo)) out.push({ k: s.key, campo: 'Extra ' + s.label, prima: v(prima), dopo: v(dopo) }); }
  return out;
}
/** Confronto unico per Registro e Planning: tutte le parole, senza accenti né separatori. */
const confronto = q => { const parti = norm(q).split(/\s+/).filter(Boolean); return (...c) => { const t = norm(c.join(' ')), z = compatto(c.join(' ')); return parti.every(p => t.includes(p) || (compatto(p).length > 3 && z.includes(compatto(p)))); }; };
/** Ricerca nei soli dati autorizzati già letti. `ambigui`: container presente in più viaggi, la scelta resta alla persona. */
export function cercaIn(q, { viaggi = [], autisti = [], clienti = [] }) {
  if (!norm(q)) return { viaggi: [], autisti: [], clienti: [], ambigui: false }; const ok = confronto(q);
  const V = viaggi.filter(t => ok(t.container, t.client, t.city, t.secondClient, t.secondCity, t.driverName, t.date, dataIt(t.date), t.id)), conta = new Map(); for (const t of V) conta.set(compatto(t.container), (conta.get(compatto(t.container)) || 0) + 1);
  return { viaggi: V, autisti: autisti.filter(d => ok(d.name)), clienti: clienti.filter(c => ok(c.name, c.city, c.address)), ambigui: [...conta.values()].some(n => n > 1) };
}
const chiaveAnomalia = a => [a.type, a.driverId, a.tripId ?? '', a.date ?? ''].join('|');

export async function creaAssistita({ account, REG, vai, finche, avviso, programma, apriPlanning }) {
  const [dom, op, patch, clientiMod] = await Promise.all([import(REG + 'shared/domain.mjs'), import(REG + 'shared/admin-record-operations.mjs'), import(REG + 'amministratore/admin-trip-patch.mjs'), import(REG + 'shared-maps-client.mjs')]);
  const { SERVICES, ACTIVE_SERVICES, toCents, tripAmounts, buildTripAmountContext } = dom, $ = id => document.getElementById(id);
  const vuoto = () => ({ q: '', viste: new Map(), risolte: 0, ritorno: null, attesa: null, correzioni: [], filtro: { tipo: '', autista: '' }, aperto: null });
  let M = vuoto(), epoca = 0, dati = null;
  const oggi = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date());
  /** Dodici mesi di viaggi con le API reali; una lettura per apertura di pagina o dopo un salvataggio. */
  const leggi = (nuova = false) => { if (nuova || !dati) { const e = epoca, m = oggi().slice(0, 7), da = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 12, 1)).toISOString().slice(0, 10), p = Promise.all([account.companyInsights({ month: m, fromDate: da, toDate: new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).toISOString().slice(0, 10) }), account.adminRecords('list'), clientiMod.sharedMapsCustomers()]).then(([i, a, c]) => { if (e !== epoca) throw new Error('Sessione cambiata.'); return { i, viaggi: i.records, autisti: a.drivers, clienti: c }; }); dati = p; p.catch(() => { if (dati === p) dati = null; }); } return dati; };
  /** Risolta solo se una nuova lettura del server non la riporta più. */
  async function anomalie(nuova = false) {
    const { i } = await leggi(nuova), righe = i.alerts ?? [], ora = new Set(righe.map(chiaveAnomalia)); if (i.alertTotal === righe.length) for (const k of [...M.viste.keys()]) if (!ora.has(k)) { M.viste.delete(k); M.risolte++; } for (const a of righe) M.viste.set(chiaveAnomalia(a), a);
    return { righe, totale: i.alertTotal, risolte: M.risolte, letto: i.reportedAt };
  }
  const leggiArchivio = driverId => account.adminRecords('read', { driverId });

  // ——— 1-2. Apertura del viaggio ESATTO nell'editor originale ———
  async function apriViaggio(driverId, tripId, ritorno = null) {
    const e = epoca; if (!(await vai('admin/records'))) return false;
    const scelta = $('records-driver'), fermo = () => !$('records-refresh').disabled && scelta.options.length;
    if (!(await finche(fermo)) || e !== epoca) return errore('Archivio autisti non disponibile.');
    if (![...scelta.options].some(o => o.value === driverId)) return errore('L’autista di questo viaggio non è tra gli archivi autorizzati.');
    if (scelta.value !== driverId) { scelta.value = driverId; scelta.dispatchEvent(new Event('change', { bubbles: true })); if (scelta.value !== driverId || !(await finche(fermo)) || e !== epoca) return errore('Archivio non aperto: ci sono modifiche non salvate.'); }
    $('records-tabs').querySelector('[data-kind="trip"]').click();
    const t = (await leggiArchivio(driverId)).archive?.state.trips.find(x => x.id === tripId); if (e !== epoca) return false; if (!t) return errore('Il viaggio non è più presente nell’archivio: aggiorna la ricerca.');
    const cerca = $('records-search'), card = () => [...$('records-list').children].find(c => c.dataset?.recordId === tripId); cerca.value = t.container + ' ' + t.date; cerca.dispatchEvent(new Event('input', { bubbles: true }));
    const c = await finche(card, 4000); if (!c) return errore('Viaggio non trovato: nessun altro record è stato aperto.');
    M.ritorno = ritorno; bottoneModifica(c).click(); if (!(await finche(() => $('records-editor').querySelector('form'), 3000))) return errore('Editor non aperto.'); return true;
  }
  const errore = t => { avviso(t, true); return false; }, bottoneModifica = c => [...c.querySelectorAll('button')].find(b => b.textContent === 'Modifica');

  // ——— 3-5. Osservazione dell'editor reale ———
  const lista = $('records-list'), editor = $('records-editor');
  lista.addEventListener('click', e => { const b = e.target.closest('button'), c = b?.closest('[data-record-id]'); if (b?.textContent === 'Modifica' && c) M.clic = { id: c.dataset.recordId, driverId: $('records-driver').value, tipo: $('records-tabs').querySelector('[aria-pressed="true"]')?.dataset.kind }; }, true);
  new MutationObserver(() => { const f = editor.querySelector('form.records-edit-form'); if (f && f !== M.aperto?.form && M.clic?.tipo === 'trip' && f.querySelector('h3')?.textContent.startsWith('Modifica')) void osserva(f, M.clic); else if (!f && M.aperto) { M.aperto = null; pannello.remove(); } }).observe(editor, { childList: true });
  const pannello = h('section', { class: 'lcc-diff', 'aria-label': 'Prima e dopo' });
  const istantanea = f => patch.snapshotAdminTripForm(k => f.elements.namedItem(k), SERVICES.filter(s => f.elements.namedItem('service:' + s.key)).map(s => ({ key: s.key, box: f.elements.namedItem('service:' + s.key), rate: f.elements.namedItem('rate:' + s.key) })));
  const prezzo = v => (String(v ?? '').trim() ? toCents(String(v)) : null);
  async function osserva(form, clic) {
    const e = epoca, A = M.aperto = { form, id: clic.id, driverId: clic.driverId, base: istantanea(form), letto: null }; pannello.replaceChildren(h('p', { class: 'lcc-nota' }, 'Confronto in preparazione…')); editor.append(pannello);
    form.addEventListener('input', () => aggiorna()); form.addEventListener('change', () => aggiorna()); form.addEventListener('click', () => queueMicrotask(aggiorna));
    try { const r = await leggiArchivio(A.driverId); if (e !== epoca || M.aperto !== A) return; A.letto = r; aggiorna(); } catch (x) { if (M.aperto === A) pannello.replaceChildren(h('p', { class: 'lcc-nota ko' }, 'Confronto non disponibile: ' + x.message + ' Il salvataggio dell’editor resta quello di sempre.')); }
  }
  /** Stesso calcolo del server: patch dell'editor + `applyAdminRecordEdit` su una copia, poi totale con il contesto dell'archivio. */
  function calcola(A) {
    const p = patch.buildAdminTripPatch(istantanea(A.form), A.base, prezzo), S = A.letto.archive.state, prima = S.trips.find(t => t.id === A.id); if (!prima) throw new Error('Il viaggio non è più nell’archivio.');
    const r = Object.keys(p).length ? op.applyAdminRecordEdit(S, { action: 'update', category: 'trip', id: A.id, patch: p }) : null, dopo = r?.after ?? prima, tot = (t, s) => tripAmounts(t, buildTripAmountContext(s.trips));
    return { p, prima, dopo, diff: differenze(prima, dopo, SERVICES), a: tot(prima, S), b: tot(dopo, r?.state ?? S), revisione: A.letto.archive.revision };
  }
  function aggiorna() {
    const A = M.aperto; if (!A?.letto?.archive || !A.form.isConnected) return; let C, err = ''; try { C = calcola(A); } catch (x) { err = x.message; }
    const mostrata = Number($('records-revision').textContent), vecchia = C && Number.isFinite(mostrata) && mostrata !== C.revisione, storia = A.letto.audit.filter(x => x.recordId === A.id);
    const corpo = err ? [h('p', { class: 'lcc-nota ko' }, 'Dati da correggere: ' + err)] : [
      C.diff.length ? h('table', { class: 'lcc-tab' }, h('thead', {}, h('tr', {}, ...['Campo', 'Prima', 'Dopo'].map(x => h('th', { scope: 'col' }, x)))), h('tbody', {}, ...C.diff.map(d => h('tr', { 'data-campo': d.k }, h('td', { 'data-l': 'Campo' }, d.campo), h('td', { 'data-l': 'Prima' }, d.prima), h('td', { 'data-l': 'Dopo' }, h('mark', {}, d.dopo)))))) : h('p', { class: 'lcc-nota' }, 'Nessuna modifica: i valori registrati restano invariati.'),
      h('p', { class: 'lcc-comp', id: 'lcc-compenso' }, h('span', {}, `Compenso prima ${euro(C.a.totalCents)}${C.a.missingTariff ? ' (parziale)' : ''} → dopo ${euro(C.b.totalCents)}${C.b.missingTariff ? ' (parziale)' : ''}`), h('b', {}, 'Δ ' + euro(C.b.totalCents - C.a.totalCents))),
      C.diff.some(d => ['client', 'city'].includes(d.k)) && !C.diff.some(d => d.k === 'fareCents') ? h('p', { class: 'lcc-nota att' }, 'Cliente o località aggiornati: la tariffa storica del viaggio NON cambia finché non la applichi.') : null];
    pannello.replaceChildren(...[h('h3', {}, 'Prima e dopo'), h('p', { class: 'lcc-nota' }, `Confronto in tempo reale, non un passaggio obbligatorio · revisione letta ${A.letto.archive.revision}`), vecchia ? h('p', { class: 'lcc-nota ko' }, 'L’archivio è cambiato dopo l’apertura: il salvataggio sarà rifiutato per conflitto. Aggiorna l’archivio.') : null, ...corpo.filter(Boolean),
      h('h3', {}, 'Storico e tracciabilità'), storia.length || M.correzioni.some(c => c.id === A.id) ? h('ol', { class: 'lcc-storia' }, ...storia.map(x => rigaStoria(x, A))) : h('p', { class: 'lcc-nota' }, 'Nessuna correzione amministrativa registrata per questo viaggio.')].filter(Boolean));
  }
  /** L'audit del server espone data, azione, motivo e revisioni; i campi modificati sono noti solo per le correzioni di questa sessione. */
  function rigaStoria(x, A) {
    const c = M.correzioni.find(k => k.driverId === A.driverId && k.id === x.recordId && k.revisione === x.afterRevision);
    return h('li', {}, h('b', {}, `Revisione ${x.beforeRevision} → ${x.afterRevision}`), ` · ${new Date(x.at).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })} · Amministratore · ${{ update: 'Correzione', create: 'Inserimento', delete: 'Eliminazione', restore: 'Ripristino' }[x.action] ?? x.action}`, h('p', {}, c ? 'Campi: ' + c.diff.map(d => `${d.campo} (${d.prima} → ${d.dopo})`).join(', ') : 'Campi modificati non esposti dal contratto attuale.', x.reason ? ' Motivo: ' + x.reason : ''),
      c ? h('button', { type: 'button', class: 'lcc-chip', click: () => proponi(c, A) }, 'Proponi ripristino') : null);
  }
  /** Compila l'editor con i valori precedenti dei soli campi cambiati allora: è una NUOVA correzione da salvare, con il normale controllo di revisione. */
  function proponi(c, A) {
    let S; try { S = calcola(A).prima; } catch (x) { return errore(x.message); }
    const uguale = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null), conflitti = Object.keys(c.patch).filter(k => (k === 'extraCents' ? Object.keys(c.patch.extraCents).some(s => !uguale(S.extraCents[s], c.dopo.extraCents[s])) : !uguale(S[k], c.dopo[k])));
    if (conflitti.length) return errore('Ripristino non proposto: il viaggio è cambiato dopo quella revisione (' + conflitti.map(k => CAMPI.find(x => x[0] === k)?.[1] ?? 'servizi extra').join(', ') + ').');
    const f = A.form, metti = (n, v) => { const x = f.elements.namedItem(n); if (!x || x.disabled) return; if (x.type === 'checkbox') x.checked = v; else x.value = v; x.dispatchEvent(new Event('change', { bubbles: true })); }, e = v => (v == null ? '' : (v / 100).toFixed(2).replace('.', ','));
    for (const k of Object.keys(c.patch)) { if (k === 'services') for (const s of ACTIVE_SERVICES) metti('service:' + s.key, c.prima.services.includes(s.key)); else if (k === 'extraCents') for (const s of Object.keys(c.patch.extraCents)) metti('rate:' + s, e(c.prima.extraCents[s])); else metti(k, /Cents$/.test(k) ? e(c.prima[k]) : c.prima[k]); }
    metti('reason', 'Ripristino proposto dalla revisione ' + (c.revisione - 1)); aggiorna(); avviso('Ripristino proposto: controlla il confronto e premi «Salva modifica». Nulla è stato ancora salvato.'); return true;
  }
  editor.addEventListener('submit', () => { const A = M.aperto; if (A?.letto?.archive) try { M.attesa = { ...calcola(A), driverId: A.driverId, id: A.id }; } catch { M.attesa = null; } }, true);
  new MutationObserver(() => { const n = /^Modifica salvata online \(revisione (\d+)\)/.exec($('records-status').textContent), W = M.attesa; if (!n || !W) return; M.attesa = null; void conferma(W, +n[1]); }).observe($('records-status'), { childList: true, characterData: true, subtree: true });
  /** «Salvato» solo se il viaggio RILETTO coincide con quanto confermato: una revisione successiva può riguardare altri viaggi oppure aver sovrascritto proprio questo. */
  async function conferma(W, revisione) {
    const e = epoca, c = { driverId: W.driverId, id: W.id, revisione, patch: W.p, prima: W.prima, dopo: W.dopo, diff: W.diff, quando: new Date().toISOString(), registro: 'attesa' }; M.correzioni.unshift(c); M.correzioni.length = Math.min(M.correzioni.length, 50);
    try { const r = (await leggiArchivio(W.driverId)).archive, t = r?.state.trips.find(x => x.id === W.id); if (e !== epoca) return; c.letta = r?.revision ?? null; c.scarti = t ? differenze(W.dopo, t, SERVICES).map(d => d.campo) : ['viaggio non più presente']; c.registro = c.letta >= revisione && !c.scarti.length ? 'ok' : 'ko'; if (t && c.letta === revisione) c.dopo = t; } catch { c.registro = 'attesa'; }
    if (e !== epoca) return; dati = null; mostraAcquisizione(c);
  }
  /** Tre stati separati: Planning e Intelligence diventano verdi solo con una conferma reale, oggi non disponibile. */
  const statiAcq = c => [['Registro Viaggi', c?.registro === 'ok' ? `Revisione ${c.revisione} riletta dal server${c.letta > c.revisione ? `; archivio ora alla ${c.letta}, viaggio invariato` : ''}` : c?.registro === 'ko' ? (c.letta > c.revisione ? `Conflitto: la revisione ${c.letta} ha cambiato questo viaggio (${c.scarti.join(', ')}). Riaprilo e verifica.` : 'La rilettura non coincide: verifica l’archivio') : c ? 'Rilettura non riuscita' : 'Nessuna correzione in questa sessione', c?.registro === 'ok' ? 'Salvato' : c?.registro === 'ko' ? 'Da verificare' : c ? 'In attesa' : '—', c?.registro === 'ok' ? 'ok' : c?.registro === 'ko' ? 'ko' : 'att'],
    ['Smart Planning', 'Proiezione condivisa non attiva (PR #26 non integrata)', 'In attesa', 'att'], ['LTS Intelligence', 'Ricalcolo non confermabile (PR #27 non integrata)', 'In attesa', 'att']];
  const stato = ([t, s, v, c]) => h('div', { class: 'lcc-voce', 'data-sistema': t }, h('div', {}, h('b', {}, t), h('p', {}, s)), h('span', { class: 'lcc-stato ' + c }, v));
  function mostraAcquisizione(c) { const n = $('lcc-ritorno'); n.replaceChildren(h('h3', {}, 'Correzione della revisione ' + c.revisione), ...statiAcq(c).map(stato), M.ritorno ? h('button', { type: 'button', class: 'lcc-btn', click: () => void vai(M.ritorno) }, '← Torna alla lista') : ''); n.hidden = false; }

  // ——— Tavola 11 ———
  async function pagina(host, { kpi, tabella, scheda }) {
    const e = epoca, vivo = () => e === epoca && host.isConnected && host.contains(R), R = h('div'), N = h('div'), campo = h('input', { type: 'search', id: 'lcc-q2', maxlength: 100, autocomplete: 'off', value: M.q, 'aria-label': 'Cerca container, cliente, autista, booking o data', placeholder: 'CNTR-DEMO-01, cliente, autista, booking o data' });
    const apri = (t, k = 'correzione') => h('button', { type: 'button', class: 'lcc-chip', 'data-viaggio': t.id, 'data-autista': t.driverId, click: () => void apriViaggio(t.driverId, t.id, k) }, 'Apri viaggio');
    const ricerca = async () => {
      M.q = campo.value; if (!M.q.trim()) return R.replaceChildren(h('p', { class: 'lcc-nota' }, 'Cerca negli ultimi 12 mesi del Registro e in tutto Smart Planning, booking compresi.')); R.replaceChildren(h('p', { class: 'lcc-nota' }, 'Ricerca in corso…'));
      try { const [D, P] = await Promise.all([leggi(), programma().catch(() => null)]), x = cercaIn(M.q, D), y = cercaProgramma(P, (...c) => confronto(M.q)(...c, dataIt(c[5]))); if (!vivo()) return; const n = x.viaggi.length, m = y.viaggi.length;
        R.replaceChildren(...[n ? tabella(['Viaggio', 'Autista', 'Cliente', 'Azione'], x.viaggi.slice(0, 20).map(t => [`${dataIt(t.date)} · ${t.container}`, `${t.driverName} · …${t.id.slice(-6)}`, `${t.client} · ${t.city}`, apri(t)])) : null, n > 20 ? h('p', { class: 'lcc-nota' }, `Mostrati 20 viaggi su ${n}: precisa la ricerca.`) : null, x.ambigui ? h('p', { class: 'lcc-nota att', id: 'lcc-ambiguo' }, 'Lo stesso container compare in più viaggi: scegli quello corretto per autista e data.') : null,
          m ? h('h3', {}, 'Smart Planning · ' + m + (m === 1 ? ' viaggio' : ' viaggi')) : null, m ? tabella(['Viaggio', 'Autista', 'Container · booking', 'Azione'], y.viaggi.slice(0, 20).map(t => [`${dataIt(t.data)} ${t.ora} · ${t.id} · ${t.cliente}`, t.autista || 'Da assegnare', [t.container || 'Da ritirare', t.booking].filter(Boolean).join(' · '), h('button', { type: 'button', class: 'lcc-chip', 'data-planning': t.id, click: () => void apriPlanning(t.id) }, 'Apri in Planning')])) : null, m > 20 ? h('p', { class: 'lcc-nota' }, `Mostrati 20 viaggi programmati su ${m}: precisa la ricerca.`) : null,
          y.contenitori.length ? h('p', { class: 'lcc-az' }, ...y.contenitori.slice(0, 6).map(c => h('button', { type: 'button', class: 'lcc-chip', click: () => void vai('planning/torre.piazzale') }, '▣ ' + c.numero + ' · al piazzale'))) : null, P ? null : h('p', { class: 'lcc-nota ko' }, 'Smart Planning non letto: risultati del solo Registro.'),
          x.autisti.length ? h('p', { class: 'lcc-az' }, ...x.autisti.slice(0, 6).map(d => h('button', { type: 'button', class: 'lcc-chip', click: () => void vai('admin/drivers').then(ok => { if (ok) { $('search').value = d.phone; $('search').dispatchEvent(new Event('input', { bubbles: true })); } }) }, '♟ ' + d.name))) : null, x.clienti.length ? h('p', { class: 'lcc-az' }, ...x.clienti.slice(0, 6).map(c => h('button', { type: 'button', class: 'lcc-chip', click: () => void vai('admin/customers') }, `◉ ${c.name} · ${c.city}`))) : null, n + m + y.contenitori.length + x.autisti.length + x.clienti.length ? null : h('p', { class: 'lcc-nota' }, 'Nessun risultato nei dati autorizzati.')].filter(Boolean));
      } catch (x) { if (vivo()) R.replaceChildren(h('p', { class: 'lcc-nota ko' }, 'Ricerca non disponibile: ' + x.message)); }
    };
    const elenco = async nuova => {
      N.replaceChildren(h('p', { class: 'lcc-nota' }, 'Lettura in corso…'));
      try { const A = await anomalie(nuova); if (!vivo()) return; const tipi = { tariff: 'Tariffa mancante', duplicate: 'Possibile duplicato', sync: 'Archivio non aggiornato', archive: 'Archivio non leggibile' }, F = M.filtro, L = A.righe.filter(a => (!F.tipo || a.type === F.tipo) && (!F.autista || a.driverId === F.autista));
        const sel = (nome, et, voci) => h('select', { 'aria-label': et, 'data-filtro': nome, change: ev => { F[nome] = ev.target.value; void elenco(); } }, h('option', { value: '' }, et), ...voci.map(([v, t]) => h('option', { value: v, selected: F[nome] === v }, t)));
        N.replaceChildren(...[kpi([['Da verificare', A.totale], ['Risolte ora', A.risolte], ['Ultima lettura', new Date(A.letto).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })]]), h('p', { class: 'lcc-az' }, sel('tipo', 'Tutte le anomalie', Object.entries(tipi)), sel('autista', 'Tutti gli autisti', [...new Map(A.righe.map(a => [a.driverId, a.driverName]))])),
          ...L.slice(0, 40).map(a => h('article', { class: 'lcc-anomalia', 'data-anomalia': chiaveAnomalia(a) }, h('b', {}, `${tipi[a.type] ?? 'Segnalazione'} · ${a.driverName}`), h('p', {}, [a.date ? 'Viaggio del ' + dataIt(a.date) : '', a.detail, a.days ? a.days + ' giorni' : ''].filter(Boolean).join(' · ')), a.tripId ? h('button', { type: 'button', class: 'lcc-btn alt', click: () => void apriViaggio(a.driverId, a.tripId, 'correzione') }, 'Correggi viaggio') : h('p', { class: 'lcc-nota' }, 'Richiede la sincronizzazione dell’autista.'))), L.length > 40 || A.totale > A.righe.length ? h('p', { class: 'lcc-nota' }, 'Elenco parziale: usa i filtri o il report Anomalie.') : null, L.length ? null : h('p', { class: 'lcc-nota' }, 'Nessuna anomalia con questi filtri.')].filter(Boolean));
      } catch (x) { if (vivo()) N.replaceChildren(h('p', { class: 'lcc-nota ko' }, 'Anomalie non disponibili: ' + x.message)); }
    };
    const U = M.correzioni[0], B = (t, f) => h('button', { type: 'button', class: 'lcc-btn', click: f }, t);
    host.replaceChildren(h('div', { class: 'lcc-griglia' },
      scheda('01 · Ricerca universale', 'Ricerca nei dati autorizzati', B('Cerca viaggio', () => void ricerca()), h('form', { submit: ev => { ev.preventDefault(); void ricerca(); } }, h('label', { for: 'lcc-q2' }, 'Cerca container, cliente, autista, booking o data'), campo, R), 'Nessun record aperto arbitrariamente.'),
      scheda('02 · Anomalie con azione diretta', 'Da avviso a editor, senza ricercare l’autista', B('Rileggi anomalie', () => void elenco(true)), N, 'Dopo il salvataggio si torna alla stessa lista con gli stessi filtri.'),
      scheda('03 · Anteprima della correzione', 'Evidenzia differenze e compenso', B('Apri editor', () => void vai('admin/records')), h('div', {}, U ? tabella(['Campo', 'Prima', 'Dopo'], U.diff.map(d => [d.campo, d.prima, d.dopo])) : h('p', { class: 'lcc-nota' }, 'Apri un viaggio: il confronto compare sotto l’editor mentre modifichi.')), 'Confronto in tempo reale, non un nuovo passaggio obbligatorio.'),
      scheda('04–05 · Revisioni e sincronizzazione', 'Storico, ripristino controllato e acquisizione', B('Vedi storico', () => void vai('admin/records').then(ok => { if (ok) $('records-tabs').querySelector('[data-kind="history"]')?.click(); })), h('div', { class: 'lcc-lista' }, h('p', { class: 'lcc-nota' }, 'Il ripristino di una revisione è solo una proposta, con verifica dei conflitti e conferma.'), ...statiAcq(U).map(stato)), 'Stati verdi solo dopo conferma effettiva.')));
    await Promise.allSettled([ricerca(), elenco(M.correzioni.length > 0 && !dati)]);
  }
  return { anomalie, pagina, apriViaggio, cerca: q => { M.q = String(q).slice(0, 100); }, pulisci() { epoca++; M = vuoto(); dati = null; pannello.replaceChildren(); $('lcc-ritorno').replaceChildren(); },
    ritorno(n, r) { if (r !== 'admin/records') n.hidden = true; } };
}
