import { DEFAULTS, FORMATI, TIPI, planTrips, makeEnv, hm, hashInputs, dayToDate, normalizeTrip, validateTrip, parseTime, dayIndex } from './engine.js';
import { createClient } from './lts-client.mjs';
import { tariffIndex, tripValue, navettaCandidate, customerSites, driversFrom, history, portsInfo } from './lts-adapter.mjs';
import { demoEnv, demoDrivers, demoTrips, COMPAGNIE } from './demo.js';

const KEY = 'lts-smart-planning-v1';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => (v === '' || v == null ? null : +v);

function fresh() { const e = demoEnv(1); return { cfg: structuredClone(DEFAULTS), locations: e.locations, tt: e.tt, drivers: demoDrivers(25), trips: [], plan: null, approval: null, seq: 1 }; }
let S;
try { S = JSON.parse(localStorage.getItem(KEY)) || fresh(); } catch { S = fresh(); }
S.cfg = { ...DEFAULTS, ...S.cfg, weights: { ...DEFAULTS.weights, ...S.cfg.weights }, portHours: { ...DEFAULTS.portHours, ...S.cfg.portHours } };
let DEMO = S, LIVE = null, client = null;
const live = () => S.mode === 'lts';
const save = () => { if (live()) return; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { alert('Salvataggio locale non riuscito (spazio esaurito).'); } };
const env = () => makeEnv(S.locations, S.tt);
const inHash = () => hashInputs({ t: S.trips, d: S.drivers, c: S.cfg, l: S.locations, m: S.tt });
const status = () => !S.plan ? 'nessuna' : S.approval && S.approval.hash === inHash() ? 'approvata' : S.approval ? 'da rivedere' : 'bozza';

let tab = 'viaggi', selDay = null, form = {};
const TABS = [['viaggi', 'Viaggi'], ['piano', 'Programmazione'], ['autisti', 'Autisti'], ['config', 'Configurazione'], ['lts', 'Collegamento LTS']];
const companies = () => (live() ? S.live.ports?.compagnie ?? [] : COMPAGNIE);
const locOpts = (sel, blank) => (blank ? '<option value="">—</option>' : '') + S.locations.map(l => `<option value="${esc(l.id)}"${l.id === sel ? ' selected' : ''}>${esc(l.nome)}</option>`).join('');
const locName = id => S.locations.find(l => l.id === id)?.nome || id || '—';
const invalidatePlan = () => { S.plan = null; save(); };

function tabs() {
  $('#tabs').innerHTML = TABS.map(([k, n]) => `<button role="tab" data-t="${k}" aria-selected="${k === tab}">${n}</button>`).join('');
  $('#tabs').onclick = e => { const b = e.target.closest('button'); if (b) { tab = b.dataset.t; render(); } };
}

function autoValue(t) {
  const L = id => S.locations.find(l => l.id === id), site = [L(t.ritiro), L(t.destinazione)].find(l => l?.cliente);
  return site ? tripValue(S.live.idx, { client: site.cliente, city: site.citta }) : null;
}
function viaggi() {
  const f = { cliente: '', compagnia: companies()[0] ?? '', formato: '40', data: '2026-12-21', ora: '08:00', tipo: 'diretto', ritiro: S.locations[0].id, destinazione: S.locations[Math.min(3, S.locations.length - 1)].id, riconsegna: S.locations[0].id, valore: '', ...form };
  return `<section class="card"><h2>Nuovo viaggio</h2><form id="tf" class="grid">
  <div><label>Cliente<input name="cliente" value="${esc(f.cliente)}" required></label></div>
  <div><label>Compagnia<input name="compagnia" list="comp" value="${esc(f.compagnia)}" required></label><datalist id="comp">${companies().map(c => `<option value="${esc(c)}">`).join('')}</datalist></div>
  <div><label>Formato container<select name="formato">${FORMATI.map(x => `<option${x === f.formato ? ' selected' : ''}>${x}</option>`).join('')}</select></label></div>
  <div><label>Data<input type="date" name="data" value="${f.data}" required></label></div>
  <div><label>Orario programmato<input type="time" name="ora" value="${f.ora}" required></label></div>
  <div><label>Operazione<select name="tipo"><option value="diretto"${f.tipo === 'diretto' ? ' selected' : ''}>Carico/scarico diretto</option><option value="sgancio"${f.tipo === 'sgancio' ? ' selected' : ''}>Sgancio</option></select></label></div>
  <div><label>Luogo di ritiro<select name="ritiro">${locOpts(f.ritiro)}</select></label></div>
  <div><label>Destinazione<select name="destinazione">${locOpts(f.destinazione)}</select></label></div>
  <div><label>Riconsegna${f.tipo === 'sgancio' ? ' (facoltativa)' : ''}<select name="riconsegna">${locOpts(f.riconsegna, true)}</select></label></div>
  <div><label>Valore €${live() ? ' (vuoto = tariffa LTS)' : ' (dimostrativo)'}<input type="number" step="0.01" min="0" name="valore" value="${esc(f.valore)}"></label></div>
  </form><div id="terr" class="err"></div><div class="row"><button class="btn" id="add">Aggiungi viaggio</button>
  ${live() ? '' : '<button class="btn alt" id="demo">Carica 120 viaggi demo</button>'}<button class="btn alt" id="clr">Svuota elenco</button></div>
  <p class="note">Sgancio: il viaggio termina alla destinazione; la riconsegna successiva va inserita come viaggio separato. Diretto: ritiro → destinazione → riconsegna.</p></section>
  <section class="card"><h2>Viaggi (${S.trips.length})</h2><div class="tw"><table><thead><tr><th>ID</th><th>Data</th><th>Ora</th><th>Cliente</th><th>Compagnia</th><th>Fmt</th><th>Tipo</th><th>Ritiro</th><th>Destinazione</th><th>Riconsegna</th><th>€</th><th></th></tr></thead><tbody>
  ${S.trips.slice(0, 300).map(t => `<tr><td>${esc(t.id)}</td><td>${esc(t.data)}</td><td>${esc(t.ora)}</td><td>${esc(t.cliente)}</td><td>${esc(t.compagnia)}</td><td>${esc(t.formato)}</td><td>${esc(t.tipo)}</td><td>${esc(locName(t.ritiro))}</td><td>${esc(locName(t.destinazione))}</td><td>${esc(locName(t.riconsegna))}</td><td>${t.valore === null ? '<span class="tag warn">tariffa mancante</span>' : esc(t.valore)}</td><td><button class="btn alt" data-del="${esc(t.id)}" aria-label="Elimina ${esc(t.id)}">✕</button></td></tr>`).join('') || '<tr><td colspan="12">Nessun viaggio.</td></tr>'}
  </tbody></table></div>${S.trips.length > 300 ? '<p class="note">Mostrati i primi 300.</p>' : ''}</section>`;
}
function bindViaggi() {
  const read = () => Object.fromEntries(new FormData($('#tf')));
  $('#tf').onchange = () => { form = read(); if (form.tipo !== undefined) render(); };
  $('#add').onclick = () => {
    const t = { ...read(), id: 'V' + String(S.seq).padStart(4, '0') };
    const e = validateTrip(normalizeTrip({ ...t, valore: t.valore }), env());
    if (e.length) { $('#terr').textContent = e.map(x => x[1]).join('; '); return; }
    S.seq++; S.trips.push({ ...t, valore: num(t.valore) ?? (live() ? autoValue(t) : 0) }); form = {}; invalidatePlan(); render();
  };
  if ($('#demo')) $('#demo').onclick = () => { if (S.trips.length && !confirm('Sostituire l’elenco viaggi con 120 viaggi demo?')) return; S.trips = demoTrips(env(), 42, 120, 3); S.seq = 121; invalidatePlan(); render(); };
  $('#clr').onclick = () => { if (confirm('Svuotare l’elenco viaggi?')) { S.trips = []; invalidatePlan(); render(); } };
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { S.trips = S.trips.filter(t => t.id !== b.dataset.del); invalidatePlan(); render(); });
}

function piano() {
  const st = status(), p = S.plan, k = p?.kpi;
  const tag = { nessuna: '', bozza: '<span class="tag warn">bozza — da approvare</span>', approvata: '<span class="tag ok">approvata</span>', 'da rivedere': '<span class="tag bad">dati modificati: da rivedere</span>' }[st];
  let h = `<section class="card"><h2>Programmazione ${tag}</h2><div class="row"><button class="btn" id="gen"${S.trips.length ? '' : ' disabled'}>Genera programmazione</button>
  <button class="btn ok" id="apr"${p && st !== 'approvata' ? '' : ' disabled'}>Approva manualmente</button>
  <button class="btn alt" id="exp"${p ? '' : ' disabled'}>Esporta JSON</button></div>
  <p class="note">La programmazione resta una proposta finché non viene approvata manualmente. Ogni modifica ai dati ne annulla l’approvazione.</p></section>`;
  if (!p) return h;
  const avg = k.avgDayPerDriver;
  h += `<div class="kpis">
  <div class="kpi"><b>${k.assigned}/${k.trips}</b><span>viaggi assegnati</span></div>
  <div class="kpi"><b>${k.unassigned}</b><span>abbinamenti impossibili / non assegnati</span></div>
  <div class="kpi"><b>${avg.toFixed(2)} €</b><span>media giornaliera per autista (obiettivo ${k.targetDay} €)</span></div>
  <div class="kpi"><b>${k.monthProjection.toFixed(0)} €</b><span>proiezione mensile (obiettivo ${k.targetMonth} €)</span></div>
  <div class="kpi"><b>${k.driversAtTarget}/${p.byDriver.length}</b><span>autisti in obiettivo nel periodo</span></div>
  <div class="kpi"><b>${k.pairs}</b><span>viaggi abbinati in sequenza</span></div>
  <div class="kpi"><b>${(k.emptyMin / 60).toFixed(1)} h</b><span>guida a vuoto</span></div>
  <div class="kpi"><b>${(k.waitMin / 60).toFixed(1)} h</b><span>attese</span></div>${k.missingValue ? `<div class="kpi"><b>${k.missingValue}</b><span>viaggi con tariffa LTS mancante (valore non stimato)</span></div>` : ''}
  <div class="kpi"><b>${k.navCredited}</b><span>navette conteggiate (1 per autista al giorno)</span></div>
  <div class="kpi"><b>±${k.stdEarn.toFixed(1)} € / ±${k.stdHours.toFixed(1)} h</b><span>dispersione economica / impegno</span></div></div>`;
  if (p.unassigned.length) h += `<section class="card" style="margin-top:14px"><h2>Abbinamenti impossibili o non assegnati (${p.unassigned.length})</h2><div class="tw"><table><thead><tr><th>Viaggio</th><th>Codice</th><th>Motivo</th></tr></thead><tbody>${p.unassigned.map(u => `<tr><td>${esc(u.id)}</td><td><span class="tag bad">${esc(u.code)}</span></td><td style="white-space:normal">${esc(u.reason)}</td></tr>`).join('')}</tbody></table></div></section>`;
  const days = [...new Set(p.byDriver.flatMap(b => b.ev.per.map(x => Math.floor(x.start / 1440))))].sort();
  if (selDay == null || !days.includes(selDay)) selDay = days[0];
  h += `<section class="card" style="margin-top:14px"><h2>Turni per autista</h2><div class="row" style="margin:0 0 10px"><label style="max-width:200px">Giorno<select id="day">${days.map(d => `<option value="${d}"${d === selDay ? ' selected' : ''}>${dayToDate(d)}</option>`).join('')}</select></label>
  <span class="note"><i class="tag g-carico">&nbsp;</i> carico <i class="tag g-vuoto">&nbsp;</i> vuoto <i class="tag g-servizio">&nbsp;</i> servizio <i class="tag g-attesa">&nbsp;</i> attesa/pausa</span></div>
  <div class="tw"><table><thead><tr><th>Autista</th><th>Viaggi</th><th>€ periodo</th><th>% obiettivo</th><th>Impegno h</th><th>00:00 → 24:00 (giorno)</th></tr></thead><tbody>`;
  const T = k.targetDay * k.days;
  for (const b of p.byDriver) {
    const a = selDay * 1440, z = a + 1440;
    const bars = b.ev.seg.filter(s => s.to > a && s.from < z).map(s => `<i class="g-${s.k.replace('guida-', '')}" style="left:${(Math.max(s.from, a) - a) / 14.4}%;width:${Math.max(.3, (Math.min(s.to, z) - Math.max(s.from, a)) / 14.4)}%" title="${esc(hm(s.from))}–${esc(hm(s.to))} ${esc(s.k)}${s.trip ? ' ' + esc(s.trip) : ''}${s.nav ? ' [' + esc(s.nav) + ']' : ''}"></i>`).join('');
    h += `<tr><td>${esc(b.driver.nome)}</td><td>${b.trips.map(t => esc(t.id)).join(', ') || '—'}</td><td>${b.ev.earn.toFixed(2)}</td><td>${(100 * b.ev.earn / T).toFixed(0)}%</td><td>${(b.ev.engaged / 60).toFixed(1)}</td><td><div class="bar">${bars}</div></td></tr>`;
  }
  return h + '</tbody></table></div></section>';
}
function bindPiano() {
  $('#gen').onclick = () => { S.plan = planTrips(S.trips, S.drivers, env(), S.cfg); S.approval = null; save(); render(); };
  $('#apr').onclick = () => { if (confirm('Approvare la programmazione? Resta una proposta di lavoro: nessun dato viene inviato ad altri sistemi.')) { S.approval = { hash: inHash(), at: new Date().toISOString() }; save(); render(); } };
  $('#exp').onclick = () => {
    const out = { stato: status(), approvataIl: S.approval?.at, kpi: S.plan.kpi, assegnazioni: S.plan.byDriver.map(b => ({ autista: b.driver.id, viaggi: b.ev.per })), nonAssegnati: S.plan.unassigned, nota: 'Dati dimostrativi' };
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' })); a.download = 'programmazione-demo.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const d = $('#day'); if (d) d.onchange = () => { selDay = +d.value; render(); };
}

function autisti() {
  return `<section class="card"><h2>Autisti e mezzi (${S.drivers.length})</h2><p class="note">Formati: elenco separato da virgola. Compagnie: vuoto = tutte, altrimenti solo quelle elencate.</p><div class="tw"><table><thead><tr><th>ID</th><th>Nome</th><th>Base</th><th>Formati</th><th>Compagnie ammesse</th></tr></thead><tbody>
  ${S.drivers.map((d, i) => `<tr><td>${esc(d.id)}</td><td><input data-d="${i}" data-f="nome" value="${esc(d.nome)}"></td><td><select data-d="${i}" data-f="base">${locOpts(d.base)}</select></td><td><input data-d="${i}" data-f="formati" value="${esc(d.formati.join(','))}"></td><td><input data-d="${i}" data-f="compagnie" value="${esc((d.compagnie || []).join(','))}" style="min-width:200px"></td></tr>`).join('')}</tbody></table></div><div id="derr" class="err"></div></section>`;
}
function bindAutisti() {
  $('#view').onchange = e => {
    const el = e.target, i = el.dataset.d; if (i == null) return;
    const d = S.drivers[i], f = el.dataset.f, list = el.value.split(',').map(x => x.trim()).filter(Boolean);
    if (f === 'formati') { if (!list.length || list.some(x => !FORMATI.includes(x))) { $('#derr').textContent = 'Formati ammessi: ' + FORMATI.join(', '); el.value = d.formati.join(','); return; } d.formati = list; }
    else if (f === 'compagnie') d.compagnie = list; else d[f] = el.value;
    $('#derr').textContent = ''; invalidatePlan();
  };
}

function config() {
  const c = S.cfg, F = (k, l, u = '') => `<div><label>${l}${u ? ' (' + u + ')' : ''}<input type="number" step="any" min="0" data-c="${k}" value="${c[k]}"></label></div>`;
  const W = (k, l) => `<div><label>${l}<input type="number" step="any" min="0" data-w="${k}" value="${c.weights[k]}"></label></div>`;
  return `<section class="card"><h2>Obiettivi economici</h2><div class="grid">${F('targetDay', 'Media giornaliera per autista', '€')}${F('targetMonth', 'Obiettivo mensile per autista', '€')}${F('monthDays', 'Giorni lavorativi mensili', 'g')}${F('navettaValue', 'Valore navetta (1 al giorno per autista)', '€')}</div></section>
  <section class="card"><h2>Pesi di bilanciamento</h2><div class="grid">${W('econ', 'Equilibrio economico')}${W('hours', 'Equilibrio ore di impegno')}${W('shortfall', 'Recupero obiettivo')}${W('empty', 'Riduzione guida a vuoto')}${W('wait', 'Riduzione attese')}</div></section>
  <section class="card"><h2>Limiti di guida e riposo (minuti)</h2><div class="grid">${F('maxDrive', 'Guida giornaliera max')}${F('breakAfter', 'Guida continua max')}${F('breakMin', 'Pausa minima')}${F('maxSpan', 'Impegno giornaliero max')}${F('dailyRest', 'Riposo giornaliero')}${F('weekDrive', 'Guida settimanale max')}${F('tolerance', 'Tolleranza appuntamento')}${F('portService', 'Servizio in porto')}${F('serviceDiretto', 'Carico/scarico diretto')}${F('serviceSgancio', 'Sgancio')}</div>
  <p class="note">Valori predefiniti ispirati al Reg. (CE) 561/2006, semplificati: pausa libera = pausa; riposo settimanale e ore di lavoro non di guida non modellati. Non sostituiscono la verifica con il cronotachigrafo.</p></section>
  <section class="card"><h2>Orari porti (minuti dalle 00:00)</h2><div class="grid">${['NA', 'SA'].map(p => `<div><label>${p === 'NA' ? 'Napoli' : 'Salerno'} apertura<input type="number" data-p="${p}" data-i="0" value="${c.portHours[p][0]}"></label></div><div><label>${p === 'NA' ? 'Napoli' : 'Salerno'} chiusura<input type="number" data-p="${p}" data-i="1" value="${c.portHours[p][1]}"></label></div>`).join('')}</div></section>
  <section class="card"><h2>Percorrenze tra luoghi (minuti) — dimostrative</h2><p class="note">Valori sintetici, non reali. Cella vuota = percorrenza non definita: i viaggi che la richiedono risultano impossibili.</p><div class="tw"><table><thead><tr><th></th>${S.locations.map(l => `<th>${esc(l.id)}</th>`).join('')}</tr></thead><tbody>
  ${S.locations.map(a => `<tr><th>${esc(a.nome)}</th>${S.locations.map(b => a.id === b.id ? '<td>0</td>' : `<td><input type="number" min="0" data-a="${esc(a.id)}" data-b="${esc(b.id)}" value="${S.tt[a.id]?.[b.id] ?? S.tt[b.id]?.[a.id] ?? ''}"></td>`).join('')}</tr>`).join('')}</tbody></table></div></section>
  <div class="row">${live() ? '' : '<button class="btn alt" id="reset">Ripristina dati dimostrativi iniziali</button>'}</div>`;
}
function bindConfig() {
  $('#view').onchange = e => {
    const d = e.target.dataset, v = num(e.target.value); if (v != null && v < 0) return;
    if (d.c) S.cfg[d.c] = v ?? 0;
    else if (d.w) S.cfg.weights[d.w] = v ?? 0;
    else if (d.p) S.cfg.portHours[d.p][+d.i] = v ?? 0;
    else if (d.a) { S.tt[d.a] ??= {}; S.tt[d.b] ??= {}; if (v == null) { delete S.tt[d.a][d.b]; delete S.tt[d.b][d.a]; } else { S.tt[d.a][d.b] = v; S.tt[d.b][d.a] = v; } }
    invalidatePlan();
  };
  if ($('#reset')) $('#reset').onclick = () => { if (confirm('Cancellare tutti i dati locali e ripristinare la demo?')) { S = fresh(); save(); render(); } };
}

const PORT_URLS = { conateco: 'conateco.json', sct: 'sct.json', tfg: 'tfg_schedule.json' };
const PORTI_BASE = 'https://pasqualemilano0-rgb.github.io/LTS-Registro-Viaggi/porti/data/';
let ltsMsg = '', ltsBusy = false;
function lts() {
  const L = S.live, c = client?.authenticated;
  const rows = L ? [
    ['Clienti, indirizzi e destinazioni', `${S.locations.filter(l => l.cliente).length} sedi`, 'lts-admin-records · read (archivio autisti, campi minimi)'],
    ['Tariffe e extra', `${L.idx.fares.size} tariffe, ${Object.values(L.idx.extras).filter(v => v != null).length} extra`, 'lts-company-tariffs · list'],
    ['Autisti attivi', `${S.drivers.length}`, 'lts-admin-records · list (telefono scartato)'],
    ['Storico e compensi', L.history ? `${L.history.drivers.length} autisti, media ${L.history.mediaGiornoAutista?.toFixed(2) ?? 'n/d'} €/giorno (${L.history.mese})` : 'n/d', 'lts-company-report · overview'],
    ['Porti, terminal, compagnie, depositi', L.ports ? `${L.ports.compagnie.length} compagnie, ${L.ports.depositi.length} depositi` : 'non raggiungibile', 'JSON pubblici porti (Conateco, SCT, TFG)'],
  ].map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join('') : '';
  return `<section class="card"><h2>Modalità dati</h2><p>Attiva: <span class="tag ${live() ? 'bad' : 'ok'}">${live() ? 'LTS · sola lettura · dati in memoria' : 'DEMO · dati locali dimostrativi'}</span></p>
  <p class="note">I dati LTS non vengono mai salvati su questo dispositivo né esportati nel repository: restano in memoria finché non chiudi la pagina. La modalità DEMO conserva i suoi dati separati.</p>
  <div class="row"><button class="btn alt" id="m-demo"${live() ? '' : ' disabled'}>Passa a DEMO</button><button class="btn alt" id="m-lts"${live() ? ' disabled' : ''}>Passa a LTS (sola lettura)</button></div></section>
  <section class="card"><h2>Accesso amministratore</h2>
  <label>Endpoint LTS (JSON: loginEndpoint, reportEndpoint, tariffsEndpoint, adminRecordsEndpoint) — non salvati<textarea id="cfg" rows="5" style="width:100%" spellcheck="false" placeholder='{"loginEndpoint":"https://…supabase.co/functions/v1/lts-phone-auth", …}'></textarea></label>
  <div class="grid"><div><label>Telefono amministratore<input id="ph" autocomplete="off" inputmode="tel"></label></div><div><label>Password<input id="pw" type="password" autocomplete="off"></label></div><div><label>Codice Authenticator (6 cifre)<input id="otp" inputmode="numeric" maxlength="6" autocomplete="off"></label></div></div>
  <div class="row"><button class="btn" id="l-login"${live() && !ltsBusy ? '' : ' disabled'}>Accedi</button><button class="btn" id="l-otp"${live() && !ltsBusy ? '' : ' disabled'}>Verifica codice</button><button class="btn ok" id="l-imp"${c && !ltsBusy ? '' : ' disabled'}>Importa dati (sola lettura)</button><button class="btn alt" id="l-out"${client ? '' : ' disabled'}>Esci</button></div>
  <div class="err" id="lmsg">${esc(ltsMsg)}</div><p class="note">Solo azioni di lettura consentite (list, read, overview). Scritture, modifiche e chiavi privilegiate non sono possibili da questa app.</p></section>
  ${L ? `<section class="card"><h2>Dati recuperati</h2><div class="tw"><table><thead><tr><th>Dato</th><th>Esito</th><th>Fonte</th></tr></thead><tbody>${rows}</tbody></table></div>
  <p class="note"><b>Non presenti in LTS</b> (da inserire qui, mai stimati): percorrenze tra luoghi, formato container per viaggio, compagnia per viaggio, orari dei viaggi, disponibilità autisti, tempi di attesa, navetta (valore candidato: SABATO TRASFERTA = ${navettaCandidate(L.idx) ?? 'n/d'} €, da confermare), compatibilità mezzo/compagnia.</p>
  <div class="row"><button class="btn alt" id="l-nav"${navettaCandidate(L.idx) == null ? ' disabled' : ''}>Usa SABATO TRASFERTA come valore navetta</button></div></section>` : ''}`;
}
function bindLts() {
  const msg = t => { ltsMsg = t; const e = $('#lmsg'); if (e) e.textContent = t; };
  const busy = async f => { ltsBusy = true; msg(''); try { await f(); } catch (e) { msg(e.message || 'Errore'); } ltsBusy = false; render(); };
  $('#m-demo').onclick = () => { if (client) client.logout(); client = null; LIVE = S; S = DEMO; render(); };
  $('#m-lts').onclick = () => { DEMO = S; S = LIVE ?? { mode: 'lts', cfg: structuredClone(DEFAULTS), locations: [{ id: 'NA', nome: 'Porto di Napoli', tipo: 'porto', porto: 'NA' }, { id: 'SA', nome: 'Porto di Salerno', tipo: 'porto', porto: 'SA' }], tt: {}, drivers: [], trips: [], plan: null, approval: null, seq: 1, live: null }; render(); };
  $('#l-login').onclick = () => busy(async () => {
    let cfg; try { cfg = JSON.parse($('#cfg').value); } catch { throw new Error('JSON endpoint non valido.'); }
    client = createClient(cfg); const r = await client.login($('#ph').value.trim(), $('#pw').value); $('#pw').value = '';
    msg(r.mfa ? 'Accesso eseguito.' : 'Inserisci il codice Authenticator.');
  });
  $('#l-otp').onclick = () => busy(async () => { if (!client) throw new Error('Accedi prima.'); await client.verifyTotp($('#otp').value.trim()); msg('Verifica completata.'); });
  $('#l-out').onclick = async () => { await client?.logout(); client = null; msg('Sessione chiusa.'); render(); };
  $('#l-imp').onclick = () => busy(async () => { const d = await importLts(); S = d; });
  const nv = $('#l-nav'); if (nv) nv.onclick = () => { S.cfg.navettaValue = navettaCandidate(S.live.idx); S.plan = null; render(); };
}
async function importLts() {
  const [tar, dl] = [await client.tariffs(), await client.drivers()];
  const states = [];
  for (const d of (dl.drivers ?? []).filter(x => x.status === 'active')) { const r = await client.archive(d.id); if (r.archive?.state) states.push(r.archive.state); }
  const rep = await client.report(new Date().toISOString().slice(0, 7), null, 0, 1).catch(() => null);
  const pj = {}; for (const [k, f] of Object.entries(PORT_URLS)) pj[k] = await fetch(PORTI_BASE + f, { credentials: 'omit' }).then(r => r.ok ? r.json() : null).catch(() => null);
  const ports = pj.conateco || pj.sct || pj.tfg ? portsInfo(pj) : null;
  const locations = [{ id: 'NA', nome: 'Porto di Napoli', tipo: 'porto', porto: 'NA' }, { id: 'SA', nome: 'Porto di Salerno', tipo: 'porto', porto: 'SA' }];
  (ports?.depositi ?? []).forEach((n, i) => locations.push({ id: 'D' + (i + 1), nome: 'Deposito ' + n, tipo: 'deposito', porto: null }));
  customerSites(states).forEach((c, i) => locations.push({ id: 'K' + (i + 1), nome: c.cliente + (c.citta ? ' — ' + c.citta : ''), tipo: 'cliente', porto: null, cliente: c.cliente, citta: c.citta }));
  const drivers = driversFrom(dl).map(d => ({ ...d, base: 'NA' }));
  return { mode: 'lts', cfg: structuredClone(DEFAULTS), locations, tt: {}, drivers, trips: [], plan: null, approval: null, seq: 1, live: { idx: tariffIndex(tar), history: rep ? history(rep) : null, ports, importedAt: new Date().toISOString() } };
}
function render() {
  tabs();
  const v = $('#view'); v.onchange = null;
  v.innerHTML = { viaggi, piano, autisti, config, lts }[tab]();
  ({ viaggi: bindViaggi, piano: bindPiano, autisti: bindAutisti, config: bindConfig, lts: bindLts })[tab]();
  const m = $('#mode'); if (m) { m.textContent = live() ? 'LTS · sola lettura' : 'DEMO'; m.className = 'pill ' + (live() ? 'liv' : ''); }
}
const net = () => { $('#net').textContent = navigator.onLine ? 'online' : 'offline'; };
addEventListener('online', net); addEventListener('offline', net); net();
render();
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
export { parseTime, dayIndex, TIPI };
