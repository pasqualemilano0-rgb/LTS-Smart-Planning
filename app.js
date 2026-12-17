import { DEFAULTS, FORMATI, TIPI, OPERAZIONI, PRIORITA, planTrips, makeEnv, hm, hashInputs, dayToDate, normalizeTrip, validateTrip, travel, workingDays, needDaily, alternatives } from './engine.js';
import { RULES } from './legal.js';
import { Memory, idbStore, memStore, dwellMinutes, ORIGINI } from './memory.js';
import { scenario, train, replay } from './simulation.js';
import { createClient } from './lts-client.mjs';
import { tariffIndex, tripValue, navettaCandidate, customerSites, driversFrom, history, portsInfo } from './lts-adapter.mjs';
import { demoEnv, demoDrivers, demoTrips, COMPAGNIE } from './demo.js';

const KEY = 'lts-smart-planning-v1';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => (v === '' || v == null ? null : +v);
const today = () => new Date().toISOString().slice(0, 10);
const tbl = (heads, rows, empty = 'Nessun dato.') => `<div class="tw"><table><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${heads.length}">${empty}</td></tr>`}</tbody></table></div>`;
const kpi = (b, s) => `<div class="kpi"><b>${b}</b><span>${s}</span></div>`;

function fresh() { const e = demoEnv(1); return { cfg: structuredClone(DEFAULTS), locations: e.locations, tt: e.tt, drivers: demoDrivers(25), trips: [], plan: null, approval: null, seq: 1, locks: {}, learn: true }; }
let S;
try { S = JSON.parse(localStorage.getItem(KEY)) || fresh(); } catch { S = fresh(); }
const mergeCfg = c => ({ ...DEFAULTS, ...c, weights: { ...DEFAULTS.weights, ...c?.weights }, portHours: { ...DEFAULTS.portHours, ...c?.portHours }, portCongestion: { ...DEFAULTS.portCongestion, ...c?.portCongestion }, divieti: c?.divieti ?? [] });
S.cfg = mergeCfg(S.cfg); S.locks ??= {}; S.learn ??= true; S.plan = null;
let DEMO = S, LIVE = null, client = null, MEM = null;
const live = () => S.mode === 'lts';
const save = () => { if (live()) return; try { localStorage.setItem(KEY, JSON.stringify({ ...S, plan: null })); } catch { alert('Salvataggio locale non riuscito (spazio esaurito).'); } };
async function openMem() {
  let store; try { store = idbStore(live() ? 'lts-sp-memory-real' : 'lts-sp-memory-demo'); await store.get('obs'); } catch { store = memStore(); }
  MEM = await new Memory(store, { origini: live() ? ['reale'] : ['simulazione'], prolungata: S.cfg.prolungata }).load();
  try { await navigator.storage?.persist?.(); } catch {}
}
const origin = () => (live() ? 'reale' : 'simulazione');
const env = () => makeEnv(S.locations, S.tt, S.learn ? { dwell: MEM.dwellHook(), adj: MEM.adjHook() } : {});
const cfgEff = () => ({ ...S.cfg, portCongestion: S.learn ? { NA: S.cfg.portCongestion.NA || MEM.portCongestion('NA') || 0, SA: S.cfg.portCongestion.SA || MEM.portCongestion('SA') || 0 } : S.cfg.portCongestion });
const inHash = () => hashInputs({ t: S.trips, d: S.drivers, c: S.cfg, l: S.locations, m: S.tt, k: S.locks, a: S.assign });
const status = () => !S.plan ? 'nessuna' : S.approval && S.approval.hash === inHash() ? 'approvata' : S.approval ? 'da rivedere' : 'bozza';
const generate = (locks = S.locks) => { S.plan = planTrips(S.trips, S.drivers, env(), cfgEff(), { locks }); S.assign = Object.fromEntries(S.plan.byDriver.flatMap(b => b.trips.map(t => [t.id, b.driver.id]))); S.approval = null; save(); };

let tab = 'dash', selDay = null, form = {}, flash = '';
const TABS = [['dash', 'Dashboard'], ['viaggi', 'Inserimento viaggi'], ['genera', 'Genera programmazione'], ['abbin', 'Abbinamenti automatici'], ['turni', 'Programmazione autisti'], ['econ', 'Monitoraggio economico'], ['norm', 'Monitoraggio normativo'], ['reg', 'Arrivo e partenza'], ['clienti', 'Anagrafica clienti'], ['intel', 'Customer Intelligence'], ['memv', 'Memoria logistica'], ['stat', 'Statistiche'], ['sim', 'Simulazioni'], ['imp', 'Impostazioni'], ['bk', 'Backup e ripristino'], ['lts', 'Collegamento LTS']];
const companies = () => (live() ? S.live.ports?.compagnie ?? [] : COMPAGNIE);
const locOpts = (sel, blank, pred = () => true) => (blank ? '<option value="">—</option>' : '') + S.locations.filter(pred).map(l => `<option value="${esc(l.id)}"${l.id === sel ? ' selected' : ''}>${esc(l.nome)}</option>`).join('');
const locName = id => S.locations.find(l => l.id === id)?.nome || id || '—';
const invalidatePlan = () => { S.plan = null; S.assign = undefined; save(); };

function tabs() {
  $('#tabs').innerHTML = TABS.map(([k, n]) => `<button role="tab" data-t="${k}" aria-selected="${k === tab}">${n}</button>`).join('');
  $('#tabs').onclick = e => { const b = e.target.closest('button'); if (b) { tab = b.dataset.t; flash = ''; render(); } };
}
const flashMsg = () => (flash ? `<div class="card" style="border-color:var(--cyan)">${esc(flash)}</div>` : '');

function autoValue(t) {
  const L = id => S.locations.find(l => l.id === id), site = [L(t.ritiro), L(t.destinazione)].find(l => l?.cliente);
  return site ? tripValue(S.live.idx, { client: site.cliente, city: site.citta }) : null;
}
function dash() {
  const p = S.plan, k = p?.kpi, ms = MEM.summary(), st = status();
  return `${flashMsg()}<div class="kpis">${kpi(live() ? 'LTS' : 'DEMO', 'modalità dati')}${kpi(S.trips.length, 'viaggi inseriti')}${kpi(p ? k.assigned + '/' + k.trips : '—', 'viaggi assegnati')}${kpi(p ? k.unassigned : '—', 'non assegnabili')}${kpi(st, 'stato programmazione')}${kpi(p ? k.atRisk : '—', 'viaggi con margine ridotto (rischio ritardo)')}${kpi(ms.totale, 'osservazioni in memoria (' + (live() ? 'reali' : 'simulate') + ')')}${kpi(p ? k.learnedDwell : '—', 'permanenze da apprendimento')}</div>
  <section class="card" style="margin-top:14px"><h2>Conformità normativa</h2>${p ? `<p><span class="tag ok">nessuna violazione nelle parti verificabili</span> motore normativo ${esc(p.legal.versione)}</p><p class="note">${p.legal.nonVerificabili.length} controlli non verificabili: vedi Monitoraggio normativo.</p>` : '<p class="note">Genera una programmazione per vedere lo stato.</p>'}<p class="note">Stato fonti: ${esc(RULES.stato)}.</p></section>
  <section class="card"><h2>Flusso</h2><ol><li>Inserisci i viaggi (senza assegnare gli autisti).</li><li>Genera programmazione → controlla abbinamenti, motivazioni e alternative.</li><li>Blocca le assegnazioni volute, ricalcola, approva manualmente.</li><li>Registra arrivo/partenza reali: la memoria affina le programmazioni successive.</li></ol></section>`;
}
function viaggi() {
  const f = { cliente: '', compagnia: companies()[0] ?? '', formato: '40', data: '2026-12-21', ora: '08:00', tipo: 'diretto', operazione: 'scarico', priorita: 'normale', ritiro: S.locations[0].id, destinazione: S.locations[Math.min(3, S.locations.length - 1)].id, riconsegna: S.locations[0].id, valore: '', ...form };
  const sel = (n, arr, v) => `<select name="${n}">${arr.map(x => `<option${x === v ? ' selected' : ''}>${x}</option>`).join('')}</select>`;
  return `<section class="card"><h2>Nuovo viaggio</h2><form id="tf" class="grid">
  <div><label>Cliente<input name="cliente" value="${esc(f.cliente)}" required></label></div>
  <div><label>Compagnia marittima<input name="compagnia" list="comp" value="${esc(f.compagnia)}" required></label><datalist id="comp">${companies().map(c => `<option value="${esc(c)}">`).join('')}</datalist></div>
  <div><label>Formato container${sel('formato', FORMATI, f.formato)}</label></div>
  <div><label>Data<input type="date" name="data" value="${f.data}" required></label></div>
  <div><label>Orario programmato<input type="time" name="ora" value="${f.ora}" required></label></div>
  <div><label>Carico / scarico${sel('operazione', OPERAZIONI, f.operazione)}</label></div>
  <div><label>Operazione<select name="tipo"><option value="diretto"${f.tipo === 'diretto' ? ' selected' : ''}>Diretta</option><option value="sgancio"${f.tipo === 'sgancio' ? ' selected' : ''}>Sgancio</option></select></label></div>
  <div><label>Priorità operativa${sel('priorita', PRIORITA, f.priorita)}</label></div>
  <div><label>Luogo di ritiro<select name="ritiro">${locOpts(f.ritiro)}</select></label></div>
  <div><label>Destinazione<select name="destinazione">${locOpts(f.destinazione)}</select></label></div>
  <div><label>Riconsegna${f.tipo === 'sgancio' ? ' (facoltativa)' : ''}<select name="riconsegna">${locOpts(f.riconsegna, true)}</select></label></div>
  <div><label>Valore €${live() ? ' (vuoto = tariffa LTS)' : ' (dimostrativo)'}<input type="number" step="0.01" min="0" name="valore" value="${esc(f.valore)}"></label></div>
  </form><div id="terr" class="err"></div><div class="row"><button class="btn" id="add">Aggiungi viaggio</button>
  ${live() ? '' : '<button class="btn alt" id="demo">Carica 120 viaggi demo</button>'}<button class="btn alt" id="clr">Svuota elenco</button></div>
  <p class="note">I viaggi si inseriscono senza autista: l’abbinamento è automatico. Sgancio: termina alla destinazione. Diretta: ritiro → destinazione → riconsegna; la permanenza usa i tempi appresi (se affidabili) altrimenti il valore predefinito.</p></section>
  <section class="card"><h2>Viaggi (${S.trips.length})</h2>${tbl(['ID', 'Data', 'Ora', 'Cliente', 'Compagnia', 'Fmt', 'Tipo', 'C/S', 'Priorità', 'Ritiro', 'Destinazione', 'Riconsegna', '€', ''], S.trips.slice(0, 300).map(t => `<tr><td>${esc(t.id)}</td><td>${esc(t.data)}</td><td>${esc(t.ora)}</td><td>${esc(t.cliente)}</td><td>${esc(t.compagnia)}</td><td>${esc(t.formato)}</td><td>${esc(t.tipo)}</td><td>${esc(t.operazione || '')}</td><td>${esc(t.priorita || 'normale')}</td><td>${esc(locName(t.ritiro))}</td><td>${esc(locName(t.destinazione))}</td><td>${esc(locName(t.riconsegna))}</td><td>${t.valore === null ? '<span class="tag warn">tariffa mancante</span>' : esc(t.valore)}</td><td><button class="btn alt" data-del="${esc(t.id)}" aria-label="Elimina ${esc(t.id)}">✕</button></td></tr>`))}${S.trips.length > 300 ? '<p class="note">Mostrati i primi 300.</p>' : ''}</section>`;
}
function bindViaggi() {
  const read = () => Object.fromEntries(new FormData($('#tf')));
  $('#tf').onchange = () => { form = read(); render(); };
  $('#add').onclick = () => {
    const t = { ...read(), id: 'V' + String(S.seq).padStart(4, '0') };
    const e = validateTrip(normalizeTrip({ ...t, valore: t.valore }), env());
    if (e.length) { $('#terr').textContent = e.map(x => x[1]).join('; '); return; }
    S.seq++; S.trips.push({ ...t, valore: num(t.valore) ?? (live() ? autoValue(t) : 0) }); form = {}; invalidatePlan(); render();
  };
  if ($('#demo')) $('#demo').onclick = () => { if (S.trips.length && !confirm('Sostituire l’elenco viaggi con 120 viaggi demo?')) return; S.trips = demoTrips(env(), 42, 120, 3).map((t, i) => ({ ...t, operazione: i % 2 ? 'scarico' : 'carico', priorita: ['alta', 'normale', 'normale', 'bassa'][i % 4] })); S.seq = 121; invalidatePlan(); render(); };
  $('#clr').onclick = () => { if (confirm('Svuotare l’elenco viaggi?')) { S.trips = []; S.locks = {}; invalidatePlan(); render(); } };
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { S.trips = S.trips.filter(t => t.id !== b.dataset.del); delete S.locks[b.dataset.del]; invalidatePlan(); render(); });
}

function genera() {
  const st = status(), p = S.plan, k = p?.kpi;
  const tag = { nessuna: '', bozza: '<span class="tag warn">bozza — da approvare</span>', approvata: '<span class="tag ok">approvata</span>', 'da rivedere': '<span class="tag bad">dati modificati: da rivedere</span>' }[st];
  let h = `${flashMsg()}<section class="card"><h2>Genera programmazione ${tag}</h2><div class="row"><button class="btn" id="gen"${S.trips.length ? '' : ' disabled'}>Genera / ricalcola</button>
  <button class="btn ok" id="apr"${p && st !== 'approvata' ? '' : ' disabled'}>Approva manualmente</button><button class="btn alt" id="exp"${p ? '' : ' disabled'}>Esporta JSON</button></div>
  <div class="row"><label><input type="checkbox" id="learn"${S.learn ? ' checked' : ''}> Usa la memoria logistica (permanenze e percorrenze apprese)</label></div>
  <p class="note">Le assegnazioni bloccate (${Object.keys(S.locks).length}) restano fisse nel ricalcolo. La programmazione è una proposta finché non approvata.</p></section>
  <section class="card"><h2>Imprevisti e indisponibilità</h2><div class="grid"><div><label>Autista<select id="un-d">${S.drivers.map(d => `<option value="${esc(d.id)}">${esc(d.nome)}</option>`).join('')}</select></label></div><div><label>Data indisponibile<input type="date" id="un-t" value="2026-12-21"></label></div><div><label>Congestione Napoli (min extra, stima manuale)<input type="number" min="0" id="pc-na" value="${S.cfg.portCongestion.NA || 0}"></label></div><div><label>Congestione Salerno (min extra, stima manuale)<input type="number" min="0" id="pc-sa" value="${S.cfg.portCongestion.SA || 0}"></label></div></div>
  <div class="row"><button class="btn alt" id="un-add">Segna indisponibile</button><button class="btn alt" id="pc-set">Applica congestione</button></div>
  <p class="note">Indisponibilità attive: ${S.drivers.filter(d => d.indisponibile?.length).map(d => esc(d.nome) + ' (' + d.indisponibile.join(', ') + ')').join('; ') || 'nessuna'}${S.drivers.some(d => d.indisponibile?.length) ? ' <button class="btn alt" id="un-clr">Azzera</button>' : ''}</p></section>`;
  if (!p) return h;
  h += `<div class="kpis">${kpi(k.assigned + '/' + k.trips, 'viaggi assegnati')}${kpi(k.unassigned, 'impossibili / non assegnati')}${kpi(k.avgDayPerDriver.toFixed(2) + ' €', 'media giornaliera per autista (fabbisogno ' + k.needDay.toFixed(2) + ' €)')}${kpi(k.monthProjection.toFixed(0) + ' €', 'proiezione mensile (obiettivo ' + k.targetMonth + ' €)')}${kpi(k.driversAtTarget + '/' + p.byDriver.length, 'autisti in obiettivo')}${kpi(k.pairs, 'viaggi abbinati in sequenza')}${kpi((k.emptyMin / 60).toFixed(1) + ' h', 'guida a vuoto')}${kpi((k.waitMin / 60).toFixed(1) + ' h', 'attese')}${kpi(k.atRisk, 'viaggi a rischio ritardo')}${kpi(k.learnedDwell, 'permanenze apprese')}${k.missingValue ? kpi(k.missingValue, 'tariffa LTS mancante (non stimata)') : ''}${kpi(k.navCredited, 'navette conteggiate (1 al giorno per autista)')}${kpi('±' + k.stdEarn.toFixed(1) + ' € / ±' + k.stdHours.toFixed(1) + ' h', 'dispersione economica / impegno')}</div>`;
  if (p.unassigned.length) h += `<section class="card" style="margin-top:14px"><h2>Non assegnabili (${p.unassigned.length})</h2>${tbl(['Viaggio', 'Codice', 'Motivo'], p.unassigned.map(u => `<tr><td>${esc(u.id)}</td><td><span class="tag bad">${esc(u.code)}</span></td><td style="white-space:normal">${esc(u.reason)}</td></tr>`))}</section>`;
  return h;
}
function bindGenera() {
  const g = $('#gen'); g.onclick = () => { generate(); render(); };
  $('#learn').onchange = e => { S.learn = e.target.checked; invalidatePlan(); render(); };
  $('#apr').onclick = () => { if (confirm('Approvare la programmazione? Resta una proposta di lavoro: nessun dato viene inviato ad altri sistemi.')) { S.approval = { hash: inHash(), at: new Date().toISOString() }; save(); render(); } };
  $('#exp').onclick = () => {
    const out = { stato: status(), approvataIl: S.approval?.at, normativa: S.plan.legal, kpi: S.plan.kpi, assegnazioni: S.plan.byDriver.map(b => ({ autista: b.driver.id, viaggi: b.ev.per })), nonAssegnati: S.plan.unassigned, nota: live() ? 'Dati LTS reali: non condividere' : 'Dati dimostrativi' };
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' })); a.download = 'programmazione.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('#un-add').onclick = () => { const d = S.drivers.find(x => x.id === $('#un-d').value); d.indisponibile = [...new Set([...(d.indisponibile || []), $('#un-t').value])]; invalidatePlan(); render(); };
  const c = $('#un-clr'); if (c) c.onclick = () => { S.drivers.forEach(d => delete d.indisponibile); invalidatePlan(); render(); };
  $('#pc-set').onclick = () => { S.cfg.portCongestion = { NA: +$('#pc-na').value || 0, SA: +$('#pc-sa').value || 0 }; invalidatePlan(); render(); };
}
function abbin() {
  const p = S.plan; if (!p) return '<section class="card"><p>Genera prima una programmazione.</p></section>';
  const rows = p.byDriver.flatMap(b => b.ev.per.map(x => { const t = b.trips.find(y => y.id === x.id); return `<tr><td>${esc(x.id)}</td><td>${esc(t.data)} ${esc(t.ora)}</td><td>${esc(t.cliente)}</td><td>${esc(b.driver.nome)}</td><td style="white-space:normal;min-width:260px">${esc(x.motivo)}</td><td><input type="checkbox" data-lock="${esc(x.id)}|${esc(b.driver.id)}"${S.locks[x.id] ? ' checked' : ''} aria-label="Blocca ${esc(x.id)}"></td><td><button class="btn alt" data-alt="${esc(x.id)}">Alternative</button></td></tr>`; }));
  return `${flashMsg()}<section class="card"><h2>Abbinamenti automatici (${rows.length})</h2><p class="note">Spunta “Blocca” per fissare un’assegnazione, poi ricalcola in Genera programmazione.</p><div id="altbox"></div>${tbl(['Viaggio', 'Quando', 'Cliente', 'Autista', 'Motivazione', 'Blocca', ''], rows)}<div class="row"><button class="btn" id="recalc">Ricalcola con i blocchi</button></div></section>`;
}
function bindAbbin() {
  if (!S.plan) return;
  document.querySelectorAll('[data-lock]').forEach(c => c.onchange = () => { const [t, d] = c.dataset.lock.split('|'); if (c.checked) S.locks[t] = d; else delete S.locks[t]; save(); });
  document.querySelectorAll('[data-alt]').forEach(b => b.onclick = () => { const a = alternatives(S.plan, b.dataset.alt, env()); $('#altbox').innerHTML = `<div class="card"><b>Alternative per ${esc(b.dataset.alt)}</b>${tbl(['Autista', 'Δ obiettivo (minore = meglio)', 'Δ vuoto min', 'Guadagno autista €'], a.map(x => `<tr><td>${esc(x.nome)}</td><td>${x.delta.toFixed(3)}</td><td>${x.vuoto}</td><td>${x.guadagno.toFixed(2)}</td></tr>`), 'Nessun altro autista può eseguirlo nel rispetto dei vincoli.')}</div>`; });
  $('#recalc').onclick = () => { generate(); flash = 'Programmazione ricalcolata con ' + Object.keys(S.locks).length + ' blocchi.'; render(); };
}
function turni() {
  const p = S.plan; if (!p) return '<section class="card"><p>Genera prima una programmazione.</p></section>';
  const days = [...new Set(p.byDriver.flatMap(b => b.ev.per.map(x => Math.floor(x.start / 1440))))].sort();
  if (selDay == null || !days.includes(selDay)) selDay = days[0];
  const a = selDay * 1440, z = a + 1440;
  return `<section class="card"><h2>Programmazione autisti</h2><div class="row" style="margin:0 0 10px"><label style="max-width:200px">Giorno<select id="day">${days.map(d => `<option value="${d}"${d === selDay ? ' selected' : ''}>${dayToDate(d)}</option>`).join('')}</select></label>
  <span class="note"><i class="tag g-carico">&nbsp;</i> carico <i class="tag g-vuoto">&nbsp;</i> vuoto <i class="tag g-servizio">&nbsp;</i> servizio <i class="tag g-attesa">&nbsp;</i> attesa/pausa</span></div>
  ${tbl(['Autista', 'Viaggi', '€ periodo', 'Impegno h', 'Guida h', 'Attese h', '00:00 → 24:00'], p.byDriver.map(b => `<tr><td>${esc(b.driver.nome)}</td><td>${b.trips.map(t => esc(t.id)).join(', ') || '—'}</td><td>${b.ev.earn.toFixed(2)}</td><td>${(b.ev.engaged / 60).toFixed(1)}</td><td>${(b.ev.drive / 60).toFixed(1)}</td><td>${(b.ev.wait / 60).toFixed(1)}</td><td><div class="bar">${b.ev.seg.filter(s => s.to > a && s.from < z).map(s => `<i class="g-${s.k.replace('guida-', '')}" style="left:${(Math.max(s.from, a) - a) / 14.4}%;width:${Math.max(.3, (Math.min(s.to, z) - Math.max(s.from, a)) / 14.4)}%" title="${esc(hm(s.from))}–${esc(hm(s.to))} ${esc(s.k)}${s.trip ? ' ' + esc(s.trip) : ''}${s.nav ? ' [' + esc(s.nav) + ']' : ''}"></i>`).join('')}</div></td></tr>`))}</section>`;
}
function bindTurni() { const d = $('#day'); if (d) d.onchange = () => { selDay = +d.value; render(); }; }
function econ() {
  const p = S.plan, c = S.cfg, now = new Date(), wd = workingDays(now.getFullYear(), now.getMonth() + 1, c.workSaturdays, now.getDate());
  return `<section class="card"><h2>Obiettivi e fabbisogno</h2><div class="grid"><div><label>Giorni lavorativi rimanenti nel mese<input type="number" min="1" data-c="remainingDays" value="${c.remainingDays}"></label></div><div><label><input type="checkbox" data-c="workSaturdays"${c.workSaturdays ? ' checked' : ''}> Sabati lavorativi</label></div></div>
  <div class="row"><button class="btn alt" id="wd">Calcola dal calendario (${wd} giorni da oggi a fine mese)</button></div>
  <p class="note">Fabbisogno giornaliero per autista = (obiettivo mensile − già maturato) / giorni rimanenti. Il già maturato si inserisce qui sotto (o dal report LTS nella modalità LTS).</p>
  ${tbl(['Autista', 'Già maturato mese €', 'Fabbisogno €/giorno', 'Piano €', 'Piano €/giorno', 'Scostamento'], S.drivers.map((d, i) => { const need = needDaily(c, d), e = p?.byDriver[i]?.ev, g = e ? e.earn / Math.max(1, p.kpi.days) : null; return `<tr><td>${esc(d.nome)}</td><td><input type="number" min="0" step="0.01" data-mtd="${i}" value="${d.mtd?.earned ?? 0}"></td><td>${need.toFixed(2)}</td><td>${e ? e.earn.toFixed(2) : '—'}</td><td>${g === null ? '—' : g.toFixed(2)}</td><td>${g === null ? '—' : `<span class="tag ${g >= need ? 'ok' : 'warn'}">${(g - need).toFixed(2)}</span>`}</td></tr>`; }))}
  <p class="note">I valori economici provengono dalle tariffe LTS (modalità LTS) o sono dimostrativi (DEMO). Navetta: conteggiata una sola volta al giorno per autista, non cumulabile. Regole speciali De Matteis/Prior e permanenze prolungate ACTION/Mondo Convenienza: non reperibili nei repository letti; le permanenze si apprendono solo da registrazioni reali (vedi Anagrafica clienti).</p></section>`;
}
function bindEcon() {
  $('#view').onchange = e => { const d = e.target.dataset; if (d.c) { S.cfg[d.c] = e.target.type === 'checkbox' ? e.target.checked : +e.target.value; } else if (d.mtd != null) { S.drivers[+d.mtd].mtd = { earned: +e.target.value || 0 }; } else return; invalidatePlan(); render(); };
  $('#wd').onclick = () => { const n = new Date(); S.cfg.remainingDays = Math.max(1, workingDays(n.getFullYear(), n.getMonth() + 1, S.cfg.workSaturdays, n.getDate())); invalidatePlan(); render(); };
}
function norm() {
  const p = S.plan, l = p?.legal;
  return `<section class="card"><h2>Motore normativo ${esc(RULES.version)}</h2><p><span class="tag warn">${esc(RULES.stato)}</span></p><p class="note">I parametri sono congelati nel codice e non possono essere modificati dall’apprendimento. Verifica ogni fonte prima dell’uso operativo.</p>
  ${tbl(['Fonte', 'Ente', 'Verificata'], RULES.fonti.map(f => `<tr><td><a href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">${esc(f.id)}</a> ${esc(f.titolo)}</td><td>${esc(f.ente)}</td><td>${f.verificata ? 'sì' : 'no'}</td></tr>`))}</section>
  <section class="card"><h2>Esito sulla programmazione</h2>${l ? `<p><span class="tag ok">0 violazioni nelle parti verificabili</span> (le programmazioni incompatibili vengono bloccate: i viaggi relativi risultano non assegnabili)</p><p><b>Verificate:</b> ${l.verificate.map(esc).join('; ')}.</p><p><b>Non verificabili:</b></p><ul>${l.nonVerificabili.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
  ${tbl(['Autista', 'Guida max giorno (min)', 'Impegno max (min)', 'Guida estesa', 'Riposo ridotto', 'Guida sett. max', 'Lavoro sett. max'], p.byDriver.filter(b => b.trips.length).map(b => `<tr><td>${esc(b.driver.nome)}</td><td>${b.ev.legal.maxDriveDay}</td><td>${b.ev.legal.maxSpan}</td><td>${b.ev.legal.ext}</td><td>${b.ev.legal.reduced}</td><td>${b.ev.legal.maxWeekDrive}</td><td>${b.ev.legal.maxWeekWork}</td></tr>`))}` : '<p class="note">Genera una programmazione.</p>'}
  <h2 style="margin-top:14px">Semplificazioni adottate</h2><ul>${RULES.semplificazioni.map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>
  <section class="card"><h2>Divieti di circolazione (calendario MIT inserito a mano)</h2>${S.cfg.divieti.length ? tbl(['Data', 'Dalle', 'Alle', 'Descrizione', ''], S.cfg.divieti.map((v, i) => `<tr><td>${esc(v.data)}</td><td>${esc(v.da)}</td><td>${esc(v.a)}</td><td>${esc(v.descrizione)}</td><td><button class="btn alt" data-dv="${i}">✕</button></td></tr>`)) : '<p class="note">Nessun divieto caricato: la verifica è <b>non verificabile</b>.</p>'}
  <div class="grid"><div><label>Data<input type="date" id="dv-d"></label></div><div><label>Dalle<input type="time" id="dv-a" value="00:00"></label></div><div><label>Alle<input id="dv-b" value="24:00" placeholder="24:00"></label></div><div><label>Descrizione / fonte<input id="dv-s"></label></div></div><div class="row"><button class="btn alt" id="dv-add">Aggiungi divieto</button></div></section>`;
}
function bindNorm() {
  $('#dv-add').onclick = () => { if (!$('#dv-d').value) return; S.cfg.divieti.push({ data: $('#dv-d').value, da: $('#dv-a').value || '00:00', a: $('#dv-b').value || '24:00', descrizione: $('#dv-s').value }); invalidatePlan(); render(); };
  document.querySelectorAll('[data-dv]').forEach(b => b.onclick = () => { S.cfg.divieti.splice(+b.dataset.dv, 1); invalidatePlan(); render(); });
}
function reg() {
  const trips = S.trips.filter(t => t.tipo === 'diretto'), f = form.reg || {};
  const last = MEM.obs.filter(o => !o.annullata && ['permanenza', 'ritardo', 'percorrenza', 'combinazione'].includes(o.tipo)).slice(-12).reverse();
  return `${flashMsg()}<section class="card"><h2>Registrazione arrivo e partenza (carico/scarico diretto)</h2><p class="note">Solo due dati: orario di arrivo e di partenza. La permanenza è calcolata (anche oltre la mezzanotte) e <b>non</b> viene classificata come lavoro, disponibilità o riposo. Origine: <b>${live() ? 'reale' : 'simulazione (DEMO)'}</b>.</p>
  <form id="rf" class="grid"><div><label>Viaggio (facoltativo)<select name="trip"><option value="">—</option>${trips.map(t => `<option value="${esc(t.id)}"${f.trip === t.id ? ' selected' : ''}>${esc(t.id)} · ${esc(t.cliente)} · ${esc(t.data)}</option>`).join('')}</select></label></div>
  <div><label>Cliente<input name="cliente" value="${esc(f.cliente || '')}" required></label></div><div><label>Stabilimento<select name="sito">${locOpts(f.sito, false)}</select></label></div>
  <div><label>Operazione<select name="op">${OPERAZIONI.map(o => `<option${f.op === o ? ' selected' : ''}>${o}</option>`).join('')}</select></label></div><div><label>Data<input type="date" name="data" value="${f.data || today()}" required></label></div><div><label>Formato<select name="formato">${FORMATI.map(x => `<option${f.formato === x ? ' selected' : ''}>${x}</option>`).join('')}</select></label></div>
  <div><label>Orario arrivo<input type="time" name="arrivo" value="${f.arrivo || ''}" required></label></div><div><label>Orario partenza<input type="time" name="partenza" value="${f.partenza || ''}" required></label></div></form>
  <p>Permanenza calcolata: <b id="pm">${f.arrivo && f.partenza ? dwellMinutes(f.arrivo, f.partenza) + ' min' : '—'}</b></p><div id="rerr" class="err"></div><div class="row"><button class="btn" id="rsave">Registra</button></div></section>
  <section class="card"><h2>Percorrenza effettiva, ritardo, congestione, esito</h2><div class="grid"><div><label>Da<select id="pa">${locOpts('', false)}</select></label></div><div><label>A<select id="pb">${locOpts('', false)}</select></label></div><div><label>Minuti effettivi<input type="number" min="1" id="pe"></label></div></div><div class="row"><button class="btn alt" id="psave">Registra percorrenza</button></div>
  <div class="grid" style="margin-top:10px"><div><label>Porto<select id="cp"><option>NA</option><option>SA</option></select></label></div><div><label>Ritardo/attesa extra in porto (min)<input type="number" min="0" id="cm"></label></div></div><div class="row"><button class="btn alt" id="csave">Registra congestione portuale</button></div>
  <div class="grid" style="margin-top:10px"><div><label>Viaggio<select id="xt">${S.trips.map(t => `<option value="${esc(t.id)}">${esc(t.id)} · ${esc(t.cliente)}</option>`).join('')}</select></label></div><div><label>Esito<select id="xe"><option value="riuscita">combinazione riuscita</option><option value="fallita">combinazione fallita</option><option value="ritardo">ritardo / imprevisto</option></select></label></div><div><label>Minuti di ritardo<input type="number" min="0" id="xm" value="0"></label></div></div><div class="row"><button class="btn alt" id="xsave">Registra esito</button></div></section>
  <section class="card"><h2>Ultime registrazioni</h2>${tbl(['ID', 'Tipo', 'Origine', 'Dettaglio', ''], last.map(o => `<tr><td>${esc(o.id)}</td><td>${esc(o.tipo)}</td><td><span class="tag ${o.origine === 'reale' ? 'ok' : 'warn'}">${esc(o.origine)}</span></td><td>${o.tipo === 'permanenza' ? esc(o.cliente + ' · ' + o.op + ' · ' + o.arrivo + '→' + o.partenza + ' = ' + o.min + ' min' + (o.corretto ? ' (corretta)' : '')) : esc(JSON.stringify({ a: o.a, b: o.b, effettivi: o.effettivi, minuti: o.minuti, esito: o.esito, porto: o.porto }))}</td><td>${o.tipo === 'permanenza' ? `<button class="btn alt" data-cor="${esc(o.id)}">Correggi</button> ` : ''}<button class="btn alt" data-rm="${esc(o.id)}">Annulla</button></td></tr>`))}</section>`;
}
function bindReg() {
  const rd = () => Object.fromEntries(new FormData($('#rf')));
  $('#rf').onchange = e => {
    form.reg = rd();
    if (e.target.name === 'trip' && form.reg.trip) { const t = S.trips.find(x => x.id === form.reg.trip); if (t) form.reg = { ...form.reg, cliente: t.cliente, sito: t.destinazione, op: t.operazione || 'scarico', data: t.data, formato: t.formato }; }
    render();
  };
  const done = m => { flash = m; render(); };
  $('#rsave').onclick = async () => {
    const f = rd(); try {
      const t = S.trips.find(x => x.id === f.trip), pred = S.plan?.byDriver.flatMap(b => b.ev.per).find(p => p.id === f.trip)?.dwell ?? null;
      await MEM.registerDwell({ ...f, origine: origin(), prevista: pred }); form.reg = {}; done('Permanenza registrata in memoria (' + origin() + ').');
    } catch (e) { $('#rerr').textContent = e.message; }
  };
  $('#psave').onclick = async () => { const a = $('#pa').value, b = $('#pb').value, e = +$('#pe').value, prev = travel(makeEnv(S.locations, S.tt), a, b); if (!e || prev == null) return $('#rerr').textContent = 'Percorrenza prevista non definita o minuti mancanti.'; await MEM.add({ tipo: 'percorrenza', origine: origin(), a, b, previsti: prev, effettivi: e }); done('Percorrenza registrata.'); };
  $('#csave').onclick = async () => { await MEM.add({ tipo: 'ritardo', origine: origin(), causa: 'porto', porto: $('#cp').value, minuti: +$('#cm').value || 0 }); done('Congestione registrata.'); };
  $('#xsave').onclick = async () => { const t = S.trips.find(x => x.id === $('#xt').value); if (!t) return; const e = $('#xe').value; if (e === 'ritardo') await MEM.add({ tipo: 'ritardo', origine: origin(), causa: 'altro', tripId: t.id, minuti: +$('#xm').value || 0 }); else await MEM.add({ tipo: 'combinazione', origine: origin(), firma: `${t.tipo}|${t.ritiro}>${t.destinazione}`, esito: e, tripId: t.id }); done('Esito registrato.'); };
  document.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { await MEM.remove(b.dataset.rm); done('Registrazione annullata (storico conservato).'); });
  document.querySelectorAll('[data-cor]').forEach(b => b.onclick = async () => { const a = prompt('Nuovo orario di arrivo (HH:MM), vuoto = invariato'), p = prompt('Nuovo orario di partenza (HH:MM), vuoto = invariato'); try { await MEM.correct(b.dataset.cor, { ...(a ? { arrivo: a } : {}), ...(p ? { partenza: p } : {}) }); done('Correzione registrata.'); } catch (e) { $('#rerr').textContent = e.message; } });
}
function clienti() {
  const names = [...new Set([...S.trips.map(t => t.cliente), ...S.locations.filter(l => l.cliente).map(l => l.cliente)])].sort((a, b) => a.localeCompare(b, 'it'));
  const pro = (S.cfg.clientiProlungati || ['ACTION', 'MONDO CONVENIENZA']);
  return `<section class="card"><h2>Anagrafica clienti e tempi di permanenza</h2>${tbl(['Cliente', 'Op.', 'n', 'Media', 'Min', 'Max', 'Mediana', 'P80', 'P90', '% prolungate', 'Attendibilità'], names.slice(0, 200).flatMap(n => MEM.statsFor(n).filter(s => s.n).map(s => `<tr><td>${esc(n)}</td><td>${s.op}</td><td>${s.n}</td><td>${s.media}</td><td>${s.min}</td><td>${s.max}</td><td>${s.mediana}</td><td>${s.p80}</td><td>${s.p90}</td><td>${(s.freqProlungate * 100).toFixed(0)}%</td><td><span class="tag ${s.attendibilita === 'alta' ? 'ok' : 'warn'}">${s.attendibilita}</span></td></tr>`)), 'Nessuna permanenza registrata (' + (live() ? 'reale' : 'simulata') + ').')}
  <p class="note">Statistiche pesate sulla recenza (emivita 90 giorni). Origine usata: ${live() ? 'solo reale' : 'solo simulazione (DEMO)'}.</p></section>
  <section class="card"><h2>Clienti a permanenza prolungata (validazione progressiva)</h2>${tbl(['Cliente', 'Registrazioni', 'Stato'], pro.map(c => { const s = MEM.statsFor(c), n = s.reduce((a, x) => a + (x.n || 0), 0); return `<tr><td>${esc(c)}</td><td>${n}</td><td>${n >= 15 ? '<span class="tag ok">validato</span>' : n >= 5 ? '<span class="tag warn">in validazione</span>' : '<span class="tag bad">non validato: si usa il valore predefinito</span>'}</td></tr>`; }))}</section>
  <section class="card"><h2>Sedi (da LTS o inserite)</h2>${tbl(['Luogo', 'Tipo', 'Cliente LTS'], S.locations.slice(0, 300).map(l => `<tr><td>${esc(l.nome)}</td><td>${esc(l.tipo)}</td><td>${esc(l.cliente || '')}</td></tr>`))}</section>`;
}
const CI_FIELDS = [['indirizzo', 'Indirizzo'], ['lat', 'Latitudine'], ['lon', 'Longitudine'], ['ingresso', 'Ingresso mezzi pesanti'], ['orari', 'Orari operativi'], ['procedure', 'Procedure carico/scarico'], ['restrizioni', 'Restrizioni di accesso'], ['percorso', 'Percorso compatibile mezzi pesanti'], ['distNA', 'Distanza da Napoli (km)'], ['distSA', 'Distanza da Salerno (km)'], ['criticita', 'Criticità logistiche'], ['fonte', 'Fonte (nome)'], ['url', 'URL fonte']];
function latestCI() { const m = new Map(); for (const o of MEM.obs.filter(x => x.tipo === 'cliente' && !x.annullata)) m.set(o.sito, o); return m; }
function intel() {
  const cur = latestCI(), sel = form.ci || S.locations.find(l => l.tipo === 'cliente')?.id || S.locations[0].id, o = cur.get(sel) || {};
  return `${flashMsg()}<section class="card"><h2>Customer Intelligence</h2><p class="note">Informazioni pubbliche inserite o cercate su richiesta, con fonte, data e attendibilità. I campi vuoti restano “non disponibile”: nulla viene inventato. La ricerca coordinate usa OpenStreetMap Nominatim (ODbL, una richiesta alla volta, solo su tuo comando); percorsi per mezzi pesanti, orari e procedure non hanno una fonte gratuita automatica verificata e vanno inseriti da fonte consultata.</p>
  <div class="grid"><div><label>Sede<select id="ci-sel">${locOpts(sel)}</select></label></div></div>
  <form id="cf" class="grid">${CI_FIELDS.map(([k, l]) => `<div><label>${l}<input name="${k}" value="${esc(o[k] ?? '')}"></label></div>`).join('')}<div><label>Attendibilità<select name="attendibilita">${['bassa', 'media', 'alta'].map(x => `<option${(o.attendibilita || 'bassa') === x ? ' selected' : ''}>${x}</option>`).join('')}</select></label></div><div><label>Tipo di dato<select name="orig">${['pubblica', 'stima', 'reale'].map(x => `<option${(o.origine || 'pubblica') === x ? ' selected' : ''}>${x}</option>`).join('')}</select></label></div></form>
  <p class="note">Ultimo aggiornamento: ${o.aggiornato ? esc(o.aggiornato) + (Date.now() - Date.parse(o.aggiornato) > 180 * 86400000 ? ' — <b>da aggiornare</b> (oltre 180 giorni)' : '') : 'mai'}</p><div id="cerr" class="err"></div>
  <div class="row"><button class="btn alt" id="ci-geo">Cerca coordinate (OpenStreetMap)</button><button class="btn" id="ci-save">Salva scheda</button></div></section>
  <section class="card"><h2>Schede memorizzate (${cur.size})</h2>${tbl(['Sede', 'Fonte', 'Aggiornato', 'Attendibilità', 'Tipo'], [...cur.values()].map(c => `<tr><td>${esc(locName(c.sito))}</td><td>${esc(c.fonte || '—')}</td><td>${esc(c.aggiornato || '')}</td><td>${esc(c.attendibilita)}</td><td>${esc(c.origine)}</td></tr>`))}</section>`;
}
function bindIntel() {
  $('#ci-sel').onchange = e => { form.ci = e.target.value; render(); };
  const rd = () => Object.fromEntries(new FormData($('#cf')));
  $('#ci-geo').onclick = async () => {
    const q = rd().indirizzo; if (!q) return $('#cerr').textContent = 'Inserisci l’indirizzo da cercare.';
    try {
      const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=' + encodeURIComponent(q), { credentials: 'omit', headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error('Servizio non disponibile (' + r.status + ').');
      const j = await r.json(); if (!j.length) throw new Error('Nessun risultato: nessun dato inserito.');
      form.ciData = { ...rd(), lat: j[0].lat, lon: j[0].lon, fonte: 'OpenStreetMap Nominatim (ODbL)', url: 'https://www.openstreetmap.org/', attendibilita: 'media' };
      const c = await saveCI(form.ciData); flash = 'Coordinate trovate e salvate (fonte OpenStreetMap, attendibilità media).'; render();
    } catch (e) { $('#cerr').textContent = e.message || 'Ricerca non riuscita.'; }
  };
  $('#ci-save').onclick = async () => { await saveCI(rd()); flash = 'Scheda salvata.'; render(); };
}
async function saveCI(d) { const sito = form.ci || S.locations.find(l => l.tipo === 'cliente')?.id || S.locations[0].id; const { orig, ...rest } = d; return MEM.add({ tipo: 'cliente', origine: orig || 'pubblica', sito, ...rest, attendibilita: d.attendibilita || 'bassa', aggiornato: today() }); }
function memv() {
  const m = MEM.summary();
  return `<section class="card"><h2>Memoria logistica — ${live() ? 'REALE' : 'DEMO (simulata)'}</h2><div class="kpis">${kpi(m.totale, 'osservazioni attive')}${Object.entries(m.perTipo).map(([t, c]) => kpi(Object.values(c).reduce((a, b) => a + b, 0), t + ' (' + Object.entries(c).map(([o, n]) => o + ' ' + n).join(', ') + ')')).join('')}</div>
  <p class="note">Dati reali, pubblici, stime e simulazioni sono sempre distinti per origine; le stime usate dal motore provengono solo da: ${live() ? 'dati reali' : 'simulazioni (DEMO)'}. La memoria persiste in IndexedDB (database dedicato) anche dopo gli aggiornamenti della PWA${navigator.storage?.persist ? '' : ' — persistenza non garantita su questo browser'}.</p>
  <h2 style="margin-top:12px">Accuratezza delle previsioni</h2>${m.accuratezza ? `<p>Permanenze: n=${m.accuratezza.n}, errore medio assoluto ${m.accuratezza.mae} min, distorsione ${m.accuratezza.bias} min (previsto − reale).</p>` : '<p class="note">Nessuna previsione ancora confrontata con un risultato reale.</p>'}
  <h2>Ricorrenze rilevate</h2>${tbl(['Cliente|giorno(0=dom)|fascia', 'n', '% prolungate'], m.ricorrenze.map(r => `<tr><td>${esc(r.chiave)}</td><td>${r.n}</td><td>${(r.freqProlungate * 100).toFixed(0)}%</td></tr>`), 'Nessuna ricorrenza con dati sufficienti (n≥3).')}</section>`;
}
function stat() {
  const p = S.plan, k = p?.kpi, a = MEM.accuracy();
  return `<section class="card"><h2>Statistiche</h2>${p ? `<div class="kpis">${kpi(k.assigned + '/' + k.trips, 'assegnati')}${kpi(k.pairs, 'abbinamenti')}${kpi((k.emptyMin / 60).toFixed(1) + ' h', 'vuoto')}${kpi((k.waitMin / 60).toFixed(1) + ' h', 'attese')}${kpi('±' + k.stdEarn.toFixed(2) + ' €', 'equità economica (dev. std.)')}${kpi('±' + k.stdHours.toFixed(2) + ' h', 'equità impegno')}${kpi(k.atRisk, 'a rischio ritardo')}${kpi(k.learnedDwell, 'permanenze apprese')}</div>` : '<p class="note">Nessuna programmazione.</p>'}<p>Previsione permanenze: ${a ? a.n + ' confronti, errore medio ' + a.mae + ' min' : 'nessun confronto reale ancora disponibile'}.</p>
  <p class="note">Programmazione prevista vs risultati reali: si alimenta registrando arrivo e partenza dei viaggi pianificati.</p></section>`;
}
let simOut = '';
function sim() {
  return `<section class="card"><h2>Simulazioni nel browser</h2><p class="note">Scenari dimostrativi con verità nascosta (permanenze, traffico, congestione). Confronta la programmazione senza e con apprendimento (10 osservazioni per cliente/sede), valutate su dati di verifica separati. Le 2.000 simulazioni complete si eseguono da riga di comando (<code>npm run simulate</code>) e i risultati sono in <code>docs/</code>. Questi esiti sono <b>simulazioni, non dati reali</b>.</p>
  <div class="row"><label style="max-width:160px">Scenari<input type="number" id="sn" min="1" max="120" value="24"></label><button class="btn" id="sgo">Esegui</button></div><div id="sout">${simOut}</div></section>`;
}
function bindSim() {
  $('#sgo').onclick = async () => {
    const n = Math.min(120, +$('#sn').value || 24), rows = []; $('#sgo').disabled = true;
    for (let s = 1; s <= n; s++) {
      $('#sout').textContent = 'Scenario ' + s + '/' + n + '…'; await new Promise(r => setTimeout(r, 0));
      const sc = scenario(s), mk = mem => { const e = makeEnv(sc.env.locations, sc.env.tt, mem ? { dwell: mem.dwellHook(), adj: mem.adjHook() } : {}); return { e, p: planTrips(sc.trips, sc.drivers, e, mem ? { ...sc.cfg, portCongestion: { NA: mem.portCongestion('NA') ?? 0, SA: mem.portCongestion('SA') ?? 0 } } : sc.cfg) }; };
      const A = mk(null), B = mk(await train(sc.env, sc.truth, 10, s * 17)), ra = replay(A.p, A.e, sc.truth, s * 5), rb = replay(B.p, B.e, sc.truth, s * 5);
      rows.push({ tipo: sc.type, pa: ra.puntuali, pb: rb.puntuali, ma: ra.maeDwell, mb: rb.maeDwell, na: A.p.kpi.unassigned, nb: B.p.kpi.unassigned });
    }
    const m = (f) => (rows.reduce((s, r) => s + f(r), 0) / rows.length);
    simOut = `<p>${n} scenari (SIMULAZIONE). Puntualità: senza apprendimento <b>${(100 * m(r => r.pa)).toFixed(1)}%</b> → con apprendimento <b>${(100 * m(r => r.pb)).toFixed(1)}%</b>. Errore medio permanenza: ${m(r => r.ma ?? 0).toFixed(1)} → ${m(r => r.mb ?? 0).toFixed(1)} min. Non assegnabili: ${m(r => r.na).toFixed(1)} → ${m(r => r.nb).toFixed(1)}.</p>`;
    render();
  };
}
function bk() {
  return `${flashMsg()}<section class="card"><h2>Memoria logistica</h2><div class="row"><button class="btn" id="mx">Esporta memoria (JSON)</button><button class="btn alt" id="ms">Crea versione</button></div>
  <div class="row"><input type="file" id="mi" accept="application/json"><label><input type="radio" name="mm" value="merge" checked> unisci</label><label><input type="radio" name="mm" value="replace"> sostituisci</label><button class="btn alt" id="mgo">Importa</button></div><div id="berr" class="err"></div>
  <h2 style="margin-top:12px">Versioni</h2><div id="vers" class="note">Caricamento…</div></section>
  <section class="card"><h2>Stato applicazione</h2>${live() ? '<p class="note">In modalità LTS lo stato non viene salvato né esportato (dati aziendali).</p>' : '<div class="row"><button class="btn alt" id="sx">Esporta stato DEMO</button><input type="file" id="si" accept="application/json"><button class="btn alt" id="sgo2">Importa stato DEMO</button></div>'}</section>`;
}
function bindBk() {
  const dl = (name, text) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  $('#mx').onclick = () => dl('memoria-logistica-' + (live() ? 'reale' : 'demo') + '.json', MEM.exportJSON());
  $('#ms').onclick = async () => { await MEM.snapshot('manuale ' + new Date().toISOString().slice(0, 16)); flash = 'Versione creata.'; render(); };
  $('#mgo').onclick = async () => { const f = $('#mi').files[0]; if (!f) return; try { const n = await MEM.importJSON(await f.text(), document.querySelector('[name=mm]:checked').value); flash = 'Memoria importata: ' + n + ' osservazioni (versione precedente salvata).'; render(); } catch (e) { $('#berr').textContent = e.message; } };
  MEM.versions().then(v => { const el = $('#vers'); if (!el) return; el.innerHTML = v.length ? tbl(['Versione', 'Etichetta', 'Data', 'Osservazioni', ''], v.reverse().map(x => `<tr><td>${esc(x.id)}</td><td>${esc(x.label)}</td><td>${esc(new Date(x.ts).toLocaleString('it-IT'))}</td><td>${x.n}</td><td><button class="btn alt" data-rv="${esc(x.id)}">Ripristina</button></td></tr>`)) : 'Nessuna versione.'; document.querySelectorAll('[data-rv]').forEach(b => b.onclick = async () => { if (confirm('Ripristinare questa versione? Lo stato attuale viene salvato prima.')) { await MEM.restore(b.dataset.rv); flash = 'Versione ripristinata.'; render(); } }); });
  if (!live()) {
    $('#sx').onclick = () => dl('stato-demo.json', JSON.stringify({ ...S, plan: null }));
    $('#sgo2').onclick = async () => { const f = $('#si').files[0]; if (!f) return; try { const j = JSON.parse(await f.text()); if (!j.locations || !j.drivers || !Array.isArray(j.trips)) throw new Error('File non valido.'); S = { ...fresh(), ...j, cfg: mergeCfg(j.cfg), plan: null, mode: undefined }; DEMO = S; save(); flash = 'Stato DEMO importato.'; render(); } catch (e) { $('#berr').textContent = e.message; } };
  }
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
  <section class="card"><h2>Pesi di bilanciamento</h2><div class="grid">${W('econ', 'Equilibrio economico')}${W('hours', 'Equilibrio ore di impegno')}${W('shortfall', 'Recupero obiettivo')}${W('empty', 'Riduzione guida a vuoto')}${W('wait', 'Riduzione attese')}${W('burden', 'Equità operazioni impegnative')}</div></section>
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
  if ($('#reset')) $('#reset').onclick = () => { if (confirm('Cancellare tutti i dati locali e ripristinare la demo?')) { S = fresh(); DEMO = S; save(); render(); } };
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
  $('#m-demo').onclick = async () => { if (client) client.logout(); client = null; LIVE = S; S = DEMO; await openMem(); render(); };
  $('#m-lts').onclick = async () => { DEMO = S; S = LIVE ?? { locks: {}, learn: true, mode: 'lts', cfg: structuredClone(DEFAULTS), locations: [{ id: 'NA', nome: 'Porto di Napoli', tipo: 'porto', porto: 'NA' }, { id: 'SA', nome: 'Porto di Salerno', tipo: 'porto', porto: 'SA' }], tt: {}, drivers: [], trips: [], plan: null, approval: null, seq: 1, live: null }; await openMem(); render(); };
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
  return { locks: {}, learn: true, mode: 'lts', cfg: structuredClone(DEFAULTS), locations, tt: {}, drivers, trips: [], plan: null, approval: null, seq: 1, live: { idx: tariffIndex(tar), history: rep ? history(rep) : null, ports, importedAt: new Date().toISOString() } };
}

function bindImp() { bindAutisti(); const a = $('#view').onchange; bindConfig(); const c = $('#view').onchange; $('#view').onchange = e => (e.target.dataset.d != null ? a : c)(e); }
const VIEWS = { dash, viaggi, genera, abbin, turni, econ, norm, reg, clienti, intel, memv, stat, sim, imp: () => autisti() + config(), bk, lts };
const BIND = { dash() {}, viaggi: bindViaggi, genera: bindGenera, abbin: bindAbbin, turni: bindTurni, econ: bindEcon, norm: bindNorm, reg: bindReg, clienti() {}, intel: bindIntel, memv() {}, stat() {}, sim: bindSim, imp: bindImp, bk: bindBk, lts: bindLts };
function render() {
  tabs();
  const v = $('#view'); v.onchange = null;
  v.innerHTML = VIEWS[tab]();
  BIND[tab]();
  const m = $('#mode'); if (m) { m.textContent = live() ? 'LTS · sola lettura' : 'DEMO'; m.className = 'pill ' + (live() ? 'liv' : ''); }
  const b = $('#banner'); if (b) b.innerHTML = live() ? 'Modalità <b>LTS reale</b>: dati solo in memoria; la memoria logistica reale è distinta da quella DEMO.' : 'Modalità DEMO: dati, percorrenze e valori <b>dimostrativi e non reali</b>; la memoria DEMO contiene solo simulazioni.';
}
const net = () => { $('#net').textContent = navigator.onLine ? 'online' : 'offline'; };
addEventListener('online', net); addEventListener('offline', net); net();
await openMem();
if (S.assign && S.trips.length) { try { S.plan = planTrips(S.trips, S.drivers, env(), cfgEff(), { locks: S.assign }); } catch { S.plan = null; } }
render();
if ('serviceWorker' in navigator) { const reg = () => navigator.serviceWorker.register('sw.js').catch(() => {}); document.readyState === 'complete' ? reg() : addEventListener('load', reg); }
