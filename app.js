import { initPwa, LABEL as PWA_LABEL } from './pwa.js';
import { facilityGaps, tripGaps, rankCombos } from './v36.js';
import { dirOf, faseOf, roles, phases, KINDS, OPS, DIRL, findCombos, reuseEval } from './flow.js';
import { weekKey, DEFAULTS, FORMATI, TIPI, OPERAZIONI, PRIORITA, planTrips, makeEnv, hm, hashInputs, dayToDate, normalizeTrip, validateTrip, travel, dayIndex, workingDays, needDaily, alternatives } from './engine.js';
import { RULES } from './legal.js';
import { marca as wkMarca, clona as wkClona, tomba as wkTomba, unisci as wkUnisci, revocaApprovazione as wkRevoca, ripulisci as wkRipulisci, snapshot as wkSnap, sanitize as wkSan, ripristina as wkRip, carica as wkCarica, daLegacy, autistiDaProfili, conteggi as wkCount, haContenuto as wkHa } from './lavoro.js';
import { Memory, idbStore, dwellMinutes, ORIGINI } from './memory.js';
import { MemoriaAtomica } from './memoria53.mjs';
import { creaSessione } from './sessione60.mjs';
import { diagnosi, registraAnomalie, leggiRegistro } from './health60.mjs';
import { elencaBackup, rollback } from './recovery60.mjs';
import { dimenticaAtomico, potaOrfane, chiaviViaggio } from './appr53.mjs';
import { createClient, LTS_ENDPOINTS, retryAfterMs } from './lts-client.mjs'; import { creaIntegrazioneD1 } from './d1/integrazione.mjs';
import { readCloud, cloudImport } from './cloud51.mjs';
import { cloudCoverage } from './memory-bridge.mjs';
import { createSync, createPeriodic, stateSig, previewFresh, suspendReason } from './sync49.mjs';
import { tripValue, navettaCandidate, portsInfo } from './lts-adapter.mjs';
import { searchCustomers, siteTariff } from './customer-search.mjs';
import { applyCalibration } from './calibration.js';
import { buildDriver, parts, profilo, ripristina, vincoliSemirimorchio, completaPiano, violazioni, collegaStorico, haSemirimorchio } from './autisti.js';
import { REFERENCE_PORT, seedPorts, portsOf, portPredicate, hoursOf, setHours, sideKinds, portFilterActive, sectionOf, buildStructure, usageOf, purgeDeleted, hoursText, restoreHomonyms } from './ports.js';
import { analizzaPiano, registraEsito as prdRegistra, fattoreAppreso } from './predittivo53.mjs';
import { nuovoAggancio, inAttesa as aggAttesa, statoAgg, segnaArrivo, confermaAggancio, nessunPronto, disponibili as aggDisp, alternative as aggAlt, bilancio as aggBil, vistaMotore, registraAgg, statAgg, dimenticaAgg, chiaveAgg } from './aggancio53.mjs';
import { proposte as proposteMd, abbina, ordinaConApprendimento, registraCombo, statCombo, chiaveCombo, dimenticaCombo, pernottoEuro } from './multiday53.mjs';
import { valida as validaSost, effettivi, parziali, riferimenti, nomeAut, dismessi, compensi } from './sostituzioni53.mjs';
import { RUOLI, RUOLO_LAB, registra, annulla, classifica, suggerimenti, stat as statR } from './apprendimento53.mjs';
import { suggerisci, economia, bloccaConfermati, firmeConfermate, scostamenti, combinazioniEfficienti, targets } from './assign53.mjs';
import { UUID, canApply, scrubForm, collect, plan as impPlan, apply as impApply, wipe as impWipe } from './lts-import.mjs';
import { isOpen, carrierProblems, parseIntervals, fmtIntervals, hhmm, pt, normLoc } from './terminals.js';
import { seedCarriers, search, suggest, carrierMap, norm as nz, sigla } from './carriers.js';
import { evaluate, compat } from './engine.js';
import { runStrategies, strategyList, replan } from './optimizer.js';
import { candidates as vCandidates, departureRisk } from './vessels.js';
import { pendingContainer, containerPhase, numberGate, associateContainer, tripStateP, withoutPendingGaps } from './pending.js';
import { STATES, stateOf, tripState, nextExec, isDhTrip, shiftDate, weekRange, inRange, hints as tHints, filterTrips } from './trips.js';
import { assignTrailers, parseCsv, CSV_HEAD } from './resources.js';
import { cutoffPlan, trafficProfile } from './eta.js';
import { checkRestrictions, routeCost } from './truck.js';
import { validateIso6346, STATI_UI as STATI, inventory, presumed, notYetAvailable, tsOf, STATI as STATI_ALL, STATO_LABEL, canMove, normContainer, addEvent, setStato, risk, recoveries, recoveryTrip, tripFromContainer } from './containers.js';
import { ico } from './icons.js';
import { learn as learn48, compare as compare48, totaleRisparmio, completate as completate48, isLtsDriver } from './learn48.js';
import { registraEsito } from './learn48w.js';
const LABEL48 = { riuso_autorizzato: 'Riutilizzo container', riuso_non_autorizzato: 'Riutilizzo non autorizzato', sgancio_aggancio: 'Sgancio + aggancio', concatenazione: 'Concatenazione' };
import { recoveryRoles, siteMismatch, reconcile, verifiche, isoToIt, itToIso, parseHm, MODES, modeOf, stepsOf, isDirty, check as v47check, newSite, structNames } from './v47.js';
import { dayEarn, planDays, editTrip, atomically, tryMove, shiftTime, snapMin, dayWindow, prefill, urgentAcceptances, driversFree, archiveGroups } from './v40.js';
import { realState, applyMemory, blockers, trattaOf, key as rkey, STRUCT } from './real.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => (v === '' || v == null ? null : +v);
const today = () => new Date().toISOString().slice(0, 10);
const tbl = (heads, rows, empty = 'Nessun dato.') => `<div class="tw"><table><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${heads.length}">${empty}</td></tr>`}</tbody></table></div>`;
const kpi = (b, s) => `<div class="kpi"><b>${b}</b><span>${s}</span></div>`;

let S = realState(); applyCalibration(S.cfg); seedPorts(S.locations);
const autCat = () => MEM.catalog('profilo', 'did').filter(e => e.aut).map(e => ({ ...e, id: e.did }));
const saveAut = e => MEM.setCatalog('profilo', 'did', { ...e, id: 'AUT:' + e.id, k: 'AUT:' + e.id, did: e.id, aut: true }, 'reale');
const sostCat = () => MEM.catalog('profilo', 'did').filter(e => e.sos && !e.eliminato);
const saveSost = e => MEM.setCatalog('profilo', 'did', { ...e, k: 'SOS:' + e.id, did: 'SOS:' + e.id, sos: true }, 'reale');
const refDate = () => S.trips.filter(t => t.esec !== 'completato').map(t => t.data).filter(Boolean).sort()[0] || today();
const SOST = () => ({ lista: sostCat(), anag: S.drivers });
const DR = () => effettivi(S.drivers, sostCat(), refDate());
const cmpCat = () => MEM.catalog('profilo', 'did').filter(e => e.cmp && !e.eliminato);
const saveCmp = e => MEM.setCatalog('profilo', 'did', { ...e, id: e.k, k: e.k, did: e.k, cmp: true }, 'reale');
async function imparaViaggio(t) {
  if (t.esec !== 'completato' || !t.compagnia) return;
  const r = roles(t); for (const lato of ['ritiro', 'riconsegna']) { const op = r[lato]?.op, st = t[lato]; if (!op || !RUOLI.includes(op) || !st) continue; const k = `CMP:${String(t.compagnia).trim().toUpperCase().replace(/\s+/g, ' ')}|${op}|${st}`, n = registra(cmpCat().find(e => e.k === k), { azienda: t.compagnia, ruolo: op, struttura: st, data: t.data || today(), opId: oid(t) + ':' + op }); if (n) await saveCmp(n); }
}
const aggCat = () => MEM.catalog('profilo', 'did').filter(e => e.agg && !e.eliminato);
const saveAgg = e => MEM.setCatalog('profilo', 'did', { ...e, id: e.k, did: e.k, agg: true }, 'reale');
const aggAppreso = t => { const s = statAgg(aggCat().find(e => e.k === chiaveAgg(t.cliente))); return s.n >= 3 ? { riconsegna: s.riconsegna, compagnia: s.compagnia, formato: s.formato } : null; };
const prdCat = () => MEM.catalog('profilo', 'did').filter(e => e.prd && !e.eliminato);
const savePrd = e => MEM.setCatalog('profilo', 'did', { ...e, id: e.k, did: e.k, prd: true }, 'reale');
const fattoreUI = () => (S.learn ? fattoreAppreso(prdCat().find(e => e.k === 'PRD:tempi|*')) : 1);
/** Durata reale confermata (avvio e conclusione registrati dall'utente) contro la durata prevista dal piano per lo stesso viaggio. */
const previstoMin = t => { const b = S.plan?.byDriver.find(x => x.trips.some(y => y.id === t.id)); return b ? b.ev.seg.filter(g => g.trip === t.id && ['guida', 'guida-vuoto', 'servizio'].includes(g.k)).reduce((a, g) => a + g.to - g.from, 0) : 0; };
const scriviDurata = async t => { if (!t.dur53) return; const n = prdRegistra(prdCat().find(e => e.k === 'PRD:tempi|*'), { id: oid(t), previsto: t.dur53.prev, reale: t.dur53.reale }); if (n) await savePrd(n); };
/** Durata prevista e reale acquisite in modo SINCRONO (prima che il piano venga invalidato) e fissate sul viaggio; la scrittura in memoria è in coda (atomica, idempotente per id). */
const fissaDurata = t => { const reale = t.tsIn && t.tsFine ? (t.tsFine - t.tsIn) / 60000 : 0, prev = previstoMin(t) || t.prv53 || 0; if (reale >= 10 && reale <= 1440 && prev > 0) t.dur53 = { prev: Math.round(prev), reale: +reale.toFixed(1) }; else delete t.dur53; };
const cmbCat = () => MEM.catalog('profilo', 'did').filter(e => e.cmb && !e.eliminato);
const saveCmb = e => MEM.setCatalog('profilo', 'did', { ...e, id: e.k, did: e.k, cmb: true }, 'reale');
async function imparaCombo(t) {
  const m = t.md53; if (!m || t.esec !== 'completato') return; const a = S.trips.find(x => x.id === m.a); if (!a || a.esec !== 'completato') return;
  const k = chiaveCombo(t.compagnia, m.tipo), n = registraCombo(cmbCat().find(e => e.k === k), { azienda: t.compagnia, tipo: m.tipo, id: oid(a) + '>' + oid(t), risparmio: m.risparmio, data: t.data || today() }); if (n) await saveCmb(n);
}
/** Completamento TRANSAZIONALE: viaggio, durata, apprendimento e stato del container sono un'unica unità; se la scrittura della memoria fallisce il completamento è annullato (stato e memoria tornano come prima). */
async function completa(t) { const prima = structuredClone(t), obs0 = new Set(MEM.obs.map(o => o.id)); t.esec = 'completato'; t.tsFine = Date.now(); delete t.undone53; fissaDurata(t); if (S.assign?.[t.id]) t.autista = S.assign[t.id]; try { await SES.transazione(() => inCodaT(async () => { await scriviDurata(t); await imparaViaggio(t); await imparaCombo(t); for (const dep of S.trips.filter(x => x.md53?.a === t.id && x.esec === 'completato')) await imparaCombo(dep); if (t.container && (t.recupero || t.agg53)) { const c = byNum()[t.container]; if (c) await saveCont({ ...c, stato: 'riconsegnato', posizione: t.riconsegna || c.posizione }); } })); } catch (e) { for (const k of Object.keys(t)) delete t[k]; Object.assign(t, prima); const tenere = MEM.obs.filter(o => obs0.has(o.id)); MEM.obs.splice(0, MEM.obs.length, ...tenere); MEM.inval?.(); flash = 'Completamento annullato: salvataggio non riuscito (' + e.message + '). Riprova.'; return render(); } flash = t.id + ': ' + stateOf(t.esec).t + '.'; invalidatePlan(); render();
}
const STATO_AGG_LAB = 'AGGANCIO DA CONFERMARE';
let coda = Promise.resolve(); const inCoda = f => (coda = coda.then(f).catch(() => {})), inCodaT = f => { const p = coda.then(f); coda = p.catch(() => {}); return p; };
const dimenticaRaw = async ids => { if (!ids.length) return; if (memSalvata && SES.archivio) { await SES.oblio(ids); await MEM.sync?.(); } else await dimenticaAtomico(MEM, ids); };
const pota = () => inCoda(() => potaOrfane(MEM, S));
const oid = t => (wkMarca(S), t.uid ?? t.id);
const chiaviDi = ids => [...new Set(ids.flatMap(i => { const t = S.trips.find(x => x.id === i); return t ? chiaviViaggio(t) : [i]; }))];
const dimenticaViaggio = ids => { const k = chiaviDi(ids); return inCoda(() => dimenticaRaw(k)); };
const impara = t => inCoda(async () => { await imparaViaggio(t); await imparaCombo(t); for (const dep of S.trips.filter(x => x.md53?.a === t.id && x.esec === 'completato')) await imparaCombo(dep); });
const riapprendi = t => inCoda(async () => { await dimenticaRaw(chiaviViaggio(t)); if (t.esec === 'completato') { await scriviDurata(t); await imparaViaggio(t); await imparaCombo(t); for (const dep of S.trips.filter(x => x.md53?.a === t.id && x.esec === 'completato')) await imparaCombo(dep); } });
const cmpHint = (comp, ex) => {
  if (!comp) return '';
  const sg = suggerimenti(cmpCat(), comp, Date.now()), ruoli = ex ? ['ritiro_vuoto', 'consegna_pieno'] : ['ritiro_pieno', 'riconsegna_vuoto'], campo = { ritiro_vuoto: 'ritiro', consegna_pieno: 'riconsegna', ritiro_pieno: 'ritiro', riconsegna_vuoto: 'riconsegna' };
  const rows = ruoli.flatMap(r => sg[r].filter(x => S.locations.some(l => l.id === x.struttura)).map(x => `<button type="button" class="chip" data-hint="${campo[r]}" data-v="${esc(x.struttura)}">${esc(RUOLO_LAB[r])}: ${esc(locName(x.struttura))} · ${Math.round(x.quota * 100)}% · ${x.affidabilita}</button>`));
  return rows.length ? `<p class="note">Strutture più probabili per ${esc(comp)} (statistica sulle operazioni confermate, non disponibilità reale del container). Scelta manuale sempre possibile.</p><div class="chips">${rows.join('')}</div>` : '';
};
function applyMem() { const before = structuredClone(S.locations); applyMemory(S, MEM); restoreHomonyms(S.locations, MEM.catalog('anagrafica', 'lid'), before); S.gone = purgeDeleted(S.locations); seedPorts(S.locations, S.gone); S.drivers = ripristina(S.drivers, autCat()); collegaStorico(S, today()); }
let legacy = 0, client = null, MEM = null, ltsState = 'non connesso';
const SES = creaSessione({ S, dopoCommit: () => D1.dopoCommit(), dopoUnione: () => pota(), suAggiornato: m => { if (m) flash = m; invalidatePlan(); ripristinaPiano(); render(); }, suAmbito: () => location.reload(), suBlocco: () => fermoUI() });
addEventListener('pagehide', () => { SES.flush(); }); const D1 = creaIntegrazioneD1({ S, ses: SES, mem: () => MEM, cliente: () => client, unisci: wkUnisci, dopo: () => { invalidatePlan(); ripristinaPiano(); render(); } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') SES.flush(); else { SES.aggiorna(); MEM?.sync?.().then(pota).catch(() => {}); } });
const live = () => true;
const save = () => {};
let PROFILE = '', memSalvata = true;
async function openMem() {
  PROFILE = SES.st.profilo;
  const store = SES.memStore(); memSalvata = true; await store.get('obs'); // V6.1.5: nessuna memoria di ripiego; un guasto blocca l'app
  MEM = await new MemoriaAtomica(store, { origini: ['reale'], vieta: ['simulazione'], prolungata: S.cfg.prolungata }).load();
  try { if ((await indexedDB.databases?.())?.some(d => d.name === 'lts-sp-memory-demo')) legacy = (await idbStore('lts-sp-memory-demo').get('obs'))?.length || 0; } catch {}
  try { await navigator.storage?.persist?.(); } catch {}
}
const origin = () => 'reale';
const env = () => makeEnv(S.locations, S.tt, { ...(S.learn ? { dwell: MEM.dwellHook(), adj: S.etaQ === 0 ? MEM.adjHook() : MEM.etaHook(S.etaQ ?? 0.8), term: MEM.termHook() } : {}), carr: carrierMap(CARR()) });
const cfgEff = () => ({ ...S.cfg, portCongestion: S.learn ? { NA: S.cfg.portCongestion.NA || MEM.portCongestion('NA') || 0, SA: S.cfg.portCongestion.SA || MEM.portCongestion('SA') || 0 } : S.cfg.portCongestion });
const inHash = () => hashInputs({ t: S.trips, d: S.drivers, c: S.cfg, l: S.locations, m: S.tt, k: S.locks, a: S.assign });
const status = () => !S.plan ? 'nessuna' : S.approval && S.approval.hash === inHash() ? 'approvata' : S.approval ? 'da rivedere' : 'bozza';
const generate = (locks = S.locks) => runGen(locks);

let advOpen = false, tab = 'dash', selDay = null, form = {}, flash = '';
const PRIM = ['Home', 'Viaggi', 'Programmazione', 'Archivio'];
const TABS = [['porti', 'Porti'], ['terminal', 'Terminal'], ['truck', 'Truck Intelligence'], ['torre', 'Torre di controllo'], ['inv', 'Inventario container'], ['risorse', 'Semirimorchi e Drop & Hook'], ['cont', 'Container'], ['recup', 'Recupero e scadenze'], ['cal', 'Calendario'], ['mappa', 'Mappa operativa'], ['opt', 'Ottimizzatore'], ['dash', 'Home'], ['viaggi', 'Viaggi'], ['nuovo', 'Nuovo viaggio'], ['comp', 'Compagnie'], ['term', 'Terminal e porti'], ['genera', 'Genera e imprevisti'], ['abbin', 'Abbinamenti'], ['turni', 'Programmazione autisti'], ['econ', 'Monitoraggio economico'], ['norm', 'Monitoraggio normativo'], ['reg', 'Arrivo e partenza'], ['arch', 'Archivio viaggi'], ['clienti', 'Anagrafica clienti'], ['intel', 'Customer Intelligence'], ['memv', 'Memoria logistica'], ['appr', 'Apprendimento e strategie'], ['stat', 'Statistiche'], ['ind', 'Indicatori avanzati'], ['imp', 'Autisti e impostazioni'], ['bk', 'Backup e ripristino'], ['d1', 'Archivio D1'], ['lts', 'Collegamento LTS']];
const GROUPS = [['dots', 'Home', ['dash', 'torre']], ['list', 'Viaggi', ['viaggi', 'nuovo']], ['cal', 'Programmazione', ['turni', 'cal', 'mappa', 'opt', 'abbin', 'genera'], 'Piano'], ['user', 'Clienti', ['clitar', 'clienti', 'intel', 'comp']], ['user', 'Autisti', ['aut']], ['ring', 'Porti', ['porti']], ['list', 'Terminal', ['terminal', 'term']]];
const ALTRO = [['dots', 'Compensi autisti', ['compensi', 'econ']], ['ring', 'Apprendimento', ['appren', 'appr', 'memv', 'stat', 'ind']], ['list', 'Archivio', ['arch', 'reg']], ['ring', 'Impostazioni', ['sett', 'imp', 'bk', 'd1', 'lts', 'norm', 'cont', 'inv', 'recup', 'risorse', 'truck']]];
const companies = () => { const u = carrierUse(), n = [...new Set([...(S.live?.ports?.compagnie ?? []), ...CARR().map(c => c.nome)])]; return n.sort((a, b) => (u[nz(b)] || 0) - (u[nz(a)] || 0) || a.localeCompare(b, 'it')); };
const riconosciCompagnia = txt => {
  const q = nz(txt); if (!q) return null; const u = carrierUse(); if (u[q]) return null;
  const all = CARR(), ex = all.filter(c => nz(c.nome) === q || nz(c.id) === q || nz(c.codice) === q); if (ex.length === 1) return ex[0];
  if (q.length < 2) return null; const m = search(all, q, u).filter(c => nz(c.nome).startsWith(q) || nz(c.id).startsWith(q) || nz(c.nome).split(' ').some(w => w === q));
  return m.length === 1 ? m[0] : m.length > 1 && (u[nz(m[0].nome)] || 0) > (u[nz(m[1].nome)] || 0) ? m[0] : null;
};
const locOpts = (sel, blank, pred = () => true) => (blank ? '<option value="">—</option>' : '') + S.locations.filter(pred).map(l => `<option value="${esc(l.id)}"${l.id === sel ? ' selected' : ''}>${esc(l.nome)}</option>`).join('');
/** Piano approvato dopo riapertura/integrazione: ripristinato solo se l'approvazione non è revocata, gli ingressi sono invariati (impronta nella forma persistita) e viaggi/autisti referenziati esistono ancora. */
function ripristinaPiano() { const P = S.pianoApprovato, a = S.approval, ids = new Set([...S.trips.map(t => t.id), ...Object.keys(P?.derived ?? {})]), dr = new Set(S.drivers.map(d => d.id)); if (S.plan || !P || !a || P.hash !== a.hash || (a.hash !== inHash() && P.hs !== inHashSalvato())) return false; if (!(P.plan?.byDriver ?? []).every(b => dr.has(b.driver?.id) && b.trips.every(t => ids.has(t.id)))) { S.pianoApprovato = null; return false; } S.plan = structuredClone(P.plan); S.derived = structuredClone(P.derived ?? {}); if (a.hash !== inHash()) { a.hash = P.hash = inHash(); P.hs = inHashSalvato(); } return true;
}
const locName = id => S.locations.find(l => l.id === id)?.nome || id || '—';
let inAssist = false;
const invalidatePlan = () => {
  const prev = S.assign; S.plan = null; S.assign = undefined; S.derived = {}; S.opt = null; S.pdProp = null;
  if (S.assist53 && !inAssist && S.trips.some(t => t.esec !== 'completato')) { inAssist = true; try { runAssist(prev); } catch (e) { S.assist53 = false; flash = 'Ricalcolo automatico sospeso: ' + e.message; } finally { inAssist = false; } }
};
const doneTrips = () => S.trips.filter(t => t.esec === 'completato');
function runAssist(prev = S.assign) {
  const DRV = DR(), lk = { ...S.locks, ...bloccaConfermati(PT(), prev ?? {}, S.conf53 ?? {}) }, vin = vincoliSemirimorchio(PT(), DRV, env(), cfgEff(), lk, SOST()), P = vin.trips, locks = vin.locks;
  const r = suggerisci({ trips: P, drivers: DRV, env: env(), cfg: cfgEff(), assign: {}, locks, oggi: today(), tuttiViaggi: doneTrips() }); completaPiano(r.plan, vin);
  S.opt = null; S.derived = Object.fromEntries(P.filter(t => t.accettazione).map(t => [t.id, t])); S.plan = r.plan; S.assign = Object.fromEntries(r.plan.byDriver.flatMap(b => b.trips.map(t => [t.id, b.driver.id]))); wkRevoca(S); S.a53 = r; S.assist53 = true; extraBlock();
}
function assist53() {
  const p = S.plan, c = cfgEff(), eco = economia({ drivers: S.drivers, trips: doneTrips(), cfg: c, oggi: today() }), T = targets(c), a = S.a53;
  const rows = eco.map(e => { const pe = p?.byDriver.find(b => b.driver.id === e.id)?.ev.earn ?? 0, pr = e.maturato + pe; return [esc(e.nome), e.maturato.toFixed(2), pe.toFixed(2), pr.toFixed(2), `<span class="tag ${pr >= T.mensile ? 'ok' : 'warn'}">${(pr - T.mensile).toFixed(2)}</span>`, e.giornateDisponibili, e.mediaGiornaliera ?? 'n.d.', e.mediaSettimanale ?? 'n.d.']; });
  const eq = a?.equita, sc = scostamenti(MEM);
  return `<section class="card" id="as53"><h2>${ico('zap', 18)} Assegnazione intelligente</h2><p class="note">Suggerisce autisti e combinazioni partendo da chi è più distante dall’obiettivo, tenendo conto di maturato, viaggi programmati e giornate disponibili. È una bozza: la conferma finale resta all’amministratore (Approva).</p>
  <div class="row"><button class="btn" id="as-run"${S.trips.some(t => t.esec !== 'completato') ? '' : ' disabled'}>Suggerisci autisti</button><label class="ck"><input type="checkbox" id="as-auto"${S.assist53 ? ' checked' : ''}> Ricalcola a ogni viaggio aggiunto, modificato o annullato</label></div>
  ${(a?.avvisi ?? []).map(v => `<p class="err" role="status">⚠ ${esc(v.msg)}</p>`).join('')}
  ${eq ? `<p class="note">Proiezione mensile: dispersione ${eq.dev.toFixed(2)} € · Gini ${eq.gini} · minimo ${eq.min.toFixed(2)} € · massimo ${eq.max.toFixed(2)} € · ${eq.sottoObiettivo} autisti sotto obiettivo.</p>` : ''}
  ${tbl(['Autista', 'Maturato €', 'Previsto (programmato) €', 'Proiezione €', 'Scostamento da ' + T.mensile + ' €', 'Giornate disponibili', 'Media giornaliera €', 'Media settimanale €'], rows.map(r => '<tr>' + r.map(x => `<td>${x}</td>`).join('') + '</tr>'))}
  <p class="note">Maturato = compensi dei viaggi completati; previsto = compensi dei viaggi programmati non ancora completati. Tariffe dall’anagrafica LTS: se mancano il compenso resta non stimato.</p>
  ${sc.length ? tbl(['Apprendimento (reale)', 'Misure', 'Scostamento medio min', 'Errore medio %', 'Affidabilità'], sc.map(x => `<tr><td>${esc(x.grandezza)}</td><td>${x.n}</td><td>${x.bias}</td><td>${x.mape}</td><td>${esc(x.affidabilita)}${x.stimaAggiornabile ? '' : ' · stima non ancora aggiornata'}</td></tr>`)) : '<p class="note">Nessun risultato effettivo registrato: le stime non vengono modificate.</p>'}</section>`;
}

const NI = { dots: '<g fill="currentColor" stroke="none"><circle cx="6.5" cy="6.5" r="4.5"/><circle cx="17.5" cy="6.5" r="4.5"/><circle cx="6.5" cy="17.5" r="4.5"/><circle cx="17.5" cy="17.5" r="4.5"/></g>', list: '<rect x="2.5" y="3" width="19" height="18" rx="2"/><path d="M7 9.5h10M7 14.5h10"/>', cal: '<rect x="2.5" y="4.5" width="19" height="17" rx="2"/><path d="M2.5 11h19M7.5 1.5v6M16.5 1.5v6"/>', user: '<circle cx="12" cy="7.5" r="4.5" fill="currentColor" stroke="none"/><path d="M2.5 20c3-7 16-7 19 0"/>', ring: '<circle cx="12" cy="12" r="7"/>' };
const nico = k => `<svg class="ni" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true">${NI[k]}</svg>`;
/** Testo diverso su PC e telefono, secondo le tavole approvate. */
const dm = (d, m) => (m == null || m === d ? d : `<span class="d6">${d}</span><span class="m6">${m}</span>`);
/** Schede di sezione: [vista[#ancora], etichetta, etichetta telefono]. */
const PILLS = {
  turni: [['turni', 'Timeline', 'Piano'], ['cal', 'Calendario'], ['mappa', 'Mappa'], ['opt', 'Ottimizzatore'], ['abbin', 'Abbinamenti'], ['genera', 'Imprevisti']],
  abbin: [['abbin', 'Suggerimenti'], ['opt', 'Ottimizzatore'], ['cal', 'Calendario'], ['mappa', 'Mappa'], ['genera', 'Imprevisti']],
  clitar: [['clitar', 'Clienti'], ['clienti', 'Stabilimenti'], ['clitar#adv-cli', 'Tariffe'], ['comp', 'Compagnie'], ['intel', 'Customer Intelligence']],
  terminal: [['terminal', 'Terminal'], ['porti', 'Porti'], ['terminal#fin6', 'Accettazione nave'], ['terminal#adv-term', 'Orari e chiusure', 'Orari']],
  risorse: [['risorse', 'Semirimorchi'], ['risorse#dh6', 'Drop &amp; Hook'], ['cont', 'Container'], ['inv', 'Inventario'], ['recup', 'Recuperi']],
  sett: [['sett', 'Collegamento LTS'], ['d1', 'Archivio D1'], ['bk', 'Backup'], ['imp', 'Impostazioni'], ['norm', 'Normativa']]
};
const pills = (L, on = tab) => `<nav class="pl6" aria-label="Viste della sezione">${L.map(([k, n, m]) => { const [v, j] = k.split('#'), o = k === on; return `<button type="button" data-nav="${v}"${j ? ` data-jump="${j}"` : ''}${o ? ' class="on" aria-current="page"' : ''}>${dm(n, m)}</button>`; }).join('')}</nav>`;
const pri = (attr, n, c = 'pri') => `<button type="button" class="btn ${c}" ${attr}>${n}</button>`;
const giorno6 = () => (dashDay() === today() ? 'di oggi' : esc(fdate(dashDay())));
const VIAGGI_T = () => 'Viaggi' + (vw.mode === 'giorno' && vw.date === today() ? ' di oggi' : '');
/** Intestazione di pagina: [titolo, sottotitolo, azioni, schede, titolo telefono, sottotitolo telefono]. */
const HEAD = {
  dash: () => ['Pianificazione ' + giorno6(), 'Riepilogo operativo e assegnazioni della flotta', pri('data-nav="nuovo"', '+ Nuovo viaggio', 'pri nomob'), '', 'Home', 'Pianificazione ' + giorno6()],
  torre: () => ['Torre di controllo', 'Priorità, ritardi e situazioni da verificare', pri('data-nav="turni"', 'Apri piano')],
  viaggi: () => [VIAGGI_T(), 'Cerca, filtra e gestisci gli ordini di lavoro', pri('id="vnew"', '+ Nuovo viaggio'), '', null, 'Filtra e gestisci gli ordini'],
  nuovo: () => ['Nuovo viaggio', 'Inserimento guidato · niente campi inutili', pri('id="vcancel"', 'Annulla', 'alt') + pri('id="vback" title="Conserva la bozza e torna ai viaggi"', 'Salva bozza'), '', null, 'Passaggi guidati<span id="st6n"></span>'],
  turni: () => ['Programmazione autisti', 'Piano di lavoro · ' + driversFree(S.drivers, dashDay()).length + ' autisti disponibili', pri('id="as-ric" title="Ricalcola mantenendo le assegnazioni bloccate"' + (S.plan ? '' : ' disabled'), 'Ricalcola', 'alt nomob') + pri('id="genT"' + (S.trips.length ? '' : ' disabled'), 'Genera piano'), PILLS.turni, 'Programmazione', 'Piano di lavoro · ' + (dashDay() === today() ? 'oggi' : esc(fdate(dashDay())))],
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
const head6 = () => { if (!HEAD[tab] || (tab === 'lts' && !client?.authenticated)) return ''; const [t, s, a = '', p, mt, ms] = HEAD[tab](); return `<header class="hd6"><div><h1>${dm(t, mt)}</h1><p>${dm(s, ms)}</p></div><img src="icons/lts-logo.png" alt="" width="1000" height="394"></header>${a ? `<div class="ha6">${a}</div>` : ''}${p ? pills(p) : ''}`; };
const k46 = L => `<dl class="kpi4">${L.map(([l, v, sub, ml]) => `<div><dt>${dm(l, ml)}</dt><dd>${v}<small>${sub}</small></dd></div>`).join('')}</dl>`;
const chip6 = (c, t) => `<span class="stb ${c}">${t}</span>`;
/** Tabella delle tavole: ultima colonna = stato. */
const tb6 = (heads, rows, vuoto) => (rows.length ? `<table class="t6"><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>` : `<p class="note">${vuoto}</p>`);
const bar6 = (v, max, c = '', l = '') => `<progress class="${c}" max="${max || 1}" value="${v ?? 0}" aria-label="${l}"></progress>`;
/** Compenso per autista: g = giorno mostrato, s = media per giornata della settimana, m = maturato + programmato del mese. */
const PER6 = { g: ['Oggi', 'Obiettivo giornaliero'], s: ['Settimana', 'Media per giornata nella settimana'], m: ['Mese', 'Maturato e programmato'] };
function comp6(per = 'g') {
  const p = S.plan, c = cfgEff(), T = targets(c), t = per === 'm' ? T.mensile : T.feriale, d = dayIndex(dashDay()), wk = weekKey(d), eco = per === 'm' ? economia({ drivers: S.drivers, trips: doneTrips(), cfg: c, oggi: today() }) : [];
  const L = S.drivers.map(a => {
    const b = p?.byDriver.find(x => x.driver.id === a.id), g = x => (b ? dayEarn(b.ev.per, id => tripOf(id)?.valore, b.ev.navs, x, p.cfg.navettaValue) : 0), w = per === 's' ? Array.from({ length: 7 }, (_, i) => g(wk + i)).filter(Boolean) : [];
    return { a, v: per === 'm' ? (eco.find(e => e.id === a.id)?.maturato ?? 0) + (b?.ev.earn ?? 0) : !p ? null : per === 's' ? (w.length ? w.reduce((x, y) => x + y, 0) / w.length : 0) : g(d) };
  });
  const has = L.some(x => x.v != null), ok = has ? L.filter(x => x.v >= t).length : null;
  return { L, t, T, n: L.length, ok, no: has ? L.length - ok : null, media: has ? L.reduce((x, y) => x + y.v, 0) / L.length : null };
}
const eur0 = v => (v == null ? '—' : '€ ' + Math.round(v).toLocaleString('it-IT'));

function tabs() {
  const name = k => TABS.find(t => t[0] === k)?.[1] ?? k, G = [...GROUPS, ...ALTRO], par = G.find(g => g[2].includes(tab) && g[2][0] !== tab), cur = g => (g[2].includes(tab) ? ' aria-current="page"' : '');
  const pb = (g, x) => `<button${x > 4 ? ' class="dsk"' : ''} data-t="${g[2][0]}"${g[3] ? ' data-l' : ''}${cur(g)}>${nico(g[0])}<span>${g[1]}</span></button>`, nb = g => `<button class="sec" data-t="${g[2][0]}"${cur(g)}>${nico(g[0])}<span>${g[1]}</span></button>`;
  $('#tabs').innerHTML = GROUPS.map(pb).join('') + `<details class="alt" open><summary>Altro</summary>${ALTRO.map(nb).join('')}</details><div class="mn6"><button data-t="menu"${tab === 'menu' || G.findIndex(g => g[2].includes(tab)) > 2 ? ' aria-current="page"' : ''}>${nico('list')}<span>Menu</span></button></div>`;
  $('#more').innerHTML = GROUPS.slice(5).map(g => nb(g).replace('class="sec"', 'class="sec dsk"')).join('') + ALTRO.map(nb).join('');
  $('#more').hidden = true; $('#morebtn').setAttribute('aria-expanded', 'false');
  $('#subtabs')?.remove();
  if (par && !['torre', 'nuovo', 'abbin', 'econ', 'risorse', 'term', 'clienti'].includes(tab)) $('#view').insertAdjacentHTML('beforebegin', `<nav id="subtabs" class="subt" aria-label="Indietro"><button data-t="${par[2][0]}">← ${esc(par[1])}</button><span class="note">${esc(name(tab))}</span></nav>`);
  const go = e => { const b = e.target.closest('button[data-t]'); if (b) { tab = b.dataset.t; flash = ''; scrollTo(0, 0); render(); } };
  $('#tabs').onclick = go; $('#more').onclick = go; const st = $('#subtabs'); if (st) st.onclick = go;
}
const inHashSalvato = () => { const s = wkSnap(S); return hashInputs({ t: s.trips, d: s.drivers, c: s.cfg, l: s.locations, m: s.tt, k: s.locks, a: S.assign }); };
const approvaOra = () => { S.approval = { hash: inHash(), at: new Date().toISOString() }; S.conf53 = firmeConfermate(PT(), S.assign ?? {}); S.pianoApprovato = { hash: S.approval.hash, hs: inHashSalvato(), plan: structuredClone(S.plan), derived: structuredClone(S.derived ?? {}) }; save(); };
const approva = () => { if (blockers(S).length) { flash = 'Conferma bloccata: ' + blockers(S)[0]; return render(); } if (confirm('Approvare la programmazione? Resta una proposta di lavoro: nessun dato viene inviato ad altri sistemi.')) { approvaOra(); render(); } };
const flashMsg = () => (flash ? `<div class="flash" role="status">${ico('info', 16)}<span>${esc(flash)}</span></div>` : '');

function autoValue(t) {
  const L = id => S.locations.find(l => l.id === id), site = [L(t.ritiro), L(t.destinazione)].find(l => l?.cliente);
  return site && S.live?.idx ? tripValue(S.live.idx, { client: site.cliente, city: site.citta }) : null;
}
function miniTl(p) {
  const st = p.byDriver.flatMap(b => b.ev.per.map(x => x.start)); if (!st.length) return '';
  const d = Math.floor(Math.min(...st) / 1440), a = d * 1440, z = a + 1440, pos = v => ((v - a) / 14.4).toFixed(2), rows = p.byDriver.filter(b => b.ev.seg.some(s => s.to > a && s.from < z));
  return `<section class="card"><h2>Timeline autisti · ${dayToDate(d)}</h2><div class="mtl">${rows.slice(0, 12).map(b => `<div class="r"><b>${esc(b.driver.nome)}</b><div class="b">${b.ev.seg.filter(s => s.to > a && s.from < z && s.k !== 'servizio').map(s => `<i class="g-${s.k.replace('guida-', '')}" style="left:${pos(Math.max(s.from, a))}%;width:${Math.max(.3, (Math.min(s.to, z) - Math.max(s.from, a)) / 14.4).toFixed(2)}%"></i>`).join('')}</div></div>`).join('')}</div><div class="row"><button class="btn alt" data-t2="turni">Apri timeline interattiva</button></div></section>`;
}
const eur = v => '€ ' + (+v).toLocaleString('it-IT', { maximumFractionDigits: 2 });
const dcls = t => (dirOf(t) === 'export' ? 'ex' : 'im');
const luogo = id => { const l = S.locations.find(x => x.id === id); return String((l?.cliente && l.citta) || l?.nome || id || '—').replace(/^Porto di /, ''); };
const itin = t => [t.ritiro, t.destinazione, t.riconsegna !== t.ritiro ? t.riconsegna : ''].filter(Boolean).map(luogo).join(' → ');
const statoB = k => { const s = stateOf(k); return `<span class="stb ${{ ok: 'ok', prog: 'ok', run: 'te', done: 'gy', info: 'inf' }[s.c] || 'wa'}" title="${esc(s.d)}">${k === 'programmato' ? 'Assegnato' : esc(s.t)}</span>`; };
/** Giorno mostrato in dashboard: oggi se ha viaggi, altrimenti il primo giorno successivo con viaggi aperti. */
const dashDay = () => { const o = today(), g = S.trips.map(t => t.data).filter(d => d >= o).sort(); return g[0] ?? o; };
const dashLab = d => (d === today() ? 'Oggi' : fdate(d));
function dashTl(p, giorno) {
  const d = dayIndex(giorno), d0 = d * 1440, on = x => x.end > d0 && x.begin < d0 + 1440, rows = (p?.byDriver ?? []).map(b => ({ b, per: b.ev.per.filter(on) })).filter(r => r.per.length);
  const W = dayWindow(rows.flatMap(r => r.per.map(x => ({ from: x.begin, to: x.end }))), d0); W.a = Math.min(W.a, d0 + 360); W.z = Math.max(W.z, d0 + 1080); const w = W.z - W.a, step = 240, ticks = Array.from({ length: Math.floor(w / step) + 1 }, (_, i) => i * step);
  const pos = (v, z) => `left:${((Math.max(v, W.a) - W.a) / w * 100).toFixed(2)}%;width:${((Math.min(z, W.z) - Math.max(v, W.a)) / w * 100).toFixed(2)}%`, ora = (a, z) => hd(a) + '–' + hd(z);
  return `<section class="card dtl"><h2>Timeline operativa</h2><p class="s6">Viaggi, attese e margini del piano proposto</p>${rows.length ? `<div class="dscr"><div class="dtr dax" aria-hidden="true"><span></span><div>${ticks.map(k => `<i style="left:${(k / w * 100).toFixed(2)}%">${hd(W.a + k)}</i>`).join('')}</div></div>${rows.map(({ b, per }) => `<div class="dtr"><span>${esc(b.driver.nome)}</span><div class="dbar" style="--st:${(step / w * 100).toFixed(3)}%">${b.ev.seg.filter(g => (g.k === 'attesa' || g.k === 'pausa') && g.to > W.a && g.from < W.z).map(g => { const l = g.k === 'attesa' ? 'ATTESA' : 'PAUSA'; return `<i class="wt" role="img" aria-label="${l} ${ora(g.from, g.to)}" title="${l} ${ora(g.from, g.to)}" style="${pos(g.from, g.to)}">${l}</i>`; }).join('')}${per.map(x => { const t = tripOf(x.id), l = `${DIRL[dirOf(t)]} ${ora(x.begin, x.end)} ${t.cliente}`; return `<i class="${dcls(t)}" role="img" aria-label="${esc(l)}" title="${esc(l)}" style="${pos(x.begin, x.end)}">${DIRL[dirOf(t)]}</i>`; }).join('')}</div></div>`).join('')}</div>` : '<p class="note">Genera la programmazione per vedere viaggi, attese e assegnazioni.</p>'}</section>`;
}
function dashEco() {
  const E = comp6();
  return `<section class="card deco"><h2>Equità economica</h2><p class="s6 d6">Obiettivo per autista</p><p class="dob d6">${eur0(E.t).replace(' ', '')}</p>${bar6(E.ok, E.n, '', 'Autisti in obiettivo')}<p class="g d6">${E.ok == null ? '—' : E.ok + ' / ' + E.n} in obiettivo</p><p class="d6">${E.no ?? '—'} da riequilibrare</p><p class="m6">${E.ok == null ? '—' : E.ok + ' / ' + E.n} autisti in obiettivo</p></section>`;
}
function dashTrips(L) {
  return `<section class="card dtb"><h2>Viaggi da seguire</h2>${tb6(['Tipo', 'Cliente', 'Itinerario', 'Ora', 'Stato'], L.slice(0, 8).map(t => `<tr><td><span class="dtag ${dcls(t)}">${DIRL[dirOf(t)]}</span></td><td><button class="dop" data-open="${esc(t.id)}">${esc(t.cliente)}</button></td><td>${esc(itin(t))}</td><td>${esc(t.ora || '—')}</td><td>${statoB(tripStateP(t, trCtx(t)))}</td></tr>`), 'Nessun viaggio inserito. Premi <b>Nuovo viaggio</b> per iniziare.')}${L.length > 8 ? `<p><button class="lnk" data-t2="viaggi">Vedi tutti (${L.length}) →</button></p>` : ''}</section>`;
}
function home3() {
  const p = S.plan, st = status(), bl = p ? blockers(S) : [], A = alerts().filter(a => a.lv !== 'ok'), open = S.trips.filter(t => t.esec !== 'completato');
  const toPlan = open.filter(t => !S.assign?.[t.id]).length, free = driversFree(S.drivers, vw.date).length, cd = inventory(CONT(), nowMin()).oggi.length, urg = urgentAcceptances(Object.values(NAVI()), nowMin(), tsOf).length;
  const stat = (b, l, go, w, sub = '') => `<button class="hs${w ? ' w' : ''}" data-t2="${go}"><small>${l}</small><b>${b}${sub ? ` <i>${sub}</i>` : ''}</b></button>`;
  const al = a => `<div class="al ${a.lv}">${ico('triangle-alert', 18)}<span><b>${esc(a.msg)}</b><small>${esc(a.cat)}</small></span><button class="btn alt sm" data-t2="${a.go}">Apri</button></div>`;
  const items = [...(bl.length ? [{ lv: 'bad', msg: 'Approvazione bloccata: ' + bl[0], cat: 'Programmazione', go: 'turni' }] : []), ...A];
  const g = dashDay(), L = S.trips.filter(t => t.data === g).sort((x, y) => String(x.ora ?? '').localeCompare(String(y.ora ?? ''))), as = p ? L.filter(t => S.assign?.[t.id]).length : 0, lib = driversFree(S.drivers, g).length;
  const da = L.filter(t => !S.assign?.[t.id]).length, an = A.filter(a => a.lv === 'bad').length;
  return `${flashMsg()}
  ${S.drivers.length || S.live ? '' : `<p class="al warn">${ico('info', 18)}<span><b>Nessun dato caricato.</b><small>Collega LTS (Impostazioni) o inserisci autisti, tariffe e percorrenze a mano.</small></span></p>`}
  ${k46([['Viaggi totali', L.length, esc(dashLab(g)), 'Viaggi'], ['Assegnati', p ? as : '—', p && L.length ? (as / L.length * 100).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + '% del totale' : 'Da programmare'], ['Autisti', lib, 'Disponibili'], ['Media autista', eur0(comp6().media), 'Obiettivo giornaliero ' + eur0(targets(cfgEff()).feriale), 'Media']])}
  <div class="dgrid">${dashTl(p, g)}${dashEco()}</div>
  <section class="card m6 seg6"><h2>Da seguire</h2><p>${chip6('wa', da + ' da assegnare')} ${chip6(an ? 'ko' : 'ok', an + (an === 1 ? ' anomalia' : ' anomalie'))}</p><button class="btn pri" data-t2="turni">Apri programmazione</button></section>
  ${dashTrips(L)}
  <h3 class="l">Azioni e indicatori operativi</h3>
  <div class="hact"><button class="btn ok" id="gen2"${S.trips.length ? '' : ' disabled'}>${ico('zap', 16)} Genera programmazione</button>${p && st !== 'approvata' ? `<button class="btn alt" id="apr2">${ico('circle-check', 16)} Approva</button>` : ''}<span class="note">${S.trips.length} viaggi inseriti${p ? ' · programmazione ' + st : ''}</span></div>
  <div class="hstat">${stat(toPlan, 'Viaggi da programmare', 'viaggi')}${stat(free, 'Autisti disponibili', 'imp', 0, '/ ' + S.drivers.length)}${stat(cd, 'Container disponibili', 'inv')}${stat(urg, 'Accettazioni urgenti', 'viaggi', urg)}${stat(A.length, 'Criticità', 'torre', A.length)}</div>
  <h3 class="l">Richiede attenzione</h3>${items.slice(0, 6).map(al).join('') || '<p class="empty">Nessuna criticità rilevata.</p>'}${items.length > 6 ? `<p><button class="btn alt sm" data-t2="torre">Vedi tutte (${items.length})</button></p>` : ''}`;
}
function dash() { return home3(); }
function ind() { return `${flashMsg()}${dash0()}${dash24()}`; }
function dash0() {
  const p = S.plan, k = p?.kpi, ms = MEM.summary(), st = status();
  return `<div class="kpis">${kpi(ltsState, 'collegamento LTS (sola lettura)')}${kpi(S.trips.length, 'viaggi inseriti')}${kpi(p ? k.assigned + '/' + k.trips : '—', 'viaggi assegnati')}${kpi(p ? k.unassigned : '—', 'non assegnabili')}${kpi(st, 'stato programmazione')}${kpi(p ? k.atRisk : '—', 'viaggi con margine ridotto (rischio ritardo)')}${kpi(ms.totale, 'osservazioni reali in memoria')}${kpi(p ? k.learnedDwell : '—', 'permanenze da apprendimento')}</div>
  <section class="card" style="margin-top:14px"><div class="big"><button class="btn bigbtn" data-t2="viaggi">${ico('plus', 16)} Nuovo viaggio</button><button class="btn bigbtn" data-t2="turni">${ico('calendar-days', 16)} Timeline autisti</button><button class="btn bigbtn" data-t2="comp">${ico('ship', 16)} Compagnie</button><button class="btn bigbtn" data-t2="term">⚓ Terminal e porti</button></div></section>
  <section class="card" style="margin-top:14px"><h2>Conformità normativa</h2>${p ? `<p><span class="tag ok">nessuna violazione nelle parti verificabili</span> motore normativo ${esc(p.legal.versione)}</p><p class="note">${p.legal.nonVerificabili.length} controlli non verificabili: vedi Monitoraggio normativo.</p>` : '<p class="note">Genera una programmazione per vedere lo stato.</p>'}<p class="note">Stato fonti: ${esc(RULES.stato)}.</p></section>`;
}
function bindDash() { document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { const t = S.trips.find(x => x.id === b.dataset.open); if (!t) return; vw.open.add(t.id); vw.date = t.data; vw.mode = 'giorno'; vw.f = vw.q = ''; tab = 'viaggi'; scrollTo(0, 0); render(); }); const g2 = $('#gen2'); if (g2) g2.onclick = () => $('#genbtn').click(); const a2 = $('#apr2'); if (a2) a2.onclick = approva; document.querySelectorAll('[data-t2]').forEach(b => b.onclick = () => { tab = b.dataset.t2; render(); }); }
const MK = { compatibile: '✓ ', incompatibile: '✕ ', 'non verificato': '? ' };
function compMarks(nome) { const car = CARR().find(c => nz(c.nome) === nz(nome)); return car ? Object.fromEntries(suggest(car, S.locations).map(x => [x.id, x.stato])) : {}; }
const ensureDraft = () => { if (!form.dataIt) { form.dataIt = isoToIt(today()); (form.prov ||= {}).data = 'suggerito'; } };
const chk = f => v47check({ ...f, prov: f.prov || {} }, { locations: S.locations, containers: CONT(), today: today(), trips: S.trips });
const PLBL = { confermato: 'confermato', suggerito: 'suggerito', mancante: 'mancante', 'non indicato': 'facoltativo' }, PCLS = { confermato: 'ok', suggerito: 'warn', mancante: 'bad', 'non indicato': '' };
function viaggi() {
  ensureDraft();
  const f = { compagnia: '', formato: '', ora: '', cliente: '', ritiro: '', destinazione: '', riconsegna: '', priorita: 'normale', valore: '', ...form }, mode = modeOf(f), st = stepsOf(f), C = chk(f);
  const car = CARR().find(c => nz(c.nome) === nz(f.compagnia)), stMap = compMarks(f.compagnia), mk = { compatibile: '✓ ', incompatibile: '✕ ', 'non verificato': '? ' };
  const R0 = roles({ operazione: f.operazione || 'scarico', tipo: mode === 'sgancio' ? 'sgancio' : 'diretto', dh: mode === 'dh' });
  const opts = (sel, kinds, pred = () => true) => '<option value="">— seleziona —</option>' + S.locations.filter(l => l.id === sel || (kinds.includes(l.tipo) && pred(l))).sort((a, b) => ({ compatibile: 0, 'non verificato': 1, incompatibile: 2 }[stMap[a.id] ?? 'non verificato']) - ({ compatibile: 0, 'non verificato': 1, incompatibile: 2 }[stMap[b.id] ?? 'non verificato']) || nz(a.nome).localeCompare(nz(b.nome), 'it')).map(l => `<option value="${esc(l.id)}"${l.id === sel ? ' selected' : ''}>${stMap[l.id] ? mk[stMap[l.id]] : ''}${esc(l.nome)}${['terminal', 'terminal_esterno', 'deposito'].includes(l.tipo) ? ' · ' + KINDS[l.tipo] : ''}${l.tipo === 'terminal' && !l.porto ? ' · porto non assegnato' : ''}${l.tipo === 'cliente' && siteTariff(l, S.live?.idx) != null ? ' · € ' + siteTariff(l, S.live.idx).toFixed(2).replace('.', ',') : ''}</option>`).join('');
  const P = k => (form.prov?.[k] ? ` data-p="${form.prov[k]}"` : ''), names = [...new Set([...S.trips.map(t => t.cliente), ...S.locations.filter(l => l.cliente).map(l => l.cliente)])].filter(c => c && !structNames(S.locations).has(nz(c)));
  const sec = (k, h, body) => `<section class="vs" data-s="${k}"><h2>${h}</h2>${body}</section>`, ex = f.operazione === 'carico';
  const rec = mode === 'aggancio' ? recoveries(CONT(), nowMin(), locName) : [];
  const S1 = sec('modo', 'Tipo di viaggio', `<div class="f6"${mode === 'aggancio' ? ' hidden' : ''}><span class="lb6">Tipologia</span><div class="seg dirsel" role="group" aria-label="Import o export"${mode === 'aggancio' ? ' hidden' : ''}><button type="button" class="dir ex${f.operazione === 'carico' ? ' on' : ''}" data-dir="carico" aria-pressed="${f.operazione === 'carico'}">EXPORT<small>carico</small></button><button type="button" class="dir im${f.operazione === 'scarico' ? ' on' : ''}" data-dir="scarico" aria-pressed="${f.operazione === 'scarico'}">IMPORT<small>scarico</small></button></div></div><input type="hidden" name="operazione" value="${esc(f.operazione || '')}"><input type="hidden" name="mode" value="${mode}">
    <div class="f6"><span class="lb6">Modalità</span><div class="modes" role="group" aria-label="Modalità">${MODES.map(([k, t, d]) => `<button type="button" class="mode${k === mode ? ' on' : ''}" data-mode="${k}" aria-pressed="${k === mode}"><b>${t}</b><small>${d}</small></button>`).join('')}</div></div>`);
  const CMP = `<div><label${P('compagnia')}>Compagnia marittima<input name="compagnia" list="comp" value="${esc(f.compagnia)}" autocomplete="off"></label><datalist id="comp">${companies().map(c => { const k = CARR().find(x => nz(x.nome) === nz(c)); return `<option value="${esc(c)}"${k ? ` label="${esc([k.id, k.codice].filter(Boolean).join(' · '))}"` : ''}>`; }).join('')}</datalist><small class="note" id="cmp-new"${f.compagnia && !car && !companies().some(c => nz(c) === nz(f.compagnia)) ? '' : ' hidden'}>Nuova compagnia: verrà salvata con il viaggio.</small></div>`, BK6 = `<div${ex ? '' : ' hidden'}><label>Booking<input name="booking" value="${esc(f.booking || '')}" autocomplete="off"></label></div>
    <div><label>Sigillo (facoltativo)<input name="sigillo" value="${esc(f.sigillo || '')}" autocomplete="off"></label></div>`;
  const S2 = sec('cliente', 'Cliente e stabilimento', `<div class="auto" id="pfx"${f.da ? '' : ' hidden'}>${ico('sparkles', 16)}<span>${f.da ? 'Valori <b>suggeriti</b> dall’ultimo viaggio ' + esc(f.da) + ': confermali o modificali. Quelli presenti in anagrafica sono già <b>confermati</b>.' : ''}</span></div>
    <div class="grid"><div><label>Cliente<input name="cliente" list="cli-dl" value="${esc(f.cliente)}" autocomplete="off"></label><datalist id="cli-dl">${names.map(c => { const m = searchCustomers(S.locations, S.live?.idx, c, 1)[0]; return `<option value="${esc(c)}"${m ? ` label="${esc(c)} · ${m.sedi.length} ${m.sedi.length === 1 ? 'sede' : 'sedi'}"` : ''}>`; }).join('')}</datalist></div>${CMP}</div>`);
  const S3 = sec('quando', 'Data e appuntamento', `<div class="grid"><div><label${P('data')}>Data (gg/mm/aaaa)<input name="dataIt" value="${esc(f.dataIt || '')}" inputmode="numeric" placeholder="gg/mm/aaaa" autocomplete="off"></label></div>
    <div><label${P('ora')}>Orario programmato (24 ore)<input name="ora" value="${esc(f.ora)}" inputmode="numeric" placeholder="HH:MM" autocomplete="off"></label></div>${mode === 'aggancio' ? '' : BK6}</div>
    <div class="row"><button type="button" class="btn alt sm" data-d="0">Oggi</button><button type="button" class="btn alt sm" data-d="1">Domani</button></div><div id="qerr" class="err" role="alert"></div>`);
  const cSel = mode === 'aggancio' ? byNum()[f.cs] : null, RR = recoveryRoles(cSel), rl = cSel && S.locations.find(x => x.id === (cSel.sganciatoPresso || cSel.posizione));
  const S4 = mode === 'aggancio' ? sec('container', 'Container da agganciare', `<div class="grid"><div><label${P('cs')}>Container sganciato<select name="cs"><option value="">— non so ancora quale (da confermare all'arrivo) —</option>${rec.map(x => `<option value="${esc(x.c.numero)}"${x.c.numero === f.cs ? ' selected' : ''}>${esc(x.c.numero)} · ${x.c.direzione === 'import' ? 'IMPORT' : 'EXPORT'} · ${esc(x.c.compagnia)} · ${esc(x.c.formato)} · presso ${esc(x.presso)}</option>`).join('')}</select></label></div>
    ${cSel ? '' : `<div><label${P('aggsito')}>Stabilimento dove si aggancia<select name="aggsito"><option value="">— seleziona —</option>${S.locations.filter(l => l.tipo === 'cliente').sort((a, b) => nz(a.nome).localeCompare(nz(b.nome), 'it')).map(l => `<option value="${esc(l.id)}"${l.id === f.aggsito ? ' selected' : ''}>${esc(l.nome)}${rec.some(x => (x.c.sganciatoPresso || x.c.posizione) === l.id) ? ' · semirimorchi sganciati' : ''}</option>`).join('')}</select></label><small class="note">Stato: ${STATO_AGG_LAB}. Targa e container si indicano all'arrivo.</small></div>`}
    <div><label${P('riconsegna')}>${cSel ? esc(RR.riconsegna.lab[0].toUpperCase() + RR.riconsegna.lab.slice(1)) : 'Riconsegna'}<select name="riconsegna"${cSel ? (cSel.riconsegnaA ? ' disabled' : '') : ' disabled'}>${cSel ? opts(f.riconsegna || cSel.riconsegnaA || '', RR.riconsegna.k) : '<option value="">— seleziona prima il container —</option>'}</select></label></div></div>${cSel ? `<p class="note">Ritiro presso <b>${esc(rl?.nome || '—')}</b> · ${cSel.direzione === 'import' ? 'IMPORT (riconsegna vuoto)' : 'EXPORT (consegna pieno al terminal)'}</p>` : ''}${rec.length ? '' : '<p class="note">Nessun container sganciato da recuperare.</p>'}`)
    : sec('container', 'Container', `<div class="grid"><div><label${P('formato')}>Formato<select name="formato"><option value="">— seleziona —</option>${FORMATI.map(x => `<option${x === f.formato ? ' selected' : ''}>${x}</option>`).join('')}</select></label></div>
    <div><label>Numero container (vuoto = DA RITIRARE)<input name="container" list="ct-dl" value="${esc(f.container || '')}" autocomplete="off" autocapitalize="characters"></label><span class="tag warn" id="cst" data-cphase="da_ritirare"${String(f.container || '').trim() ? ' hidden' : ''}>DA RITIRARE</span><datalist id="ct-dl">${CONT().filter(c => c.stato !== 'riconsegnato').map(c => `<option value="${esc(c.numero)}">${esc(c.compagnia)}</option>`).join('')}</datalist></div></div>`);
  for (const k of ['ritiro', 'riconsegna']) if (R0[k] && !R0[k].k.includes('cliente') && !f[k] && mode !== 'aggancio') { const c = S.locations.filter(l => sideKinds(R0[k].k, S.locations).includes(l.tipo)); if (c.length === 1) f[k] = form[k] = c[0].id; }
  const pfa = portFilterActive(S.locations), portSel = f.portoSel || REFERENCE_PORT, pp = pfa ? portPredicate(portSel) : () => true, S5 = mode === 'aggancio' ? '' : sec('terminal', 'Terminal di ritiro e riconsegna', `<div class="grid"><div><label${P('ritiro')}>${R0.ritiro.lab[0].toUpperCase() + R0.ritiro.lab.slice(1)}<select name="ritiro">${opts(f.ritiro, sideKinds(R0.ritiro.k, S.locations), pp)}</select></label></div><div><label${P('destinazione')}>Luogo di ${ex ? 'carico' : 'scarico'} · stabilimento cliente<select name="destinazione">${opts(f.destinazione, ['cliente'], l => !siteMismatch(f.cliente, l))}</select></label></div>
    ${R0.riconsegna ? `<div><label${P('riconsegna')}>${ex ? 'Consegna pieno al terminal' : 'Riconsegna vuoto'}${mode === 'sgancio' ? ' (facoltativa)' : ''}<select name="riconsegna">${opts(f.riconsegna, sideKinds(R0.riconsegna.k, S.locations), pp)}</select></label></div>` : ''}${pfa ? `<div><label>Porto<select name="portoSel">${portsOf(S.locations).map(l => `<option value="${esc(l.porto)}"${l.porto === portSel ? ' selected' : ''}>${esc(l.nome)}${l.porto === REFERENCE_PORT ? ' · riferimento' : ''}</option>`).join('')}</select></label></div>` : ''}</div><p class="note">Porti, terminal e depositi non sono clienti. <button type="button" class="lnk" id="ns-open">+ Nuovo stabilimento</button></p><p class="note">Nessun terminal è preimpostato. ✓ compatibile con la compagnia · ✕ incompatibile · ? non verificato.</p><div id="cmp-hint">${cmpHint(f.compagnia, ex)}</div>`);
  const v = num(f.valore), E0 = makeEnv(S.locations, S.tt, {}), cc = mode === 'aggancio' ? byNum()[f.cs] : null, pa = cc ? (cc.sganciatoPresso || cc.posizione) : f.ritiro, pb2 = cc ? (cc.riconsegnaA || f.riconsegna) : f.destinazione;
  const tar = v ?? (C.complete ? autoValue({ ritiro: pa, destinazione: pb2 }) : null), nv = f.booking ? NAVI()[f.booking] : null;
  const ids = { ritiro: pa, destinazione: pb2, riconsegna: cc ? pb2 : f.riconsegna }, LB = { ritiro: 'ritiro', destinazione: 'cliente', riconsegna: 'riconsegna' };
  const legs = pa && pb2 || mode !== 'aggancio' ? phases({ operazione: cc ? (cc.direzione === 'import' ? 'scarico' : 'carico') : f.operazione || 'scarico', tipo: mode === 'sgancio' ? 'sgancio' : 'diretto', dh: mode === 'dh', recupero: !!cc }).map(ph => ({ label: LB[ph.da] + '→' + LB[ph.a], min: ids[ph.da] && ids[ph.a] ? travel(E0, ids[ph.da], ids[ph.a]) : null })) : [];
  const VF = verifiche({ ...f, ritiro: pa || '', riconsegna: cc ? pb2 : f.riconsegna }, { tariff: tar, legs, compat: { ritiro: stMap[pa], riconsegna: stMap[cc ? pb2 : f.riconsegna] }, nave: nv ? { nave: nv.nave, apertura: nv.apertura, cutoff: nv.cutoff } : null });
  const mainR = C.rows.filter(r => r.st !== 'non indicato'), optR = C.rows.filter(r => r.st === 'non indicato');
  const S6 = sec('riepilogo', 'Riepilogo', `<table class="rt"><tbody>${mainR.map(r => `<tr><th scope="row">${esc(r.label)}</th><td class="v">${esc(r.val)}</td><td class="b"><span class="tag ${PCLS[r.st]}">${PLBL[r.st]}</span></td><td class="m"><button type="button" class="lnk" data-go="${secDi(r)}" aria-label="Modifica ${esc(r.label)}">Modifica</button></td></tr>`).join('')}</tbody></table>
    ${optR.length ? `<p class="note opt">Facoltativi non indicati: ${optR.map(r => esc(r.label)).join(', ')}. <button type="button" class="lnk" data-go="container">Aggiungi</button></p>` : ''}
    <ul class="vf" aria-label="Verifiche">${VF.map(x => `<li><span>${esc(x.label)}</span><span class="tag ${x.st === 'nv' ? 'nv' : x.st}">${x.st === 'nv' ? 'Non valutabile' : x.st === 'ok' ? 'ok' : 'attenzione'}</span><small>${esc(x.txt)}</small></li>`).join('')}</ul>
    ${C.errors.length ? `<div class="al bad" role="alert"><span><b>Da correggere</b><small>${C.errors.map(esc).join('<br>')}</small></span></div>` : ''}${C.warnings.length ? `<div class="al warn"><span><b>Anomalie</b><small>${C.warnings.map(esc).join('<br>')}</small></span></div>` : ''}${C.missing.length ? `<p class="note">Dati mancanti: ${C.missing.map(m => st.find(s => s[0] === m)?.[1] || m).join(', ')}.</p>` : ''}
    <details class="adv" id="advf"${advOpen ? ' open' : ''}><summary>Dettagli avanzati (priorità, finestra, note, compenso)</summary><div class="grid"><div><label>Priorità operativa<select name="priorita">${PRIORITA.map(x => `<option${x === f.priorita ? ' selected' : ''}>${x}</option>`).join('')}</select></label></div>
    <div><label>Finestra disponibile dal<input type="datetime-local" name="fin_da" value="${esc(f.fin_da || '')}"></label></div><div><label>Finestra disponibile fino al<input type="datetime-local" name="fin_a" value="${esc(f.fin_a || '')}"></label></div>
    <div style="grid-column:1/-1"><label>Note<input name="note" value="${esc(f.note || '')}"></label></div><div><label>Compenso € (vuoto = tariffa LTS)<input type="number" step="0.01" min="0" name="valore" value="${esc(f.valore)}"></label></div></div></details>`);
  return `${passi6(C, mode)}<div id="vcfm" class="cfm" role="alertdialog" aria-label="Scartare la bozza" hidden><p><b>Scartare la bozza?</b> I dati inseriti andranno persi.</p><div class="row"><button type="button" class="btn bad" id="vc-yes">Scarta bozza</button><button type="button" class="btn alt" id="vc-no">Continua a compilare</button></div></div>
  <section class="card wz one"><h2 class="t26">Dati del viaggio</h2><form id="tf" class="wf" novalidate>${S1}${mode === 'aggancio' ? '' : S2}${S4}${S5}${S3}${S6}</form>
  <div id="ns" class="sub" hidden><h3>Nuovo stabilimento cliente</h3><div class="grid"><div><label>Cliente<input id="ns-c" autocomplete="off"></label></div><div><label>Città<input id="ns-t" autocomplete="off"></label></div><div><label>Indirizzo<input id="ns-a" autocomplete="off"></label></div></div><div id="ns-e" class="err" role="alert"></div><div class="row"><button type="button" class="btn ok" id="ns-save">Salva stabilimento</button><button type="button" class="btn alt" id="ns-x">Chiudi</button></div></div>
  <div id="terr" class="err" role="alert"></div>
  <div class="sbar"><button class="btn ok" id="add" type="button">${ico('check', 16)} Salva</button><button class="btn alt" id="add2" type="button">${ico('plus', 16)} Salva e aggiungi altro</button></div></section>${passi6(C, mode, 1)}<div id="bkc"${mode !== 'aggancio' ? '' : ' hidden'}>${viaggi30()}</div>`;
}
const secDi = r => (r.k === 'compagnia' ? 'cliente' : r.k === 'destinazione' ? 'terminal' : r.sec);
/** Passaggi guidati: ancore del modulo unico e avanzamento dai dati ancora mancanti. */
function passi6(C, mode, fine) {
  const agg = mode === 'aggancio', L = agg ? [['modo', 'Tipo'], ['container', 'Container'], ['quando', 'Data e ora'], ['riepilogo', 'Riepilogo']] : [['modo', 'Tipo'], ['cliente', 'Cliente e compagnia'], ['container', 'Container'], ['terminal', 'Itinerario'], ['riepilogo', 'Riepilogo']];
  const M = C.rows.filter(r => r.st === 'mancante').map(r => ({ ...r, sec: secDi(r) })), at = M.map(r => L.findIndex(x => x[0] === (!agg && r.sec === 'quando' ? 'terminal' : r.sec))), i = M.length ? Math.max(0, Math.min(...at)) : L.length - 1;
  if (!fine) return `<div id="st6"><nav class="pl6 d6" aria-label="Passaggi">${L.map(([k, n], x) => `<button type="button" data-go="${k}"${x === i ? ' class="on" aria-current="step"' : ''}>${x + 1}&nbsp; ${n}</button>`).join('')}</nav><progress class="m6 te" max="${L.length}" value="${i + 1}" aria-label="Avanzamento"></progress></div>`;
  const nx = M.filter((_, x) => at[x] === i);
  return `<section class="card np6" id="np6"><div><h2>Prossimo passaggio</h2><p class="s6">${nx.length ? esc(nx.map(r => r.label).join(', ')) : C.errors.length ? esc(C.errors[0]) : 'Dati richiesti completi: controlla il riepilogo e salva'}</p></div><button type="button" class="btn pri" data-go="${nx[0]?.sec ?? 'riepilogo'}" data-k="${nx[0]?.k ?? ''}">Continua →</button></section>`;
}
function nuovo() { return `${flashMsg()}${viaggi()}`; }
const NEWKEEP = ['operazione', 'mode', 'tipo', 'cliente', 'destinazione', 'dataIt', 'ora', 'compagnia', 'formato', 'ritiro', 'riconsegna'];
function bindViaggi() {
  const ad = $('#advf'); if (ad) ad.ontoggle = () => { advOpen = ad.open; };
  const f = $('#tf'); if (!f) return;
  const read = () => ({ ...form, ...Object.fromEntries(new FormData(f)), prov: form.prov || {}, da: form.da });
  const bindRiep = () => { const g6 = $('#st6 progress'); if (g6 && $('#st6n')) $('#st6n').textContent = ` · ${g6.value} di ${g6.max}`; document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { const e = f.querySelector(`[data-s=${b.dataset.go}]`); const k = { data: 'dataIt' }[b.dataset.k] ?? b.dataset.k, c = (k && f.querySelector(`[name=${k}]`)) || e?.querySelector('input:not([type=hidden]),select,button'); (e?.offsetParent && b.dataset.go === 'riepilogo' ? e : c?.closest('div') ?? e)?.scrollIntoView({ block: 'center' }); c?.focus({ preventScroll: true }); }); const ad = $('#advf'); if (ad) ad.ontoggle = () => { advOpen = ad.open; }; };
  bindRiep();
  const change = patch => { const r = reconcile({ ...read(), ...patch }, S.locations); form = r.form; form.prov.operazione = form.prov.operazione || 'confermato'; flash = r.cleared.length ? 'Campi azzerati perché non coerenti con la nuova scelta: ' + r.cleared.join(', ') + '.' : ''; render(); };
  document.querySelectorAll('#tf .dir').forEach(b => b.onclick = () => change({ operazione: b.dataset.dir }));
  document.querySelectorAll('#tf .mode').forEach(b => b.onclick = () => { const m = b.dataset.mode; form.prov.mode = 'confermato'; change({ mode: m, tipo: m === 'sgancio' ? 'sgancio' : 'diretto' }); });
  document.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { const d = new Date(today() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + +b.dataset.d); f.dataIt.value = isoToIt(d.toISOString().slice(0, 10)); f.dataIt.dispatchEvent(new Event('change', { bubbles: true })); });
  const siteFilter = () => { const d = f.querySelector('[name=destinazione]'), c = f.cliente?.value; if (!d) return; [...d.options].forEach(o => { const l = S.locations.find(x => x.id === o.value), bad = o.value && siteMismatch(c, l); o.hidden = o.disabled = !!bad; if (bad && o.selected) { d.value = ''; delete form.prov.destinazione; } }); };
  siteFilter();
  const free = k => !form[k] || form.prov?.[k] === 'suggerito';
  const suggerisciTerminal = () => { if (!form.compagnia) return; const sg = suggerimenti(cmpCat(), form.compagnia, Date.now()), ex = form.operazione === 'carico', campo = ex ? { ritiro_vuoto: 'ritiro', consegna_pieno: 'riconsegna' } : { ritiro_pieno: 'ritiro', riconsegna_vuoto: 'riconsegna' }; form.prov ||= {}; for (const [r, k] of Object.entries(campo)) { const top = sg[r][0], el = f.querySelector(`[name=${k}]`); if (!top || top.quota < .5 || top.affidabilita === 'bassa' || !el || el.disabled || !free(k) || ![...el.options].some(o => o.value === top.struttura)) continue; el.value = top.struttura; form[k] = top.struttura; form.prov[k] = 'suggerito'; const lb = el.closest('label'); if (lb) lb.dataset.p = 'suggerito'; } };
  f.addEventListener('click', e => { const b = e.target.closest('[data-hint]'); if (!b) return; const sel = f.querySelector(`[name=${b.dataset.hint}]`); if (sel && !sel.disabled) { sel.value = b.dataset.v; sel.dispatchEvent(new Event('change', { bubbles: true })); } });
  f.onchange = e => {
    const n = e.target.name; form = read(); const pr = form.prov;
    if (n === 'dataIt') { const i = itToIso(form.dataIt); if (i) e.target.value = form.dataIt = isoToIt(i); $('#qerr').textContent = i || !form.dataIt ? '' : 'Data non valida: usa gg/mm/aaaa.'; }
    if (n === 'ora') { const h = parseHm(form.ora); if (h) e.target.value = form.ora = h; $('#qerr').textContent = h || !form.ora ? '' : 'Orario non valido: usa HH:MM (24 ore).'; }
    if (n === 'compagnia') { const rc = riconosciCompagnia(form.compagnia); if (rc) e.target.value = form.compagnia = rc.nome; const nw = $('#cmp-new'); if (nw) nw.hidden = !form.compagnia || !!rc || companies().some(c => nz(c) === nz(form.compagnia)); suggerisciTerminal(); const hh = $('#cmp-hint'); if (hh) hh.innerHTML = cmpHint(form.compagnia, form.operazione === 'carico'); const m = compMarks(form.compagnia); document.querySelectorAll('#tf select[name=ritiro] option, #tf select[name=riconsegna] option').forEach(o => { if (o.value) o.textContent = (MK[m[o.value]] || '') + locName(o.value); }); document.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', nz(c.dataset.cc) === nz(form.compagnia))); }
    if (n && n !== 'cliente') { pr[n === 'dataIt' ? 'data' : n] = 'confermato'; const lb = e.target.closest('label'); if (lb) lb.dataset.p = 'confermato'; }
    if (n === 'cliente') {
      siteFilter();
      const dsel = f.querySelector('[name=destinazione]'); if (dsel && !dsel.value) { const ok = [...dsel.options].filter(o => o.value && !o.hidden && !o.disabled); if (ok.length === 1) { dsel.value = ok[0].value; form.prov.destinazione = 'suggerito'; } }
      const pf = prefill(S.trips, S.locations, form.cliente, nz, form.operazione); form.da = pf.da; const applied = {};
      for (const [k, val] of Object.entries(pf.values)) { if (k === 'tipo') continue; const el = f.querySelector(`[name=${k}]`); if (!el || !(free(k) || (k === 'destinazione' && pf.prov[k] === 'confermato' && pr[k] !== 'confermato'))) continue; el.value = val; if (el.value !== val) { el.value = ''; continue; } applied[k] = pf.prov[k]; const lb = el.closest('label'); if (lb) lb.dataset.p = pf.prov[k]; }
      if (pr.mode !== 'confermato' && pf.da) { const m = pf.values.tipo === 'sgancio' ? 'sgancio' : isDH(form.cliente) ? 'dh' : 'diretto'; f.querySelector('[name=mode]').value = m; applied.mode = 'suggerito'; }
      form = { ...read(), prov: { ...pr, ...applied } }; form.tipo = form.mode === 'sgancio' ? 'sgancio' : 'diretto';
      const px = $('#pfx'); if (px) { px.hidden = !pf.da; px.querySelector('span').innerHTML = pf.da ? 'Valori <b>suggeriti</b> dall’ultimo viaggio ' + esc(pf.da) + ': confermali o modificali. Quelli presenti in anagrafica sono già <b>confermati</b>.' : ''; }
    }
    if (n === 'container' && form.container) { const c = byNum()[form.container.trim().toUpperCase()]; if (c) { f.querySelector('[name=compagnia]').value = c.compagnia; f.querySelector('[name=formato]').value = c.formato; if (c.riconsegnaA && f.querySelector('[name=riconsegna]')) f.querySelector('[name=riconsegna]').value = c.riconsegnaA; form = read(); Object.assign(form.prov, { compagnia: 'confermato', formato: 'confermato' }); } }
    if (n === 'portoSel') { for (const k of ['ritiro', 'riconsegna']) { const l = S.locations.find(x => x.id === form[k]); if (l && l.tipo === 'terminal' && l.porto && l.porto !== form.portoSel) { delete form[k]; delete form.prov[k]; } } render(); return; }
    if (n === 'container') { const b = $('#cst'); if (b) b.hidden = !!String(form.container || '').trim(); }
    if (n === 'cs') { delete form.riconsegna; delete form.prov.riconsegna; render(); return; }
    if (['booking', 'compagnia', 'riconsegna'].includes(n) && $('#bkc')) { $('#bkc').innerHTML = viaggi30(); bindViaggi30(); }
    if (!e.target.closest('#advf')) { const dc = new DOMParser().parseFromString(viaggi(), 'text/html'), nw = dc.querySelector('[data-s=riepilogo]'), cur = f.querySelector('[data-s=riepilogo]'); if (nw && cur) { const n2 = document.importNode(nw, true), old = cur.querySelector('#advf'); if (old) n2.querySelector('#advf')?.replaceWith(old); cur.replaceWith(n2); for (const k of ['#st6', '#np6']) $(k)?.replaceWith(document.importNode(dc.querySelector(k), true)); bindRiep(); } }
  };
  const no = $('#ns-open'); if (no) no.onclick = () => { $('#ns').hidden = false; $('#ns-c').value = f.cliente.value; $('#ns-t').focus(); };
  const nsx = $('#ns-x'); if (nsx) nsx.onclick = () => { $('#ns').hidden = true; };
  $('#ns-save').onclick = async () => {
    const r = newSite({ cliente: $('#ns-c').value, citta: $('#ns-t').value, indirizzo: $('#ns-a').value }, S.locations); if (r.error) { $('#ns-e').textContent = r.error; return; }
    form = read(); await saveLoc(r.site); form = { ...form, cliente: r.site.cliente, destinazione: r.site.id, prov: { ...form.prov, cliente: 'confermato', destinazione: 'confermato' } }; flash = ''; render();
  };
  const cfm = $('#vcfm'); $('#vcancel').onclick = () => { form = read(); if (isDirty(form)) { cfm.hidden = false; $('#vc-no').focus(); } else { form = {}; tab = 'viaggi'; render(); } };
  $('#vc-no').onclick = () => { cfm.hidden = true; };
  $('#vc-yes').onclick = () => { form = {}; tab = 'viaggi'; flash = 'Bozza scartata.'; scrollTo(0, 0); render(); };
  const vb = $('#vback'); if (vb) vb.onclick = () => { form = read(); tab = 'viaggi'; render(); };
  const save = more => {
    form = read(); const C = chk(form), fail = m => { $('#terr').textContent = m; };
    if (C.errors.length) return fail(C.errors.join(' '));
    if (C.missing.length) return fail('Dati mancanti: ' + C.missing.map(m => stepsOf(form).find(s => s[0] === m)?.[1] || m).join(', ') + '.');
    const fin = form.fin_da || form.fin_a ? (!form.fin_da || !form.fin_a || form.fin_a < form.fin_da ? null : { da: form.fin_da, a: form.fin_a }) : undefined; if (fin === null) return fail('Finestra non valida: indica inizio e fine.');
    const opt = o => Object.fromEntries(Object.entries(o).filter(([, x]) => x != null && String(x).trim() !== ''));
    let t;
    if (C.mode === 'aggancio' && !form.cs && form.aggsito) { const sx = S.locations.find(l => l.id === form.aggsito); t = { ...nuovoAggancio(S.seq, { sito: form.aggsito, cliente: sx?.cliente || sx?.nome || '', data: C.iso, ora: C.hm, note: form.note?.trim() || undefined, priorita: form.priorita }) }; }
    else if (C.mode === 'aggancio') { const c = byNum()[form.cs]; t = { ...recoveryTrip(c, S.seq, { data: C.iso, ora: C.hm }), ...opt({ note: form.note, priorita: form.priorita }) }; const sx = S.locations.find(l => l.id === t.ritiro); t.cliente = sx?.cliente || sx?.nome || t.cliente; if (!t.riconsegna) t.riconsegna = t.destinazione = form.riconsegna; }
    else t = { id: 'V' + String(S.seq).padStart(4, '0'), cliente: form.cliente.trim(), compagnia: form.compagnia.trim(), formato: form.formato, data: C.iso, ora: C.hm, tipo: C.mode === 'sgancio' ? 'sgancio' : 'diretto', operazione: form.operazione, priorita: form.priorita || 'normale', ritiro: form.ritiro, destinazione: form.destinazione, ...opt({ riconsegna: C.mode === 'sgancio' ? '' : form.riconsegna, booking: form.operazione === 'carico' ? form.booking?.trim() : '', sigillo: form.sigillo?.trim(), note: form.note, container: form.container ? validateIso6346(form.container).numero : '' }), ...(C.mode === 'dh' ? { dh: true } : {}) };
    if (fin) t.finestra = fin;
    const e = validateTrip(normalizeTrip({ ...(aggAttesa(t) ? vistaMotore(t, { containers: CONT(), trips: S.trips, env: env() }) : t), valore: form.valore }), env()); if (e.length) return fail(e.map(x => x[1]).join('; '));
    const val = num(form.valore), au = val == null && !aggAttesa(t) ? autoValue(t) : null; S.seq++; S.trips.push({ ...t, valore: val ?? au, ...(val === null && au !== null ? { vlts: true } : {}) }); invalidatePlan(); vw.date = t.data;
    if (more && C.mode !== 'aggancio') { const keep = Object.fromEntries(NEWKEEP.filter(k => form[k]).map(k => [k, form[k]])); form = { ...keep, step: 'container', prov: Object.fromEntries(Object.keys(keep).map(k => [k === 'dataIt' ? 'data' : k, 'suggerito'])) }; flash = 'Viaggio ' + t.id + ' salvato: inserisci il successivo.'; }
    else { form = {}; tab = 'viaggi'; scrollTo(0, 0); flash = 'Viaggio ' + t.id + ' salvato.'; }
    render();
  };
  const a1 = $('#add'); if (a1) { a1.onclick = () => save(false); $('#add2').onclick = () => save(true); }
}

function genera() {
  const st = status(), p = S.plan, k = p?.kpi;
  const tag = { nessuna: '', bozza: '<span class="tag warn">bozza — da approvare</span>', approvata: '<span class="tag ok">approvata</span>', 'da rivedere': '<span class="tag bad">dati modificati: da rivedere</span>' }[st];
  let h = `${flashMsg()}<section class="card"><h2>Genera programmazione ${tag}</h2><div class="row"><button class="btn" id="gen"${S.trips.length ? '' : ' disabled'}>Genera / ricalcola</button>
  <button class="btn ok" id="apr"${p && st !== 'approvata' && !blockers(S).length ? '' : ' disabled'}>Approva manualmente</button><button class="btn alt" id="exp"${p ? '' : ' disabled'}>Esporta JSON</button></div>
  <div class="row"><label><input type="checkbox" id="learn"${S.learn ? ' checked' : ''}> Usa la memoria logistica (permanenze e percorrenze apprese)</label></div>
  ${p && blockers(S).length ? `<div class="st-box st-bad card"><b>Conferma bloccata: informazioni mancanti o incompatibilità</b><ul class="why">${blockers(S).map(b => `<li class="w-bad">✕ ${esc(b)}</li>`).join('')}</ul></div>` : ''}<p class="note">Le assegnazioni bloccate (${Object.keys(S.locks).length}) restano fisse nel ricalcolo. La programmazione è una proposta finché non approvata.</p></section>
  <section class="card"><h2>Imprevisti e indisponibilità</h2><div class="grid"><div><label>Autista<select id="un-d">${S.drivers.map(d => `<option value="${esc(d.id)}">${esc(d.nome)}</option>`).join('')}</select></label></div><div><label>Data indisponibile<input type="date" id="un-t" value="${today()}"></label></div><div><label>Congestione Napoli (min extra, stima manuale)<input type="number" min="0" id="pc-na" value="${S.cfg.portCongestion.NA || 0}"></label></div><div><label>Congestione Salerno (min extra, stima manuale)<input type="number" min="0" id="pc-sa" value="${S.cfg.portCongestion.SA || 0}"></label></div></div>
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
  $('#apr').onclick = approva;
  $('#exp').onclick = () => {
    const out = { stato: status(), approvataIl: S.approval?.at, normativa: S.plan.legal, kpi: S.plan.kpi, assegnazioni: S.plan.byDriver.map(b => ({ autista: b.driver.id, viaggi: b.ev.per })), nonAssegnati: S.plan.unassigned, nota: 'Dati LTS reali: non condividere' };
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' })); a.download = 'programmazione.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('#un-add').onclick = () => { const d = S.drivers.find(x => x.id === $('#un-d').value); d.indisponibile = [...new Set([...(d.indisponibile || []), $('#un-t').value])]; invalidatePlan(); render(); };
  const c = $('#un-clr'); if (c) c.onclick = () => { S.drivers.forEach(d => delete d.indisponibile); invalidatePlan(); render(); };
  $('#pc-set').onclick = () => { S.cfg.portCongestion = { NA: +$('#pc-na').value || 0, SA: +$('#pc-sa').value || 0 }; invalidatePlan(); render(); };
}
function abbin() {
  const p = S.plan, cs = combos6(S.trips.filter(t => t.esec !== 'completato')), i = Math.min(form.ab6 || 0, Math.max(0, cs.length - 1)), c = cs[i], tt = c ? [c.a, c.b].map(id => S.trips.find(t => t.id === id)) : [];
  const luoghi = x => [...new Set([x.a, x.b].flatMap(id => { const t = S.trips.find(y => y.id === id); return [t.ritiro, t.destinazione].map(luogo); }))].slice(0, 3).join(' / ');
  const ex = tt.filter(t => t.operazione === 'carico'), cut = ex.map(t => NAVI()[t.booking]?.cutoff).filter(Boolean), or = [...new Set(tt.flatMap(t => [t.ritiro, t.riconsegna]))].map(id => S.locations.find(l => l.id === id)).filter(l => l && STRUCT.includes(l.tipo)), ass = p && tt.every(t => S.assign?.[t.id]), val = tt.map(t => t.valore);
  const dt6 = c ? [['Orari terminal', or.length && or.every(l => l.orari) ? 'Presenti in anagrafica' : 'Da verificare'], ['Cut-off booking', !ex.length ? 'Non previsto (solo import)' : cut.length === ex.length ? cut.map(dt).join(' · ') : 'Da verificare'], ['Tempi di guida', ass ? 'Verificati nel piano' : 'Verifica con Genera piano'], ['Equità economica', val.some(v => v == null) ? 'Tariffa mancante' : eur0(val.reduce((x, y) => x + +y, 0)) + ' per i due viaggi']] : [];
  const testa = `${flashMsg()}<div class="dgrid g4"><section class="card ab6"><h2>Proposte di abbinamento</h2>${cs.length ? `<ul>${cs.map((x, k) => `<li><button type="button" data-ab6="${k}" aria-pressed="${k === i}"><b>${esc(x.tipo)}</b><small>${esc(x.a)} + ${esc(x.b)} &nbsp;•&nbsp; ${esc(luoghi(x))}</small>${chip6(x.fattibile ? 'ok' : 'wa', x.fattibile ? 'Fattibile' : 'Verifica necessaria')}</button></li>`).join('')}</ul>` : '<p class="note">Nessuna combinazione individuata tra i viaggi inseriti.</p>'}</section>
  <section class="card dp6"><h2>Dettaglio proposta</h2><p class="s6">Controlli da completare</p>${c ? `<dl>${dt6.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>${c.motivi?.length ? `<p class="note">${esc(c.motivi.join('; '))}</p>` : ''}` : '<p class="note">Seleziona una proposta.</p>'}</section></div>
  <section class="card co6"><h2>Conferma operativa</h2><p class="s6">Nessuna assegnazione definitiva senza verifica e approvazione.</p><div class="row"><button class="btn alt" id="ab-op"${c ? '' : ' disabled'}>Apri dettaglio</button><button class="btn pri" id="ab-ok"${p && status() !== 'approvata' && !blockers(S).length ? '' : ' disabled'} title="Approva la programmazione corrente">Conferma proposta</button></div></section>`;
  if (!p) return testa + '<section class="card"><p>Genera prima una programmazione per vedere le assegnazioni e bloccarle.</p></section>';
  const rows = p.byDriver.flatMap(b => b.ev.per.map(x => { const t = b.trips.find(y => y.id === x.id); return `<tr><td>${esc(x.id)}</td><td>${esc(t.data)} ${esc(t.ora)}</td><td>${esc(t.cliente)}</td><td>${esc(b.driver.nome)}</td><td style="white-space:normal;min-width:260px">${esc(x.motivo)}</td><td><input type="checkbox" data-lock="${esc(x.id)}|${esc(b.driver.id)}"${S.locks[x.id] ? ' checked' : ''} aria-label="Blocca ${esc(x.id)}"></td><td><button class="btn alt" data-alt="${esc(x.id)}">Alternative</button></td></tr>`; }));
  return `${testa}<section class="card"><h2>Abbinamenti automatici (${rows.length})</h2><p class="note">Spunta “Blocca” per fissare un’assegnazione, poi ricalcola in Genera programmazione.</p><div id="altbox"></div>${tbl(['Viaggio', 'Quando', 'Cliente', 'Autista', 'Motivazione', 'Blocca', ''], rows)}</section>`;
}
const ricalcola = () => { generate(); flash = 'Programmazione ricalcolata con ' + Object.keys(S.locks).length + ' blocchi.'; render(); };
function bindAbbin() {
  $('#recalc').onclick = ricalcola; $('#ab-ok').onclick = approva;
  document.querySelectorAll('[data-ab6]').forEach(b => b.onclick = () => { form.ab6 = +b.dataset.ab6; render(); });
  $('#ab-op').onclick = () => { const c = combos6(S.trips.filter(t => t.esec !== 'completato'))[form.ab6 || 0]; vw.open.add(c.a).add(c.b); vw.mode = 'tutti'; vw.f = vw.q = ''; tab = 'viaggi'; render(); };
  if (!S.plan) return;
  document.querySelectorAll('[data-lock]').forEach(c => c.onchange = () => { const [t, d] = c.dataset.lock.split('|'); if (c.checked) S.locks[t] = d; else delete S.locks[t]; save(); });
  document.querySelectorAll('[data-alt]').forEach(b => b.onclick = () => { const a = alternatives(S.plan, b.dataset.alt, env()); $('#altbox').innerHTML = `<div class="card"><b>Alternative per ${esc(b.dataset.alt)}</b>${tbl(['Autista', 'Δ obiettivo (minore = meglio)', 'Δ vuoto min', 'Guadagno autista €'], a.map(x => `<tr><td>${esc(x.nome)}</td><td>${x.delta.toFixed(3)}</td><td>${x.vuoto}</td><td>${x.guadagno.toFixed(2)}</td></tr>`), 'Nessun altro autista può eseguirlo nel rispetto dei vincoli.')}</div>`; });
}
function econ() {
  const p = S.plan, c = S.cfg, now = new Date(), wd = workingDays(now.getFullYear(), now.getMonth() + 1, c.workSaturdays ? (c.saturdaysWorked ?? true) : 0, now.getDate());
  return `<section class="card"><h2>Obiettivi e fabbisogno</h2><div class="grid"><div><label>Giorni lavorativi rimanenti nel mese<input type="number" min="1" data-c="remainingDays" value="${c.remainingDays}"></label></div><div><label><input type="checkbox" data-c="workSaturdays"${c.workSaturdays ? ' checked' : ''}> Sabati lavorativi</label></div><div><label>Obiettivo feriale per autista €<input type="number" min="0" step="0.01" data-c="targetDay" value="${targets(c).feriale}"></label></div><div><label>Obiettivo sabato di riferimento €<input type="number" min="0" step="0.01" data-c="targetSaturday" value="${targets(c).sabato}"></label></div><div><label>Obiettivo mensile per autista €<input type="number" min="0" step="0.01" data-c="targetMonth" value="${targets(c).mensile}"></label></div><div><label>Sabati lavorati nel mese<input type="number" min="0" max="5" data-c="saturdaysWorked" value="${c.saturdaysWorked ?? 2}"></label></div></div>
  <div class="row"><button class="btn alt" id="wd">Calcola dal calendario (${wd} giorni da oggi a fine mese)</button></div>
  <p class="note">Fabbisogno giornaliero per autista = (obiettivo mensile − già maturato) / giorni rimanenti. Il già maturato si inserisce qui sotto (o dal report LTS nella modalità LTS).</p>
  ${tbl(['Autista', 'Già maturato mese €', 'Fabbisogno €/giorno', 'Piano €', 'Piano €/giorno', 'Scostamento'], S.drivers.map((d, i) => { const need = needDaily(c, d), e = p?.byDriver[i]?.ev, g = e ? e.earn / Math.max(1, p.kpi.days) : null; return `<tr><td>${esc(d.nome)}</td><td><input type="number" min="0" step="0.01" data-mtd="${i}" value="${d.mtd?.earned ?? 0}"></td><td>${need.toFixed(2)}</td><td>${e ? e.earn.toFixed(2) : '—'}</td><td>${g === null ? '—' : g.toFixed(2)}</td><td>${g === null ? '—' : `<span class="tag ${g >= need ? 'ok' : 'warn'}">${(g - need).toFixed(2)}</span>`}</td></tr>`; }))}
  <p class="note">I valori economici provengono dalle tariffe LTS. Navetta: conteggiata una sola volta al giorno per autista, non cumulabile. Regole speciali De Matteis/Prior e permanenze prolungate ACTION/Mondo Convenienza: non reperibili nei repository letti; le permanenze si apprendono solo da registrazioni reali (vedi Anagrafica clienti).</p></section>`;
}
function bindEcon() {
  $('#view').onchange = e => { const d = e.target.dataset; if (d.c) { S.cfg[d.c] = e.target.type === 'checkbox' ? e.target.checked : +e.target.value; } else if (d.mtd != null) { S.drivers[+d.mtd].mtd = { earned: +e.target.value || 0 }; } else return; invalidatePlan(); render(); };
  $('#wd').onclick = () => { const n = new Date(); S.cfg.remainingDays = Math.max(1, workingDays(n.getFullYear(), n.getMonth() + 1, S.cfg.workSaturdays ? (S.cfg.saturdaysWorked ?? true) : 0, n.getDate())); invalidatePlan(); render(); };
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
  return `${flashMsg()}<section class="card"><h2>Registrazione arrivo e partenza (carico/scarico diretto)</h2><p class="note">Solo due dati: orario di arrivo e di partenza. La permanenza è calcolata (anche oltre la mezzanotte) e <b>non</b> viene classificata come lavoro, disponibilità o riposo. Origine: <b>reale</b>.</p>
  <form id="rf" class="grid"><div><label>Viaggio (facoltativo)<select name="trip"><option value="">—</option>${trips.map(t => `<option value="${esc(t.id)}"${f.trip === t.id ? ' selected' : ''}>${esc(t.id)} · ${esc(t.cliente)} · ${esc(t.data)}</option>`).join('')}</select></label></div>
  <div><label>Cliente<input name="cliente" value="${esc(f.cliente || '')}" required></label></div><div><label>Stabilimento<select name="sito">${locOpts(f.sito, false)}</select></label></div>
  <div><label>Modalità<select name="modo"><option value="">non indicata</option>${[['diretto', 'carico/scarico diretto'], ['sgancio', 'sgancio'], ['aggancio', 'aggancio'], ['dh', 'Drop & Hook combinato']].map(([k, t]) => `<option value="${k}"${f.modo === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div><div><label>Operazione<select name="op">${OPERAZIONI.map(o => `<option${f.op === o ? ' selected' : ''}>${o}</option>`).join('')}</select></label></div><div><label>Data<input type="date" name="data" value="${f.data || today()}" required></label></div><div><label>Formato<select name="formato">${FORMATI.map(x => `<option${f.formato === x ? ' selected' : ''}>${x}</option>`).join('')}</select></label></div>
  <div><label>Orario arrivo<input type="time" name="arrivo" value="${f.arrivo || ''}" required></label></div><div><label>Orario partenza<input type="time" name="partenza" value="${f.partenza || ''}" required></label></div></form>
  <p>Permanenza calcolata: <b id="pm">${f.arrivo && f.partenza ? dwellMinutes(f.arrivo, f.partenza) + ' min' : '—'}</b></p><div id="rerr" class="err"></div><div class="row"><button class="btn" id="rsave">Registra</button></div></section>
  <section class="card"><h2>Percorrenza effettiva, ritardo, congestione, esito</h2><div class="grid"><div><label>Da<select id="pa">${locOpts('', false)}</select></label></div><div><label>A<select id="pb">${locOpts('', false)}</select></label></div><div><label>Minuti effettivi<input type="number" min="1" id="pe"></label></div><div><label>Flusso<select id="pdir"><option value="">non indicato</option><option value="import">IMPORT</option><option value="export">EXPORT</option></select></label></div><div><label>Container<select id="ppv"><option value="">non indicato</option><option value="pieno">pieno</option><option value="vuoto">vuoto</option></select></label></div></div><div class="row"><button class="btn alt" id="psave">Registra percorrenza</button></div>
  <div class="grid" style="margin-top:10px"><div><label>Porto<select id="cp"><option>NA</option><option>SA</option></select></label></div><div><label>Ritardo/attesa extra in porto (min)<input type="number" min="0" id="cm"></label></div></div><div class="row"><button class="btn alt" id="csave">Registra congestione portuale</button></div>
  <div class="grid" style="margin-top:10px"><div><label>Viaggio<select id="xt">${S.trips.map(t => `<option value="${esc(t.id)}">${esc(t.id)} · ${esc(t.cliente)}</option>`).join('')}</select></label></div><div><label>Esito<select id="xe"><option value="riuscita">combinazione riuscita</option><option value="fallita">combinazione fallita</option><option value="ritardo">ritardo / imprevisto</option></select></label></div><div><label>Minuti di ritardo<input type="number" min="0" id="xm" value="0"></label></div></div><div class="row"><button class="btn alt" id="xsave">Registra esito</button></div></section>
  <section class="card"><h2>Ultime registrazioni</h2>${tbl(['ID', 'Tipo', 'Origine', 'Dettaglio', ''], last.map(o => `<tr><td>${esc(o.id)}</td><td>${esc(o.tipo)}</td><td><span class="tag ${o.origine === 'reale' ? 'ok' : 'warn'}">${esc(o.origine)}</span></td><td>${o.tipo === 'permanenza' ? esc(o.cliente + ' · ' + o.op + ' · ' + o.arrivo + '→' + o.partenza + ' = ' + o.min + ' min' + (o.corretto ? ' (corretta)' : '')) : esc(JSON.stringify({ a: o.a, b: o.b, effettivi: o.effettivi, minuti: o.minuti, esito: o.esito, porto: o.porto }))}</td><td>${o.tipo === 'permanenza' ? `<button class="btn alt" data-cor="${esc(o.id)}">Correggi</button> ` : ''}<button class="btn alt" data-rm="${esc(o.id)}">Annulla</button></td></tr>`))}</section>`;
}
function bindReg() {
  const rd = () => Object.fromEntries(new FormData($('#rf')));
  $('#rf').onchange = e => {
    form.reg = rd();
    if (e.target.name === 'trip' && form.reg.trip) { const t = TF(x => x.id === form.reg.trip); if (t) form.reg = { ...form.reg, cliente: t.cliente, sito: t.destinazione, op: t.operazione || 'scarico', data: t.data, formato: t.formato }; }
    render();
  };
  const done = m => { flash = m; render(); };
  $('#rsave').onclick = async () => {
    const f = rd(); try {
      const t = TF(x => x.id === f.trip), pred = S.plan?.byDriver.flatMap(b => b.ev.per).find(p => p.id === f.trip)?.dwell ?? null;
      await MEM.registerDwell({ ...f, origine: origin(), prevista: pred }); form.reg = {}; done('Permanenza registrata in memoria (' + origin() + ').');
    } catch (e) { $('#rerr').textContent = e.message; }
  };
  $('#psave').onclick = async () => { const a = $('#pa').value, b = $('#pb').value, e = +$('#pe').value, prev = travel(makeEnv(S.locations, S.tt), a, b); if (!e || prev == null) return $('#rerr').textContent = 'Percorrenza prevista non definita o minuti mancanti.'; await MEM.add({ tipo: 'percorrenza', origine: origin(), a, b, previsti: prev, effettivi: e, dir: $('#pdir').value || undefined, pienoVuoto: $('#ppv').value || undefined }); done('Percorrenza registrata.'); };
  $('#csave').onclick = async () => { await MEM.add({ tipo: 'ritardo', origine: origin(), causa: 'porto', porto: $('#cp').value, minuti: +$('#cm').value || 0 }); done('Congestione registrata.'); };
  $('#xsave').onclick = async () => { const t = TF(x => x.id === $('#xt').value); if (!t) return; const e = $('#xe').value; if (e === 'ritardo') await MEM.add({ tipo: 'ritardo', origine: origin(), causa: 'altro', tripId: t.id, minuti: +$('#xm').value || 0 }); else await MEM.add({ tipo: 'combinazione', origine: origin(), firma: `${t.tipo}|${t.ritiro}>${t.destinazione}`, esito: e, tripId: t.id }); done('Esito registrato.'); };
  document.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { await MEM.remove(b.dataset.rm); done('Registrazione annullata (storico conservato).'); });
  document.querySelectorAll('[data-cor]').forEach(b => b.onclick = async () => { const a = prompt('Nuovo orario di arrivo (HH:MM), vuoto = invariato'), p = prompt('Nuovo orario di partenza (HH:MM), vuoto = invariato'); try { await MEM.correct(b.dataset.cor, { ...(a ? { arrivo: a } : {}), ...(p ? { partenza: p } : {}) }); done('Correzione registrata.'); } catch (e) { $('#rerr').textContent = e.message; } });
}
function clienti() {
  const names = [...new Set([...S.trips.map(t => t.cliente), ...S.locations.filter(l => l.cliente).map(l => l.cliente)])].sort((a, b) => a.localeCompare(b, 'it'));
  const pro = (S.cfg.clientiProlungati || ['ACTION', 'MONDO CONVENIENZA']);
  const sedi = tab === 'clienti', L = S.locations.filter(l => l.tipo === 'cliente').slice(0, 500);
  return `${flashMsg()}<input id="q-cli" class="q6" type="search" placeholder="Cerca cliente, città o indirizzo…" autocomplete="off" aria-label="Cerca cliente">
  <section class="card dtb"><h2>${sedi ? 'Stabilimenti' : 'Anagrafica clienti'}</h2>${tb6(sedi ? ['Stabilimento', 'Cliente', 'Indirizzo', 'Origine', 'Stato'] : ['Cliente', 'Stabilimento', 'Tariffa', 'Origine', 'Stato'], L.map(l => { const tf = siteTariff(l, S.live?.idx), or = l.fonte === 'lts' ? chip6('te', 'LTS') : chip6('gy', 'Manuale'), b = v => `<td><b>${esc(v || '—')}</b></td>`, c = v => `<td>${esc(v || '—')}</td>`; return `<tr data-q="${esc(nz([l.cliente, l.nome, l.citta, l.indirizzo].join(' ')))}">${sedi ? b(l.nome) + c(l.cliente) + c([l.indirizzo, l.citta].filter(Boolean).join(', ')) : b(l.cliente) + c(l.citta ? 'Sede ' + l.citta : l.nome) + `<td>${tf == null ? '—' : eur(tf)}</td>`}<td>${or}</td><td>${tf == null ? '<span class="stb wa" title="Tariffa LTS mancante">Da completare</span>' : chip6('ok', 'Attivo')}${l.fonte === 'lts' ? '' : ` <button class="lnk" data-site="${esc(l.id)}" aria-label="Modifica ${esc(l.nome)}">Modifica</button>`}</td></tr>`; }), 'Nessun cliente: importali da LTS o inseriscili qui sotto.')}</section>
  <section class="card"><h2>Compagnie e informazioni cliente</h2><p class="s6">Ricerca compagnie, tariffe, sedi e tempi medi registrati</p><p class="ch6">${chip6('te', 'Origine LTS · sola lettura')}${chip6('gy', 'Modifica solo dati manuali')}</p></section>
  <section class="card"><h2>${form.site ? 'Modifica stabilimento' : 'Nuovo cliente o stabilimento'}</h2><p class="note">Clienti, stabilimenti e tariffe arrivano da LTS Registro Viaggi (sola lettura); quelli inseriti a mano si modificano qui. Porti e Terminal hanno sezioni dedicate.</p>
  <form id="sf" class="grid" novalidate><input type="hidden" name="id" value="${esc(form.site || '')}"><div><label>Cliente<input name="cliente" value="${esc(S.locations.find(l => l.id === form.site)?.cliente || '')}" autocomplete="off"></label></div><div><label>Città<input name="citta" value="${esc(S.locations.find(l => l.id === form.site)?.citta || '')}" autocomplete="off"></label></div><div><label>Indirizzo<input name="indirizzo" value="${esc(S.locations.find(l => l.id === form.site)?.indirizzo || '')}" autocomplete="off"></label></div></form><div id="se" class="err" role="alert"></div><div class="row"><button class="btn ok" id="s-save" type="button">${form.site ? 'Salva modifiche' : 'Aggiungi stabilimento'}</button>${form.site ? '<button class="btn alt" id="s-x" type="button">Annulla modifica</button>' : ''}</div></section>
  <details class="card" id="adv-cli"><summary><b>Permanenza, clienti prolungati e tariffe</b> <small class="note">statistiche apprese</small></summary>${tariffe53()}<section class="card"><h2>Anagrafica clienti e tempi di permanenza</h2>${tbl(['Cliente', 'Op.', 'n', 'Media', 'Min', 'Max', 'Mediana', 'P80', 'P90', '% prolungate', 'Attendibilità'], names.slice(0, 200).flatMap(n => MEM.statsFor(n).filter(s => s.n).map(s => `<tr><td>${esc(n)}</td><td>${s.op}</td><td>${s.n}</td><td>${s.media}</td><td>${s.min}</td><td>${s.max}</td><td>${s.mediana}</td><td>${s.p80}</td><td>${s.p90}</td><td>${(s.freqProlungate * 100).toFixed(0)}%</td><td><span class="tag ${s.attendibilita === 'alta' ? 'ok' : 'warn'}">${s.attendibilita}</span></td></tr>`)), 'Nessuna permanenza registrata (' + (live() ? 'reale' : 'simulata') + ').')}
  <p class="note">Statistiche pesate sulla recenza (emivita 90 giorni). Origine usata: solo reale.</p></section>
  <section class="card"><h2>Clienti a permanenza prolungata (validazione progressiva)</h2>${tbl(['Cliente', 'Registrazioni', 'Stato'], pro.map(c => { const s = MEM.statsFor(c), n = s.reduce((a, x) => a + (x.n || 0), 0); return `<tr><td>${esc(c)}</td><td>${n}</td><td>${n >= 15 ? '<span class="tag ok">validato</span>' : n >= 5 ? '<span class="tag warn">in validazione</span>' : '<span class="tag bad">non validato: si usa il valore predefinito</span>'}</td></tr>`; }))}</section>
</details>`;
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
  return `<section class="card"><h2>Profilo della memoria (account)</h2><p class="note">Ogni account e profilo ha un archivio separato su questo dispositivo (viaggi, programmazioni, memoria, backup, code). Profilo attivo: <b>${esc(PROFILE || 'predefinito')}</b>. Non è un controllo di accesso: protegge solo dalla mescolanza dei dati tra account.</p><div class="row"><input id="pf" placeholder="es. mario-rossi (lettere, numeri, - _)" value="${esc(PROFILE)}"><button class="btn" id="pf-go">Passa al profilo</button></div></section>`+`<section class="card"><h2>Memoria logistica — REALE</h2><div class="kpis">${kpi(m.totale, 'osservazioni attive')}${Object.entries(m.perTipo).map(([t, c]) => kpi(Object.values(c).reduce((a, b) => a + b, 0), t + ' (' + Object.entries(c).map(([o, n]) => o + ' ' + n).join(', ') + ')')).join('')}</div>
  <p class="note">Dati reali, pubblici, stime e simulazioni sono sempre distinti per origine; le stime usate dal motore provengono solo da: dati reali. La memoria persiste in IndexedDB (database dedicato) anche dopo gli aggiornamenti della PWA${navigator.storage?.persist ? '' : ' — persistenza non garantita su questo browser'}.</p>
  ${MEM.contaminati() ? `<p><span class="tag bad">${MEM.contaminati()} osservazioni con origine non ammessa: escluse dall’apprendimento</span></p>` : ''}${legacy ? `<p class="note">Su questo dispositivo esiste una memoria dimostrativa precedente (${legacy} osservazioni simulate): è isolata, non viene mai letta né mescolata. <button class="btn alt sm" id="leg-del">Eliminala</button></p>` : ''}
  <h2 style="margin-top:12px">Accuratezza delle previsioni</h2>${m.accuratezza ? `<p>Permanenze: n=${m.accuratezza.n}, errore medio assoluto ${m.accuratezza.mae} min, distorsione ${m.accuratezza.bias} min (previsto − reale).</p>` : '<p class="note">Nessuna previsione ancora confrontata con un risultato reale.</p>'}
  <h2>Ricorrenze rilevate</h2>${tbl(['Cliente|giorno(0=dom)|fascia', 'n', '% prolungate'], m.ricorrenze.map(r => `<tr><td>${esc(r.chiave)}</td><td>${r.n}</td><td>${(r.freqProlungate * 100).toFixed(0)}%</td></tr>`), 'Nessuna ricorrenza con dati sufficienti (n≥3).')}</section>`;
}
const nv = v => (v == null ? '<span class="tag">non valutabile</span>' : esc(v));
const attTag = a => `<span class="tag ${a === 'alta' ? 'ok' : a === 'media' ? 'warn' : a === 'bassa' ? 'warn' : ''}">${esc(a)}</span>`;
const apprCtx = () => ({ locations: S.locations, byNum: byNum(), carrierAllows, navi: NAVI(), isOpen, drivers: S.drivers, cfg: cfgEff(), evaluate: (d, seq) => evaluate(d, seq.map(normalizeTrip), env(), cfgEff()), validate: t => validateTrip(normalizeTrip(t), env()).map(e => e[1]) });
const apprTrips = () => { const m = {}; for (const b of S.plan?.byDriver || []) for (const t of b.trips) m[t.id] = b.driver.id; return PT().map(t => ({ ...t, autista: m[t.id] })); };
function appr() {
  const l = learn48(MEM), st = compare48(MEM, apprTrips(), apprCtx()), tot = totaleRisparmio(st), nm = id => esc(S.locations.find(x => x.id === id)?.nome || id), done = completate48(MEM, S.trips, apprCtx());
  const rows = (arr, f) => arr.map(f), li = x => x.length ? `<ul>${x.map(y => `<li>${esc(y)}</li>`).join('')}</ul>` : '';
  return `${flashMsg()}<section class="card" id="ap-head"><h2>Apprendimento logistico continuo</h2><p class="note">Impara solo da dati reali verificati della memoria logistica di questo dispositivo (IndexedDB). Dato mancante = “non valutabile”, mai zero. Le proposte non vengono applicate né approvate automaticamente; gli esiti si registrano solo a viaggi completati.</p>
  <div class="kpis">${kpi(l.sezioni.clienti, 'permanenze cliente')}${kpi(l.sezioni.strutture, 'attese terminal/depositi')}${kpi(l.km.n, 'percorrenze con km')}${kpi(l.sezioni.combinazioni, 'esiti strategie')}${kpi(l.escluse, 'osservazioni escluse (non reali)')}${kpi(tot.km == null ? 'n.v.' : tot.km + ' km', 'vuoto evitabile stimato (incrementale, strategie selezionate' + (tot.kmIpotetico != null ? '; ipotetico escluso: ' + tot.kmIpotetico + ' km' : '') + ')')}</div></section>
  <section class="card" id="ap-str"><h2>Strategie a confronto (${st.length})</h2>${st.length ? `<div class="cards">${st.map(s => `<div class="cardsel st-${s.selezionata ? 'ok' : s.proponibile ? 'warn' : 'bad'}" data-str="${esc(s.id)}"><h3>${esc(s.etichetta)}</h3><p><b>Motivazione.</b> ${esc(s.motivazione)}</p><p><b>Risparmio.</b> ${s.risparmioKm == null ? '<span class="tag">non valutabile</span>' : '<span class="tag ' + (s.risparmioTipo === 'stimato' ? 'ok' : 'warn') + '">' + esc(s.risparmioTipo) + '</span> ' + esc(s.risparmioKm) + ' km a vuoto' + (s.calibrazione ? ' (atteso ' + esc(s.risparmioAtteso) + ' km, calibrato su ' + s.calibrazione.n + ' esiti)' : '')} <span class="note">${esc(s.risparmioCalc)}</span></p><p><b>Attendibilità.</b> ${attTag(s.attendibilita)} storico: ${esc(s.storico)}${s.storicoDettaglio.n ? ` (${esc(s.storicoDettaglio.livello)}, n=${s.storicoDettaglio.n})` : ''}</p><p><b>Verifiche.</b> Puntualità: ${esc(s.puntualita)}. Cut-off: ${esc(s.cutoff)}. Equità: ${esc(s.equita)}.</p>${s.mancanti.length ? '<p><b>Evidenze mancanti.</b></p>' + li(s.mancanti) : ''}${s.blocchi.length ? '<p><b>Blocchi.</b></p>' + li(s.blocchi) : ''}<p><b>Vincoli e autorizzazioni.</b></p>${li([...s.autorizzazioni, ...s.vincoli]) || '<ul><li>nessuno</li></ul>'}<p><span class="tag ${s.selezionata ? 'ok' : s.proponibile ? 'warn' : 'bad'}">${s.selezionata ? 'proponibile e selezionata' : s.proponibile ? 'alternativa incompatibile con ' + esc(s.conflitto) : 'non proponibile'}</span> <span class="note">${esc(s.approvazione)}</span></p></div>`).join('')}</div>` : '<p class="note">Nessuna strategia: servono viaggi pianificati concatenabili.</p>'}</section>
  <section class="card" id="ap-km"><h2>Chilometri a pieno e a vuoto</h2><p>A pieno: ${nv(l.km.kmPieno)} · A vuoto: ${nv(l.km.kmVuoto)} · Quota a vuoto: ${nv(l.km.quotaVuoto == null ? null : l.km.quotaVuoto + ' %')} · n=${l.km.n} ${attTag(l.km.attendibilita)}${l.km.senzaKm ? ` <span class="note">${l.km.senzaKm} percorrenze senza km o senza stato pieno/vuoto: escluse</span>` : ''}</p>${tbl(['Tratta (direzione)', 'Stato', 'Km (mediana)', 'n'], rows(l.km.direzionali.slice(0, 40), d => `<tr><td>${nm(d.a)} → ${nm(d.b)}</td><td>${esc(d.pienoVuoto)}</td><td>${d.km}</td><td>${d.n}</td></tr>`), 'Nessuna percorrenza con km e stato.')}</section>
  <section class="card" id="ap-cli"><h2>Clienti e stabilimenti: tempi effettivi</h2>${tbl(['Cliente', 'Stabilimenti', 'Carico (media/P80, n)', 'Scarico (media/P80, n)', 'Attendibilità'], rows(l.clienti.slice(0, 100), c => `<tr><td>${esc(c.cliente)}</td><td>${c.siti}</td><td>${c.carico.media == null ? 'n.v.' : c.carico.media + ' / ' + c.carico.p80} (${c.carico.n})</td><td>${c.scarico.media == null ? 'n.v.' : c.scarico.media + ' / ' + c.scarico.p80} (${c.scarico.n})</td><td>${attTag(c.carico.attendibilita)} ${attTag(c.scarico.attendibilita)}</td></tr>`), 'Nessuna permanenza reale registrata.')}</section>
  <section class="card" id="ap-str2"><h2>Terminal pieni, depositi vuoti e formati</h2>${tbl(['Struttura', 'Flusso', 'Attesa media / P80 (min)', 'n', 'Attendibilità'], rows(l.strutture, s => `<tr><td>${esc(s.etichetta)}</td><td>${s.dir.toUpperCase()}</td><td>${s.media == null ? 'n.v.' : s.media + ' / ' + s.p80}</td><td>${s.n}</td><td>${attTag(s.attendibilita)}</td></tr>`))}${tbl(['Formato', 'Permanenza media / P80 (min)', 'n', 'Attendibilità'], rows(l.formati, f => `<tr><td>${esc(f.chiave)}</td><td>${f.media} / ${f.p80}</td><td>${f.n}</td><td>${attTag(f.attendibilita)}</td></tr>`), 'Nessun formato registrato.')}<p>Sgancio/aggancio: ${l.sgancio.media == null ? 'non valutabile' : l.sgancio.media + ' min (n=' + l.sgancio.n + ')'} ${attTag(l.sgancio.attendibilita)}</p></section>
  <section class="card" id="ap-hist"><h2>Strategie riuscite e inefficienti</h2>${tbl(['Dimensione', 'Valore', 'n', 'Riuscite', 'Inefficienti', 'Km a vuoto', 'Esito'], rows(l.dettaglio, s => `<tr><td>${esc(s.dim)}</td><td>${nm(s.valore)}</td><td>${s.n}</td><td>${s.riuscite}</td><td>${s.inefficienti}</td><td>${nv(s.kmVuoto)}</td><td><span class="tag ${s.esito === 'riuscita' ? 'ok' : s.esito === 'inefficiente' ? 'bad' : 'warn'}">${esc(s.esito)}</span> ${attTag(s.attendibilita)}</td></tr>`), 'Nessun esito reale registrato.')}
  <h3 class="l">Registra l’esito reale (solo viaggi completati)</h3>${done.length ? `<form id="ap-f" class="grid"><div><label>Coppia di viaggi<select name="id">${done.map(d => `<option value="${esc(d.id)}"${d.registrata || d.lts || d.conflitto || d.tipo === 'riuso_non_autorizzato' ? ' disabled' : ''}>${esc(d.id)} — ${esc(LABEL48[d.tipo])} eseguita${d.registrata ? ' (già registrato)' : d.lts ? ' (dati LTS: non salvabile)' : d.conflitto ? ' (' + esc(d.conflitto) + ')' : d.tipo === 'riuso_non_autorizzato' ? ' (non autorizzato)' : ''}</option>`).join('')}</select></label></div><div><label>Autista esecutore<select name="autista">${S.drivers.map(x => { const lt = isLtsDriver(x, S.locations); return `<option value="${esc(x.id)}"${lt ? ' disabled' : ''}>${esc(x.nome)}${lt ? ' (dati LTS: non salvabile)' : ''}</option>`; }).join('')}</select></label></div><div><label>Esito reale<select name="esito"><option value="riuscita">riuscita</option><option value="inefficiente">inefficiente</option></select></label></div><div><label>Km a vuoto effettivi (vuoto = non noti)<input name="km" type="number" min="0" step="0.1"></label></div><div><label>Risparmio reale km (negativo = perdita; vuoto = non noto)<input name="rr" type="number" step="0.1"></label></div><div><label>Risparmio stimato km (vuoto = non noto)<input name="rs" type="number" min="0" step="0.1"></label></div></form><div id="ap-err" class="err"></div><div class="row"><button class="btn alt" id="ap-save">Registra esito reale</button></div>` : '<p class="note">Nessuna coppia di viaggi completati e concatenabili.</p>'}</section>`;
}
function bindAppr() {
  const b = $('#ap-save'); if (!b) return;
  b.onclick = async () => {
    b.disabled = true; const f = Object.fromEntries(new FormData($('#ap-f')));
    try { await registraEsito(MEM, { id: f.id, esito: f.esito, autista: f.autista, risparmioReale: f.rr === '' ? null : f.rr, risparmioStimato: f.rs === '' ? null : f.rs, kmVuoto: f.km === '' ? null : f.km }, { trips: S.trips, ...apprCtx() }); flash = 'Esito registrato nella memoria logistica.'; render(); } catch (e) { b.disabled = false; $('#ap-err').textContent = e.message; }
  };
}
function stat() {
  const p = S.plan, k = p?.kpi, a = MEM.accuracy();
  return `<section class="card"><h2>Statistiche</h2>${p ? `<div class="kpis">${kpi(k.assigned + '/' + k.trips, 'assegnati')}${kpi(k.pairs, 'abbinamenti')}${kpi((k.emptyMin / 60).toFixed(1) + ' h', 'vuoto')}${kpi((k.waitMin / 60).toFixed(1) + ' h', 'attese')}${kpi('±' + k.stdEarn.toFixed(2) + ' €', 'equità economica (dev. std.)')}${kpi('±' + k.stdHours.toFixed(2) + ' h', 'equità impegno')}${kpi(k.atRisk, 'a rischio ritardo')}${kpi(k.learnedDwell, 'permanenze apprese')}</div>` : '<p class="note">Nessuna programmazione.</p>'}<p>Previsione permanenze: ${a ? a.n + ' confronti, errore medio ' + a.mae + ' min' : 'nessun confronto reale ancora disponibile'}.</p>
  <p class="note">Programmazione prevista vs risultati reali: si alimenta registrando arrivo e partenza dei viaggi pianificati.</p></section>`;
}
const PWA = initPwa(window, () => { if (typeof tab !== 'undefined' && tab === 'bk') render(); });
function bk() {
  const ps = PWA.state();
  return `${flashMsg()}<section class="card" id="pwa"><h2>Installazione app</h2><p id="pwa-st" data-state="${ps}">${esc(PWA_LABEL[ps])}</p>${ps === 'installabile' ? '<div class="row"><button class="btn" id="pwa-go">Installa</button></div>' : ''}<p class="note">Lo stato si legge dal browser ogni volta: nessun dato viene salvato per ricordare l’installazione. I dati locali restano dopo disinstallazione e reinstallazione.</p></section><section class="card"><h2>Memoria logistica</h2><div class="row"><button class="btn" id="mx">Esporta memoria (JSON)</button><button class="btn alt" id="ms">Crea versione</button></div>
  <div class="row"><input type="file" id="mi" accept="application/json"><label><input type="radio" name="mm" value="merge" checked> unisci</label><label><input type="radio" name="mm" value="replace"> sostituisci</label><button class="btn alt" id="mgo">Importa</button></div><div id="berr" class="err"></div>
  <h2 style="margin-top:12px">Versioni</h2><div id="vers" class="note">Caricamento…</div></section>
  <section class="card" id="wk"><h2>Dati di lavoro</h2><p class="note">Viaggi, autisti inseriti a mano, anagrafiche, orari e impostazioni si salvano automaticamente su questo dispositivo (IndexedDB) e restano dopo ricarica, chiusura del browser, aggiornamento dell’app e senza connessione. I dati provenienti da LTS (soggetti a revoca della sessione) non vengono salvati: si ricaricano dal collegamento LTS.</p>
  <p id="wk-info" class="note">${SES.st.msg ? esc(SES.st.msg) + ' · ' : ''}${SES.st.err ? esc(SES.st.err) : SES.st.saved ? 'Ultimo salvataggio: ' + esc(SES.st.saved.slice(0, 19).replace('T', ' ')) + ' · ' + (() => { const c = wkCount(wkSnap(S)); return c.viaggi + ' viaggi, ' + c.autisti + ' autisti, ' + c.strutture + ' strutture'; })() : 'Nessun salvataggio ancora.'}</p>
  <div class="row"><button class="btn" id="wk-exp">Esporta dati di lavoro</button><button class="btn alt" id="wk-prev">Ripristina salvataggio precedente</button><button class="btn alt" id="wk-ne">Ripristina ultimo salvataggio con dati</button><button class="btn alt" id="wk-prof">Recupera autisti dai profili salvati</button></div>
  <div class="row"><input type="file" id="wk-file" accept="application/json"><button class="btn alt" id="wk-imp">Importa (aggiunge, non sovrascrive)</button></div></section>
  <section class="card" id="hm60"><h2>Stato di salute e backup locali</h2><p class="note">Controlla archivio, memoria, sincronizzazione e programmazione. Nel registro delle anomalie restano solo area, codice e conteggio (nessun dato di lavoro). Ogni backup locale è verificato con somma di controllo e il ripristino conserva lo stato attuale come backup.</p>
  <div class="row"><button class="btn" id="hm-run">Esegui diagnosi</button></div>${HM ? `<ul id="hm-out">${HM.d.controlli.map(c => `<li class="${c.ok ? 'ok' : 'warn'}">${esc(c.area)} · ${esc(c.codice)}${c.n ? ' (' + c.n + ')' : ''}: ${c.ok ? 'ok' : 'anomalia'}</li>`).join('')}</ul><p class="note" id="hm-stato">Esito: ${esc(HM.d.stato)} · anomalie registrate: ${HM.log}</p>${HM.bk.length ? `<ul id="hm-bk">${HM.bk.map(b => `<li>${esc(new Date(b.t).toISOString().slice(0, 19).replace('T', ' '))} · ${esc(b.motivo)} · ${b.viaggi} viaggi <button class="btn alt" data-rb="${b.i}">Ripristina</button></li>`).join('')}</ul>` : '<p class="note">Nessun backup locale ancora.</p>'}` : ''}</section>`;
}
let HM = null;
function bindBk() {
  { const b = $('#hm-run'); if (b) b.onclick = async () => { try { const d = await diagnosi({ S, archivio: SES.archivio, core: SES.core, MEM }); await registraAnomalie(SES.core, d); HM = { d, bk: (await elencaBackup(SES.core)).reverse(), log: (await leggiRegistro(SES.core)).length }; } catch (e) { flash = 'Diagnosi non riuscita: ' + e.message; } render(); }; }
  document.querySelectorAll('[data-rb]').forEach(b => { b.onclick = async () => { if (!confirm('Ripristinare questo backup? Lo stato attuale viene conservato come backup.')) return; try { await SES.flush(); await rollback(SES.core, +b.dataset.rb, { revAtteso: SES.archivio.cache.rev }); location.reload(); } catch (e) { flash = 'Ripristino non riuscito: ' + e.message; render(); } }; });
  const pg = $('#pwa-go'); if (pg) pg.onclick = async () => { await PWA.install(); render(); };
  const dl = (name, text) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  $('#mx').onclick = () => dl('memoria-logistica-reale.json', MEM.exportJSON());
  const done = m => { flash = m; invalidatePlan(); SES.flush().then(render); };
  $('#wk-exp').onclick = () => dl('dati-di-lavoro.json', JSON.stringify(wkSnap(S)));
  const rec = chiave => async () => { const sn = SES.work && await wkCarica(SES.work, chiave); if (!wkHa(sn)) { flash = 'Nessun salvataggio con dati da ripristinare.'; return render(); } wkRip(S, sn); done('Dati ripristinati (aggiunti a quelli presenti): ' + wkCount(sn).viaggi + ' viaggi, ' + wkCount(sn).autisti + ' autisti.'); };
  $('#wk-prev').onclick = rec('prev'); $('#wk-ne').onclick = rec('nonvuoto');
  $('#wk-imp').onclick = async () => { const f = $('#wk-file').files[0]; if (!f) return; try { const sn = wkSan(JSON.parse(await f.text())); if (!sn) throw new Error('formato non riconosciuto'); wkRip(S, sn); done('Dati importati: ' + wkCount(sn).viaggi + ' viaggi, ' + wkCount(sn).autisti + ' autisti.'); } catch (e) { flash = 'Importazione non riuscita: ' + e.message; render(); } };
  $('#wk-prof').onclick = () => { const used = new Set(S.drivers.map(d => d.id)), r = autistiDaProfili(MEM.catalog('profilo', 'did'), S.drivers).map(d => { let n = 1, id = d.id; while (used.has(id)) id = 'R' + String(++n + 50).padStart(2, '0'); used.add(id); return { ...d, id }; }); S.drivers.push(...r); done(r.length ? r.length + ' autisti recuperati dai profili (solo nome normalizzato, controllare i dati).' : 'Nessun autista da recuperare.'); };
  $('#ms').onclick = async () => { await MEM.snapshot('manuale ' + new Date().toISOString().slice(0, 16)); flash = 'Versione creata.'; render(); };
  $('#mgo').onclick = async () => { const f = $('#mi').files[0]; if (!f) return; try { const n = await MEM.importJSON(await f.text(), document.querySelector('[name=mm]:checked').value); flash = 'Memoria importata: ' + n + ' osservazioni (versione precedente salvata).'; render(); } catch (e) { $('#berr').textContent = e.message; } };
  MEM.versions().then(v => { const el = $('#vers'); if (!el) return; el.innerHTML = v.length ? tbl(['Versione', 'Etichetta', 'Data', 'Osservazioni', ''], v.reverse().map(x => `<tr><td>${esc(x.id)}</td><td>${esc(x.label)}</td><td>${esc(new Date(x.ts).toLocaleString('it-IT'))}</td><td>${x.n}</td><td><button class="btn alt" data-rv="${esc(x.id)}">Ripristina</button></td></tr>`)) : 'Nessuna versione.'; document.querySelectorAll('[data-rv]').forEach(b => b.onclick = async () => { if (confirm('Ripristinare questa versione? Lo stato attuale viene salvato prima.')) { await MEM.restore(b.dataset.rv); flash = 'Versione ripristinata.'; render(); } }); });
}

function aut6() {
  const g = dashDay(), d = dayIndex(g), E = comp6(), lib = driversFree(S.drivers, g), p = S.plan;
  return `${k46([['Autisti totali', S.drivers.length, 'Flotta'], ['Disponibili', lib.length, esc(dashLab(g))], ['Indisponibili', S.drivers.length - lib.length, 'Da pianificare'], ['In obiettivo', E.ok ?? '—', 'Compensi stimati']])}
  <section class="card dtb"><h2>Autisti e disponibilità</h2>${tb6(['Autista', 'Disponibilità', 'Viaggi', 'Compenso stimato', 'Stato'], E.L.map(({ a, v }) => { const ok = lib.includes(a), n = p?.byDriver.find(b => b.driver.id === a.id)?.ev.per.filter(x => Math.floor(x.begin / 1440) === d).length ?? 0; return `<tr><td><b>${esc(a.nome)}</b></td><td>${ok ? chip6('ok', 'Disponibile') : chip6('gy', 'Indisponibile')}</td><td>${n || '—'}</td><td>${n ? eur0(v) : '—'}</td><td>${!ok ? chip6('gy', 'Assente') : !n ? chip6('wa', 'Da assegnare') : v >= E.t ? chip6('te', 'Assegnato') : chip6('wa', 'Da riequilibrare')}</td></tr>`; }), 'Nessun autista: aggiungilo qui sotto o importa da LTS.')}</section>
  <button type="button" class="card lk6" data-nav="genera"><h2>Gestisci turni e indisponibilità</h2></button>`;
}
function autisti() {
  const ed = form.drvEdit && S.drivers.find(d => d.id === form.drvEdit), ep = ed ? parts(ed) : { nomeP: '', cognome: '' }, lts = !!ed && (ed.fonte === 'lts' || !!ed.ref);
  return `${flashMsg()}<section class="card" id="drv"><h2>${ed ? 'Modifica autista' : 'Nuovo autista'} · Autisti (${S.drivers.length})</h2>
  <form id="df" class="dform" novalidate><input type="hidden" name="id" value="${esc(ed?.id ?? '')}">
  <label>Nome<input name="nome" value="${esc(ep.nomeP)}" autocomplete="off"${lts ? ' readonly' : ''}></label><label>Cognome<input name="cognome" value="${esc(ep.cognome)}" autocomplete="off"${lts ? ' readonly' : ''}></label>
  <label>Mezzo assegnato (targa)<input name="targa" value="${esc(ed?.targa ?? '')}" autocomplete="off" autocapitalize="characters"></label>
  <label>Semirimorchio in dotazione<select name="semirimorchio"><option value="no"${ed && haSemirimorchio(ed) ? '' : ' selected'}>No</option><option value="si"${ed && haSemirimorchio(ed) ? ' selected' : ''}>Sì</option></select></label>
  <div class="row"><button class="btn ok" id="d-add" type="button">Salva</button>${ed ? '<button class="btn alt" id="d-x" type="button">Annulla</button>' : ''}</div><div id="dmsg" class="err" role="alert"></div></form>
  <p class="note">Semirimorchio Sì: l’autista è escluso dai viaggi di sgancio, aggancio e drop &amp; hook. Semirimorchio No: può fare anche le combinazioni di sgancio e aggancio compatibili.${lts ? ' Nome e cognome degli autisti LTS provengono da LTS Registro Viaggi.' : ''}</p>
  <ul class="slist" id="list-d">${S.drivers.map(d => { const p = parts(d), h = d.storico; return `<li><div class="sn"><b>${esc(fullName0(p))}</b><small class="note">${esc(d.targa || 'targa non indicata')} · semirimorchio ${haSemirimorchio(d) ? 'Sì · niente sgancio/aggancio' : 'No'}${h ? ` · LTS ${esc(h.mese ?? '')}: ${h.mediaGiorno != null ? h.mediaGiorno.toFixed(2) + ' €/giorno' : 'n.d.'} · ${h.giorni} giorni · ${h.totale.toFixed(2)} €${h.tariffeMancanti ? ' · tariffe mancanti ' + h.tariffeMancanti : ''}` : d.ref ? ' · storico LTS non disponibile' : ''}</small></div><div class="row"><button type="button" class="btn alt sm" data-ed="${esc(d.id)}">Modifica</button><button type="button" class="btn alt sm" data-del="${esc(d.id)}">Elimina</button></div></li>`; }).join('') || '<li class="note">Nessun autista: aggiungilo qui o importa da LTS.</li>'}</ul></section>
  <details class="card adv" id="adv-drv"><summary><b>Configurazioni avanzate</b> <small class="note">base, formati e compagnie — dati invariati</small></summary><section class="card"><p class="note">Formati: elenco separato da virgola. Compagnie: vuoto = tutte, altrimenti solo quelle elencate.</p><div class="tw"><table><thead><tr><th>ID</th><th>Autista</th><th>Base</th><th>Formati</th><th>Compagnie ammesse</th></tr></thead><tbody>
  ${S.drivers.map((d, i) => `<tr><td>${esc(d.id)}</td><td>${esc(d.nome)}</td><td><select data-d="${i}" data-f="base">${locOpts(d.base)}</select></td><td><input data-d="${i}" data-f="formati" value="${esc(d.formati.join(','))}"></td><td><input data-d="${i}" data-f="compagnie" value="${esc((d.compagnie || []).join(','))}" style="min-width:200px"></td></tr>`).join('')}</tbody></table></div><div id="derr" class="err"></div></section></details>`;
}
const fullName0 = p => [p.nomeP, p.cognome].filter(Boolean).join(' ');
function bindAutisti() {
  const persist = d => saveAut(profilo(d));
  $('#d-add').onclick = async () => {
    const f = Object.fromEntries(new FormData($('#df'))), used = autCat().map(e => e.id), r = buildDriver(S.drivers, f, { editId: f.id || null, usedIds: used }), err = m => { $('#dmsg').textContent = m; };
    if (r.error) return err(r.error);
    if (!f.id) S.drivers.push(r.driver); await persist(r.driver); form.drvEdit = null; invalidatePlan(); collegaStorico(S, today()); flash = 'Autista ' + r.driver.nome + (f.id ? ' aggiornato.' : ' aggiunto.'); render();
  };
  const x = $('#d-x'); if (x) x.onclick = () => { form.drvEdit = null; render(); };
  document.querySelectorAll('#list-d [data-ed]').forEach(b => b.onclick = () => { form.drvEdit = b.dataset.ed; render(); });
  document.querySelectorAll('#list-d [data-del]').forEach(b => b.onclick = async () => {
    const d = S.drivers.find(i => i.id === b.dataset.del); if (!d) return;
    if (d.fonte === 'lts') return ($('#dmsg').textContent = 'Autista importato da LTS: non eliminabile (verrebbe reimportato).');
    if (!confirm('Eliminare ' + d.nome + '?')) return;
    const rif = riferimenti(d.id, S.trips, S.assign ?? {}); const msg = rif ? 'Autista rimosso dalla programmazione; ' + rif + ' viaggi storici mantengono il riferimento.' : 'Autista eliminato.';
    await saveAut({ id: d.id, eliminato: true, nome: d.nome }); S.drivers = S.drivers.filter(i => i.id !== d.id); for (const k of Object.keys(S.locks ?? {})) if (S.locks[k] === d.id) delete S.locks[k];
    if (form.drvEdit === d.id) form.drvEdit = null; invalidatePlan(); flash = msg; render();
  });
  const adv = $('#adv-drv'); if (adv) adv.ontoggle = () => { form.advDrv = adv.open; };
  $('#view').onchange = e => {
    const el = e.target, i = el.dataset.d; if (i == null) return;
    const d = S.drivers[i], f = el.dataset.f, list = el.value.split(',').map(x => x.trim()).filter(Boolean);
    if (f === 'formati') { if (!list.length || list.some(x => !FORMATI.includes(x))) { $('#derr').textContent = 'Formati ammessi: ' + FORMATI.join(', '); el.value = d.formati.join(','); return; } d.formati = list; }
    else if (f === 'compagnie') d.compagnie = list; else d[f] = el.value;
    $('#derr').textContent = ''; invalidatePlan();
    if (d.ref) (S.priv ||= { loc: {}, tt: {}, prof: {} }).prof[d.id] = { formati: d.formati, compagnie: d.compagnie || [], base: d.base }; else MEM.setCatalog('profilo', 'did', { id: rkey(d.nome), k: rkey(d.nome), formati: d.formati, compagnie: d.compagnie || [], base: rkey(S.locations.find(l => l.id === d.base)?.nome) }, 'reale');
    persist(d);
  };
}

function config() {
  const c = S.cfg, F = (k, l, u = '') => `<div><label>${l}${u ? ' (' + u + ')' : ''}<input type="number" step="any" min="0" data-c="${k}" value="${c[k]}"></label></div>`;
  const W = (k, l) => `<div><label>${l}<input type="number" step="any" min="0" data-w="${k}" value="${c.weights[k]}"></label></div>`;
  return `<section class="card"><h2>Obiettivi economici</h2><div class="grid">${F('targetDay', 'Obiettivo feriale per autista', '€')}${F('targetMonth', 'Obiettivo mensile per autista', '€')}${F('monthDays', 'Giorni lavorativi mensili', 'g')}${F('navettaValue', 'Valore navetta (1 al giorno per autista)', '€')}</div></section>
  <section class="card"><h2>Pesi di bilanciamento</h2><div class="grid">${W('econ', 'Equilibrio economico')}${W('hours', 'Equilibrio ore di impegno')}${W('shortfall', 'Recupero obiettivo')}${W('empty', 'Riduzione guida a vuoto')}${W('wait', 'Riduzione attese')}${W('burden', 'Equità operazioni impegnative')}</div></section>
  <section class="card"><h2>Limiti di guida e riposo (minuti)</h2><div class="grid">${F('maxDrive', 'Guida giornaliera max')}${F('breakAfter', 'Guida continua max')}${F('breakMin', 'Pausa minima')}${F('maxSpan', 'Impegno giornaliero max')}${F('dailyRest', 'Riposo giornaliero')}${F('weekDrive', 'Guida settimanale max')}${F('tolerance', 'Tolleranza appuntamento')}${F('portService', 'Servizio in porto')}${F('serviceDiretto', 'Carico/scarico diretto')}${F('serviceSgancio', 'Sgancio')}</div>
  <p class="note">Valori predefiniti ispirati al Reg. (CE) 561/2006, semplificati: pausa libera = pausa; riposo settimanale e ore di lavoro non di guida non modellati. Non sostituiscono la verifica con il cronotachigrafo.</p></section>
  <section class="card"><h2>Parametri di servizio ${c.svcOk ? '<span class="tag ok">confermati</span>' : '<span class="tag bad">non confermati: blocca la conferma</span>'}</h2><p class="note">Valori di pianificazione proposti dall’app (non dati LTS): conferma o correggi prima di approvare. Gli orari dei porti si inseriscono in Anagrafiche → Terminal e porti (nessun orario presunto).</p><div class="row"><button class="btn alt" id="svc-ok">Confermo i parametri di servizio</button></div></section>
  <section class="card"><h2>Percorrenze tra luoghi (minuti, inserite a mano)</h2><p class="note">Nessuna distanza stimata: cella mancante = percorrenza non definita, i viaggi interessati risultano non assegnabili e la conferma è bloccata.</p>
  <div class="grid"><div><label>Da<input id="tt-a" list="tt-dl" autocomplete="off"></label></div><div><label>A<input id="tt-b" list="tt-dl" autocomplete="off"></label></div><div><label>Minuti<input id="tt-m" type="number" min="0"></label></div></div><datalist id="tt-dl">${S.locations.map(l => `<option value="${esc(l.nome)}">`).join('')}</datalist><div id="tt-err" class="err"></div><div class="row"><button class="btn" id="tt-add">Salva percorrenza</button></div>
  ${tbl(['Da', 'A', 'Minuti', ''], Object.entries(S.tt).flatMap(([a, o]) => Object.entries(o).filter(([b]) => a < b).map(([b, v]) => `<tr><td>${esc(locName(a))}</td><td>${esc(locName(b))}</td><td>${v}</td><td><button class="btn alt sm" data-ttd="${esc(a)}|${esc(b)}">✕</button></td></tr>`)).slice(0, 300), 'Nessuna percorrenza definita.')}</section>
  `;
}
function bindConfig() {
  $('#view').onchange = e => {
    const d = e.target.dataset, v = num(e.target.value); if (v != null && v < 0) return;
    if (d.c) S.cfg[d.c] = v ?? 0;
    else if (d.w) S.cfg.weights[d.w] = v ?? 0;
    if (['serviceDiretto', 'serviceSgancio', 'portService'].includes(d.c)) S.cfg.svcOk = false;
    invalidatePlan();
  };
  $('#svc-ok').onclick = () => { S.cfg.svcOk = true; invalidatePlan(); flash = 'Parametri di servizio confermati.'; render(); };
  const byName = n => S.locations.find(l => rkey(l.nome) === rkey(n));
  $('#tt-add').onclick = async () => {
    const a = byName($('#tt-a').value), b = byName($('#tt-b').value), m = num($('#tt-m').value);
    if (!a || !b || a.id === b.id || m == null || m < 0) return $('#tt-err').textContent = 'Scegli due luoghi diversi dall’elenco e inserisci i minuti.';
    (S.tt[a.id] ||= {})[b.id] = m; (S.tt[b.id] ||= {})[a.id] = m; await ttSave(a.id, b.id, m); invalidatePlan(); render();
  };
  document.querySelectorAll('[data-ttd]').forEach(x => x.onclick = async () => { const [a, b] = x.dataset.ttd.split('|'); delete S.tt[a]?.[b]; delete S.tt[b]?.[a]; await ttSave(a, b, -1); invalidatePlan(); render(); });
}
async function ttSave(a, b, m) { const lts = [a, b].some(i => S.locations.find(l => l.id === i)?.fonte === 'lts'); if (lts) { const P = (S.priv ||= { loc: {}, tt: {}, prof: {} }).tt, k = [a, b].sort().join('|'); if (m < 0) delete P[k]; else P[k] = m; } else await MEM.setCatalog('tratta', 'tid', trattaOf(S, a, b, m), 'reale'); }

const PORT_URLS = { conateco: 'conateco.json', sct: 'sct.json', tfg: 'tfg_schedule.json' };
const PORTI_BASE = 'https://pasqualemilano0-rgb.github.io/LTS-Registro-Viaggi/porti/data/';
let ltsMsg = '', ltsBusy = false, ltsPrev = null, ltsRes = null, loginRetryAt = 0;
let cloudMode = false, cloudSnapshot = null, cloudApplied = false, cloudRetryAt = 0;
const sync = createSync();
const editing = () => !!($('#tf') || vw.edit || vw.panel || document.activeElement?.matches('input, textarea, select:not(#l-per)'));
const pause = (busy = ltsBusy) => suspendReason({ offline: navigator.onLine === false, hidden: document.hidden, editing: editing(), busy });
const per = createPeriodic({ available: () => !pause(), wait: () => cloudMode ? Math.max(0, cloudRetryAt - Date.now()) : sync.info().wait });
const activateLts = async () => { if (SES.st.bloccato) return; try { const r = await SES.passaAccount((await client.provaD1()).userId, () => confirm('Su questo dispositivo ci sono dati locali non assegnati a un account. Assegnarli a questo account? Annulla = l\'account userà un archivio separato; i dati locali restano conservati e assegnabili in seguito.')); if (r?.ricarica) return location.reload(); } catch {} ltsState = 'connesso'; per.start(() => doSync(true)); };
const stamp = () => ({ sig: stateSig(S), t: Date.now(), n: sync.info().syncs });
const ltsStamp = () => { const i = sync.info(); return i.lastOk ? new Date(i.lastOk).toLocaleTimeString('it-IT') : 'mai'; };
const ltsWipe = (why) => {
  if ($('#tf')) form = { ...form, ...Object.fromEntries(new FormData($('#tf'))) };
  per.stop(); sync.wipe(); ltsRes = null; cloudMode = cloudApplied = false; cloudSnapshot = null; cloudRetryAt = 0; ltsBusy = false; client?.abort(); client = null; ltsPrev = null; const info = impWipe(S); ltsState = why; invalidatePlan();
  form = scrubForm(form, info); flash = ''; ltsMsg = ''; selTrip = null; vw.q = ''; vw.edit = null; vw.panel = false;
  vw.sel = new Set([...vw.sel].filter(id => S.trips.some(t => t.id === id))); vw.open = new Set([...vw.open].filter(id => S.trips.some(t => t.id === id)));
  info.drivers.forEach(d => dcOpen.delete(d)); SES.flush().then(() => SES.work && wkRipulisci(SES.work)).catch(() => {});
  for (const id of ['q', 'q2', 'ph', 'pw', 'otp']) { const e = $('#' + id); if (e) e.value = ''; }
  for (const id of ['sr', 'sr2']) { const e = $('#' + id); if (e) { e.hidden = true; e.innerHTML = ''; } }
};
function lts() {
  const L = S.live, c = client?.authenticated;
  const rows = L ? [
    ['Clienti, indirizzi e destinazioni', `${S.locations.filter(l => l.cliente).length} sedi`, 'lts-admin-records · read (archivio autisti, campi minimi)'],
    ['Tariffe e extra', `${L.idx.fares.size} tariffe, ${Object.values(L.idx.extras).filter(v => v != null).length} extra`, 'lts-company-tariffs · list'],
    ['Autisti attivi', `${S.drivers.length}`, 'lts-admin-records · list (telefono scartato)'],
    ['Storico e compensi', L.history ? `${L.history.drivers.length} autisti, media ${L.history.mediaGiornoAutista?.toFixed(2) ?? 'n/d'} €/giorno (${L.history.mese})` : 'non disponibile', 'lts-company-report · overview'],
    ['Porti, terminal, compagnie, depositi', L.ports ? `${L.ports.compagnie.length} compagnie, ${L.ports.depositi.length} depositi` : 'non raggiungibile', 'JSON pubblici porti (Conateco, SCT, TFG)'],
  ].map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join('') : '';
  const badge = ltsState === 'connesso' ? 'ok' : 'warn';
  const disabled = ltsBusy ? ' disabled' : '';
  const testa = `<div class="lts-connect-head">
    <span class="lts-connect-icon" aria-hidden="true">${ico('lock', 24)}</span>
    <div><h2>Collegamento LTS Registro Viaggi</h2><p>Accesso amministratore · Sola lettura</p></div>
    <span class="tag ${badge}">${esc(ltsState)}</span>
  </div>`;
  return `<section class="card lts-connect${c ? '' : ' lts-login'}">
  ${c ? testa : '<header class="lg-hero"><span><img src="icons/lts-logo.png" alt="LTS" width="1000" height="394"></span><b>SMART PLANNING</b><h1>Bentornato</h1></header>'}
  ${c ? `<div class="row"><button class="btn alt" id="l-prev"${cloudMode ? ' hidden' : disabled}>Anteprima importazione</button>
    <button class="btn alt" id="l-out">Esci</button></div>`
    : client ? `<form class="lts-access" id="l-mfa" autocomplete="off">
    <label>Codice Authenticator<input id="otp" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required></label>
    <div class="row"><button class="btn" type="submit" id="l-otp"${disabled}>Verifica codice</button><button type="button" class="btn alt" id="l-out">Annulla accesso</button></div></form>`
    : `<form class="lts-access" id="l-signin" autocomplete="off">
    <div class="lts-access-fields"><label>Numero di telefono<input id="ph" type="tel" placeholder="+39" autocomplete="off" required></label>
    <label>Password<input id="pw" type="password" autocomplete="off" required></label></div>
    <div class="row"><button class="btn" type="submit" id="l-login"${disabled}>Accedi</button></div></form>`}
  <p id="lmsg" role="status">${esc(ltsMsg)}</p>
  ${c ? '' : `<p class="lg-mfa">Accesso protetto · MFA admin</p><p class="lg-ft">Sola lettura dal Registro Viaggi</p><p class="lg-ft"><button class="lnk" type="button" data-nav="sett">← Torna alle impostazioni</button></p>${testa}`}
  <details class="lts-endpoints"><summary>4 endpoint ufficiali preconfigurati</summary>
    <ul>${Object.values(LTS_ENDPOINTS).map(url => `<li><code>${esc(new URL(url).pathname.split('/').pop())}</code></li>`).join('')}</ul>
  </details></section>
  ${cloudCard(c)}
  ${cloudMode ? '' : syncCard(c)}
  ${ltsPrev ? ltsPreview() : ''}
  ${L ? `<section class="card"><h2>Dati recuperati</h2><div class="tw"><table><thead><tr><th>Dato</th><th>Esito</th><th>Fonte</th></tr></thead><tbody>${rows}</tbody></table></div>
  <p class="note"><b>Non presenti in LTS</b> (da inserire a mano, mai stimati): percorrenze tra luoghi, formato container e compagnia per viaggio, orari dei viaggi, formati/compagnie dei mezzi, orari dei terminal, disponibilità autisti, tempi di attesa, navetta (valore candidato: SABATO TRASFERTA = ${navettaCandidate(L.idx) ?? 'n/d'} €, da confermare).</p>
  <div class="row"><button class="btn alt" id="l-nav"${navettaCandidate(L.idx) == null ? ' disabled' : ''}>Usa SABATO TRASFERTA come valore navetta</button></div></section>` : ''}`;
}
function cloudCard(c) {
  const info = cloudSnapshot?.info;
  const last = info?.lastOk ? new Date(info.lastOk).toLocaleString('it-IT') : '—';
  const status = !info ? 'Da verificare' : !info.enabled ? 'Disattivata' : !info.lastOk ? 'In attesa del primo ciclo'
    : info.anomaly || Date.now() - Date.parse(info.lastOk) > 1800000 ? 'Attenzione' : 'Aggiornata';
  const memory = cloudSnapshot?.memory ?? [];
  return `<section class="card"><h2>Sincronizzazione cloud</h2>
  <div class="lts-sync-status"><span>Job Supabase <b>${esc(status)}</b></span><span>Ultimo ciclo riuscito <b>${esc(last)}</b></span></div>
  ${info?.anomaly ? `<p class="err">Anomalia del job · ${esc(info.anomaly)}</p>` : ''}
  <p class="note">Il job Supabase è indipendente dall’accesso amministratore.</p>
  ${c ? `<div class="row"><button id="l-cloud-mode" class="btn alt"${ltsBusy ? ' disabled' : ''}>${cloudMode ? 'Torna al lettore diretto' : 'Usa lettore cloud'}</button>
    ${cloudMode ? `<button id="l-cloud-read" class="btn"${ltsBusy ? ' disabled' : ''}>Aggiorna dati cloud</button>` : ''}</div>` : ''}
  ${memory.length ? `<h3>Memoria logistica · viaggi registrati negli ultimi 90 giorni</h3>${tbl(['Località', 'Viaggi', 'Giorni osservati', 'Affidabilità frequenza', 'Permanenze misurate', 'Permanenza mediana (min)'], cloudCoverage(MEM, memory, S.locations).map(row => `<tr><td>${esc(row.city)}</td><td>${row.trips}</td><td>${row.days}</td><td>${esc(row.frequenza)}</td><td>${row.misure}</td><td>${esc(row.permanenzaMediana)}${row.daRaccogliere ? ' · da raccogliere' : ''}</td></tr>`))}<p class="note">Il cloud fornisce solo frequenze. Le permanenze vengono dalla memoria locale reale (minimo 3 misure); senza misure restano «non valutabile».</p>` : ''}
  </section>`;
}
function clearCloudImport() {
  if (!cloudApplied) return;
  if ($('#tf')) form = { ...form, ...Object.fromEntries(new FormData($('#tf'))) };
  form = scrubForm(form, impWipe(S));
  cloudApplied = false;
  invalidatePlan();
}
async function refreshCloud(auto = false) {
  const c = client, epoch = c?.epoch;
  if (SES.st.bloccato || !cloudMode || !c?.authenticated || ltsBusy || navigator.onLine === false || (auto && pause())) return;
  if (Date.now() < cloudRetryAt) return;
  ltsBusy = true;
  try {
    const previous = cloudSnapshot;
    const result = await readCloud(c, previous);
    if (client !== c || c.epoch !== epoch) return;
    if (auto && pause(false)) return;
    if (!result.buckets) {
      clearCloudImport(); ltsPrev = null; cloudSnapshot = result;
      ltsMsg = 'Snapshot cloud in attesa o disattivato.';
      return;
    }
    if (previous?.version === result.version && cloudApplied) { cloudSnapshot = result; return; }
    const data = cloudImport(result, { ports: S.live?.ports ?? null });
    cloudSnapshot = result;
    if (data.blocked || data.partial) {
      ltsPrev = null; clearCloudImport();
      ltsMsg = 'Snapshot cloud incompleto o in conflitto. Controlla LTS.';
      return;
    }
    if (cloudApplied) {
      const currentSites = new Set(data.locationsNew.map(site => site.id));
      if (S.locations.some(site => site.fonte === 'lts' && !currentSites.has(site.id))) clearCloudImport();
      impApply(S, data); cloudApplied = true; applyMemory(S, MEM); invalidatePlan();
      ltsMsg = 'Dati cloud aggiornati.';
    } else {
      ltsPrev = { data, epoch, p: impPlan(S, data), cloudVersion: result.version, ...stamp() };
      ltsMsg = 'Snapshot cloud pronto. Conferma l’anteprima.';
    }
  } catch (e) {
    if (client === c) {
      if (e.status === 404) { clearCloudImport(); cloudSnapshot = null; ltsPrev = null; }
      if (e.status === 429) cloudRetryAt = Date.now() + Math.max(60000, e.retryAfter || 0);
      ltsMsg = e.status === 404 ? 'Lettore cloud in attesa di pubblicazione.' : ltsErr(e);
    }
  } finally {
    if (client === c) { ltsBusy = false; if (!auto || !editing()) render(); }
  }
}
function syncCard(c) {
  const i = sync.info(), r = ltsRes, d = r?.delta, n = k => d ? d[k].added.length + ' nuove · ' + d[k].changed.length + ' variate · ' + d[k].removed.length + ' rimosse in LTS' : '';
  const pending = pause();
  return `<section class="card" id="sync"><h2>Sincronizzazione LTS</h2>
  <div class="lts-sync-status"><span>Connessione <b id="s-stato">${esc(ltsState)}</b></span><span>Ultimo aggiornamento <b id="s-ult">${esc(ltsStamp())}</b></span></div>
  ${i.lastErr ? `<p class="err">${esc(i.lastErr)}</p>` : ''}
  <div class="row"><button class="btn ok" id="l-sync"${c && !ltsBusy && navigator.onLine !== false ? '' : ' disabled'}>Sincronizza ora</button>
  <label>Aggiornamento automatico <select id="l-per"${c ? '' : ' disabled'}><option value="0"${per.active ? '' : ' selected'}>Disattivato</option><option value="15"${per.active ? ' selected' : ''}>Ogni 15 minuti</option></select></label></div>
  <p class="note">${per.active && pending ? `In attesa · ${esc(pending)}. ` : ''}La sincronizzazione riprende quando l’app e la rete sono disponibili. Riaprendo l’app, accedi di nuovo con Authenticator.</p>
  ${r ? `<div class="tw"><table><thead><tr><th>Elemento</th><th>Variazioni</th></tr></thead><tbody><tr><td>Tariffe</td><td>${esc(n('tariffs'))}</td></tr><tr><td>Extra</td><td>${esc(n('extras'))}</td></tr><tr><td>Autisti</td><td>${esc(n('drivers'))}</td></tr><tr><td>Clienti e indirizzi</td><td>${esc(n('sites'))}</td></tr><tr><td>Archivi autisti</td><td>${d.archivi.read} riletti · ${d.archivi.reused} invariati (riusati) · ${d.archivi.failed} non letti${d.completa ? ' · lettura completa' : ''}</td></tr></tbody></table></div>
  ${r.anomalies.length ? `<h3>Anomalie (${r.anomalies.length})</h3><ul>${r.anomalies.slice(0, 40).map(a => `<li>[${esc(a.sev)}] ${esc(a.code)} — ${esc(a.msg)}</li>`).join('')}${r.anomalies.length > 40 ? `<li>… altre ${r.anomalies.length - 40}</li>` : ''}</ul>` : '<p class="note">Nessuna anomalia.</p>'}` : ''}
  <p class="note">Gli endpoint LTS esistenti non offrono parametri incrementali (since/etag/cursore): l’aggiornamento differenziale è calcolato qui confrontando tariffe, extra, autisti, sedi e firma degli archivi con l’ultima sincronizzazione (solo in memoria). Dati manuali mai sovrascritti o rimossi. Compagnia, container, km e tempi di attesa non vengono mai dedotti.</p></section>`;
}
const ltsErr = e => {
  if (e instanceof TypeError || e.status === 504) { ltsState = 'non raggiungibile'; return 'LTS non raggiungibile. I dati precedenti sono disponibili.'; }
  if (e.ended || e.name === 'AbortError') return 'Sessione terminata.';
  if (e.status === 429) return 'Limite richieste API (429). Attendi prima di riprovare.';
  return e.message || 'Errore LTS.';
};
async function doSync(auto = false) {
  const c = client;
  if (SES.st.bloccato || !c?.authenticated || ltsBusy || (auto && pause()) || navigator.onLine === false) return;
  if ($('#tf')) form = { ...form, ...Object.fromEntries(new FormData($('#tf'))) };
  ltsBusy = true; ltsMsg = '';
  if (!auto || tab === 'lts') render();
  try {
    const res = await sync.run(c, S, () => ltsExtra(c), { auto });
    if (client !== c || c.epoch !== res.epoch) return;
    if (auto && pause(false)) { ltsMsg = 'Sincronizzazione rinviata durante la modifica o la disconnessione.'; return; }
    ltsState = 'connesso';
    ltsRes = { delta: res.delta, anomalies: res.anomalies };
    if (res.blocked) ltsMsg = 'Sincronizzazione bloccata da conflitti o riduzione anomala. I dati precedenti sono disponibili.';
    else if (res.partial && (S.live || sync.info().syncs || res.limited)) {
      sync.commit(res, c);
      ltsMsg = 'Sincronizzazione PARZIALE. Ultimo snapshot completo conservato.';
    } else if (res.first && !S.live) {
      ltsPrev = { data: res.data, epoch: res.epoch, p: res.plan, sync: res, ...stamp() };
      ltsMsg = 'Prima sincronizzazione: controlla l’anteprima e applica.';
    } else if (res.unchanged) {
      sync.commit(res, c);
      ltsMsg = 'Nessuna variazione rispetto all’ultimo aggiornamento.';
    } else {
      impApply(S, res.data); sync.commit(res, c); applyMem(); invalidatePlan();
      ltsMsg = 'Sincronizzazione completata: ' + res.total + ' variazioni.';
    }
  } catch (e) { if (client === c) ltsMsg = ltsErr(e); }
  finally {
    if (client === c) {
      ltsBusy = false;
      if ($('#tf')) form = { ...form, ...Object.fromEntries(new FormData($('#tf'))) };
      if (!auto || !editing()) render();
    }
  }
}
function bindLts() {
  const msg = t => { ltsMsg = t; const e = $('#lmsg'); if (e) e.textContent = t; };
  const busy = async (c, fn) => {
    if (ltsBusy) return;
    ltsBusy = true;
    $('#view').querySelectorAll('button:not(#l-out)').forEach(button => { button.disabled = true; });
    msg('');
    try { await fn(); } catch (e) { if (client === c) msg(ltsErr(e)); }
    finally { if (client === c) { ltsBusy = false; render(); } }
  };
  const signin = $('#l-signin');
  if (signin) signin.onsubmit = e => {
    e.preventDefault();
    if (ltsBusy) return;
    const phone = $('#ph').value.trim(), password = $('#pw').value;
    $('#pw').value = '';
    if (Date.now() < loginRetryAt) return msg('Limite richieste API (429). Attendi prima di riprovare.');
    const c = createClient(undefined, undefined, () => {
      if (client !== c) return;
      ltsWipe('sessione terminata');
      ltsMsg = 'Accedi di nuovo con password e Authenticator.';
      render();
    });
    client = c;
    return busy(c, async () => {
      try {
        const { mfa } = await c.login(phone, password);
        if (client !== c) return;
        if (mfa) activateLts();
        else ltsState = 'attesa Authenticator';
        msg(mfa ? 'Connessione verificata. Sincronizzazione attiva.' : 'Inserisci il codice Authenticator.');
      } catch (e) {
        if (client !== c) return;
        if (e.status === 429) loginRetryAt = Date.now() + Math.max(60000, e.retryAfter || 0);
        client = null; ltsBusy = false; msg(ltsErr(e)); render();
      }
    });
  };
  const mfa = $('#l-mfa');
  if (mfa) mfa.onsubmit = e => {
    e.preventDefault();
    const c = client, code = $('#otp').value.trim();
    $('#otp').value = '';
    return busy(c, async () => {
      await c.verifyTotp(code);
      if (client !== c) return;
      activateLts();
      msg('Connessione verificata. Sincronizzazione automatica ogni 15 minuti.');
    });
  };
  const out = $('#l-out');
  if (out) out.onclick = async () => {
    const logout = client?.logout();
    ltsWipe('non connesso');
    msg('Sessione locale chiusa. Verifica della disconnessione su LTS…');
    render();
    const r = await logout;
    if (!client && ltsState === 'non connesso') msg(r?.server
      ? 'Sessione chiusa anche su LTS.' : 'Sessione locale chiusa. Revoca su LTS da confermare.');
  };
  const mode = $('#l-cloud-mode');
  if (mode) mode.onclick = () => {
    if (ltsBusy) return;
    cloudMode = !cloudMode;
    ltsPrev = null;
    if (cloudMode) { per.start(() => refreshCloud(true)); return refreshCloud(); }
    clearCloudImport(); cloudSnapshot = null; sync.wipe(); ltsRes = null;
    per.start(() => doSync(true)); render();
  };
  const cloudRead = $('#l-cloud-read');
  if (cloudRead) cloudRead.onclick = () => refreshCloud();
  const preview = $('#l-prev');
  if (preview) preview.onclick = () => {
    const c = client, epoch = c.epoch;
    return busy(c, async () => {
      ltsPrev = null;
      const data = await importLts(c);
      if (client !== c || c.epoch !== epoch) return;
      ltsPrev = { data, epoch, p: impPlan(S, data), ...stamp() };
      msg(ltsPrev.p.partial ? 'Anteprima pronta: importazione PARZIALE, controlla le segnalazioni.' : 'Anteprima pronta per la conferma.');
    });
  };
  const ap = $('#l-apply');
  if (ap) ap.onclick = () => {
    const c = client, pending = ltsPrev;
    return busy(c, async () => {
      if (canApply(c, pending) && previewFresh(pending, S, sync.info().syncs)) {
        const version = pending.cloudVersion;
        if (version) {
          const latest = await c.cloudPage(version);
          if (!latest.enabled || latest.version !== version) { ltsPrev = null; throw new Error('Snapshot cloud cambiato. Aggiorna i dati.'); }
        } else await c.checkSession();
      }
      if (client !== c) return;
      if (!canApply(c, pending) || !previewFresh(pending, S, sync.info().syncs)) {
        ltsPrev = null;
        throw new Error('Anteprima obsoleta. Rifai l’anteprima.');
      }
      if (pending.cloudVersion) {
        const sites = new Set(pending.data.locationsNew.map(site => site.id));
        if (S.locations.some(site => site.fonte === 'lts' && !sites.has(site.id))) {
          if ($('#tf')) form = { ...form, ...Object.fromEntries(new FormData($('#tf'))) };
          form = scrubForm(form, impWipe(S));
        }
      }
      const r = impApply(S, pending.data);
      if (pending.cloudVersion) cloudApplied = true;
      if (pending.sync) sync.commit(pending.sync, c);
      ltsPrev = null; applyMem(); invalidatePlan(); ltsState = 'connesso';
      flash = 'Dati LTS importati in sola lettura (' + r.drv.add.length + ' autisti nuovi, ' + r.loc.add.length + ' sedi nuove)' + (r.partial ? ' — importazione parziale' : '') + '.';
    });
  };
  const dc = $('#l-disc'); if (dc) dc.onclick = () => { ltsPrev = null; msg('Anteprima scartata.'); render(); };
  const sy = $('#l-sync'); if (sy) sy.onclick = () => doSync();
  const pe = $('#l-per'); if (pe) pe.onchange = () => {
    if (+pe.value === 15) per.start(() => doSync(true));
    else per.stop();
    msg(per.active ? 'Sincronizzazione automatica ogni 15 minuti.' : 'Sincronizzazione automatica disattivata.');
    render();
  };
  const nv = $('#l-nav'); if (nv) nv.onclick = () => { S.cfg.navettaValue = navettaCandidate(S.live.idx); S.cfg.navettaLts = true; invalidatePlan(); render(); };
}
async function ltsExtra(c) {
  const signal = c.signal;
  const report = await c.report(new Date().toISOString().slice(0, 7), null, 0, 1).catch(e => {
    if (e.ended || [401, 403, 428, 429].includes(e.status)) throw e;
    return null;
  });
  const pj = {};
  for (const [k, f] of Object.entries(PORT_URLS)) {
    if (signal.aborted) throw Object.assign(new Error('Sessione terminata.'), { ended: true });
    const bounded = AbortSignal.any?.([signal, AbortSignal.timeout(20000)]) ?? signal;
    const r = await fetch(PORTI_BASE + f, { credentials: 'omit', signal: bounded }).catch(() => null);
    if (r?.status === 429) return { limited: true, retryAfter: retryAfterMs(r.headers.get('Retry-After')) };
    pj[k] = r?.ok ? await r.json().catch(() => null) : null;
  }
  return { report, ports: pj.conateco || pj.sct || pj.tfg ? portsInfo(pj) : null };
}
async function importLts(c) {
  c.need();
  if (sync.info().wait > 0) throw new Error('Attendi prima di riprovare l’importazione: limite richieste attivo.');
  try {
    const tariffs = await c.tariffs(), drivers = await c.drivers();
    const states = [];
    let archiveErrors = 0;
    for (const d of (drivers.drivers ?? []).filter(x => x.status === 'active' && x.counts !== null && UUID.test(x.id || ''))) {
      try {
        const r = await c.archive(d.id);
        if (r.archive?.state) states.push(r.archive.state);
        else archiveErrors++;
      } catch (e) {
        if (e.ended || e instanceof TypeError || [401, 403, 428, 429, 504].includes(e.status)) throw e;
        archiveErrors++;
      }
    }
    const { report, ports, limited, retryAfter } = await ltsExtra(c);
    if (limited) throw Object.assign(new Error('Limite richieste LTS.'), { status: 429, retryAfter });
    return collect({ tariffs, drivers, states, archiveErrors, report, ports });
  } catch (e) {
    if (e.status === 429) sync.hit(e.retryAfter);
    throw e;
  }
}
function ltsPreview() {
  if (!canApply(client, { ...ltsPrev, data: { blocked: false } }) || !previewFresh(ltsPrev, S, sync.info().syncs)) { ltsPrev = null; ltsMsg = 'Anteprima obsoleta scartata: i dati locali o LTS sono cambiati. Rifai l’anteprima.'; return ''; }
  const { p } = ltsPrev, n = (a, t) => `<tr><td>${esc(t)}</td><td>${a}</td></tr>`;
  return `<section class="card"><h2>Anteprima importazione${p.partial ? ' <span class="tag bad">parziale</span>' : ''}</h2><div class="tw"><table><thead><tr><th>Elemento</th><th>Esito</th></tr></thead><tbody>
  ${n(p.drv.add.length + ' nuovi · ' + p.drv.link.length + ' associati a autisti manuali · ' + p.drv.update.length + ' aggiornati · ' + p.drv.same.length + ' invariati · ' + p.drv.off.length + ' disattivati (esclusi dalla programmazione)', 'Autisti attivi')}${n(p.loc.add.length + ' nuove · ' + p.loc.amb.length + ' omonime di sedi manuali (importate separate, nessuna associazione automatica) · ' + p.loc.same.length + ' invariate', 'Clienti e destinazioni')}${n(p.tariffs + ' tariffe, ' + p.extras + ' extra con importo', 'Tariffe')}${n(p.restored + ' viaggi sospesi ripristinabili', 'Viaggi')}${n(p.trips + ' viaggi esistenti: nessuno rimosso o modificato', 'Viaggi presenti')}</tbody></table></div>
  ${p.issues.length ? `<h3>Segnalazioni (${p.issues.length})</h3><ul>${p.issues.slice(0, 40).map(i => `<li>${esc(i.code)} — ${esc(i.msg)}</li>`).join('')}${p.issues.length > 40 ? `<li>… altre ${p.issues.length - 40}</li>` : ''}</ul>` : '<p class="note">Nessuna segnalazione.</p>'}
  <p class="note">Gli autisti importati restano senza base operativa finché non la indichi tu (Autisti e mezzi): nessuna base, percorrenza o disponibilità viene stimata.</p>
  <div class="row">${p.blocked ? '<p class="err">Importazione bloccata: risolvi in LTS i conflitti segnalati (TARIFFA_CONFLITTO_BLOCCANTE).</p>' : '<button class="btn ok" id="l-apply">Applica importazione</button>'}<button class="btn alt" id="l-disc">Scarta</button></div></section>`;
}

function bindImp() { bindAutisti(); const a = $('#view').onchange; bindConfig(); const c = $('#view').onchange; $('#view').onchange = e => (e.target.dataset.d != null ? a : c)(e); }
// ===== V2.1 =====
const DOWN = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'];
const structs = () => S.locations.filter(l => STRUCT.includes(l.tipo));
const CARR = () => {
  const m = new Map(seedCarriers().map(c => [c.id, c]));
  for (const c of MEM.catalog('compagnia', 'cid')) m.set(c.id, { ...m.get(c.id), ...c });
  if (live()) for (const n of S.live?.ports?.compagnie ?? []) if (![...m.values()].some(c => nz(c.nome) === nz(n))) m.set('LTS:' + n, { ...seedCarriers()[0], id: 'LTS:' + n, nome: n, codice: null, sito: '', colore: '#4a6a80', porti: { NA: 'non verificato', SA: 'non verificato' }, fonte: 'anagrafica LTS (sola lettura)', verificato: null });
  return [...m.values()];
};
const carrierUse = () => { const u = {}; for (const t of S.trips) u[nz(t.compagnia)] = (u[nz(t.compagnia)] || 0) + 1; return u; };
const monoCol = h => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return ['#4a6a80', '#fff']; let c = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)); const L = c => { const [r, g, b] = c.map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; }; if (1.05 / (L(c) + .05) >= (L(c) + .05) / .05) { while (1.05 / (L(c) + .05) < 4.5) c = c.map(v => Math.floor(v * .92)); return ['#' + c.map(v => v.toString(16).padStart(2, '0')).join(''), '#fff']; } return ['#' + m[1], '#000']; };
const mono = c => { const [bg, fg] = monoCol(c.colore); return `<span class="mono" style="background:${bg};color:${fg}">${esc(sigla(c.nome))}</span>`; };
const stTag = s => `<span class="tag ${s === 'compatibile' ? 'ok' : s === 'incompatibile' ? 'bad' : 'warn'}">${s}</span>`;
const orariText = l => { const o = l.orari || {}; return Object.fromEntries(['*', 0, 1, 2, 3, 4, 5, 6].map(k => [k, o[k] === undefined ? '' : o[k].length ? fmtIntervals(o[k]) : 'chiuso'])); };
const hh = m => (m == null ? '' : hhmm(m));
const goCard = (kind, id) => { form[kind] = id; tab = kind === 'comp' ? 'comp' : 'terminal'; render(); };
function cards(items, kind, selId) {
  return `<div class="cards" id="cards-${kind}">${items.map(x => `<button class="cardsel${x.id === selId ? ' sel' : ''}" data-card="${kind}" data-id="${esc(x.id)}" data-s="${esc(nz([x.nome, x.codice, x.id, x.porto, x.indirizzo].join(' ')))}">${x.mono}<b>${esc(x.nome)}</b><small>${x.sub}</small></button>`).join('')}</div>`;
}
function bindCards(kind) {
  const q = $('#q-' + kind); if (q) q.oninput = () => { form[kind + 'q'] = q.value; const n = nz(q.value); document.querySelectorAll(`#cards-${kind} .cardsel`).forEach(b => { b.hidden = !!n && !b.dataset.s.includes(n); }); };
  if (q && q.value) q.oninput();
  document.querySelectorAll(`#cards-${kind} .cardsel`).forEach(b => b.onclick = () => { form[kind] = b.dataset.id; render(); });
}
function comp() {
  const all = CARR(), list = search(all, '', carrierUse()), sel = all.find(c => c.id === form.comp) || list[0], use = carrierUse();
  const sg = sel ? suggest(sel, S.locations) : [];
  const chk = (n, arr, cur) => arr.map(x => `<label class="ck"><input type="checkbox" name="${n}" value="${esc(x.id ?? x)}"${(cur || []).includes(x.id ?? x) ? ' checked' : ''}> ${esc(x.nome ?? x)}</label>`).join('');
  return `${flashMsg()}<section class="card"><h2>${ico('ship', 18)} Compagnie marittime (${all.length})</h2><input id="q-comp" type="search" placeholder="Cerca per nome o codice compagnia…" value="${esc(form.compq || '')}" aria-label="Cerca compagnia" autocomplete="off">
  <p class="note">Ordine: prima le compagnie con operatività verificata a Napoli/Salerno, poi quelle più usate nei viaggi. Nessuna associazione NA/SA è oggi verificata. Le compagnie della stessa alleanza <b>non</b> sono considerate intercambiabili.</p>
  ${cards(list.map(c => ({ ...c, mono: mono(c), sub: esc(c.codice || 'codice n.d.') + ' · NA ' + (c.porti?.NA === 'verificato' ? '✓' : '?') + ' SA ' + (c.porti?.SA === 'verificato' ? '✓' : '?') + (use[nz(c.nome)] ? ' · ' + use[nz(c.nome)] + ' viaggi' : '') })), 'comp', sel?.id)}
  <div class="row"><button class="btn alt" id="c-new">＋ Nuova compagnia</button></div></section>
  ${sel ? `<section class="card"><h2>${mono(sel)} ${esc(sel.nome)}</h2><form id="cf2" class="grid"><div><label>Denominazione<input name="nome" value="${esc(sel.nome)}"></label></div><div><label>Codice identificativo (SCAC)<input name="codice" value="${esc(sel.codice ?? '')}" placeholder="non disponibile"></label></div>
  <div><label>Sito ufficiale<input name="sito" value="${esc(sel.sito ?? '')}" placeholder="https://"></label></div><div><label>Colore (assegnato dall’app)<input type="color" name="colore" value="${esc(/^#[0-9a-f]{6}$/i.test(sel.colore) ? sel.colore : '#4a6a80')}"></label></div>
  <div><label>Napoli<select name="pNA">${['non verificato', 'verificato', 'non operativo'].map(x => `<option${sel.porti?.NA === x ? ' selected' : ''}>${x}</option>`).join('')}</select></label></div><div><label>Salerno<select name="pSA">${['non verificato', 'verificato', 'non operativo'].map(x => `<option${sel.porti?.SA === x ? ' selected' : ''}>${x}</option>`).join('')}</select></label></div>
  <div><label>Ultima verifica<input type="date" name="verificato" value="${esc(sel.verificato ?? '')}"></label></div><div><label>Fonte<input name="fonte" value="${esc(sel.fonte ?? '')}"></label></div></form>
  <div class="grid"><div><b>Formati registrati</b> <span class="note">(vuoto = non verificato, nessuna restrizione)</span><div class="chk">${chk('formati', FORMATI, sel.formati)}</div></div>
  <div><b>Terminal e depositi serviti</b><div class="chk">${chk('terminali', structs(), [...(sel.terminali || []), ...(sel.depositi || [])])}</div></div>
  <div><b>Ritiro consentito solo presso</b> <span class="note">(vuoto = nessuna regola)</span><div class="chk">${chk('ritiro', structs(), sel.ritiro)}</div></div>
  <div><b>Riconsegna consentita solo presso</b><div class="chk">${chk('riconsegna', structs(), sel.riconsegna)}</div></div></div>
  <label>Street Turn per questa compagnia<select name="streetTurn"><option value="non verificato"${(sel.streetTurn || 'non verificato') === 'non verificato' ? ' selected' : ''}>non verificato</option><option value="autorizzato"${sel.streetTurn === 'autorizzato' ? ' selected' : ''}>ammesso (occorre comunque l’autorizzazione sul singolo container)</option><option value="non ammesso"${sel.streetTurn === 'non ammesso' ? ' selected' : ''}>non ammesso</option></select></label>
  <label>Regole di ritiro e riconsegna (testo libero, con fonte)<textarea id="c-reg" rows="3" style="width:100%">${esc(sel.regole ?? '')}</textarea></label>
  ${sel.gruppo ? `<p class="note">Gruppo (informativo, non implica intercambiabilità): ${esc(sel.gruppo)}</p>` : ''}<p class="note">${esc(sel.nota ?? '')} Logo: ${sel.logo ? 'presente' : 'non incluso (diritti d’uso non verificati)'}. Dati iniziali dall’elenco del titolare: codice, sito e porti vanno verificati sulle fonti ufficiali.</p><div id="cerr2" class="err"></div><div class="row"><button class="btn" id="c-save">Salva scheda</button></div></section>
  <section class="card"><h2>Terminal e depositi compatibili con ${esc(sel.nome)}</h2>${sg.length ? `<div class="cards">${sg.map(x => `<div class="cardsel st-${x.stato === 'compatibile' ? 'ok' : x.stato === 'incompatibile' ? 'bad' : 'warn'}"><b>${esc(x.nome)}</b><small>${esc(x.tipo)} · ${esc(x.porto || '—')} ${stTag(x.stato)}</small><span class="row" style="margin:4px 0 0"><button class="btn alt sm" data-use="ritiro|${esc(x.id)}">Ritiro</button><button class="btn alt sm" data-use="riconsegna|${esc(x.id)}">Riconsegna</button></span></div>`).join('')}</div>` : '<p class="note">Nessuna struttura in anagrafica.</p>'}
  <p class="note">“non verificato” = la struttura non dichiara le compagnie servite: nessuna esclusione automatica.</p></section>` : ''}`;
}
function bindComp() {
  bindCards('comp');
  const all = CARR(), sel = all.find(c => c.id === form.comp) || search(all, '', carrierUse())[0];
  $('#c-new').onclick = () => { const n = prompt('Nome della nuova compagnia'); if (!n || !n.trim()) return; const id = nz(n).replace(/[^A-Z0-9]+/g, '-'); if (all.some(c => c.id === id)) { flash = 'Esiste già.'; return render(); } MEM.setCatalog('compagnia', 'cid', { ...seedCarriers()[0], id, nome: n.trim(), codice: null, sito: '', colore: '#4a6a80', fonte: 'inserita manualmente', verificato: null }, origin()).then(() => { form.comp = id; render(); }); };
  document.querySelectorAll('[data-use]').forEach(b => b.onclick = () => { const [k, id] = b.dataset.use.split('|'); form = { ...form, compagnia: sel.nome, [k]: id }; tab = 'viaggi'; render(); });
  if (!sel) return;
  $('#c-save').onclick = async () => {
    const f = Object.fromEntries(new FormData($('#cf2'))), g = n => [...document.querySelectorAll(`input[name=${n}]:checked`)].map(x => x.value), T = g('terminali');
    if (!f.nome.trim()) return $('#cerr2').textContent = 'Denominazione obbligatoria.';
    if (f.sito && !/^https:\/\//.test(f.sito)) return $('#cerr2').textContent = 'Il sito deve iniziare con https://';
    const d = { ...sel, streetTurn: f.streetTurn || 'non verificato', nome: f.nome.trim(), codice: f.codice.trim() || null, sito: f.sito.trim(), colore: f.colore, porti: { NA: f.pNA, SA: f.pSA }, verificato: f.verificato || null, fonte: f.fonte, formati: g('formati'), terminali: T.filter(i => S.locations.find(l => l.id === i)?.tipo !== 'deposito'), depositi: T.filter(i => S.locations.find(l => l.id === i)?.tipo === 'deposito'), ritiro: g('ritiro'), riconsegna: g('riconsegna'), regole: $('#c-reg').value };
    await MEM.setCatalog('compagnia', 'cid', d, origin()); invalidatePlan(); flash = 'Scheda compagnia salvata nella memoria logistica.'; render();
  };
}
function term(only) {
  seedPorts(S.locations, S.gone);
  const L = structs(), flt = form.tp || '', list = L.filter(l => !flt || l.porto === flt), sel = L.find(l => l.id === form.term) || list[0];
  const ports = [...new Set(L.map(l => l.porto).filter(Boolean))];
  const tx = sel ? orariText(sel) : {}, st = sel ? MEM.termStats(sel.id) : null, miss = sel ? S.locations.filter(l => l.id !== sel.id && travel(env(), sel.id, l.id) == null).length : 0;
  return `${flashMsg()}${term6(only || 'vuoti')}${only === 'vuoti' ? '' : simpleSec('pieni', 'PORTI — Container pieni', 'Terminal portuali di ritiro (IMPORT) e consegna (EXPORT) del container pieno.')}${only === 'pieni' ? '' : simpleSec('vuoti', 'TERMINAL — Container vuoti', 'Terminal di riconsegna (IMPORT) e ritiro (EXPORT) del container vuoto.')}
  ${only === 'pieni' ? '' : `<details class="card adv" id="adv-term"${form.advOpen ? ' open' : ''}><summary><b>Configurazioni avanzate</b> <small class="note">orari per giorno, chiusure, formati, apprendimento — dati e funzioni invariati</small></summary>
  <section class="card"><h2>${ico('anchor', 18)} Porti, terminal e depositi (${L.length})</h2><input id="q-term" type="search" placeholder="Cerca per nome, indirizzo o porto…" value="${esc(form.termq || '')}" autocomplete="off" aria-label="Cerca struttura">
  <div class="row"><button class="btn ${flt === '' ? '' : 'alt'}" data-tp="">Tutti</button>${ports.map(p => `<button class="btn ${flt === p ? '' : 'alt'}" data-tp="${esc(p)}">${esc(p)}</button>`).join('')}<button class="btn alt" id="t-new">＋ Nuova struttura</button></div>
  ${cards(list.map(l => ({ ...l, mono: `<span class="mono" style="background:${l.tipo === 'terminal' ? 'var(--blue)' : l.tipo === 'deposito' ? 'var(--teal)' : '#4a6a80'}">${{ terminal: 'T', deposito: 'D', terminal_esterno: 'E' }[l.tipo] || 'P'}</span>`, sub: esc(KINDS[l.tipo] || l.tipo) + ' · ' + esc(l.porto || '—') + (l.orari ? '' : ' · orari n.d.') })), 'term', sel?.id)}</section>
  ${sel ? `<section class="card"><h2>${esc(sel.nome)} <small class="note">${esc(sel.id)}</small></h2><form id="tf2" class="grid">
  <div><label>Nome<input name="nome" value="${esc(sel.nome)}"></label></div><div><label>Tipo<select name="tipo">${STRUCT.map(x => `<option value="${x}"${sel.tipo === x ? ' selected' : ''}>${esc(KINDS[x])}</option>`).join('')}</select></label></div>
  <div><label>Formati gestiti (es. 20, 40, 40HC; vuoto = non dichiarati)<input name="formati" value="${esc((sel.formati || []).join(', '))}"></label></div>
  <div style="grid-column:1/-1"><b>Operazioni consentite</b> <small class="note">(nessuna spunta = non dichiarate, nessun blocco)</small><div class="row">${Object.entries(OPS).map(([k, v]) => `<label class="ck"><input type="checkbox" name="op_${k}"${(sel.operazioni || []).includes(k) ? ' checked' : ''}> ${v}</label>`).join('')}</div></div>
  <div style="grid-column:1/-1"><label>Restrizioni (note: formati, compagnie, orari particolari)<input name="restrizioni" value="${esc(sel.restrizioni ?? '')}"></label></div>
  <div><label>Porto di appartenenza<input name="porto" value="${esc(sel.porto ?? '')}" placeholder="NA, SA…"></label></div><div><label>Indirizzo<input name="indirizzo" value="${esc(sel.indirizzo ?? '')}"></label></div>
  <div><label>Latitudine GPS<input name="lat" value="${esc(sel.lat ?? '')}"></label></div><div><label>Longitudine GPS<input name="lon" value="${esc(sel.lon ?? '')}"></label></div>
  <div><label>Compagnie servite (separate da virgola; vuoto = non dichiarate)<input name="compagnie" value="${esc((sel.compagnie || []).join(', '))}" list="comp"></label></div>
  <div><label>Apertura (HH:MM)<input type="time" name="apertura" value="${esc(hoursOf(sel).apertura ?? '')}"></label></div><div><label>Chiusura (HH:MM)<input type="time" name="chiusura" value="${esc(hoursOf(sel).chiusura ?? '')}"></label></div>
  <div><label>Orario predefinito (es. 06:00-12:00, 13:00-22:00)<input name="o_*" value="${esc(tx['*'])}"></label></div>
  ${DOWN.map((d, i) => `<div><label>${d} (vuoto = predefinito, “chiuso”)<input name="o_${i}" value="${esc(tx[i])}"></label></div>`).join('')}
  <div><label>Ultimo orario utile di ingresso<input type="time" name="li" value="${hh(sel.ultimoIngresso?.['*'])}"></label></div><div><label>Tempo medio ingresso (min)<input type="number" min="0" name="ingresso" value="${esc(sel.ingresso ?? '')}"></label></div><div><label>Tempo medio uscita (min)<input type="number" min="0" name="uscita" value="${esc(sel.uscita ?? '')}"></label></div>
  <div><label><input type="checkbox" name="chiusoFestivi"${sel.chiusoFestivi !== false ? ' checked' : ''}> Chiuso nei festivi nazionali</label></div>
  <div><label><input type="checkbox" name="baseOperativa"${sel.baseOperativa ? ' checked' : ''}> Base operativa (richiede la data di verifica sopra)</label></div>
  <div><label>Fonte degli orari (URL o testo)<input name="fonteOrari" value="${esc(sel.fonteOrari ?? '')}"></label></div><div><label>Orari verificati il<input type="date" name="verificatoIl" value="${esc(sel.verificatoIl ?? '')}"></label></div></form>
  <p class="note">Gli orari pubblicati sui siti ufficiali non vengono recuperati in automatico: inseriscili con fonte e data. Campo vuoto = “non disponibile” e nessun blocco applicato. Patroni locali e ponti: aggiungili come chiusura. Festivi nazionali inclusi (Pasqua e Lunedì dell’Angelo calcolati).</p><div id="terr2" class="err"></div>${miss ? `<p><span class="tag warn">${miss} percorrenze mancanti</span> compila la matrice in Impostazioni: senza percorrenza i viaggi risultano non assegnabili.</p>` : ''}<div class="row"><button class="btn" id="t-save">Salva struttura</button></div></section>
  <section class="card"><h2>Aperture straordinarie e chiusure</h2><div class="grid"><div><b>Aperture straordinarie</b>${(sel.straordinarie || []).map((x, i) => `<p>${esc(x.data)} ${esc(fmtIntervals(x.intervalli))} <button class="btn alt sm" data-sx="${i}">✕</button></p>`).join('') || '<p class="note">nessuna</p>'}<div class="row"><input type="date" id="sx-d" style="max-width:160px"><input id="sx-i" placeholder="08:00-12:00" style="max-width:160px"><button class="btn alt" id="sx-add">Aggiungi</button></div></div>
  <div><b>Chiusure (giorno intero o fascia)</b>${(sel.chiusure || []).map((x, i) => `<p>${esc(x.data)} ${x.da != null ? hhmm(x.da) + '-' + hhmm(x.a ?? 1440) : 'tutto il giorno'} ${esc(x.motivo || '')} <button class="btn alt sm" data-cx="${i}">✕</button></p>`).join('') || '<p class="note">nessuna</p>'}<div class="row"><input type="date" id="cx-d" style="max-width:160px"><input id="cx-i" placeholder="vuoto = giorno intero, 10:00-11:00" style="max-width:220px"><input id="cx-m" placeholder="motivo" style="max-width:140px"><button class="btn alt" id="cx-add">Aggiungi</button></div></div></div></section>
  <section class="card" id="dirst"><h2>Apprendimento separato IMPORT / EXPORT</h2>${tbl(['Flusso', 'Permanenza cliente (min, n)', 'Terminal/deposito (min, n)', 'Percorrenze (min, n)', 'Compenso medio (n)', 'Km a vuoto medi'], ['export', 'import'].map(d => { const x = MEM.dirStats(d), f = v => v == null ? 'n.d.' : v; return `<tr><td><b>${d.toUpperCase()}</b></td><td>${f(x.permanenzaCliente.min)} (${x.permanenzaCliente.n})</td><td>${f(x.terminal.min)} (${x.terminal.n})</td><td>${f(x.percorrenze.min)} (${x.percorrenze.n})</td><td>${f(x.compensi.medio)} (${x.compensi.n})</td><td>${f(x.compensi.kmVuoto)}</td></tr>`; }))}${tbl(['Attese per struttura', 'IMPORT (min, n)', 'EXPORT (min, n)'], [['terminal', 'Terminal portuali'], ['deposito', 'Depositi'], ['terminal_esterno', 'Terminal esterni']].map(([k, l]) => { const a = MEM.waitStats(k, 'import'), b = MEM.waitStats(k, 'export'); return `<tr><td>${l}</td><td>${a.media ?? 'n.d.'} (${a.n})</td><td>${b.media ?? 'n.d.'} (${b.n})</td></tr>`; }))}<p class="note">Valori n.d. finché non ci sono osservazioni reali: nessun dato inventato. Le stime del motore usano il flusso del viaggio e, se i dati sono insufficienti, l’insieme complessivo.</p></section>
  <section class="card"><h2>Memoria portuale: ${esc(sel.nome)}</h2>${st.tutte.n ? tbl(['Fascia', 'n', 'Media min', 'Mediana', 'P80', 'P90', 'Attendibilità'], Object.entries(st.fasce).map(([f, s]) => `<tr><td>${f}</td><td>${s.n}</td><td>${s.media}</td><td>${s.mediana}</td><td>${s.p80}</td><td>${s.p90}</td><td>${s.attendibilita}</td></tr>`)) + `<p>Fasce più convenienti: ${st.convenienti.length ? st.convenienti.map(x => `<b>${x.fascia}</b> (${x.media} min)`).join(' → ') : 'dati insufficienti (servono almeno 3 registrazioni per fascia)'}.</p>${st.critiche.length ? '<p>Criticità segnalate: ' + st.critiche.map(esc).join('; ') + '</p>' : ''}` : '<p class="note">Nessuna registrazione per questa struttura.</p>'}
  <form id="tr" class="grid"><div><label>Data<input type="date" name="data" value="${today()}" required></label></div><div><label>Arrivo<input type="time" name="arrivo" required></label></div><div><label>Uscita<input type="time" name="uscita" required></label></div><div><label>Flusso<select name="dir"><option value="export">EXPORT</option><option value="import">IMPORT</option></select></label></div><div><label>Nota/criticità<input name="nota"></label></div></form><div id="trerr" class="err"></div><div class="row"><button class="btn alt" id="tr-save">Registra tempo in struttura (${live() ? 'reale' : 'simulazione'})</button></div>
  <p class="note">Dopo almeno 3 registrazioni nella stessa fascia il motore aggiunge al servizio la stima P80 (in sostituzione della congestione portuale generica, senza doppio conteggio).</p></section>` : ''}</details>`}`;
}
function term6(kind) {
  const L = kind === 'vuoti' ? [...new Set([...sectionOf(S.locations, 'pieni'), ...sectionOf(S.locations, 'vuoti')])] : sectionOf(S.locations, kind), pn = l => S.locations.find(x => x.porto === l.porto && /^Porto di /.test(x.nome))?.nome || (l.porto ? 'Porto ' + l.porto : 'Porto non indicato'), N = Object.values(NAVI()).filter(n => n.apertura || n.cutoff).sort((a, b) => String(b.cutoff).localeCompare(String(a.cutoff))).slice(0, 20);
  return `${L.length ? `<div class="tc6">${L.map(l => `<section class="card"><h2>${esc(l.nome)}</h2><p class="s6">${esc(pn(l))}</p>${l.verificatoIl ? chip6('ok', 'Verificato ' + esc(isoToIt(l.verificatoIl))) : chip6('wa', 'Da verificare')}<div><span>${l.orari ? esc(hoursText(l)) : 'Orari e cut-off'}</span><button type="button" class="lnk" data-tc="${esc(l.id)}" aria-label="Apri ${esc(l.nome)}">Apri →</button></div></section>`).join('')}</div>` : '<section class="card"><p class="note">Nessuna struttura in anagrafica: aggiungila qui sotto.</p></section>'}
  <section class="card dtb" id="fin6"><h2>Finestre operative</h2>${tb6(['Terminal', 'Operazione', 'Finestra', 'Booking', 'Stato'], N.map(n => `<tr><td><b>${esc(n.terminal || '—')}</b></td><td>Export</td><td>${dt(n.apertura)} → ${dt(n.cutoff)}</td><td>${esc(n.booking || '—')}</td><td>${n.stato === 'confermato' ? chip6('ok', 'Confermata') : chip6('wa', 'Verifica')}</td></tr>`), 'Nessuna accettazione nave registrata: si inserisce dal viaggio EXPORT con booking.')}</section>
  <section class="card at6"><h2>Attenzione: orari e accettazione reali devono essere confermati</h2></section>`;
}
function simpleSec(kind, title, sub) {
  const list = sectionOf(S.locations, kind), ed = form.edit && list.find(l => l.id === form.edit), h = ed ? hoursOf(ed) : {}, p = kind === 'pieni' ? 'p' : 'v';
  return `<section class="card ssec" id="sec-${p}"><h2>${esc(title)}</h2><p class="note">${esc(sub)}</p>
  <form class="sform" id="${p}f" data-kind="${kind}" novalidate><input type="hidden" name="id" value="${esc(ed?.id ?? '')}"><label>Nome terminal<input name="nome" value="${esc(ed?.nome ?? '')}" autocomplete="off" required></label><div class="g2"><label>Orario apertura<input type="time" name="apertura" value="${esc(h.apertura ?? '')}"></label><label>Orario chiusura<input type="time" name="chiusura" value="${esc(h.chiusura ?? '')}"></label></div>
  <div class="row"><button type="button" class="btn" id="${p}-save">Salva</button>${ed ? `<button type="button" class="btn alt" id="${p}-x">Annulla</button>` : ''}</div><div class="err" id="${p}-err" role="alert"></div></form>
  <ul class="slist" id="list-${p}">${list.map(l => { return `<li><div class="sn"><b>${esc(l.nome)}</b><small class="note">${esc(hoursText(l))}</small></div><div class="row"><button type="button" class="btn alt sm" data-ed="${esc(l.id)}">Modifica</button><button type="button" class="btn alt sm" data-del="${esc(l.id)}">Elimina</button></div></li>`; }).join('') || '<li class="note">Nessuna struttura salvata.</li>'}</ul></section>`;
}
async function saveLoc(l) { if (S.locations.some(x => x.id === l.id)) S.locations = S.locations.map(x => (x.id === l.id ? l : x)); else S.locations.push(l); if (l.fonte === 'lts') { const { nome, cliente, citta, ...rest } = l; (S.priv ||= { loc: {}, tt: {}, prof: {} }).loc[l.id] = rest; } else await MEM.setCatalog('anagrafica', 'lid', l, origin()); invalidatePlan(); }
function bindClienti() {
  const qc = $('#q-cli'); if (qc) qc.oninput = () => { const n = nz(qc.value); document.querySelectorAll('tr[data-q]').forEach(r => { r.hidden = !!n && !r.dataset.q.includes(n); }); };
  document.querySelectorAll('[data-site]').forEach(b => b.onclick = () => { form.site = b.dataset.site; render(); });
  const x = $('#s-x'); if (x) x.onclick = () => { form.site = null; render(); };
  $('#s-save').onclick = async () => {
    const d = Object.fromEntries(new FormData($('#sf'))), old = S.locations.find(l => l.id === d.id && l.fonte !== 'lts'), others = S.locations.filter(l => l !== old);
    const r = newSite(d, others); if (r.error) { $('#se').textContent = r.error; return; }
    if (old) { r.site.id = old.id; r.site.nome = r.site.nome; }
    await saveLoc(r.site); form.site = null; flash = old ? 'Stabilimento aggiornato.' : 'Stabilimento aggiunto.'; render();
  };
}
function bindTerm() {
  document.querySelectorAll('[data-tc]').forEach(b => b.onclick = () => { form.advOpen = true; form.tp = ''; goCard('term', b.dataset.tc); jump6('adv-term'); });
  for (const [p, kind] of [['p', 'pieni'], ['v', 'vuoti']]) {
    if (!$('#' + p + '-save')) continue;
    const err = m => { $('#' + p + '-err').textContent = m; };
    $('#' + p + '-save').onclick = async () => {
      try { const f = Object.fromEntries(new FormData($('#' + p + 'f'))), l = buildStructure(S.locations, kind, f); await saveLoc(l); S.gone?.delete(rkey(l.nome)); form.edit = null; flash = 'Struttura salvata.'; render(); } catch (e) { err(e.message); }
    };
    const x = $('#' + p + '-x'); if (x) x.onclick = () => { form.edit = null; render(); };
    document.querySelectorAll(`#list-${p} [data-ed]`).forEach(b => b.onclick = () => { form.edit = b.dataset.ed; form.term = b.dataset.ed; render(); });
    document.querySelectorAll(`#list-${p} [data-del]`).forEach(b => b.onclick = async () => {
      const l = S.locations.find(i => i.id === b.dataset.del), n = usageOf(S.trips, l.id);
      if (l.fonte === 'lts') return err('Struttura importata da LTS: sola lettura.'); if (n) return err(`“${l.nome}” è usata in ${n} viaggi: non eliminabile.`);
      if (!confirm(`Eliminare ${l.nome}?`)) return; await MEM.setCatalog('anagrafica', 'lid', { ...l, eliminata: true }, origin()); (S.gone ||= new Set()).add(rkey(l.nome)); wkTomba(S, 'l', l.id); S.locations = S.locations.filter(i => i.id !== l.id); if (form.edit === l.id) form.edit = null; invalidatePlan(); flash = 'Struttura eliminata.'; render();
    });
  }
  const adv = $('#adv-term'); if (!adv) return; adv.ontoggle = () => { form.advOpen = adv.open; };
  bindCards('term');
  document.querySelectorAll('[data-tp]').forEach(b => b.onclick = () => { form.tp = b.dataset.tp; render(); });
  $('#t-new').onclick = () => { const n = prompt('Nome della nuova struttura'); if (!n?.trim()) return; const l = { id: 'S-' + rkey(n).replace(/[^A-Z0-9]+/g, '-'), nome: n.trim(), tipo: 'terminal', porto: '', compagnie: [] }; saveLoc(l).then(() => { form.term = l.id; render(); }); };
  const L = structs(), sel = L.find(l => l.id === form.term) || L.filter(l => !form.tp || l.porto === form.tp)[0]; if (!sel) return;
  const rd = () => {
    const f = Object.fromEntries(new FormData($('#tf2'))), o = {};
    for (const k of ['*', 0, 1, 2, 3, 4, 5, 6]) { const v = String(f['o_' + k] ?? '').trim(); if (v) o[k] = /^chiuso$/i.test(v) ? [] : parseIntervals(v); }
    const li = pt(f.li), l = normLoc({ ...sel, nome: f.nome.trim(), tipo: f.tipo, porto: f.porto.trim() || null, indirizzo: f.indirizzo, lat: f.lat, lon: f.lon, ingresso: f.ingresso, uscita: f.uscita, formati: f.formati.split(',').map(x => x.trim()).filter(Boolean), operazioni: Object.keys(OPS).filter(k => f['op_' + k]), restrizioni: f.restrizioni, compagnie: f.compagnie.split(',').map(x => x.trim()).filter(Boolean), chiusoFestivi: !!f.chiusoFestivi, fonteOrari: f.fonteOrari, verificatoIl: f.verificatoIl || null, baseOperativa: f.baseOperativa ? true : undefined });
    if (Object.keys(o).length) l.orari = o; else delete l.orari;
    if (!o['*']) setHours(l, f.apertura, f.chiusura); l.ultimoIngresso = li != null ? { '*': li } : {}; if (!l.nome) throw new Error('Nome obbligatorio'); return l;
  };
  const act = fn => async () => { try { await fn(); } catch (e) { $('#terr2').textContent = e.message; } };
  $('#t-save').onclick = act(async () => { await saveLoc(rd()); flash = 'Struttura salvata (anagrafica e memoria logistica).'; render(); });
  $('#sx-add').onclick = act(async () => { const l = rd(); if (!$('#sx-d').value) throw new Error('Data apertura straordinaria mancante'); l.straordinarie = [...(l.straordinarie || []), { data: $('#sx-d').value, intervalli: parseIntervals($('#sx-i').value) }]; await saveLoc(l); render(); });
  $('#cx-add').onclick = act(async () => { const l = rd(); if (!$('#cx-d').value) throw new Error('Data chiusura mancante'); const v = $('#cx-i').value.trim(), [da, a] = v ? parseIntervals(v)[0] : [null, null]; l.chiusure = [...(l.chiusure || []), { data: $('#cx-d').value, da, a, motivo: $('#cx-m').value }]; await saveLoc(l); render(); });
  document.querySelectorAll('[data-sx]').forEach(b => b.onclick = act(async () => { const l = rd(); l.straordinarie.splice(+b.dataset.sx, 1); await saveLoc(l); render(); }));
  document.querySelectorAll('[data-cx]').forEach(b => b.onclick = act(async () => { const l = rd(); l.chiusure.splice(+b.dataset.cx, 1); await saveLoc(l); render(); }));
  $('#tr-save').onclick = async () => { const f = Object.fromEntries(new FormData($('#tr'))); try { await (['terminal', 'deposito', 'terminal_esterno'].includes(sel.tipo) && f.dir ? MEM.registerWait({ ...f, kind: sel.tipo, sito: sel.id, origine: origin() }) : MEM.registerTerminal({ ...f, sito: sel.id, origine: origin() })); flash = 'Tempo in struttura registrato.'; render(); } catch (e) { $('#trerr').textContent = e.message; } };
}
const byStartT = (a, b) => a.start - b.start || String(a.id).localeCompare(String(b.id));
let selTrip = null;
function tripStat(b, x, t) {
  const c = S.plan.cfg, w = [];
  if (x.start + c.tolerance - x.arr < c.riskSlack) w.push('margine ridotto sull’appuntamento (' + (x.start + c.tolerance - x.arr) + ' min)');
  if (t.valore === null) w.push('tariffa mancante: compenso non stimato');
  if (b.ev.navs.some(n => n.trip === x.id && !n.credited)) w.push('navetta ripetuta nel giorno: non conteggiata');
  for (const id of [t.ritiro, t.tipo === 'diretto' ? t.riconsegna : null]) { const l = S.locations.find(y => y.id === id); if (l?.orari && !isOpen(l, id === t.ritiro ? x.begin : x.end - 20).ok) w.push(l.nome + ' vicino alla chiusura'); }
  return { s: w.length ? 'warn' : 'ok', w };
}
function why(b, x, t) {
  const L = id => S.locations.find(y => y.id === id), out = [], e = env();
  out.push(['ok', 'Rispetta tutti i limiti di guida, impegno e riposo verificabili (motore ' + RULES.version + ').']);
  out.push(['ok', 'Mezzo compatibile con formato ' + t.formato + ' e compagnia ' + t.compagnia + '.']);
  const cp = carrierProblems(e, t); for (const [, m] of cp) out.push(['bad', m]);
  if (!cp.length) out.push(['ok', 'Compagnia compatibile con ritiro e riconsegna scelti.']);
  for (const [r, id, tm] of [['ritiro', t.ritiro, x.begin], ['riconsegna', t.tipo === 'diretto' ? t.riconsegna : null, x.end - 20]]) { const l = L(id); if (l?.orari) { const o = isOpen(l, tm); out.push([o.ok ? 'ok' : 'bad', `${l.nome} (${r}) ${o.ok ? 'aperto alle ' + hm(tm) : o.why}.`]); } else if (l && STRUCT.includes(l.tipo)) out.push(['warn', `${l.nome} (${r}): orari non disponibili, apertura non verificabile.`]); }
  out.push(['info', x.motivo]);
  if (x.dwellSrc === 'appreso') out.push(['info', 'Permanenza dal cliente appresa dalla memoria: ' + x.dwell + ' min.']);
  const ts = MEM.termStats(t.ritiro); if (ts.convenienti[0]) out.push(['info', 'Ritiro ' + locName(t.ritiro) + ': fascia storicamente più rapida = ' + ts.convenienti[0].fascia + ' (' + ts.convenienti[0].media + ' min).']);
  for (const m of tripStat(b, x, t).w) out.push(['warn', m]);
  return out;
}
function preview(t, cur) {
  const e = env(), c = S.plan.cfg;
  return S.plan.byDriver.filter(b => b !== cur).map(b => { if (!compat(b.driver, t)) return { b, ok: false, txt: 'formato/compagnia non compatibili' }; const r = evaluate(b.driver, [...b.trips, t].sort(byStartT), e, c); return r.ok ? { b, ok: true, txt: 'ok · vuoto ' + (r.empty - b.ev.empty >= 0 ? '+' : '') + (r.empty - b.ev.empty) + ' min · totale ' + r.earn.toFixed(2) + ' €' } : { b, ok: false, txt: r.code + ': ' + r.reason }; });
}
const AC = {
  get trips() { return S.trips; }, get locks() { return S.locks; }, getPlan: () => S.plan, regenerate: generate,
  snapshot: () => ({ trips: structuredClone(S.trips), locks: { ...S.locks }, plan: S.plan, assign: S.assign, derived: S.derived, opt: S.opt, approval: S.approval, extraBlock: S.extraBlock }),
  restore: s => { S.trips.splice(0, S.trips.length, ...s.trips); for (const k of Object.keys(S.locks)) delete S.locks[k]; Object.assign(S.locks, s.locks); Object.assign(S, { plan: s.plan, assign: s.assign, derived: s.derived, opt: s.opt, approval: s.approval, extraBlock: s.extraBlock }); },
};
function applyMove(id, delta, drv) {
  const r = tryMove(AC, id, delta, drv), nm = x => S.drivers.find(d => d.id === x)?.nome || x;
  flash = r.ok ? id + (delta ? ' spostato di ' + (delta > 0 ? '+' : '') + delta + ' min' : '') + (r.to !== r.from ? ' su ' + nm(r.to) : '') + ' e bloccato su ' + nm(r.to) + '; compensi, guida, impegno e vincoli ricalcolati e verificati.' : 'Spostamento rifiutato: ' + r.reason + '. Programmazione ripristinata.';
  selTrip = id; render(); document.querySelector(`.tb[data-trip="${id}"]`)?.focus();
}
const moveTrip = (id, drv) => applyMove(id, 0, drv);
const dcOpen = new Set();
const hd = v => hm(((Math.round(v) % 1440) + 1440) % 1440);
const SI = { da_ritirare: 'package', pronto: 'circle-check', attesa_disp: 'clock', da_verificare: 'triangle-alert', programmato: 'calendar', in_viaggio: 'truck', sganciato: 'link', pronto_agganciare: 'link', da_riconsegnare: 'refresh-cw', completato: 'check' }, sIco = k => ico(SI[k] || 'info', 14);
function turni() {
  const p = S.plan, g6 = p ? null : dashDay(), kp = d => { const L = S.trips.filter(t => t.data === d), a = p ? L.filter(t => S.assign?.[t.id]).length : 0; return `<div class="nomob">${k46([['Autisti', driversFree(S.drivers, d).length, 'Disponibili'], ['Viaggi', L.length, esc(dashLab(d))], ['Assegnati', p ? a : '—', p ? 'Piano proposto' : 'Da programmare'], ['Da assegnare', L.length - a, L.length - a ? 'Da risolvere' : 'Nessuno']])}</div>`; };
  if (!p) return `${flashMsg()}${kp(g6)}<section class="card tl6"><h2>Timeline operativa</h2><p class="note">Nessuna programmazione. Inserisci i viaggi e premi <b>Genera piano</b>: l’applicazione cerca le combinazioni migliori e verifica disponibilità, orari e normativa.</p><button class="btn alt" id="aprT" disabled>Approva</button></section>${assist53()}`;
  const days = planDays(p, p.unassigned.map(u => dayIndex(TF(t => t.id === u.id)?.data)));
  if (selDay == null || !days.includes(selDay)) selDay = days[0];
  const d0 = selDay * 1440, onDay = x => x.end > d0 && x.begin < d0 + 1440, rows = p.byDriver.filter(b => b.ev.per.some(onDay) || form.allDrv), tripOf = id => normalizeTrip(TF(t => t.id === id));
  const W = dayWindow(rows.flatMap(b => b.ev.per.filter(onDay).map(x => ({ from: x.begin - x.empty, to: x.end }))), d0), a = Math.min(W.a, d0 + 360), z = Math.max(W.z, d0 + 1080), pos = v => (((v - a) / (z - a)) * 100).toFixed(2), wd = (v, w) => Math.max(.3, ((Math.min(w, z) - Math.max(v, a)) / (z - a)) * 100).toFixed(2);
  const sel = selTrip && p.byDriver.some(b => b.trips.some(t => t.id === selTrip)) ? selTrip : null, nv = p.unassigned.filter(u => { const t = TF(x => x.id === u.id); return t && t.data === dayToDate(selDay); });
  const bl = blockers(S), stats = rows.map(b => ({ b, per: b.ev.per.filter(onDay).sort((x, y) => x.begin - y.begin), warn: b.ev.per.filter(onDay).some(x => tripStat(b, x, tripOf(x.id)).s !== 'ok') }));
  const allOk = !p.unassigned.length && p.byDriver.every(b => b.ev.per.every(x => tripStat(b, x, tripOf(x.id)).s === 'ok')), verd = p.unassigned.length || bl.length ? 'bad' : allOk ? 'ok' : 'warn', dEarn = (per, b) => dayEarn(per, id => tripOf(id).valore, b.ev.navs, selDay, p.cfg.navettaValue);
  const cls = id => (dirOf(tripOf(id)) === 'export' ? 'ex' : 'im'), short = t => `${esc(locName(t.ritiro))} → ${esc(t.cliente)} → ${esc(locName(t.riconsegna || t.destinazione))}`;
  const hours = Array.from({ length: Math.floor((z - a) / 240) + 1 }, (_, i) => `<span style="left:${(i * 24000 / (z - a)).toFixed(2)}%">${hd(a + i * 240)}</span>`).join('');
  const gantt = `<div class="gnt-w"><div class="gnt"><div class="gh"><span></span><div class="hr">${hours}</div></div>${stats.map(({ b, per, warn }) => `<div class="gr tl-r" data-drv="${esc(b.driver.id)}"><span class="gn"><b>${esc(b.driver.nome)}</b><small>${warn ? `<span class="cr">${ico('triangle-alert', 13)} criticità</span> ` : ''}${(b.ev.drive / 60).toFixed(1)} h · ${dEarn(per, b).toFixed(0)} €</small></span><div class="gt" data-span="${z - a}" style="--st:${(24000 / (z - a)).toFixed(3)}%">${b.ev.seg.filter(s => s.to > a && s.from < z && s.k !== 'servizio').map(s => `<i class="sg g-${s.k.replace('guida-', '')}" style="left:${pos(Math.max(s.from, a))}%;width:${wd(s.from, s.to)}%" title="${esc(s.k)} ${esc(hd(s.from))}–${esc(hd(s.to))}">${s.k === 'attesa' || s.k === 'pausa' ? s.k.toUpperCase() : ''}</i>`).join('')}${per.map(x => { const t = tripOf(x.id), st = tripStat(b, x, t); return `<button class="tb ${cls(x.id)}${st.s !== 'ok' ? ' w' : ''}${sel === x.id ? ' on' : ''}" data-trip="${esc(x.id)}" style="left:${pos(Math.max(x.begin - x.empty, a))}%;width:${wd(x.begin - x.empty, x.end)}%" aria-label="${esc(t.cliente)} ${esc(hd(x.begin))}–${esc(hd(x.end))}, ${esc(DIRL[dirOf(t)])}${S.locks[x.id] ? ', bloccato' : ''}. Frecce destra e sinistra: sposta di 30 minuti" title="${esc(t.cliente)} ${esc(hd(x.begin))}–${esc(hd(x.end))}"><b>${S.locks[x.id] ? ico('lock', 11) + ' ' : ''}${DIRL[dirOf(t)]}</b> <small>${esc(t.cliente)}</small></button>`; }).join('')}</div></div>`).join('') || '<p class="note">Nessun viaggio in questo giorno.</p>'}</div><p class="hint">${ico('info', 14)} Trascina un viaggio per spostarlo (30 minuti per passo, o su un altro autista) oppure usa le frecce. Ogni modifica ricalcola e riverifica compensi, orari e vincoli.</p><div class="lg"><span><i style="background:var(--ex)"></i>EXPORT</span><span><i style="background:var(--im)"></i>IMPORT</span><span><i style="background:var(--warn)"></i>criticità</span></div></div>`;
  const cards = `<div class="dcs">${stats.map(({ b, per, warn }) => `<article class="dc${dcOpen.has(b.driver.id) ? ' open' : ''}" data-dc="${esc(b.driver.id)}"><button class="dh2" aria-expanded="${dcOpen.has(b.driver.id)}"><span class="mn"><b>${esc(b.driver.nome)}</b><small class="dx6">${per.length} ${per.length === 1 ? "viaggio" : "viaggi"} · impegno ${(b.ev.engaged / 60).toFixed(1)} h${warn ? ' · ⚠ criticità' : ''}</small></span><span class="eu">${dEarn(per, b).toFixed(0)} €</span>${ico('chevron-down', 18)}</button><ul class="sq">${per.map(x => { const t = tripOf(x.id); return `<li class="${cls(x.id)}" style="order:${x.begin - d0}"><button class="opb${sel === x.id ? ' on' : ''}" data-trip="${esc(x.id)}" aria-pressed="${sel === x.id}"><span class="tm">${esc(hd(x.begin))}</span><span class="mn"><b>${esc(t.cliente)}</b><small>${short(t)}</small></span><span class="dtag ${cls(x.id)}">${DIRL[dirOf(t)]}</span></button></li>`; }).join('')}${b.ev.seg.filter(s => s.k === 'attesa' && s.to - s.from >= 15 && s.to > d0 && s.from < d0 + 1440).map(s => `<li class="wt" style="order:${s.from - d0}"><span class="opb"><span class="tm">${esc(hd(s.from))}</span><span class="dtag wt">ATTESA</span></span></li>`).join('')}</ul><div class="dcd">Guida ${(b.ev.drive / 60).toFixed(1)} h · impegno ${(b.ev.engaged / 60).toFixed(1)} h · vuoto ${b.ev.empty} min · totale ${b.ev.earn.toFixed(0)} €.<br>Tocca un viaggio per modificarlo o vedere le alternative.</div></article>`).join('') || '<p class="note">Nessun viaggio in questo giorno.</p>'}</div>`;
  return `${flashMsg()}${kp(dayToDate(selDay))}<section class="card tl6"><div class="th6"><div><h2>Timeline operativa</h2><p class="s6">Viaggi, attese e margini del piano proposto</p></div><div class="tx6"><span class="stb ${{ ok: 'ok', warn: 'wa', bad: 'ko' }[verd]}">${verd === 'ok' ? 'verificata' : verd === 'warn' ? 'con criticità' : p.unassigned.length ? p.unassigned.length + ' non assegnati' : 'approvazione bloccata'}</span><span class="stb ${status() === 'approvata' ? 'ok' : 'wa'}">${status()}</span><select id="day" aria-label="Giorno">${days.map(d => `<option value="${d}"${d === selDay ? ' selected' : ''}>${dayToDate(d)}</option>`).join('')}</select><button class="btn alt sm" id="aprT"${status() !== 'approvata' ? '' : ' disabled'}>${ico('circle-check', 16)} Approva</button></div></div>
  ${gantt}${cards}<label class="ck"><input type="checkbox" id="alld"${form.allDrv ? ' checked' : ''}> mostra tutti gli autisti</label></section>
  ${bl.length ? `<p class="al bad">${ico('triangle-alert', 18)}<span><b>Approvazione bloccata</b><small>${esc(bl.slice(0, 3).join(' · '))}</small></span></p>` : ''}${nv.length ? `<div class="row">${nv.map(u => `<button class="tb st-bad free" data-un="${esc(u.id)}" title="${esc(u.reason)}">${esc(u.id)} ✕ ${esc(u.code)}</button>`).join('')}</div>` : ''}
  ${panel(sel, p)}${form.unSel ? unPanel(p) : ''}<div class="ctx">${[['econ', 'Compensi'], ['norm', 'Normativa']].map(([k, n]) => `<button class="btn alt sm" data-t2="${k}">${n}</button>`).join('')}</div>${assist53()}`;
}
function panel(sel, p) {
  if (!sel) return '<section class="card"><p class="note">Tocca un viaggio nella timeline per vedere perché è abbinato, modificarlo, spostarlo o bloccarlo.</p></section>';
  const b = p.byDriver.find(y => y.trips.some(t => t.id === sel)), x = b.ev.per.find(y => y.id === sel), t = normalizeTrip(TF(y => y.id === sel)), st = tripStat(b, x, t), W = why(b, x, t), pv = preview(t, b);
  const gd = b.ev.seg.filter(s => s.trip === sel && s.k.startsWith('guida')).reduce((q, s) => q + s.to - s.from, 0);
  return `<section class="card st-box st-${st.s}"><h2>${esc(sel)} · ${esc(t.cliente)} <span class="tag ${st.s === 'ok' ? 'ok' : 'warn'}">${st.s === 'ok' ? 'verificato' : 'criticità'}</span></h2>
  <div class="kpis">${kpi(esc(b.driver.nome), 'autista')}${kpi(hd(x.begin) + '–' + hd(x.end), 'esecuzione')}${kpi(t.valore === null ? 'n.d.' : t.valore + ' €', 'compenso viaggio')}${kpi(b.ev.earn.toFixed(2) + ' €', 'totale autista')}${kpi(gd + ' + ' + x.empty + ' min', 'percorrenza carico + vuoto')}${kpi((b.ev.drive / 60).toFixed(1) + ' h / ' + (b.ev.engaged / 60).toFixed(1) + ' h', 'guida / impegno autista')}</div>
  <h3>Perché</h3><ul class="why">${W.map(([k, m]) => `<li class="w-${k}">${k === 'ok' ? '✓' : k === 'bad' ? '✕' : k === 'warn' ? '⚠' : 'ℹ'} ${esc(m)}</li>`).join('')}</ul>
  <div class="grid"><div><label>Sposta su<select id="mv">${pv.map(r => `<option value="${esc(r.b.driver.id)}"${r.ok ? '' : ' disabled'}>${r.ok ? '✓' : '✕'} ${esc(r.b.driver.nome)} — ${esc(r.txt)}</option>`).join('')}</select></label></div>
  <div><label>Data<input type="date" id="ed-d" value="${esc(t.data)}"></label></div><div><label>Ora<input type="time" id="ed-o" value="${esc(t.ora)}"></label></div><div><label>Compenso €<input type="number" step="0.01" id="ed-v" value="${t.valore ?? ''}"></label></div></div>
  <div class="row"><button class="btn" id="b-mv">Sposta</button><button class="btn alt" id="b-lk">${S.locks[sel] ? 'Sblocca' : ico('lock', 14) + ' Blocca su ' + esc(b.driver.nome)}</button><button class="btn alt" id="b-ed">Applica modifica</button></div>
  <p class="note">Gli spostamenti incompatibili sono disabilitati con il motivo; ogni modifica ricalcola compensi, percorrenze, guida e impegno.</p></section>`;
}
function unPanel(p) {
  const u = p.unassigned.find(x => x.id === form.unSel), t = TF(x => x.id === form.unSel); if (!u || !t) return '';
  return `<section class="card st-box st-bad"><h2>${esc(u.id)} · ${esc(t.cliente)} <span class="tag bad">${esc(u.code)}</span></h2><p>✕ ${esc(u.reason)}</p><div class="grid"><div><label>Data<input type="date" id="ed-d" value="${esc(t.data)}"></label></div><div><label>Ora<input type="time" id="ed-o" value="${esc(t.ora)}"></label></div></div><div class="row"><button class="btn" id="b-ed">Applica modifica e ricalcola</button></div></section>`;
}
function bindTurni() {
  $('#genT').onclick = () => $('#genbtn').click(); $('#as-ric').onclick = ricalcola; const ab = $('#aprT'); if (ab) ab.onclick = approva;
  const ar = $('#as-run'); if (ar) ar.onclick = () => { try { runAssist(); flash = 'Assegnazioni suggerite: bozza da approvare.'; } catch (e) { flash = 'Suggerimento non disponibile: ' + e.message; } render(); };
  const au = $('#as-auto'); if (au) au.onchange = () => { S.assist53 = au.checked; render(); };
  document.querySelectorAll('[data-t2]').forEach(b => b.onclick = () => { tab = b.dataset.t2; render(); });
  document.querySelectorAll('[data-dc]').forEach(c => c.querySelector('.dh2').onclick = e => { const o = c.classList.toggle('open'); o ? dcOpen.add(c.dataset.dc) : dcOpen.delete(c.dataset.dc); e.currentTarget.setAttribute('aria-expanded', o); });
  const d = $('#day'); if (!d) return; d.onchange = () => { selDay = +d.value; render(); };
  $('#alld').onchange = e => { form.allDrv = e.target.checked; render(); };
  document.querySelectorAll('.tb[data-trip],.opb[data-trip]').forEach(b => {
    const id = b.dataset.trip, choose = () => { selTrip = id; form.unSel = null; render(); };
    if (b.classList.contains('opb')) { b.onclick = choose; return; }
    let x0 = null, moved = false, w = 1;
    b.onpointerdown = e => { x0 = e.clientX; b._y0 = e.clientY; moved = false; w = b.parentElement.getBoundingClientRect().width; b.setPointerCapture(e.pointerId); };
    b.onpointermove = e => { if (x0 == null) return; const dx = e.clientX - x0; if (Math.abs(dx) > 5 || Math.abs(e.clientY - b._y0) > 5) { moved = true; b.classList.add('drag'); } if (moved) b.style.transform = `translate(${dx}px,${e.clientY - b._y0}px)`; };
    b.onpointerup = e => {
      if (x0 == null) return; const dx = e.clientX - x0; x0 = null; b.classList.remove('drag'); b.style.transform = '';
      if (!moved) return choose();
      const gt = b.parentElement, span = Number(gt.dataset.span) || 1, delta = snapMin(dx, w / span), row = document.elementFromPoint(e.clientX, e.clientY)?.closest('.tl-r'), drv = row && row.dataset.drv !== gt.closest('.tl-r').dataset.drv ? row.dataset.drv : null;
      if (!delta && !drv) return; if (drv && S.plan.byDriver.find(q => q.driver.id === drv)?.trips.some(t => t.id === id)) return; applyMove(id, delta, drv);
    };
    b.onpointercancel = () => { x0 = null; b.classList.remove('drag'); b.style.transform = ''; };
    b.onkeydown = e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); applyMove(id, e.key === 'ArrowRight' ? 30 : -30, null); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } };
  });
  document.querySelectorAll('[data-un]').forEach(b => b.onclick = () => { form.unSel = b.dataset.un; selTrip = null; render(); });
  const ed = $('#b-ed'); if (ed) ed.onclick = () => { const id = selTrip || form.unSel, nd = $('#ed-d').value, no = $('#ed-o').value; if (!nd || !no) return; const r = editTrip(AC, id, { data: nd, ora: no, ...($('#ed-v') ? { valore: num($('#ed-v').value) } : {}) }); flash = r.ok ? id + ' modificato: programmazione ricalcolata e riverificata.' : 'Modifica rifiutata: ' + r.reason + '. Programmazione, assegnazioni e approvazione ripristinate.'; render(); };
  const mv = $('#b-mv'); if (mv) mv.onclick = () => { const v = $('#mv').value; if (v) moveTrip(selTrip, v); };
  const lk = $('#b-lk'); if (lk) lk.onclick = () => { if (S.locks[selTrip]) delete S.locks[selTrip]; else S.locks[selTrip] = S.plan.byDriver.find(b => b.trips.some(t => t.id === selTrip)).driver.id; save(); render(); };
}
function globalSearch(q, bid = 'sr') {
  const n = nz(q), box = $('#' + bid); if (!n) { box.hidden = true; box.innerHTML = ''; return; }
  const cl = [...new Set([...S.trips.map(t => t.cliente), ...S.locations.filter(l => l.cliente).map(l => l.cliente)])].filter(x => nz(x).includes(n)).slice(0, 5);
  const co = search(CARR(), q, carrierUse()).slice(0, 5), st = structs().filter(l => nz([l.nome, l.indirizzo, l.porto].join(' ')).includes(n)).slice(0, 6);
  const it = [...co.map(c => `<button data-go="comp|${esc(c.id)}">${mono(c)} ${esc(c.nome)} <small>${esc(c.codice || '')}</small></button>`), ...st.map(l => `<button data-go="term|${esc(l.id)}"><span class="mono" style="background:var(--blue)">${esc(l.tipo[0].toUpperCase())}</span> ${esc(l.nome)} <small>${esc(l.tipo)} ${esc(l.porto || '')}</small></button>`), ...cl.map(c => `<button data-go="cli|${esc(c)}"><span class="mono" style="background:var(--teal)">C</span> ${esc(c)} <small>cliente</small></button>`)];
  box.hidden = false; box.innerHTML = it.join('') || '<p class="note" style="padding:8px">Nessun risultato.</p>';
  box.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { const [k, id] = b.dataset.go.split('|'); $('#q').value = ''; const q2 = $('#q2'); if (q2) q2.value = ''; box.hidden = true; $('#more').hidden = true; if (k === 'cli') { tab = 'clienti'; render(); } else goCard(k, id); });
}

// ---- V2.3–V2.4: container lifecycle, ottimizzatore, calendario, mappa ----
const nowMin = () => Math.floor(Date.now() / 60000);
const CONT = () => MEM.catalog('container', 'cid').filter(c => c.numero);
const byNum = () => Object.fromEntries(CONT().map(c => [c.numero, c]));
const carrierAllows = n => { const c = CARR().find(x => nz(x.nome) === nz(n)); return c?.streetTurn !== 'non ammesso'; };
const comboBad = t => { const s = MEM.comboStats(`${t.tipo}|${t.ritiro}>${t.destinazione}`); return s.n >= 3 && s.tasso < 0.5; };
const ctx24 = () => ({ now: nowMin(), byNum: byNum(), carrierAllows, comboBad });
const TF = p => Object.values(S.derived || {}).find(p) || S.trips.find(p);
const saveCont = async c => { await MEM.setCatalog('container', 'cid', { ...c, id: c.numero }, 'reale'); };
const dt = v => (v ? esc(String(v).replace('T', ' ')) : '—');
const lvTag = r => `<span class="tag ${r.level === 'ok' ? 'ok' : r.level === 'warn' ? 'warn' : 'bad'}">${r.level === 'ok' ? 'in regola' : r.level === 'warn' ? 'scadenza < 48 h' : 'scaduto / a rischio'}</span>`;
const applyRes = r => { S.plan = r.plan; S.derived = Object.fromEntries(r.trips.filter(t => t.merged || t.spostatoDa || t.accettazione).map(t => [t.id, t])); S.assign = Object.fromEntries(r.plan.byDriver.flatMap(b => b.trips.map(t => [t.id, b.driver.id]))); wkRevoca(S); };
function runGen(locks = S.locks) {
  const DRV = DR(), vin = vincoliSemirimorchio(PT(), DRV, env(), cfgEff(), locks, SOST()), P = vin.trips; locks = vin.locks;
  if (S.adv === false) { S.opt = null; S.derived = Object.fromEntries(P.filter(t => t.accettazione).map(t => [t.id, t])); S.plan = completaPiano(planTrips(P, DRV, env(), cfgEff(), { locks }), vin); S.assign = Object.fromEntries(S.plan.byDriver.flatMap(b => b.trips.map(t => [t.id, b.driver.id]))); wkRevoca(S); extraBlock(); return; }
  const R = runStrategies(P, DRV, env(), cfgEff(), ctx24(), { locks }); S.opt = R; applyRes(R.best); completaPiano(S.plan, vin); extraBlock();
}
function extraBlock() {
  const P = S.plan, out = [], T = TRL();
  if (!P) { S.extraBlock = []; return; }
  const pres = []; for (const b of P.byDriver) for (const x of b.ev.per) { const t = tripOf(x.id), c = byNum()[t?.container]; if (c && presumed(c, x.begin)) pres.push(t.id); }
  if (pres.length) out.push(pres.length + ' viaggi basati su disponibilità container presunta (' + pres.slice(0, 5).join(', ') + '): conferma la disponibilità.');
  const noCut = S.trips.filter(t => t.booking && !NAVI()[t.booking]?.cutoff); if (noCut.length) out.push(noCut.length + ' viaggi con booking senza cut-off confermato: conformità all’accettazione non verificabile.');
  if (!T.length) out.push('Nessun semirimorchio inserito: disponibilità dei semirimorchi non verificabile.'); else { const r = assignTrailers(P, T, id => normalizeTrip(tripOf(id))); if (r.unmet.length) out.push(r.unmet.length + ' viaggi senza semirimorchio disponibile.'); }
  const un = (P.unassigned || []).filter(u => u.code === 'DISPONIBILITA_NON_CONFERMATA'); if (un.length) out.push(un.length + ' viaggi trattenuti: ritiro prima della disponibilità del container.');
  const live = new Set(S.locations.filter(l => MEM.termStats(l.id).tutte.n >= MEM.minN).map(l => l.id)), fg = facilityGaps(PT(), S.locations, Object.fromEntries([...live].map(i => [i, true])));
  if (fg.length) out.push(fg.length + ' strutture con informazioni indispensabili mancanti (' + fg.slice(0, 4).map(g => g.nome + ': ' + g.mancanti.join('/')).join('; ') + (fg.length > 4 ? '…' : '') + '): completa l’anagrafica prima dell’approvazione.');
  const tg = withoutPendingGaps(tripGaps(PT(), { byNum: byNum(), navi: NAVI(), locations: S.locations })); if (tg.length) out.push(tg.length + ' viaggi con dati indispensabili mancanti (' + tg.slice(0, 4).map(g => g.id + ': ' + g.motivo).join('; ') + (tg.length > 4 ? '…' : '') + ').');
  out.push(...violazioni(P, SOST()));
  S.extraBlock = out;
}
const contLoc = id => locName(id);
function cont() {
  const list = CONT(), f = { stato: 'disponibile_terminal', direzione: 'import', pienoVuoto: 'pieno', formato: '40', ...(form.ct || {}) }, sel = list.find(c => c.numero === form.cs), v = f.numero ? validateIso6346(f.numero) : null;
  const L = (n, sv, blank) => `<select name="${n}">${blank ? '<option value="">—</option>' : ''}${S.locations.map(l => `<option value="${esc(l.id)}"${l.id === sv ? ' selected' : ''}>${esc(l.nome)}</option>`).join('')}</select>`;
  const O = (n, arr, sv) => `<select name="${n}">${arr.map(([k, t]) => `<option value="${k}"${k === sv ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const stt = (sel && !sel.chiuso) ? STATI.filter(s => canMove(sel.stato, s)) : [];
  return `${flashMsg()}<section class="card"><h2>Container — ciclo di vita</h2><p class="note">Dati inseriti dall’amministratore (o da LTS in sola lettura quando disponibile). Persistono solo su questo dispositivo, nella memoria logistica; nessuna penale viene stimata: se non inserita resta “non quantificabile”.</p>
  <form id="cf" class="grid">
  <div><label>Numero container (ISO 6346)<input name="numero" value="${esc(f.numero || '')}" placeholder="es. CSQU3054383" autocomplete="off" required></label><small id="cv" class="${v?.ok ? 'ok' : 'err'}">${v ? (v.ok ? '✓ numero valido' : '✕ ' + esc(v.motivo)) : ''}</small></div>
  <div><label>Compagnia<input name="compagnia" list="comp" value="${esc(f.compagnia || '')}" required></label></div>
  <div><label>Formato<select name="formato">${FORMATI.map(x => `<option${x === f.formato ? ' selected' : ''}>${x}</option>`).join('')}</select></label></div>
  <div><label>Import / export${O('direzione', [['import', 'Import'], ['export', 'Export']], f.direzione)}</label></div>
  <div><label>Pieno / vuoto${O('pienoVuoto', [['pieno', 'Pieno'], ['vuoto', 'Vuoto']], f.pienoVuoto)}</label></div>
  <div><label>Stato operativo${O('stato', STATI.map(s => [s, STATO_LABEL[s]]), f.stato)}</label></div>
  <div><label>Posizione attuale${L('posizione', f.posizione)}</label></div>
  <div><label>Disponibile al ritiro dal<input type="datetime-local" name="disponibileDal" value="${esc(f.disponibileDal || '')}"></label></div>
  <div><label>Disponibilità prevista<input type="datetime-local" name="dispPrevista" value="${esc(f.dispPrevista || '')}"></label></div>
  <div><label>Disponibilità confermata (vuoto = non confermata)<input type="datetime-local" name="dispConfermata" value="${esc(f.dispConfermata || '')}"></label></div>
  <div><label>Scadenza ritiro<input type="datetime-local" name="scadenzaRitiro" value="${esc(f.scadenzaRitiro || '')}"></label></div>
  <div><label>Terminal di ritiro<select name="terminalRitiro"><option value="">—</option>${S.locations.filter(l => STRUCT.includes(l.tipo)).map(l => `<option value="${esc(l.id)}"${l.id === f.terminalRitiro ? ' selected' : ''}>${esc(l.nome)}</option>`).join('')}</select></label></div>
  <div><label>Cliente di destinazione${L('clienteDest', f.clienteDest, 1)}</label></div>
  <div><label>Semirimorchio associato<select name="semirimorchio"><option value="">—</option>${TRL().map(r => `<option${r.id === f.semirimorchio ? ' selected' : ''}>${esc(r.id)}</option>`).join('')}</select></label></div>
  <div><label>Autorizzazioni (testo)<input name="autorizzazioni" value="${esc(f.autorizzazioni || '')}"></label></div>
  <div><label>Sganciato presso (cliente)${L('sganciatoPresso', f.sganciatoPresso, 1)}</label></div>
  <div><label>Disponibile per aggancio dal<input type="datetime-local" name="disponibilePerAggancio" value="${esc(f.disponibilePerAggancio || '')}"></label></div>
  <div><label>Riconsegna a (terminal/deposito)${L('riconsegnaA', f.riconsegnaA, 1)}</label></div>
  <div><label>Scadenza riconsegna<input type="datetime-local" name="scadenzaRiconsegna" value="${esc(f.scadenzaRiconsegna || '')}"></label></div>
  <div><label>Scadenza portuale (free time)<input type="datetime-local" name="scadenzaPortuale" value="${esc(f.scadenzaPortuale || '')}"></label></div>
  <div><label>Penale giornaliera € (se nota)<input type="number" min="0" step="0.01" name="penaleGiornaliera" value="${esc(f.penaleGiornaliera ?? '')}"></label></div>
  <div><label>Street Turn autorizzato dalla compagnia<select name="st"><option value="">non autorizzato / non verificato</option><option value="1"${f.st === '1' ? ' selected' : ''}>autorizzato</option></select></label></div>
  <div><label>Riferimento autorizzazione Street Turn<input name="stRif" value="${esc(f.stRif || '')}"></label></div>
  <div><label>Condizioni container (per riutilizzo vuoto)<select name="condizioni">${[['', 'non verificate'], ['idoneo', 'idoneo'], ['da_verificare', 'da verificare'], ['danneggiato', 'danneggiato']].map(([v, l]) => `<option value="${v}"${(f.condizioni || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div></form>
  <div id="cerr" class="err"></div><div class="row"><button class="btn" id="csv">Salva container</button><button class="btn alt" id="cpg"${list.length ? '' : ' disabled'}>Cancella container locali</button></div></section>
  <section class="card"><h2>Schede container (${list.length})</h2><div class="cards">${list.map(c => { const r = risk(c, nowMin()); return `<div class="cardsel st-${r.level === 'ok' ? 'ok' : r.level === 'warn' ? 'warn' : 'bad'}${c.numero === form.cs ? ' on' : ''}" data-cs="${esc(c.numero)}"><b>${esc(c.numero)}</b><small>${esc(c.compagnia)} · ${esc(c.formato)} · ${c.direzione} · ${c.pienoVuoto}</small><small>${esc(STATO_LABEL[c.stato])} @ ${esc(contLoc(c.posizione))}</small>${lvTag(r)}</div>`; }).join('') || '<p class="note">Nessun container inserito.</p>'}</div></section>
  ${sel ? (() => { const r = risk(sel, nowMin()); return `<section class="card"><h2>${esc(sel.numero)} ${lvTag(r)}</h2><ul class="why">${r.why.map(w => `<li class="w-bad">${esc(w)}</li>`).join('')}</ul>
  <p>Posizione: <b>${esc(contLoc(sel.posizione))}</b> · disponibile dal ${dt(sel.disponibileDal)} · sganciato presso ${esc(contLoc(sel.sganciatoPresso))} · aggancio dal ${dt(sel.disponibilePerAggancio)} · riconsegna a ${esc(contLoc(sel.riconsegnaA))} entro ${dt(sel.scadenzaRiconsegna)} · scadenza portuale ${dt(sel.scadenzaPortuale)} · penale/giorno ${sel.penaleGiornaliera ?? 'non nota'} € · Street Turn ${sel.streetTurn?.autorizzato ? 'autorizzato (' + esc(sel.streetTurn.riferimento) + ')' : 'non autorizzato'}.</p>
  <div class="row">${stt.map(s => `<button class="btn alt sm" data-mv="${s}">→ ${esc(STATO_LABEL[s])}</button>`).join('')}<button class="btn alt sm" id="c2t">Crea viaggio dal container</button></div>
  <h3>Storico movimenti</h3>${tbl(['Quando', 'Evento', 'Nota'], [...(sel.storico || [])].reverse().map(e => `<tr><td>${esc(new Date(e.ts * 60000).toISOString().slice(0, 16).replace('T', ' '))}</td><td>${esc(e.ev)}</td><td>${esc(e.nota || '')}</td></tr>`), 'Nessun movimento registrato.')}</section>`; })() : ''}`;
}
function bindCont() {
  const read = () => { const f = Object.fromEntries(new FormData($('#cf'))); return f; };
  $('#cf').oninput = () => { form.ct = read(); const v = validateIso6346(form.ct.numero); const e = $('#cv'); e.className = v.ok ? 'ok' : 'err'; e.textContent = form.ct.numero ? (v.ok ? '✓ numero valido' : '✕ ' + v.motivo) : ''; };
  document.querySelectorAll('[data-cs]').forEach(b => b.onclick = () => { form.cs = b.dataset.cs; const c = byNum()[b.dataset.cs]; form.ct = { ...c, st: c.streetTurn?.autorizzato ? '1' : '', stRif: c.streetTurn?.riferimento || '' }; render(); });
  $('#csv').onclick = async () => {
    const f = read(), old = byNum()[validateIso6346(f.numero).numero];
    const { errori, rec } = normContainer({ ...old, ...f, streetTurn: f.st ? { autorizzato: true, riferimento: f.stRif } : undefined, penaleGiornaliera: f.penaleGiornaliera, sganciatoPresso: f.sganciatoPresso || undefined, riconsegnaA: f.riconsegnaA || undefined, clienteDest: f.clienteDest || undefined });
    if (errori.length) return $('#cerr').textContent = errori.join('; ');
    let c = rec; if (!old) c = addEvent(c, 'Container registrato', STATO_LABEL[c.stato] + ' @' + contLoc(c.posizione)); else if (old.stato !== c.stato) { try { c = setStato({ ...c, stato: old.stato }, c.stato, {}, 'modifica scheda'); } catch (e) { return $('#cerr').textContent = e.message; } }
    await saveCont(c); form.cs = c.numero; form.ct = null; flash = 'Container salvato.'; render();
  };
  $('#cpg').onclick = async () => { if (confirm('Cancellare tutti i container salvati su questo dispositivo? Le versioni della memoria già create restano finché non le elimini.')) { await MEM.purge('container'); form.cs = null; flash = 'Container locali cancellati.'; render(); } };
  document.querySelectorAll('[data-mv]').forEach(b => b.onclick = async () => {
    const c = byNum()[form.cs], s = b.dataset.mv; const extra = {};
    if (s === 'sganciato_cliente') { const p = prompt('Cliente (ID struttura) dove viene sganciato: ' + S.locations.map(l => l.id + '=' + l.nome).join(', '), c.sganciatoPresso || ''); if (!p || !S.locations.some(l => l.id === p)) return; extra.sganciatoPresso = p; extra.posizione = p; }
    if (s === 'riconsegnato' && c.sganciatoPresso) { const g = (nowMin() - ((c.storico || []).filter(e => /sganciato/.test(e.ev)).pop()?.ts ?? nowMin())) / 1440; await MEM.registerRecovery({ cliente: locName(c.sganciatoPresso), giorni: Math.round(g * 10) / 10, container: c.numero }); }
    try { await saveCont(setStato(c, s, extra, '')); } catch (e) { flash = e.message; } render();
  });
  const t = $('#c2t'); if (t) t.onclick = () => { const c = byNum()[form.cs]; const n = S.seq++; S.trips.push({ ...tripFromContainer(c, n, { data: today(), ora: '08:00', destinazione: c.riconsegnaA }), valore: null }); invalidatePlan(); flash = 'Viaggio creato dal container: completa tariffa e destinazione in Viaggi.'; tab = 'viaggi'; render(); };
}
function recup() {
  const t = nowMin(), rec = recoveries(CONT(), t, locName), scad = CONT().map(c => ({ c, r: risk(c, t) })).filter(x => x.r.level !== 'ok').sort((a, b) => (a.r.level === 'bad' ? 0 : 1) - (b.r.level === 'bad' ? 0 : 1));
  return `${flashMsg()}<section class="card"><h2>Container sganciati da recuperare (${rec.length})</h2>${tbl(['Container', 'Compagnia', 'Presso', 'Aggancio', 'Riconsegna a', 'Scadenza', 'Stima permanenza appresa', 'Rischio', ''], rec.map(x => { const e = MEM.recoveryDays(x.presso); return `<tr><td>${esc(x.c.numero)}</td><td>${esc(x.c.compagnia)}</td><td>${esc(x.presso)}</td><td>${x.ready === null ? 'data non nota' : x.ready ? '<span class="tag ok">disponibile</span>' : 'dal ' + dt(x.c.disponibilePerAggancio)}</td><td>${esc(contLoc(x.c.riconsegnaA))}</td><td>${dt(x.c.scadenzaRiconsegna)}</td><td>${e.giorni == null ? 'memoria insufficiente (' + e.n + ' registrazioni)' : e.giorni + ' g (' + e.n + ' reg.)'}</td><td>${lvTag(x.r)}</td><td><button class="btn sm" data-rc="${esc(x.c.numero)}"${x.c.riconsegnaA ? '' : ' disabled title="Indica il terminal/deposito di riconsegna"'}>Crea recupero</button></td></tr>`; }), 'Nessun container sganciato o vuoto da riconsegnare.')}</section>
  <section class="card"><h2>Scadenze imminenti (${scad.length})</h2>${tbl(['Container', 'Stato', 'Dettaglio', 'Penale stimabile', ''], scad.map(x => `<tr><td>${esc(x.c.numero)}</td><td>${esc(STATO_LABEL[x.c.stato])}</td><td style="white-space:normal">${x.r.why.map(esc).join('; ')}</td><td>${x.c.penaleGiornaliera != null ? x.c.penaleGiornaliera + ' €/g' : 'non quantificabile'}</td><td>${lvTag(x.r)}</td>`), 'Nessuna scadenza entro 48 ore.')}</section>`;
}
function bindRecup() { document.querySelectorAll('[data-rc]').forEach(b => b.onclick = () => { const c = byNum()[b.dataset.rc], n = S.seq++; S.trips.push({ ...recoveryTrip(c, n, { data: today(), ora: '08:00' }) }); invalidatePlan(); flash = 'Viaggio di recupero creato (' + c.numero + '): inserisci data, ora e compenso in Viaggi.'; tab = 'viaggi'; render(); }); }
function cal() {
  const p = S.plan; if (!p) return `${flashMsg()}<section class="card"><p>Nessuna programmazione. Premi <b>GENERA PROGRAMMAZIONE</b>.</p></section>`;
  const days = planDays(p); if (!days.length) return '<section class="card"><p>Nessun viaggio assegnato.</p></section>';
  const d0 = form.cd != null && days.includes(+form.cd) ? +form.cd : days[0], wk = weekKey(d0), wd = Array.from({ length: 7 }, (_, i) => wk + i), mode = form.cm || 'w';
  const rows = p.byDriver.filter(b => b.ev.per.length);
  const head = `<div class="row"><button class="btn${mode === 'g' ? '' : ' alt'} sm" data-cm="g">Giorno</button><button class="btn${mode === 'w' ? '' : ' alt'} sm" data-cm="w">Settimana</button><select id="cdsel">${days.map(d => `<option value="${d}"${d === d0 ? ' selected' : ''}>${dayToDate(d)}</option>`).join('')}</select></div>`;
  if (mode === 'g') { const ev = rows.flatMap(b => b.ev.per.filter(x => Math.floor(x.begin / 1440) === d0).map(x => ({ b, x, t: TF(y => y.id === x.id) }))).sort((a, b) => a.x.begin - b.x.begin); return `${flashMsg()}<section class="card"><h2>Calendario giornaliero ${dayToDate(d0)}</h2>${head}${tbl(['Ora', 'Autista', 'Viaggio', 'Cliente', 'Percorso', 'Accettazione', 'Fine', '€'], ev.map(({ b, x, t }) => `<tr><td>${hm(x.begin)}</td><td>${esc(b.driver.nome)}</td><td>${esc(x.id)}${t?.merged ? ' <span class="tag ok">Street Turn</span>' : ''}</td><td>${esc(t?.cliente || '')}</td><td>${esc(locName(t?.ritiro))} → ${esc(locName(t?.destinazione))}${t?.via?.length ? ' → ' + esc(t.via.map(v => locName(v.sito)).join(' → ')) : ''}</td><td>${t?.accettazione ? dt(t.accettazione.apertura) + ' → ' + dt(t.accettazione.cutoff) : '—'}${t?.dh ? ' <span class="tag ok">Drop&Hook</span>' : ''}</td><td>${hm(x.end)}</td><td>${t?.valore ?? '—'}</td></tr>`), 'Nessun viaggio.')}</section>`; }
  return `${flashMsg()}<section class="card"><h2>Calendario settimanale</h2>${head}${tbl(['Autista', ...wd.map(d => dayToDate(d).slice(5))], rows.map(b => `<tr><td>${esc(b.driver.nome)}</td>${wd.map(d => { const v = b.ev.per.filter(x => Math.floor(x.begin / 1440) === d); const e = dayEarn(b.ev.per, id => TF(y => y.id === id)?.valore, b.ev.navs, d, p.cfg.navettaValue); return `<td>${v.length ? `<b>${v.length}</b> viaggi<br><small>${e.toFixed(0)} €</small>` : '·'}</td>`; }).join('')}</tr>`))}</section>`;
}
function bindCal() { document.querySelectorAll('[data-cm]').forEach(b => b.onclick = () => { form.cm = b.dataset.cm; render(); }); const s = $('#cdsel'); if (s) s.onchange = () => { form.cd = s.value; render(); }; }
function mappa() {
  const L = S.locations.map(l => ({ ...l, lat: l.lat ?? latestCI().get(l.id)?.lat, lon: l.lon ?? latestCI().get(l.id)?.lon })).filter(l => Number.isFinite(+l.lat) && Number.isFinite(+l.lon) && l.lat !== '' && l.lon !== ''), no = S.locations.length - L.length;
  if (L.length < 2) return `${flashMsg()}<section class="card"><h2>Mappa operativa</h2><p class="note">Servono le coordinate GPS di almeno 2 strutture (Anagrafiche → Terminal e porti, oppure Customer Intelligence). Nessuna posizione viene inventata.</p></section>`;
  const la = L.map(l => +l.lat), lo = L.map(l => +l.lon), [a0, a1, o0, o1] = [Math.min(...la), Math.max(...la), Math.min(...lo), Math.max(...lo)], W = 640, H = 420, X = l => 30 + (o1 > o0 ? (+l.lon - o0) / (o1 - o0) : 0.5) * (W - 60), Y = l => 30 + (a1 > a0 ? (a1 - +l.lat) / (a1 - a0) : 0.5) * (H - 60);
  const by = Object.fromEntries(L.map(l => [l.id, l])), P = S.plan, lines = [];
  if (P) for (const b of P.byDriver) for (const t of b.trips) { const tt = TF(y => y.id === t.id) || t, pts = [tt.ritiro, tt.destinazione, ...(tt.via || []).map(v => v.sito), tt.tipo === 'diretto' ? tt.riconsegna : null].filter(Boolean).map(i => by[i]).filter(Boolean); if (pts.length > 1) lines.push(`<polyline points="${pts.map(q => X(q).toFixed(0) + ',' + Y(q).toFixed(0)).join(' ')}" fill="none" stroke="${tt.merged ? '#2fbf71' : '#4aa3d8'}" stroke-width="${tt.merged ? 3 : 1.5}" opacity=".55"/>`); }
  const dropped = new Set(recoveries(CONT(), nowMin()).map(x => x.c.sganciatoPresso || x.c.posizione));
  return `${flashMsg()}<section class="card"><h2>Mappa operativa</h2><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Mappa operativa schematica" style="width:100%;background:#0d1b24;border-radius:8px">${lines.join('')}${L.map(l => `<g><circle cx="${X(l).toFixed(0)}" cy="${Y(l).toFixed(0)}" r="${l.tipo === 'cliente' ? 5 : 8}" fill="${dropped.has(l.id) ? '#e5534b' : l.tipo === 'cliente' ? '#e0a82e' : '#7aa2f7'}"/><text x="${(X(l) + 10).toFixed(0)}" y="${(Y(l) + 4).toFixed(0)}" fill="#cfe3ee" font-size="11">${esc(l.nome)}</text></g>`).join('')}</svg>
  <p class="note">Schema in proiezione semplice (nessuna mappa esterna, nessun dato inviato). Blu = strutture, giallo = clienti, rosso = container sganciati da recuperare, linee = percorsi assegnati (verde = Street Turn). ${no ? no + ' strutture senza coordinate non sono mostrate.' : ''}</p></section>`;
}
function opt() {
  const R = S.opt; const head = `${flashMsg()}<section class="card"><h2>Ottimizzatore avanzato</h2><div class="row"><label><input type="checkbox" id="adv"${S.adv === false ? '' : ' checked'}> Ottimizzatore avanzato (confronto automatico di ${strategyList().length} strategie; con l’opzione spenta si usa il motore V2.1)</label></div><p class="note">Street Turn solo con autorizzazione esplicita della compagnia registrata sul container (con riferimento). Ogni strategia passa dal motore normativo: nessun indicatore migliora violando vincoli.</p></section>`;
  if (!R) return head + '<section class="card"><p>Premi <b>GENERA PROGRAMMAZIONE</b> con l’ottimizzatore attivo per vedere il confronto.</p></section>';
  const M = (r, k, f = x => x) => f(r.m[k]), cur = S.plan === R.best.plan || R.risultati.find(r => r.plan === S.plan)?.id;
  return `${head}<section class="card"><h2>Strategie a confronto</h2>${tbl(['Strategia', 'Non assegnati', 'Vuoto (h)', 'Attese (h)', 'Dispers. guadagni (CV)', 'Dispers. ore', 'A rischio', 'Penali stimate €', 'Scadenze a rischio', 'Punteggio', ''], R.risultati.map(r => `<tr${r.id === R.best.id ? ' class="best"' : ''}><td>${esc(r.nome)}${r.id === R.best.id ? ' <span class="tag ok">migliore</span>' : ''}</td><td>${r.m.nonAssegnati}</td><td>${(r.m.vuotoMin / 60).toFixed(1)}</td><td>${(r.m.attesaMin / 60).toFixed(1)}</td><td>${r.m.cvGuadagno}</td><td>${r.m.stdOre}</td><td>${r.m.aRischio}</td><td>${r.m.penale}${r.m.penaleIncognita ? ' <small>+' + r.m.penaleIncognita + ' non quantificabili</small>' : ''}</td><td>${r.m.scadenzeInRischio}</td><td>${r.m.score}</td><td><button class="btn alt sm" data-ap="${r.id}"${S.plan === r.plan ? ' disabled' : ''}>${S.plan === r.plan ? 'in uso' : 'Applica'}</button></td></tr>`))}</section>
  <section class="card"><h2>Perché questa proposta</h2><ul class="why">${R.why.map(w => `<li>${esc(w)}</li>`).join('')}</ul></section>
  <section class="card"><h2>Combinazioni trovate nel piano in uso (${R.combos.length})</h2>${tbl(['Autista', 'Viaggi', 'Tipo', 'Vuoto (min)', 'Attesa (min)'], R.combos.map(c => `<tr><td>${esc(c.nome)}</td><td>${esc(c.a === c.b ? c.a : c.a + ' → ' + c.b)}</td><td>${c.tipi.map(esc).join(', ')}</td><td>${c.vuoto}</td><td>${c.attesa}</td></tr>`), 'Nessuna combinazione.')}</section>
  <section class="card"><h2>Street Turn applicati</h2>${tbl(['Viaggio unito', 'Container', 'Vuoto evitato (min, stima)'], (S.plan.merges || []).map(m => `<tr><td>${esc(m.id)}</td><td>${esc(m.container)}</td><td>${Math.round(m.save)}</td>`), 'Nessuno: richiede container import autorizzato dalla compagnia (con riferimento) e un export vuoto compatibile.')}</section>`;
}
function bindOpt() { const a = $('#adv'); a.onchange = () => { S.adv = a.checked; invalidatePlan(); S.opt = null; render(); }; document.querySelectorAll('[data-ap]').forEach(b => b.onclick = () => { const r = S.opt.risultati.find(x => x.id === b.dataset.ap); applyRes(r); S.plan.merges = r.plan.merges; flash = 'Strategia applicata: ' + r.nome; render(); }); }
function dash24() {
  const t = nowMin(), cs = CONT(), bad = cs.filter(c => risk(c, t).level !== 'ok'), rc = recoveries(cs, t), P = S.plan, comp = P ? P.byDriver.reduce((s, b) => s + b.ev.earn, 0) : null, R = S.opt;
  const inc = P ? P.unassigned.filter(u => /INCOMPAT|COMPAGNIA|TERMINAL/.test(u.code)) : [];
  return `<div class="kpis" style="margin-top:14px">${kpi(cs.length, 'container registrati')}${kpi(rc.length, 'sganciati da recuperare')}${kpi(bad.length, 'scadenze imminenti o scadute')}${kpi(comp == null ? '—' : comp.toFixed(0) + ' €', 'compenso previsto (viaggi assegnati)')}${kpi(R ? R.combos.length : '—', 'abbinamenti suggeriti')}${kpi(P ? (P.merges || []).length : '—', 'Street Turn applicati')}</div>
  <section class="card"><h2>Attenzione operativa</h2><div class="row"><button class="btn alt" data-t2="torre">${ico('radio-tower', 16)} Torre di controllo</button><button class="btn alt" data-t2="recup">Recupero e scadenze</button><button class="btn alt" data-t2="cont">${ico('container', 16)} Container</button><button class="btn alt" data-t2="cal">${ico('calendar-days', 16)} Calendario</button><button class="btn alt" data-t2="mappa">${ico('map', 16)} Mappa</button><button class="btn alt" data-t2="opt">${ico('gauge', 16)} Ottimizzatore</button></div>
  ${bad.slice(0, 5).map(c => `<p><span class="tag bad">${esc(c.numero)}</span> ${risk(c, t).why.map(esc).join('; ')}</p>`).join('')}${inc.length ? `<p><span class="tag warn">${inc.length} viaggi con incompatibilità</span> ${inc.slice(0, 3).map(u => esc(u.id + ': ' + u.reason)).join('; ')}</p>` : ''}${!bad.length && !inc.length ? '<p class="note">Nessun avviso.</p>' : ''}</section>`;
}
// ---- V3.0: booking/nave, accettazioni, risorse, inventario, torre di controllo, CSV ----
const DH_DEF = ['DE MATTEIS', 'PRIOR'];
const dhList = () => MEM.catalog('config', 'cid').find(c => c.id === 'dh')?.clienti ?? DH_DEF;
const isDH = c => dhList().some(n => nz(c).includes(nz(n)) && nz(n));
const TRL = () => MEM.catalog('risorsa', 'cid').filter(r => r.kind === 'semirimorchio');
const NAVI = () => Object.fromEntries(MEM.catalog('nave', 'cid').map(n => [n.booking, n]));
const righe = () => S.live?.ports?.righe || null;
const vesselCands = (comp, term) => (righe() ? vCandidates(righe(), { compagnia: comp, terminal: term || '' }, nowMin(), S.live?.importedAt ? Math.floor(Date.parse(S.live.importedAt) / 60000) : null) : []);
const vTag = s => `<span class="tag ${s === 'confermato' ? 'ok' : s === 'stimato' || s === 'dati disponibili' ? 'warn' : 'bad'}">${esc(s)}</span>`;
const tripOf = id => TF(y => y.id === id);
function csvImport(text) {
  const P = parseCsv(text), res = { ok: [], err: [], missing: P.missing };
  if (P.missing.length) return res;
  const L = n => S.locations.find(l => l.id === n || nz(l.nome) === nz(n))?.id;
  P.rows.forEach((r, i) => {
    const t = { id: 'V' + String(S.seq + res.ok.length).padStart(4, '0'), cliente: r.cliente, compagnia: r.compagnia, formato: r.formato, data: r.data, ora: r.ora, tipo: (r.tipo || 'diretto').toLowerCase(), operazione: (r.operazione || 'scarico').toLowerCase(), priorita: (r.priorita || 'normale').toLowerCase(), ritiro: L(r.ritiro), destinazione: L(r.destinazione), riconsegna: r.riconsegna ? L(r.riconsegna) : '', valore: num((r.valore || '').replace(',', '.')) };
    if (r.booking) t.booking = r.booking; if (r.container) t.container = r.container.toUpperCase().replace(/[\s-]/g, '');
    const e = [];
    if (!t.ritiro) e.push('ritiro sconosciuto: ' + r.ritiro); if (!t.destinazione) e.push('destinazione sconosciuta: ' + r.destinazione); if (r.riconsegna && !t.riconsegna) e.push('riconsegna sconosciuta');
    if (t.container && !validateIso6346(t.container).ok) e.push('numero container non valido');
    if (!e.length) e.push(...validateTrip(normalizeTrip(t), env()).map(x => x[1]));
    if (t.tipo === 'diretto' && !t.dh && isDH(t.cliente)) t.dh = true;
    if (t.valore == null) { t.valore = autoValue(t); if (t.valore !== null) t.vlts = true; }
    (e.length ? res.err.push({ riga: i + 2, e }) : res.ok.push(t));
  });
  return res;
}
function viaggi30() {
  const f = form, bk = f.booking || '', nv = NAVI()[bk];
  if (f.operazione !== 'carico' || !bk) return '';
  const cands = f.compagnia ? vesselCands(f.compagnia, righe() && Object.keys(righe()).includes(locName(f.riconsegna)) ? locName(f.riconsegna) : '') : null;
  return `<section class="card"><h2>Nave e accettazione · booking ${esc(bk)}</h2><p class="note">Ricerca automatica nelle righe nave della sezione Porti di LTS (sola lettura). Il booking non compare in quelle righe: la nave viene proposta per compagnia e confermata da te. Nessuna associazione automatica.</p>
  ${nv ? `<p>Associazione salvata: ${vTag(nv.stato)} <b>${esc(nv.nave)}</b> · terminal ${esc(nv.terminal || '—')} · accettazione ${dt(nv.apertura)} → cut-off ${dt(nv.cutoff)}</p>` : ''}
  ${cands ? (righe() ? tbl(['Nave', 'Compagnia', 'Terminal', 'Apertura', 'Cut-off', 'Stato', ''], cands.map((c, i) => `<tr><td>${esc(c.nave)}</td><td>${esc(c.compagnia)}</td><td>${esc(c.terminal)}</td><td>${dt(c.apertura)}</td><td>${dt(c.cutoff)}${c.chiusa ? ' <span class="tag bad">chiusa</span>' : ''}</td><td>${vTag(c.stato)}${cands.length === 1 ? ' ' + vTag('stimato') : ''}</td><td><button class="btn sm" data-vs="${i}">Seleziona</button></td></tr>`), 'Nessuna nave per questa compagnia.') : '<p class="note">Dati Porti non disponibili: importa da LTS (Sistema → Collegamento LTS) oppure inserisci apertura e cut-off a mano.</p>') : '<p class="note">Indica la compagnia per avviare la ricerca.</p>'}
  <details class="adv"><summary>Inserimento manuale dell’accettazione</summary><div class="grid"><div><label>Apertura accettazione<input type="datetime-local" id="ac-a" value="${esc(nv?.apertura || '')}"></label></div><div><label>Cut-off<input type="datetime-local" id="ac-z" value="${esc(nv?.cutoff || '')}"></label></div><div><label>Nave<input id="ac-n" value="${esc(nv?.nave || '')}"></label></div></div>
  <div class="row"><button class="btn alt" id="ac-save" type="button">Salva associazione manuale (confermata)</button></div></details></section>`;
}
function bindViaggi30() {
  const keep = () => { form = { ...form, ...Object.fromEntries(new FormData($('#tf'))) }; };
  document.querySelectorAll('[data-vs]').forEach(b => b.onclick = async () => { const c = vesselCands(form.compagnia || '', '')[+b.dataset.vs]; await MEM.setCatalog('nave', 'cid', { id: form.booking, booking: form.booking, ...c, stato: 'confermato', scelta: nowMin() }, 'reale'); flash = 'Nave selezionata e salvata.'; form.bkFind = 0; render(); });
  const sv = $('#ac-save'); if (sv) sv.onclick = async () => { keep(); const a = $('#ac-a').value, z = $('#ac-z').value, n = $('#ac-n').value.trim(); if (!form.booking) return flash = 'Inserisci il booking.', render(); if (!a && !z) return flash = 'Indica almeno apertura o cut-off.', render(); if (a && z && z < a) return flash = 'Cut-off precedente all’apertura.', render(); await MEM.setCatalog('nave', 'cid', { id: form.booking, booking: form.booking, nave: n, compagnia: form.compagnia, apertura: a || null, cutoff: z || null, terminal: '', stato: 'confermato', scelta: nowMin(), fonte: 'inserimento manuale' }, 'reale'); flash = 'Associazione salvata.'; render(); };
}
const PT = () => S.trips.filter(t => t.esec !== 'completato').map(t => boundTrip(aggAttesa(t) ? vistaMotore(t, { containers: CONT(), trips: S.trips, env: env(), appreso: aggAppreso(t) }) : t));
const aggBlock = t => {
  if (!t.agg53) return '';
  if (!aggAttesa(t)) return `<p class="hint ok">Aggancio confermato: ${esc(t.container)}.</p>`;
  const b = aggBil(CONT(), S.trips, t.agg53.sito), st = statAgg(aggCat().find(e => e.k === chiaveAgg(t.cliente))), D = aggDisp(CONT(), S.trips, t.agg53.sito, Date.now(), t.id), lab = (c, p) => `<option value="${esc(c.numero)}">${p ? '✓ pronto' : '? non confermato'} · ${esc(c.numero)} · ${esc(c.compagnia || '')} · ${esc(c.formato || '')}</option>`;
  return `<div class="agg53"><p><span class="tag warn">${statoAgg(t)}</span> presso ${esc(locName(t.agg53.sito))} · pronti ${b.pronti}, stimati ${b.stimati}${b.sconosciuti ? ', senza data ' + b.sconosciuti : ''} · richieste ${b.richiesti}</p>
  ${st.n >= 3 ? `<p class="note">Appreso: pronto nel ${Math.round(st.probPronto * 100)}% dei casi (${st.n}), permanenza mediana ${st.permanenzaMediana ?? '—'} min.</p>` : ''}
  ${t.agg53.nessunPronto ? `<p class="hint warn">Nessun semirimorchio pronto all'ultimo arrivo.</p>` : ''}${b.scoperti ? `<ul class="slist">${aggAlt(CONT(), S.trips, t.agg53.sito, Date.now(), { nomeSito: locName }).map(a => `<li>${esc(a.msg)}</li>`).join('')}</ul>` : ''}
  ${t.agg53.arrivato ? `<div class="row"><select data-agg-sel="${esc(t.id)}"><option value="">— semirimorchio presente —</option>${D.pronti.map(c => lab(c, true)).join('')}${D.stimati.concat(D.sconosciuti).map(c => lab(c, false)).join('')}</select><select data-agg-ric="${esc(t.id)}" aria-label="Riconsegna se mancante"><option value="">riconsegna: da container</option>${S.locations.filter(l => ['deposito', 'terminal', 'terminal_esterno', 'porto'].includes(l.tipo)).map(l => `<option value="${esc(l.id)}">${esc(l.nome)}</option>`).join('')}</select><button class="btn sm" data-act="agg-ok" data-id="${esc(t.id)}">Conferma aggancio</button><button class="btn alt sm" data-act="agg-no" data-id="${esc(t.id)}">Nessuno pronto</button></div>` : `<div class="row"><button class="btn sm" data-act="agg-arr" data-id="${esc(t.id)}">Arrivato dal cliente</button></div>`}</div>`;
};
const boundTrip = t => { const n = NAVI()[t.booking]; return n && (n.apertura || n.cutoff) ? { ...t, accettazione: { ...(n.apertura ? { apertura: n.apertura } : {}), ...(n.cutoff ? { cutoff: n.cutoff } : {}) } } : t; };
// ---- V3.4: gestione viaggi ----
let vw = { mode: 'giorno', date: today(), q: '', f: '', open: new Set(), sel: new Set(), panel: false, imp: false, edit: null };
const wide = () => matchMedia('(min-width:900px)').matches;
const PORT = id => S.locations.find(l => l.id === id)?.porto || null;
const DOW = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
const fdate = d => { const t = new Date(d + 'T00:00:00Z'); return DOW[t.getUTCDay()] + ' ' + d.slice(8) + '/' + d.slice(5, 7); };
function combos6(list) {
  const pOf = id => S.locations.find(l => l.id === id)?.porto || null, E0 = env();
  return rankCombos(list, { travel: (x, y) => travel(E0, x, y), portOf: pOf, byNum: byNum(), navi: NAVI(), loc: Object.fromEntries(S.locations.map(l => [l.id, l])), carrierAllows });
}
function combosPanel(list) {
  const cs = combos6(list); if (!cs.length) return '';
  const nm = id => { const t = S.trips.find(x => x.id === id); return t ? esc(t.cliente) + ' <small>' + esc(id) + '</small>' : esc(id); };
  return `<details class="combos" id="combos"><summary>${ico('layers', 16)} Combinazioni individuate <b>${cs.length}</b> · fattibili <b>${cs.filter(c => c.fattibile).length}</b></summary><ul>${cs.map(c => `<li><b>${esc(c.tipo)}</b>: ${nm(c.a)} → ${nm(c.b)} ${c.tags.map(x => `<span class="tag">${esc(x)}</span>`).join(' ')}${c.fattibile ? ' <span class="tag ok">fattibile</span>' : ` <span class="tag no" title="${esc(c.motivi.join('; '))}">da verificare: ${esc(c.motivi[0])}</span>`}${c.kmVuotoEvitatiMin ? ` <span class="tag ok">−${c.kmVuotoEvitatiMin} min a vuoto</span>` : ''}${c.riuso ? (c.riuso.ok ? ' <span class="tag ok">riutilizzo vuoto ammesso</span>' : ` <span class="tag no" title="${esc(c.riuso.motivi.join('; '))}">riutilizzo vuoto NON ammesso: ${esc(c.riuso.motivi[0])}</span>`) : ''}</li>`).join('')}</ul><p class="note">Ordinate per riduzione dei km a vuoto, equità e fattibilità. Suggerimenti: il riutilizzo diretto del vuoto IMPORT→EXPORT non è mai presunto.</p></details>`;
}
function trCtx(t) {
  const cont = t.container ? byNum()[t.container] : null, nave = NAVI()[t.booking], issues = [], ts = tsOf(t.data, t.ora) ?? 0;
  try { validateTrip(normalizeTrip(t), env()).forEach(e => issues.push(e[1])); } catch (e) { issues.push('dati non validi'); }
  if (t.container && !validateIso6346(t.container).ok) issues.push('numero container non valido');
  if (t.operazione === 'carico' && !t.booking && !t.recupero) issues.push('EXPORT senza booking: accettazione e cut-off non verificabili');
  if (t.operazione === 'carico' && t.booking && !(nave && (nave.cutoff || nave.apertura))) issues.push('booking senza accettazione o cut-off confermati');
  const waiting = !!cont && !cont.dispConfermata && (presumed(cont, ts) || notYetAvailable(cont, ts)), drv = S.assign?.[t.id];
  let atRisk = false; const P = S.plan;
  if (P && drv) { try { const b = P.byDriver.find(y => y.trips.some(q => q.id === t.id)), x = b.ev.per.find(y => y.id === t.id); atRisk = tripStat(b, x, normalizeTrip(TF(y => y.id === t.id))).s !== 'ok'; } catch (e) { /* stato non calcolabile */ } }
  return { cont, nave, issues, pending: pendingContainer(t), contWaiting: waiting, assigned: !!drv, driver: S.drivers.find(d => d.id === drv)?.nome || null, atRisk };
}
const dispTag = c => (!c ? '<span class="note">nessun container collegato</span>' : c.dispConfermata ? `<span class="tag ok">disponibilità confermata ${dt(c.dispConfermata)}</span>` : c.dispPrevista ? `<span class="tag warn">prevista ${dt(c.dispPrevista)} · non confermata</span>` : '<span class="tag warn">disponibilità non indicata</span>');
function routeG(t) {
  const p = id => esc(locName(id)), dh = isDhTrip(t), d = dirOf(t), f = faseOf(t), ph = phases(t), kind = id => { const l = S.locations.find(x => x.id === id); return KINDS[l?.tipo] || ''; };
  const ar = i => `<i class="ar ${ph[i]?.stato === 'pieno' ? 'pieno' : 'vuoto'}${ph[i] ? '' : ' x'}" title="${ph[i] ? 'container ' + ph[i].stato : ''}"><b>${ph[i] ? ph[i].stato : ''}</b></i>`;
  const nd = (cls, lab, txt, id) => `<span class="nd ${cls}"><small>${lab}${id && kind(id) ? ' · ' + esc(kind(id)) : ''}</small>${txt}</span>`;
  if (f === 'recupero') return `<div class="route d-${d}" role="img" aria-label="Recupero container sganciato"><span class="dirb ${d}">${DIRL[d]}</span>${nd('c', 'Recupero', esc(t.cliente))}${ar(0)}${nd('p', d === 'import' ? 'Riconsegna vuoto' : 'Consegna pieno', p(t.riconsegna || t.destinazione), t.riconsegna || t.destinazione)}</div>`;
  return `<div class="route d-${d}" role="img" aria-label="Percorso ${esc(locName(t.ritiro))}, ${esc(t.cliente)}, ${esc(locName(t.riconsegna))}"><span class="dirb ${d}">${DIRL[d]}</span>${nd('p', d === 'import' ? 'Ritiro pieno' : 'Ritiro vuoto', p(t.ritiro), t.ritiro)}${ar(0)}${nd('c', dh ? 'Sgancio + aggancio' : t.tipo === 'sgancio' ? (d === 'import' ? 'Sgancio pieno' : 'Sgancio vuoto') : 'Cliente', esc(t.cliente))}${ph.length > 1 ? ar(1) : ar(1)}${nd('p' + (t.riconsegna ? '' : ' e'), d === 'import' ? 'Riconsegna vuoto' : 'Consegna pieno', t.riconsegna ? p(t.riconsegna) : 'da definire', t.riconsegna)}</div>`;
}
function detail(t, c, H) {
  const E0 = makeEnv(S.locations, S.tt, {}), a = travel(E0, t.ritiro, t.destinazione), b = t.riconsegna ? travel(E0, t.destinazione, t.riconsegna) : null;
  const kms = routeObs().filter(o => o.a === t.ritiro && o.b === t.destinazione).map(o => o.km), km = medianOf(kms), n = c.nave, nx = nextExec(t);
  const row = (k, v) => `<div><small>${k}</small><b>${v}</b></div>`;
  const ed = vw.edit === t.id, sel = (nm, v, blank) => `<select name="${nm}">${blank ? '<option value="">—</option>' : ''}${S.locations.map(l => `<option value="${esc(l.id)}"${l.id === v ? ' selected' : ''}>${esc(l.nome)}</option>`).join('')}</select>`;
  const opt = (nm, arr, v) => `<select name="${nm}">${arr.map(x => `<option${x === v ? ' selected' : ''}>${x}</option>`).join('')}</select>`;
  return `<div class="vdet"><div class="vgrid">${row('ID', esc(t.id))}${row('Booking', esc(t.booking || '—'))}${row('Sigillo', esc(t.sigillo || '—'))}${row('Nave', esc(n?.nave || '—'))}${row('Terminal', esc(n?.terminal || '—'))}${row('Accettazione', n ? dt(n.apertura) + ' → ' + dt(n.cutoff) : '—')}${row('Orario limite (cut-off)', n?.cutoff ? dt(n.cutoff) : 'non confermato')}${row('Compenso', t.valore == null ? '<span class="tag warn">tariffa mancante</span>' : esc(t.valore) + ' €')}${row('Percorrenze previste', a == null ? 'n.d.' : a + ' min' + (b != null ? ' + ' + b + ' min' : ''))}${row('Chilometri', km != null ? km + ' km (mediana reale)' : 'n.d. (nessuna percorrenza registrata)')}${row('Ritiro', esc(locName(t.ritiro)) + (KINDS[S.locations.find(l => l.id === t.ritiro)?.tipo] ? ' · ' + esc(KINDS[S.locations.find(l => l.id === t.ritiro).tipo]) : ''))}${row('Riconsegna', t.riconsegna ? esc(locName(t.riconsegna)) + (KINDS[S.locations.find(l => l.id === t.riconsegna)?.tipo] ? ' · ' + esc(KINDS[S.locations.find(l => l.id === t.riconsegna).tipo]) : '') : 'da definire')}${row('Container', t.container ? esc(t.container) : '—')}${row('Priorità', esc(t.priorita || 'normale'))}${row('Note', esc(t.note || '—'))}</div>
  ${c.issues.length ? `<p class="err">${c.issues.map(esc).join(' · ')}</p>` : ''}${H.map(h => `<p class="hint ${h.lv}">${ico('lightbulb', 14)} ${esc(h.txt)}</p>`).join('')}
  ${aggBlock(t)}<div class="row">${nx ? `<button class="btn sm" data-act="next" data-id="${esc(t.id)}">→ ${esc(stateOf(nx).t)}</button>` : ''}${t.esec ? `<button class="btn alt sm" data-act="undo" data-id="${esc(t.id)}">Annulla stato</button>` : ''}<button class="btn alt sm" data-act="edit" data-id="${esc(t.id)}">${ico('pencil', 14)} ${ed ? 'Chiudi modifica' : 'Modifica'}</button><button class="btn alt sm" data-act="dup" data-id="${esc(t.id)}">${ico('copy', 14)} Duplica</button><button class="btn alt sm" data-act="shift" data-id="${esc(t.id)}">+1 giorno</button><button class="btn alt sm" data-act="del" data-id="${esc(t.id)}">Elimina</button></div>
  ${pendingContainer(t) ? `<form class="row assoc" data-assoc="${esc(t.id)}"><label>Numero container reale<input name="num" autocomplete="off" autocapitalize="characters" placeholder="es. CSQU3054383"></label><button class="btn sm" type="submit">Associa numero</button><small class="err" data-aerr></small></form>` : ''}
  ${ed ? `<form class="grid qe" data-qe="${esc(t.id)}"><div><label>Cliente<input name="cliente" value="${esc(t.cliente)}"></label></div><div><label>Data (gg/mm/aaaa)<input name="dataIt" value="${esc(isoToIt(t.data))}" inputmode="numeric" placeholder="gg/mm/aaaa" autocomplete="off"></label></div><div><label>Ora (24 ore)<input name="ora" value="${esc(t.ora)}" inputmode="numeric" placeholder="HH:MM" autocomplete="off"></label></div><div><label>Formato${opt('formato', FORMATI, t.formato)}</label></div><div><label>Carico/scarico${opt('operazione', OPERAZIONI, t.operazione)}</label></div><div><label>Operazione<select name="tipo"><option value="diretto"${t.tipo === 'diretto' ? ' selected' : ''}>Diretta</option><option value="sgancio"${t.tipo === 'sgancio' ? ' selected' : ''}>Sgancio</option></select></label></div><div><label>Ritiro${sel('ritiro', t.ritiro)}</label></div><div><label>Destinazione${sel('destinazione', t.destinazione)}</label></div><div><label>Riconsegna${sel('riconsegna', t.riconsegna, 1)}</label></div><div><label>Compenso €<input type="number" step="0.01" name="valore" value="${esc(t.valore ?? '')}"></label></div><div><label>Sigillo<input name="sigillo" value="${esc(t.sigillo || '')}" autocomplete="off"></label></div><div><label>Note<input name="note" value="${esc(t.note || '')}"></label></div><div class="err" data-qerr></div><div><button class="btn sm" type="submit">Salva modifica</button></div></form>` : ''}</div>`;
}
const keyLine = (t, c) => `<span class="tag ${pendingContainer(t) ? 'warn' : 'ok'}" data-cphase="${containerPhase(t).k}">${esc(containerPhase(t).t)}</span>`+`${t.operazione === 'carico' ? (c.nave?.cutoff ? `<span class="tag ok" title="apertura ${esc(dt(c.nave.apertura))}">cut-off ${esc(dt(c.nave.cutoff))}</span>` : '<span class="tag warn">accettazione n.d.</span>') : ''}<span class="tag ${t.valore == null ? 'warn' : 'ok'}">${t.valore == null ? 'compenso mancante' : esc(t.valore) + ' €'}</span>${c.issues.length ? `<span class="tag bad" title="${esc(c.issues.join(' · '))}">⚠ ${c.issues.length} criticità</span>` : ''}`;
function tCard(t, c, H, S0) {
  const car = CARR().find(x => nz(x.nome) === nz(t.compagnia)), st = stateOf(S0), sel = vw.sel.has(t.id), d = dirOf(t), k = d === 'export' ? 'ex' : 'im', op = vw.open.has(t.id), q = [t.id, t.cliente, t.compagnia, t.booking, t.container, t.sigillo, t.note].filter(Boolean).join(' ').toLowerCase();
  const av = c.issues.length ? ['warn', ico('triangle-alert', 16), c.issues.length + (c.issues.length === 1 ? ' criticità' : ' criticità')] : t.operazione === 'carico' ? (c.nave?.cutoff ? ['ok', ico('circle-check', 16), 'Cut-off ' + dt(c.nave.cutoff).slice(11, 16)] : ['warn', ico('triangle-alert', 16), 'Accettazione n.d.']) : (c.cont?.dispConfermata ? ['ok', ico('circle-check', 16), 'Disponibile'] : ['warn', ico('triangle-alert', 16), 'Non confermata']);
  return `<article class="vc ${k}${op ? ' open' : ''}" data-vq="${esc(q)}" data-id="${esc(t.id)}"><div class="vh2"><label class="ck"><input type="checkbox" data-sel="${esc(t.id)}"${sel ? ' checked' : ''} aria-label="Seleziona ${esc(t.id)}"></label><button class="vhb" data-tg="${esc(t.id)}" aria-expanded="${op}"><span class="tm">${esc(t.ora)}<small>${esc(fdate(t.data))}</small></span><span class="mn"><b><i class="vid">${esc(t.id)} · </i>${esc(t.cliente)}</b><small>${aggAttesa(t) ? STATO_AGG_LAB : esc(t.compagnia || 'compagnia n.d.') + ' · ' + esc(t.formato) + ' · ' + (isDhTrip(t) ? 'Sgancio e aggancio' : 'Diretto')}</small></span><span class="dtag ${k}">${aggAttesa(t) ? 'AGGANCIO' : DIRL[d]}</span><span class="av ${av[0]}">${av[1]}<span>${esc(av[2])}</span></span><span class="itn">${esc(itin(t))}</span><span class="cli">${esc([t.cliente, /^\d+$/.test(t.formato) ? t.formato + '’' : t.formato, t.container].filter(Boolean).join(' · '))}</span><span class="ft"><span>${esc(c.driver || 'Da assegnare')}</span>${statoB(S0)}</span>${ico('chevron-down', 18)}</button></div>
  <div class="rw">${routeG(t)}</div><div class="vkeys">${t.container ? `<span class="cnum">${esc(t.container)}</span>` : ''}<span class="vst c-${st.c}" title="${esc(st.d)}">${sIco(st.k)} ${esc(st.t)}</span>${keyLine(t, c)}${c.driver ? `<span>${esc(c.driver)}</span>` : ''}${H.slice(0, 2).map(h => `<span class="hc ${h.lv}" title="${esc(h.txt)}">${ico('lightbulb', 13)} ${esc(h.txt.length > 46 ? h.txt.slice(0, 44) + '…' : h.txt)}</span>`).join('')}</div>
  <div class="vdw">${detail(t, c, H)}</div></article>`;
}
function importPanel() {
  const r = vw.ir;
  return `<section class="card"><h2>Importa viaggi</h2><p class="note">CSV, oppure incolla le celle copiate da Excel (con intestazione). I file .xlsx e PDF non sono supportati: apri il file, copia le righe e incollale, oppure salva come CSV. I dati vengono verificati prima dell’importazione.</p>
  <input type="file" id="csvf" accept=".csv,.tsv,.txt,text/csv" aria-label="File CSV"><textarea id="imp-t" rows="4" style="width:100%;margin-top:8px" placeholder="Colonne: ${esc(CSV_HEAD.join(', '))}" aria-label="Incolla da Excel">${esc(vw.it || '')}</textarea><div class="row"><button class="btn alt" id="imp-ver">Verifica dati</button></div>
  ${r ? (r.missing.length ? `<p class="err">Colonne mancanti: ${esc(r.missing.join(', '))}</p>` : `<p><b>${r.ok.length}</b> righe valide, <b>${r.err.length}</b> con errori.</p>${r.ok.length ? tbl(['Data', 'Ora', 'Cliente', 'Compagnia', 'Fmt', 'Ritiro → Destinazione', 'Container', 'Esito'], r.ok.slice(0, 40).map(t => `<tr><td>${esc(t.data)}</td><td>${esc(t.ora)}</td><td>${esc(t.cliente)}</td><td>${esc(t.compagnia)}</td><td>${esc(t.formato)}</td><td>${esc(locName(t.ritiro))} → ${esc(locName(t.destinazione))}</td><td>${esc(t.container || '—')}</td><td><span class="tag ok">valida${t.dh ? ' · sgancio + aggancio' : ''}</span></td></tr>`)) : ''}${r.err.slice(0, 20).map(x => `<p class="err">Riga ${x.riga}: ${esc(x.e.join('; '))}</p>`).join('')}<div class="row"><button class="btn" id="csvgo"${r.ok.length ? '' : ' disabled'}>Importa ${r.ok.length} viaggi validi</button></div>`) : ''}</section>`;
}
function viaggi34() {
  const all = S.trips, C = new Map(all.map(t => [t.id, trCtx(t)])), SO = t => tripStateP(t, C.get(t.id));
  const HF = t => tHints(t, all, { portOf: PORT, cont: C.get(t.id).cont, nave: C.get(t.id).nave, atRisk: C.get(t.id).atRisk });
  const [a, z] = vw.mode === 'giorno' ? [vw.date, vw.date] : vw.mode === 'settimana' ? weekRange(vw.date) : [null, null];
  const base = all.filter(t => a == null || inRange(t.data, a, z)), cnt = Object.fromEntries(STATES.map(s => [s.k, 0])); base.forEach(t => cnt[SO(t)]++);
  const qn = vw.q.trim().toLowerCase(), list0 = filterTrips(all, { q: '', from: a, to: z, state: vw.f.startsWith('s:') ? vw.f.slice(2) : null, stateFn: SO, qf: vw.f.startsWith('q:') ? vw.f.slice(2) : null, hintFn: HF, drvFn: t => C.get(t.id).driver }).sort((x, y) => (x.data + x.ora).localeCompare(y.data + y.ora));
  const list = qn ? list0.filter(t => [t.id, t.cliente, t.compagnia, t.booking, t.container, t.sigillo, t.data, t.ora, t.note].filter(Boolean).join(' ').toLowerCase().includes(qn)) : list0;
  const chip = (k, t, n) => `<button class="fc${vw.f === k ? ' on' : ''}" data-f="${k}" aria-pressed="${vw.f === k}">${t}${n != null ? ` <b>${n}</b>` : ''}</button>`;
  const days = [...new Set(list.map(t => t.data))];
  const grp = d => { const L = list.filter(t => t.data === d), R = t => ({ c: C.get(t.id), H: HF(t), S0: SO(t) }); return `${vw.mode !== 'giorno' ? `<h3 class="dh">${esc(fdate(d))} <small>${L.length} viaggi</small></h3>` : ''}${`<div class="vcards">${L.map(t => { const r = R(t); return tCard(t, r.c, r.H, r.S0); }).join('')}</div>`}`; };
  const sn = vw.sel.size, others = all.length - base.length;
  const nq = k => base.filter(t => dirOf(t) === k).length;
  return `${flashMsg()}<div class="pl6 fseg" role="group" aria-label="Tipo di viaggio">${chip('', 'Tutti', base.length)}${chip('q:import', 'IMPORT', nq('import'))}${chip('q:export', 'EXPORT', nq('export'))}${chip('q:senza_autista', 'Da assegnare', base.filter(t => !C.get(t.id).driver).length)}<button id="vflt" type="button" aria-expanded="${!!vw.ctl}" aria-controls="vctl">${ico('search', 14)}<span>Filtri</span></button></div>
  <input type="search" id="vq" class="q6${vw.ctl || vw.q ? ' on' : ''}" placeholder="Cerca cliente, booking, container…" value="${esc(vw.q)}" aria-label="Ricerca istantanea">${isDirty(form) ? `<section class="card draft" role="status"><b>Bozza di viaggio in corso</b><span class="note">${esc(form.cliente || 'cliente non indicato')}</span><span class="row"><button class="btn sm" id="dr-go">Riprendi</button><button class="btn alt sm" id="dr-del">Scarta</button></span></section>` : ''}<section class="card vh${vw.ctl || sn || vw.f.startsWith('s:') ? ' on' : ''}" id="vctl"><div class="fchips" aria-label="Filtri rapidi">${STATES.filter(s => cnt[s.k] || vw.f === 's:' + s.k).map(s => chip('s:' + s.k, esc(s.t), cnt[s.k])).join('')}<span class="sepv"></span>${chip('q:combinazioni', 'Combinazioni')}${chip('q:urgenti', 'Urgenti / a rischio')}${chip('q:dh', 'Sgancio + aggancio')}</div></section>
  ${vw.imp ? importPanel() : ''}
  ${sn ? `<section class="card bulk" role="region" aria-label="Selezione multipla"><b>${sn} selezionati</b><button class="btn alt sm" data-b="-1">−1 giorno</button><button class="btn alt sm" data-b="1">+1 giorno</button><input type="date" id="bdate" aria-label="Nuova data"><button class="btn sm" data-b="date">Sposta alla data</button><button class="btn alt sm" data-b="dup">Duplica</button><button class="btn alt sm" data-b="del">Elimina</button><button class="btn alt sm" data-b="none">Deseleziona</button></section>` : ''}
  <section class="card dtb vl6"><div class="vh-top"><h2>Elenco viaggi</h2><div class="dsel"><button data-vd="-1" aria-label="Precedente">‹</button><input type="date" id="vdate" value="${esc(vw.date)}" aria-label="Data"><button data-vd="1" aria-label="Successivo">›</button><button data-vd="0">Oggi</button></div><div class="seg" role="group" aria-label="Vista">${['giorno', 'settimana', 'tutti'].map(m => `<button data-vm="${m}" aria-pressed="${vw.mode === m}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}</div></div>
  ${list.length ? `<div class="vth" aria-hidden="true"><span>Tipo</span><span>Viaggio / cliente</span><span>Itinerario</span><span>Ora</span><span>Stato</span></div>${days.map(grp).join('')}` : `<div class="vv6"><p>${all.length ? 'Nessun viaggio per questa selezione.' + (others ? ` ${others} viaggi sono in altre date.` : '') : 'Nessun viaggio inserito.'}</p>${others || vw.f || vw.q ? '<div class="row"><button class="btn alt" id="vall">Mostra tutti</button></div>' : ''}</div>`}</section>
  <section class="card az6"><h2>Azioni rapide</h2><p>${[['data-qa="edit"', 'Modifica'], ['data-qa="dup"', 'Duplica'], ['id="vimp"', 'Importa'], ['id="vgen"' + (all.length ? '' : ' disabled'), 'Genera programmazione'], ['data-nav="arch"', 'Archivio viaggi']].map(([a, n]) => `<button type="button" class="lnk" ${a}>${n}</button>`).join('<i>·</i>')}</p></section>
  <p class="note" id="vcount" role="status">${list.length} viaggi${a ? ' · ' + (vw.mode === 'giorno' ? fdate(a) : fdate(a) + ' – ' + fdate(z)) : ''}${vw.f || vw.q ? ' (filtrati)' : ''}</p>
  ${combosPanel(list)}
  <details class="adv"><summary>Altre azioni</summary><div class="row"><button class="btn alt" id="vclr">Svuota elenco viaggi</button></div></details><p class="note">Stati: ${STATES.map(s => s.t).join(' · ')}. Disponibilità prevista e confermata sono sempre distinte; la prevista non conferma mai un ritiro. Una sola trasferta per sgancio e aggancio combinato; la navetta non è cumulabile.</p>`;
}
function bindViaggi34() {
  const dg = $('#dr-go'); if (dg) dg.onclick = () => { tab = 'nuovo'; render(); }; const dd = $('#dr-del'); if (dd) dd.onclick = () => { form = {}; flash = 'Bozza scartata.'; render(); };
  const R = () => { vw.sel = new Set([...vw.sel].filter(id => S.trips.some(t => t.id === id))); render(); };
  $('#vflt').onclick = () => { vw.ctl = !vw.ctl; for (const k of ['#vctl', '#vq']) $(k).classList.toggle('on', vw.ctl); $('#vflt').setAttribute('aria-expanded', String(vw.ctl)); if (vw.ctl) $('#vq').focus(); };
  document.querySelectorAll('[data-qa]').forEach(b => b.onclick = () => { const id = [...vw.sel, ...[...vw.open].reverse()].find(x => S.trips.some(t => t.id === x)), a = id && document.querySelector(`[data-act="${b.dataset.qa}"][data-id="${id}"]`); if (a) { vw.open.add(id); return a.click(); } flash = 'Apri o seleziona prima un viaggio dall’elenco.'; render(); });
  $('#vnew').onclick = () => { tab = 'nuovo'; scrollTo(0, 0); render(); }; const n2 = $('#vnew2'); if (n2) n2.onclick = () => { tab = 'nuovo'; render(); };
  $('#vimp').onclick = () => { vw.imp = !vw.imp; R(); }; $('#vgen').onclick = () => $('#genbtn').click();
  document.querySelectorAll('[data-vd]').forEach(b => b.onclick = () => { const k = +b.dataset.vd; vw.date = k === 0 ? today() : shiftDate(vw.date, k * (vw.mode === 'settimana' ? 7 : 1)); R(); });
  $('#vdate').onchange = e => { if (e.target.value) { vw.date = e.target.value; R(); } };
  document.querySelectorAll('[data-vm]').forEach(b => b.onclick = () => { vw.mode = b.dataset.vm; R(); });
  document.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { vw.f = b.dataset.f; R(); });
  const all = $('#vall'); if (all) all.onclick = () => { vw.mode = 'tutti'; vw.f = ''; vw.q = ''; R(); };
  $('#vq').oninput = e => { vw.q = e.target.value; const pos = e.target.selectionStart; render(); const q = $('#vq'); q.focus(); q.setSelectionRange(pos, pos); };
  document.querySelectorAll('[data-sel]').forEach(b => b.onchange = () => { b.checked ? vw.sel.add(b.dataset.sel) : vw.sel.delete(b.dataset.sel); R(); });
    document.querySelectorAll('[data-tg]').forEach(b => b.onclick = () => { const id = b.dataset.tg, o = !vw.open.has(id); o ? vw.open.add(id) : vw.open.delete(id); b.closest('.vc').classList.toggle('open', o); b.setAttribute('aria-expanded', o); });
  const dup = t => { const c = wkClona(t, 'V' + String(S.seq++).padStart(4, '0')); delete c.container; delete c.esec; for (const k of ['tsIn', 'tsFine', 'dur53', 'prv53', 'undone53']) delete c[k]; S.trips.push(c); return c; };
  document.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
    const t = S.trips.find(x => x.id === b.dataset.id); if (!t) return; const a = b.dataset.act;
    if (a === 'edit') vw.edit = vw.edit === t.id ? null : t.id;
    else if (a === 'dup') { dup(t); invalidatePlan(); flash = 'Viaggio duplicato (senza container collegato).'; }
    else if (a === 'shift') { t.data = shiftDate(t.data, 1); invalidatePlan(); }
    else if (a === 'del') { if (!confirm('Eliminare il viaggio ' + t.id + '?')) return; wkTomba(S, 't', t.uid, t.id); dimenticaViaggio([t.id]); S.trips = S.trips.filter(x => x.id !== t.id); delete S.locks[t.id]; vw.sel.delete(t.id); invalidatePlan(); }
    else if (a === 'agg-arr') { segnaArrivo(t); flash = t.id + ': arrivo registrato, identifica il semirimorchio.'; }
    else if (a === 'agg-ok') { const n = document.querySelector(`[data-agg-sel="${t.id}"]`)?.value, r = n ? confermaAggancio(S.trips, t.id, n, { containers: CONT(), riconsegna: document.querySelector(`[data-agg-ric="${t.id}"]`)?.value || null }) : { error: 'Seleziona il semirimorchio presente.' }; if (r.error) flash = r.error; else { t.valore = autoValue(t); if (t.valore != null) t.vlts = true; inCoda(async () => { const a2 = t.agg53, n2 = registraAgg(aggCat().find(e => e.k === chiaveAgg(t.cliente)), { cliente: t.cliente, id: oid(t), pronti: a2.pronti, totali: a2.totali, data: t.data, riconsegna: t.riconsegna, compagnia: t.compagnia, formato: t.formato }); if (n2) await saveAgg(n2); }); invalidatePlan(); flash = t.id + ': aggancio confermato (' + n + '); destinazione, compagnia, container e compenso aggiornati.'; } }
    else if (a === 'agg-no') { const r = nessunPronto(t, { containers: CONT(), trips: S.trips }); if (r.error) flash = r.error; else { r.invalida.forEach(n => { const c = byNum()[n]; if (c) saveCont({ ...c, prontoConfermato: false, verificaTs: Date.now() }); }); inCoda(async () => { const n2 = registraAgg(aggCat().find(e => e.k === chiaveAgg(t.cliente)), { cliente: t.cliente, id: oid(t), pronti: 0, totali: t.agg53.totali, data: t.data }); if (n2) await saveAgg(n2); }); flash = t.id + ': nessun semirimorchio pronto; vedi le alternative.'; } }
    else if (a === 'next') { const nx = nextExec(t), gate = aggAttesa(t) && nx !== 'in_viaggio' ? 'Aggancio da confermare: identifica il semirimorchio all\'arrivo prima di proseguire.' : numberGate(t, nx); if (gate) { flash = gate; R(); return; } if (nx === 'completato') return completa(t); t.esec = nx; if (nx === 'in_viaggio') { t.tsIn = Date.now(); const pv = previstoMin(t); if (pv > 0) t.prv53 = Math.round(pv); } flash = t.id + ': ' + stateOf(t.esec).t + '.'; }
    else if (a === 'undo') { const era = t.esec === 'completato'; delete t.esec; delete t.tsFine; delete t.dur53; if (era) t.undone53 = Date.now(); if (era && t.container && (t.recupero || t.agg53)) { const c = byNum()[t.container]; if (c?.stato === 'riconsegnato') saveCont({ ...c, stato: 'sganciato_cliente', posizione: t.ritiro }); } if (era) dimenticaViaggio([t.id]); invalidatePlan(); }
    R();
  });
  document.querySelectorAll('[data-assoc]').forEach(f => f.onsubmit = e => {
    e.preventDefault(); const r = associateContainer(S.trips, f.dataset.assoc, new FormData(f).get('num'), { byNum: byNum() });
    if (r.error) { f.querySelector('[data-aerr]').textContent = r.error; return; }
    invalidatePlan(); flash = f.dataset.assoc + ': container ' + r.numero + ' associato.'; R();
  });
  document.querySelectorAll('[data-qe]').forEach(f => f.onsubmit = e => {
    e.preventDefault(); const t = S.trips.find(x => x.id === f.dataset.qe), r = Object.fromEntries(new FormData(f)), iso = itToIso(r.dataIt), hm = parseHm(r.ora), n = { ...t, ...r, data: iso || r.dataIt, ora: hm || r.ora, valore: r.valore === '' ? null : num(r.valore) }; delete n.dataIt;
    const bd = !iso ? 'Data non valida: usa gg/mm/aaaa.' : !hm ? 'Orario non valido: usa HH:MM (24 ore).' : r.valore !== '' && !(Number.isFinite(+r.valore) && +r.valore >= 0) ? 'Compenso non valido: importo uguale o maggiore di zero.' : ''; if (bd) { f.querySelector('[data-qerr]').textContent = bd; return; }
    if (!n.note) delete n.note; const cl = []; if (n.operazione !== 'carico' && n.booking) { delete n.booking; cl.push('Booking'); } if (n.tipo === 'sgancio' && n.riconsegna) { n.riconsegna = ''; cl.push('Riconsegna'); } n.sigillo = String(n.sigillo || '').trim(); if (!n.sigillo) delete n.sigillo; const dst = S.locations.find(l => l.id === n.destinazione);
    const bad = n.sigillo && !/^[A-Za-z0-9-]{4,20}$/.test(n.sigillo) ? 'Sigillo non valido (4-20 caratteri alfanumerici).' : siteMismatch(n.cliente, dst) ? 'Incongruenza: lo stabilimento appartiene a «' + dst.cliente + '».' : ''; if (bad) { f.querySelector('[data-qerr]').textContent = bad; return; }
    const er = validateTrip(normalizeTrip(n), env()); if (er.length) { f.querySelector('[data-qerr]').textContent = er.map(x => x[1]).join('; '); return; }
    if (!n.sigillo) delete t.sigillo; if (n.operazione !== 'carico') delete t.booking; if (n.tipo === 'sgancio') delete t.riconsegna; Object.assign(t, n); if (n.tipo === 'sgancio') delete t.riconsegna; if (n.valore == null) t.valore = autoValue(t); if (t.esec === 'completato') riapprendi(t); vw.edit = null; invalidatePlan(); flash = 'Viaggio ' + t.id + ' modificato.' + (cl.length ? ' Campi azzerati perché non coerenti: ' + cl.join(', ') + '.' : ''); R();
  });
  document.querySelectorAll('[data-b]').forEach(b => b.onclick = () => {
    const ids = [...vw.sel], T = S.trips.filter(t => ids.includes(t.id)), k = b.dataset.b;
    if (k === 'none') vw.sel.clear(); else if (k === 'del') { if (!confirm('Eliminare ' + T.length + ' viaggi?')) return; S.trips.filter(t => ids.includes(t.id)).forEach(t => wkTomba(S, 't', t.uid, t.id)); dimenticaViaggio(ids); S.trips = S.trips.filter(t => !ids.includes(t.id)); ids.forEach(i => delete S.locks[i]); vw.sel.clear(); invalidatePlan(); }
    else if (k === 'dup') { T.forEach(dup); invalidatePlan(); vw.sel.clear(); flash = T.length + ' viaggi duplicati.'; }
    else { const d = k === 'date' ? $('#bdate').value : null; if (k === 'date' && !d) return; T.forEach(t => { t.data = d || shiftDate(t.data, +k); }); invalidatePlan(); flash = T.length + ' viaggi spostati.'; }
    R();
  });
  $('#vclr').onclick = () => { if (confirm('Svuotare l’elenco viaggi?')) { S.trips.forEach(t => wkTomba(S, 't', t.uid, t.id)); S.trips = []; S.locks = {}; vw.sel.clear(); invalidatePlan(); R(); } };
  if (vw.imp) {
    const ver = text => { vw.it = text; vw.ir = csvImport(text); render(); };
    $('#imp-ver').onclick = () => ver($('#imp-t').value);
    const fi = $('#csvf'); fi.onchange = async () => { const f = fi.files[0]; if (/\.(xlsx?|pdf)$/i.test(f.name)) { flash = 'Formato non supportato (' + f.name.split('.').pop() + '): salva come CSV oppure incolla le celle copiate da Excel.'; return render(); } ver(await f.text()); };
    const go = $('#csvgo'); if (go) go.onclick = () => { S.trips.push(...vw.ir.ok); S.seq += vw.ir.ok.length; flash = vw.ir.ok.length + ' viaggi importati.'; vw.mode = 'tutti'; vw.imp = false; vw.ir = null; vw.it = ''; invalidatePlan(); R(); };
  }
}
function arch() {
  const G = archiveGroups(S.trips, vw.aq || ''), obs = MEM.obs.filter(o => !o.annullata && MEM.origini.includes(o.origine) && ['permanenza', 'combinazione', 'ritardo'].includes(o.tipo)).slice(-40).reverse();
  const li = (t, k) => `<li data-vq="${esc([t.id, t.cliente, t.compagnia, t.booking, t.container].filter(Boolean).join(' ').toLowerCase())}"><b>${esc(t.cliente)} <small>${esc(t.id)} · ${esc(t.ora)} · ${esc(t.compagnia || '')} ${esc(t.formato)}</small></b><span>${t.valore == null ? '—' : esc(t.valore) + ' €'}</span><small>${esc(locName(t.ritiro))} → ${esc(locName(t.destinazione))} → ${esc(locName(t.riconsegna || t.ritiro))}</small><span class="dtag ${k}">${DIRL[dirOf(t)]}</span></li>`;
  return `${flashMsg()}
  <div class="tb2"><input type="search" id="aq" placeholder="Cerca cliente, booking, container…" value="${esc(vw.aq || '')}" aria-label="Cerca nell’archivio"><button class="btn alt" data-t2="bk">${ico('database', 16)} Backup</button></div>
  <h3 class="l">Viaggi completati</h3>${G.length ? G.map(g => `<h4 class="agh">${esc(fdate(g.data))} · ${g.trips.length} viaggi · ${g.tot.toFixed(0)} €</h4><ul class="arg">${g.trips.map(t => li(t, dirOf(t) === 'export' ? 'ex' : 'im')).join('')}</ul>`).join('') : '<p class="empty">Nessun viaggio completato. I viaggi passano qui quando li porti allo stato “completato” dalla sezione Viaggi.</p>'}
  <h3 class="l">Registrazioni reali in memoria</h3>${obs.length ? `<ul class="arg">${obs.map(o => `<li data-vq="${esc(JSON.stringify(o).toLowerCase().slice(0, 200))}"><b>${esc(o.tipo === 'permanenza' ? o.cliente : o.tipo)} <small>${esc(o.data || '')}</small></b><span>${o.tipo === 'permanenza' ? o.min + ' min' : esc(o.esito || (o.minuti != null ? o.minuti + ' min' : ''))}</span><small>${o.tipo === 'permanenza' ? esc(o.op + ' · ' + o.arrivo + ' → ' + o.partenza) : esc(o.firma || o.causa || '')}</small></li>`).join('')}</ul>` : '<p class="empty">Nessuna registrazione.</p>'}`;
}
function bindArch() {
  document.querySelectorAll('[data-t2]').forEach(b => b.onclick = () => { tab = b.dataset.t2; render(); });
  $('#aq').oninput = e => { vw.aq = e.target.value; const q = vw.aq.trim().toLowerCase(); document.querySelectorAll('#view li[data-vq]').forEach(el => { el.hidden = !!q && !el.dataset.vq.includes(q); }); };
  if (vw.aq) $('#aq').oninput({ target: $('#aq') });
}
function inv() {
  const I = inventory(CONT(), nowMin()), G = (t, a, empty) => `<section class="card"><h2>${t} (${a.length})</h2>${tbl(['Container', 'Compagnia', 'Stato', 'Posizione', 'Disp. prevista', 'Disp. confermata', 'Scadenza', 'Note'], a.map(c => `<tr><td>${esc(c.numero)}</td><td>${esc(c.compagnia)}</td><td>${esc(STATO_LABEL[c.stato])}</td><td>${esc(contLoc(c.posizione))}</td><td>${dt(c.dispPrevista)}</td><td>${c.dispConfermata ? dt(c.dispConfermata) : '<span class="tag warn">non confermata</span>'}</td><td>${dt(c.scadenzaRiconsegna)}</td><td>${presumed(c, nowMin()) ? '<span class="tag warn">ritiro non confermabile</span>' : ''}</td></tr>`), empty)}</section>`;
  return `${flashMsg()}<div class="kpis">${kpi(I.oggi.length, 'disponibili oggi')}${kpi(I.prossimi.length, 'disponibili nei prossimi giorni')}${kpi(I.daRitirare.length, 'ancora da ritirare')}${kpi(I.presso.length, 'presso clienti')}${kpi(I.scarico.length, 'in scarico')}${kpi(I.pronti.length, 'pronti per aggancio')}${kpi(I.recuperare.length, 'da recuperare')}${kpi(I.presunti.length, 'con disponibilità presunta')}</div>
  ${G('Da ritirare (terminal, porti, depositi)', I.daRitirare, 'Nessuno.')}${G('Disponibili nei prossimi giorni', I.prossimi, 'Nessuno.')}${G('Presso clienti', I.presso, 'Nessuno.')}${G('Pronti per aggancio', I.pronti, 'Nessuno.')}${G('Bloccati', I.bloccati, 'Nessuno.')}<p class="note">La disponibilità presunta non conferma mai un ritiro: servono “disponibilità confermata” e conferma dell’amministratore.</p>`;
}
function risorse() {
  const T = TRL(), P = S.plan, tr = P ? assignTrailers(P, T, id => normalizeTrip(tripOf(id))) : null;
  const C = CONT().filter(c => c.stato !== 'riconsegnato'), sg = recoveries(C, nowMin()).length, g = today(), lib = r => !r.guasto && !(r.indisponibile || []).includes(g), sgc = c => c.stato === 'sganciato_cliente' || c.stato === 'vuoto_da_riconsegnare', usato = tr ? new Set(Object.values(tr.assign)) : new Set();
  return `${flashMsg()}${k46([['Semirimorchi', T.length, 'Flotta'], ['Disponibili', T.filter(lib).length, 'Da assegnare'], ['In sgancio', sg, 'Da monitorare'], ['Container', C.length, 'Inventario']])}
  <section class="card dtb"><h2>Stato risorse</h2>${tb6(['Risorsa', 'Tipo', 'Posizione', 'Stato', 'Prossima azione'], [...T.map(r => `<tr><td><b>${esc(r.id)}</b></td><td>Semirimorchio${r.formati?.length ? ' ' + esc(r.formati.join(', ')) : ''}</td><td>—</td><td>${r.guasto ? chip6('ko', 'Guasto') : !lib(r) ? chip6('gy', 'Indisponibile') : usato.has(r.id) ? chip6('te', 'Nel piano') : chip6('ok', 'Disponibile')}</td><td><button class="lnk" data-jump="sr6">${r.guasto ? 'Ripristina' : 'Gestisci'}</button></td></tr>`), ...C.map(c => `<tr><td><b>${esc(c.numero)}</b></td><td>Container ${esc(c.formato || '')}</td><td>${esc(contLoc(c.posizione))}</td><td>${chip6(c.stato === 'bloccato' ? 'ko' : sgc(c) ? 'wa' : 'inf', esc(STATO_LABEL[c.stato] ?? c.stato))}</td><td><button class="lnk" data-nav="${sgc(c) ? 'recup' : 'cont'}">${sgc(c) ? 'Recupera' : 'Apri scheda'}</button></td></tr>`)], 'Nessuna risorsa inserita: aggiungi un semirimorchio qui sotto o un container dalla scheda Container.')}</section>
  <button type="button" class="card lk6" data-nav="recup"><h2>Inventario · recupero container · scadenze</h2></button>
  <section class="card" id="sr6"><h2>Semirimorchi portacontainer</h2><div class="grid"><div><label>Sigla<input id="r-id"></label></div><div><label>Formati compatibili (vuoto = tutti)<input id="r-f" placeholder="20,40,40HC,45"></label></div><div><label>Indisponibile nei giorni (AAAA-MM-GG, separati da virgola)<input id="r-ind"></label></div></div><div class="row"><button class="btn" id="r-add">Aggiungi / aggiorna</button></div>
  ${tbl(['Sigla', 'Formati', 'Indisponibile', 'Guasto', 'Assegnazioni nel piano', ''], T.map(r => `<tr><td>${esc(r.id)}</td><td>${esc((r.formati || []).join(',') || 'tutti')}</td><td>${esc((r.indisponibile || []).join(', ') || '—')}</td><td>${r.guasto ? '<span class="tag bad">guasto</span>' : '—'}</td><td>${tr ? Object.values(tr.assign).filter(x => x === r.id).length : '—'}</td><td><button class="btn alt sm" data-rg="${esc(r.id)}">${r.guasto ? 'Ripristina' : 'Segnala guasto'}</button> <button class="btn alt sm" data-rd="${esc(r.id)}">Elimina</button></td></tr>`), 'Nessun semirimorchio inserito.')}</section>
  <section class="card"><h2>Disponibilità nel piano</h2>${tr ? `<p>${tr.unmet.length ? `<span class="tag bad">${tr.unmet.length} viaggi senza semirimorchio disponibile</span> ${tr.unmet.slice(0, 12).map(esc).join(', ')}` : '<span class="tag ok">tutti i viaggi hanno un semirimorchio</span>'}</p><p class="note">Nessuna doppia assegnazione di semirimorchi. Il controllo è eseguito dopo la pianificazione; se la flotta è insufficiente la conferma è bloccata.</p>` : '<p class="note">Genera una programmazione.</p>'}${T.length ? '' : '<p class="note">Senza semirimorchi inseriti il controllo non è eseguibile e la conferma è bloccata.</p>'}</section>
  <section class="card" id="dh6"><h2>Drop & Hook: clienti con operatività predefinita</h2><p class="note">Sgancio + aggancio presso lo stesso stabilimento: nessun tempo di scarico diretto, una sola trasferta. Predefiniti: De Matteis e Prior.</p><textarea id="dh-l" rows="3" style="width:100%">${esc(dhList().join('\n'))}</textarea><div class="row"><button class="btn" id="dh-save">Salva elenco</button></div></section>`;
}
function bindRisorse() {
  $('#r-add').onclick = async () => { const id = $('#r-id').value.trim(); if (!id) return; const old = TRL().find(r => r.id === id); await MEM.setCatalog('risorsa', 'cid', { ...old, id, kind: 'semirimorchio', formati: $('#r-f').value.split(',').map(x => x.trim()).filter(x => FORMATI.includes(x)), indisponibile: $('#r-ind').value.split(',').map(x => x.trim()).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)) }, 'reale'); invalidatePlan(); render(); };
  document.querySelectorAll('[data-rg]').forEach(b => b.onclick = async () => { const r = TRL().find(x => x.id === b.dataset.rg); await MEM.setCatalog('risorsa', 'cid', { ...r, guasto: !r.guasto }, 'reale'); invalidatePlan(); render(); });
  document.querySelectorAll('[data-rd]').forEach(b => b.onclick = async () => { const r = TRL().find(x => x.id === b.dataset.rd); await MEM.setCatalog('risorsa', 'cid', { ...r, kind: 'eliminato' }, 'reale'); invalidatePlan(); render(); });
  $('#dh-save').onclick = async () => { await MEM.setCatalog('config', 'cid', { id: 'dh', clienti: $('#dh-l').value.split('\n').map(x => x.trim()).filter(Boolean) }, 'reale'); flash = 'Elenco Drop & Hook salvato (si applica ai nuovi viaggi).'; render(); };
}
/** Avvisi della torre di controllo: solo suggerimenti, nessuna modifica alle assegnazioni approvate. */
function alerts() {
  const t = nowMin(), A = [], P = S.plan, cs = CONT(), navi = Object.values(NAVI());
  const add = (lv, cat, msg, go) => A.push({ lv, cat, msg, go });
  for (const c of cs) { const r = risk(c, t); if (r.level !== 'ok') add(r.level, 'Scadenze / penali', c.numero + ': ' + r.why.join('; '), 'recup'); if (presumed(c, t)) add('warn', 'Container non disponibili', c.numero + ': disponibilità presunta, ritiro non confermabile', 'inv'); if (c.stato === 'bloccato') add('bad', 'Container non disponibili', c.numero + ' bloccato', 'inv'); }
  for (const c of recoveries(cs, t, locName).filter(x => x.ready)) add('warn', 'Container pronti da recuperare', c.c.numero + ' presso ' + c.presso, 'recup');
  for (const n of navi) { const z = n.cutoff ? tsOf(n.cutoff.slice(0, 10), n.cutoff.slice(11, 16)) : null; if (z != null) { const h = (z - t) / 60; if (h < 0) add('bad', 'Accettazioni in scadenza', 'Cut-off scaduto: ' + n.nave + ' (booking ' + n.booking + ')', 'viaggi'); else if (h < 24) add('warn', 'Accettazioni in scadenza', 'Cut-off tra ' + Math.round(h) + ' h: ' + n.nave + ' (booking ' + n.booking + ')', 'viaggi'); } }
  for (const tr of S.trips) { const n = NAVI()[tr.booking]; if (!n) continue; const unas = P?.unassigned.find(u => u.id === tr.id); if (unas) add('bad', 'Rischio mancata partenza', 'Viaggio ' + tr.id + ' (booking ' + tr.booking + ') non assegnato: ' + unas.reason, 'genera'); else if (P) { const x = P.byDriver.flatMap(b => b.ev.per).find(p => p.id === tr.id); const r = x ? departureRisk({ cutoff: n.cutoff }, t, x.end) : null; if (r && r.level !== 'ok' && r.level !== 'ignoto') add(r.level, 'Rischio mancata partenza', tr.id + ': ' + r.why, 'turni'); } }
  if (P) { for (const u of P.unassigned) add(/PORTO_CHIUSO|ACCETTAZIONE/.test(u.code) ? 'bad' : 'warn', /PORTO_CHIUSO|ACCETTAZIONE/.test(u.code) ? 'Terminal chiusi / accettazione' : 'Incompatibilità operative', u.id + ': ' + u.reason, 'genera'); for (const d of S.drivers.filter(x => x.indisponibile?.length)) add('warn', 'Autisti indisponibili', d.nome + ': ' + d.indisponibile.join(', '), 'genera'); if (P.kpi.stdEarn > 12) add('warn', 'Squilibri economici', 'Dispersione dei guadagni tra autisti: ' + P.kpi.stdEarn.toFixed(1) + ' €', 'econ'); for (const x of S.opt?.combos?.slice(0, 5) ?? []) add('ok', 'Opportunità di abbinamento', x.nome + ': ' + x.tipi.join(', ') + ' (' + x.a + (x.a === x.b ? '' : ' → ' + x.b) + ')', 'opt'); const T = TRL(); if (T.length) { const r = assignTrailers(P, T, id => normalizeTrip(tripOf(id))); if (r.unmet.length) add('bad', 'Incompatibilità operative', r.unmet.length + ' viaggi senza semirimorchio', 'risorse'); } const days = {}; for (const b of P.byDriver) for (const x of b.ev.per) days[Math.floor(x.begin / 1440)] = (days[Math.floor(x.begin / 1440)] || 0) + 1; const ds = Object.entries(days).sort((a, b) => a[0] - b[0]); if (ds.length > 1) { const m = Math.max(...ds.map(x => x[1])), d = ds.find(x => x[1] === m); if (m > P.byDriver.length * 3) add('warn', 'Criticità giorni successivi', 'Carico elevato il ' + dayToDate(+d[0]) + ': ' + m + ' viaggi', 'cal'); } }
  if (!P && S.trips.length) add('warn', 'Programmazione', 'Programmazione non ancora generata', 'genera');
  return A.sort((a, b) => ({ bad: 0, warn: 1, ok: 2 }[a.lv] - { bad: 0, warn: 1, ok: 2 }[b.lv]));
}
function torre() {
  const A = alerts(), n = lv => A.filter(a => a.lv === lv).length, open = S.trips.filter(t => t.esec !== 'completato'), st = open.map(t => tripStateP(t, trCtx(t))), as = open.filter(t => S.assign?.[t.id]).length, no = open.length - as;
  return `${flashMsg()}${k46([['In corso', st.filter(k => stateOf(k).c === 'run').length, 'Viaggi attivi'], ['Da assegnare', no, no ? 'Richiedono attenzione' : 'Tutti assegnati'], ['In attesa', st.filter(k => k === 'attesa_disp').length, 'Aggiornamenti da verificare'], ['Anomalie', n('bad'), n('warn') + ' avvisi · ' + n('ok') + ' opportunità']])}
  <div class="dgrid g3"><section class="card pr6"><h2>Attività prioritarie</h2>${A.length ? `<ul>${A.map(a => `<li><button data-t2="${a.go}"><i class="${a.lv}"></i><span><b>${esc(a.cat)}</b><small>${esc(a.msg)}</small></span>${chip6({ bad: 'ko', warn: 'wa', ok: 'ok' }[a.lv], { bad: 'Critico', warn: 'Attenzione', ok: 'Opportunità' }[a.lv])}</button></li>`).join('')}</ul>` : '<p class="note">Nessun avviso.</p>'}</section>
  <section class="card sp6"><h2>Stato programmazione</h2><p class="s6">${S.plan ? 'Programmazione ' + esc(status()) : 'Programmazione non generata'}</p><p class="dob">${as} / ${open.length}</p>${bar6(as, open.length, 'te', 'Viaggi assegnati')}<p>${no} viaggi senza assegnazione</p><button class="btn pri" id="gen2"${S.trips.length ? '' : ' disabled'}>Genera programmazione</button></section></div>
  <section class="card"><h2>Controllo prima della conferma</h2><p class="s6">Calendario • vincoli di guida • disponibilità autisti • finestre terminal</p><p class="ch6">${chip6('wa', 'Verifica manuale anomalie')}${chip6('gy', 'Nessun invio al Registro Viaggi')}</p><p class="note">Solo suggerimenti: le assegnazioni approvate non vengono modificate automaticamente.</p></section>
  ${replanPanel()}`;
}
function bindTorre() { bindDash(); bindReplan(); }
// ---- V3.1: Truck Intelligence, ETA, restrizioni, costi, ricalcolo ----
const VEH = () => MEM.catalog('veicolo', 'cid').find(v => v.id === 'v1') || {};
const RESTR = () => MEM.catalog('restrizione', 'cid').filter(r => r.tipo);
const COSTI = () => MEM.catalog('config', 'cid').find(c => c.id === 'costi') || {};
const routeKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
const restrFor = (a, b) => RESTR().filter(r => r.tratta === routeKey(a, b));
const medianOf = v => { const s = v.filter(x => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const routeObs = () => MEM.live('percorrenza').filter(o => o.previsti > 0 && o.effettivi > 0);
function truck() {
  const f = form.tk || {}, obs = routeObs(), M = MEM.etaModel(), cs = COSTI(), v = VEH(), L = id => esc(locName(id)), E0 = makeEnv(S.locations, S.tt, {});
  const sel = (n, sv, blank) => `<select name="${n}">${blank ? '<option value="">—</option>' : ''}${S.locations.map(l => `<option value="${esc(l.id)}"${l.id === sv ? ' selected' : ''}>${esc(l.nome)}</option>`).join('')}</select>`;
  const pairs = [...new Set(obs.map(o => o.a + '>' + o.b))];
  const learned = pairs.map(k => { const [a, b] = k.split('>'), base = travel(E0, a, b) ?? medianOf(obs.filter(o => o.a === a && o.b === b).map(o => o.previsti)), e = MEM.etaEstimate(a, b, base, {}), kms = obs.filter(o => o.a === a && o.b === b).map(o => o.km), ped = obs.filter(o => o.a === a && o.b === b).map(o => o.pedaggio); return { a, b, e, km: medianOf(kms), ped: medianOf(ped), r: restrFor(a, b) }; });
  const q = S.etaQ ?? 0.8, ea = f.ea && f.eb ? MEM.etaEstimate(f.ea, f.eb, travel(E0, f.ea, f.eb), { ora: f.eo, dow: f.ed ? new Date(f.ed + 'T00:00:00Z').getUTCDay() : null }, { budget: +f.budget || null }) : null;
  const cutT = f.cut ? tsOf(f.cut.slice(0, 10), f.cut.slice(11, 16)) : null, depT = f.ed && f.eo ? tsOf(f.ed, f.eo) : null, cp = ea && cutT != null ? cutoffPlan({ cutoff: cutT, etaPrudent: ea.prudent, service: +f.svc || 0, departure: depT }) : null;
  const TP = trafficProfile(M), ck = ea ? checkRestrictions(v, restrFor(f.ea, f.eb)) : null;
  const dwellRows = Object.values(MEM.live('permanenza').reduce((m, o) => { const k = [o.cliente, o.modo || 'non indicata', o.op, o.formato || '—'].join('|'); (m[k] ||= { k, v: [] }).v.push(o.min); return m; }, {})).filter(x => x.v.length).slice(0, 60);
  return `${flashMsg()}<div class="kpis">${kpi(pairs.length, 'tratte con storico reale')}${kpi(obs.length, 'percorrenze registrate')}${kpi(RESTR().length, 'restrizioni registrate')}${kpi(S.etaQ === 0 ? 'media' : 'P' + Math.round((S.etaQ ?? 0.8) * 100), 'ETA usato dal piano')}</div>
  <section class="card"><h2>ETA usato nella programmazione</h2><div class="row"><select id="etaq"><option value="0.8"${q === 0.8 ? ' selected' : ''}>P80 prudenziale (consigliato)</option><option value="0.5"${q === 0.5 ? ' selected' : ''}>P50 più probabile</option><option value="0"${S.etaQ === 0 ? ' selected' : ''}>media (V2)</option></select></div><p class="note">Le tratte senza almeno ${MEM.minN} osservazioni reali restano alla matrice delle percorrenze (“stima iniziale”). Nessun traffico live: solo storico appreso.</p></section>
  <section class="card"><h2>Calcolo ETA</h2><form id="etf" class="grid"><div><label>Da${sel('ea', f.ea)}</label></div><div><label>A${sel('eb', f.eb)}</label></div><div><label>Data partenza<input type="date" name="ed" value="${esc(f.ed || '')}"></label></div><div><label>Ora partenza<input type="time" name="eo" value="${esc(f.eo || '')}"></label></div><div><label>Margine disponibile (min, per probabilità)<input type="number" name="budget" value="${esc(f.budget || '')}"></label></div><div><label>Cut-off / appuntamento<input type="datetime-local" name="cut" value="${esc(f.cut || '')}"></label></div><div><label>Servizio all’arrivo (min)<input type="number" name="svc" value="${esc(f.svc || '')}"></label></div></form><div class="row"><button class="btn" id="etgo">Calcola</button></div>
  ${ea ? `<p><span class="tag ${ea.fonte === 'appreso' ? 'ok' : 'warn'}">${esc(ea.fonte)}</span> più probabile <b>${ea.likely} min</b> · prudenziale (P80) <b>${ea.prudent}</b> · P90 ${ea.p90} · intervallo ${ea.lo}–${ea.hi} · livello ${esc(ea.livello)} · n=${ea.n}${ea.peso != null ? ' · peso appreso ' + ea.peso : ''}${ea.pOnTime != null ? ' · probabilità di puntualità ' + Math.round(ea.pOnTime * 100) + '%' : ''}</p>${ea.fonte !== 'appreso' ? '<p class="note">Stima iniziale: matrice delle percorrenze con margine prudenziale 20%, non un tempo appreso.</p>' : ''}${cp ? `<p>Ultimo orario utile di partenza: <b>${hm(cp.ultimaPartenza % 1440)}</b> (${dayToDate(Math.floor(cp.ultimaPartenza / 1440))}) · margine ${cp.margine == null ? 'non calcolabile: indica la partenza' : cp.margine + ' min'} <span class="tag ${cp.rischio === 'bad' ? 'bad' : cp.rischio === 'warn' ? 'warn' : 'ok'}">${cp.rischio === 'ignoto' ? 'rischio non valutabile' : cp.rischio === 'bad' ? 'mancata partenza' : cp.rischio === 'warn' ? 'margine ridotto' : 'in regola'}</span></p>` : ''}<p>Restrizioni mezzi pesanti: <span class="tag ${ck.stato === 'bloccata' ? 'bad' : ck.stato === 'non verificabile' ? 'warn' : 'ok'}">${esc(ck.stato)}</span> ${[...ck.violazioni, ...ck.nonVerificabili].map(esc).join('; ')}</p>` : ''}</section>
  <section class="card"><h2>Registra tratta effettuata</h2><form id="rtf" class="grid"><div><label>Origine${sel('a', f.a)}</label></div><div><label>Destinazione${sel('b', f.b)}</label></div><div><label>Data<input type="date" name="data"></label></div><div><label>Ora partenza<input type="time" name="ora"></label></div><div><label>Tempo totale effettivo (min)<input type="number" name="effettivi" min="1"></label></div><div><label>Pieno / vuoto<select name="pienoVuoto"><option value="">—</option><option>pieno</option><option>vuoto</option></select></label></div><div><label>Km percorsi<input type="number" step="0.1" name="km"></label></div><div><label>Guida effettiva (min)<input type="number" name="guidaMin"></label></div><div><label>Soste (min)<input type="number" name="soste"></label></div><div><label>Pedaggio €<input type="number" step="0.01" name="pedaggio"></label></div><div><label>Carburante (litri)<input type="number" step="0.1" name="litri"></label></div><div><label>Mezzo<input name="mezzo"></label></div></form><div id="rterr" class="err"></div><div class="row"><button class="btn" id="rtgo">Registra</button></div><p class="note">Tempo di percorrenza, guida effettiva, soste e permanenze restano distinti. Solo i campi inseriti vengono memorizzati.</p></section>
  <section class="card"><h2>Tratte apprese</h2>${tbl(['Tratta', 'n', 'ETA probabile', 'Prudenziale', 'P90', 'Fonte', 'Km (mediana)', 'Pedaggio', 'Restrizioni'], learned.map(x => `<tr><td>${L(x.a)} → ${L(x.b)}</td><td>${x.e?.n ?? 0}</td><td>${x.e?.likely ?? '—'}</td><td>${x.e?.prudent ?? '—'}</td><td>${x.e?.p90 ?? '—'}</td><td>${esc(x.e?.fonte ?? '—')}</td><td>${x.km ?? 'n.d.'}</td><td>${x.ped ?? 'n.d.'}</td><td>${x.r.length ? x.r.length + ' registrate' : '<span class="tag warn">non verificabili</span>'}</td></tr>`), 'Nessuna tratta registrata.')}</section>
  <section class="card"><h2>Traffico storico appreso</h2>${tbl(['Fascia', 'Giorno', 'n', 'Rapporto mediano effettivo/previsto', ''], TP.map(t => `<tr><td>${t.fascia}</td><td>${t.giorno}</td><td>${t.n}</td><td>${t.mediana}</td><td>${t.congestionata ? '<span class="tag bad">congestionata</span>' : ''}</td>`), 'Dati insufficienti (servono percorrenze con data e ora).')}<p class="note">Solo storico: nessuna fonte di traffico in tempo reale autorizzata.</p></section>
  <section class="card"><h2>Veicolo e restrizioni mezzi pesanti</h2><form id="vf" class="grid">${['altezza:Altezza (m)', 'larghezza:Larghezza (m)', 'lunghezza:Lunghezza (m)', 'massa:Massa complessiva (t)', 'assi:Numero assi', 'caricoAsse:Carico per asse (t)'].map(x => { const [k, l] = x.split(':'); return `<div><label>${l}<input type="number" step="0.01" name="${k}" value="${esc(v[k] ?? '')}"></label></div>`; }).join('')}<div><label>Semirimorchio<input name="tipoSemi" value="${esc(v.tipoSemi || '')}"></label></div></form><div class="row"><button class="btn" id="vsave">Salva profilo veicolo</button></div>
  <form id="rf" class="grid"><div><label>Tratta da${sel('ra', '')}</label></div><div><label>Tratta a${sel('rb', '')}</label></div><div><label>Tipo<select name="tipo">${['altezza', 'larghezza', 'lunghezza', 'massa', 'assi', 'asse', 'divieto', 'ztl', 'festivo', 'temporanea'].map(x => `<option>${x}</option>`).join('')}</select></label></div><div><label>Limite<input type="number" step="0.01" name="valoreMax"></label></div><div><label>Bloccante (divieti)<select name="bloccante"><option value="">no, verifica manuale</option><option value="1">sì</option></select></label></div><div><label>Nota / posizione<input name="nota"></label></div><div><label>Fonte<input name="fonte"></label></div><div><label>Data verifica<input type="date" name="verificato"></label></div></form><div class="row"><button class="btn" id="rsv">Aggiungi restrizione</button></div>
  ${tbl(['Tratta', 'Tipo', 'Limite', 'Nota', 'Verifica', ''], RESTR().map(r => `<tr><td>${esc(r.tratta)}</td><td>${esc(r.tipo)}</td><td>${esc(r.valoreMax ?? '—')}</td><td>${esc(r.nota || '')}</td><td>${esc(r.verificato || 'mai')}</td><td><button class="btn alt sm" data-rx="${esc(r.id)}">Elimina</button></td></tr>`), 'Nessuna restrizione: ponti, sottopassi, ZTL e divieti non sono verificabili.')}<p class="note">Il sistema non calcola percorsi stradali e non usa mai itinerari per auto. Un percorso già utilizzato non è considerato sicuro.</p></section>
  <section class="card"><h2>Carburante e pedaggi (costi aziendali)</h2><form id="cf3" class="grid"><div><label>Consumo a pieno (l/100 km)<input type="number" step="0.1" name="consumoPieno" value="${esc(cs.consumoPieno ?? '')}"></label></div><div><label>Consumo a vuoto (l/100 km)<input type="number" step="0.1" name="consumoVuoto" value="${esc(cs.consumoVuoto ?? '')}"></label></div><div><label>Prezzo gasolio €/l<input type="number" step="0.001" name="prezzoGasolio" value="${esc(cs.prezzoGasolio ?? '')}"></label></div></form><div class="row"><button class="btn" id="csave">Salva parametri</button></div>
  ${tbl(['Tratta (a pieno)', 'Km', 'Litri', 'Carburante €', 'Pedaggio €', 'Totale €', '€/km'], learned.map(x => { const c = routeCost({ kmPieno: x.km, kmVuoto: 0, consumoPieno: cs.consumoPieno, consumoVuoto: cs.consumoVuoto ?? cs.consumoPieno, prezzoGasolio: cs.prezzoGasolio, pedaggio: x.ped }); const n = z => (z == null ? 'non calcolabile' : z.toFixed(2)); return `<tr><td>${L(x.a)} → ${L(x.b)}</td><td>${x.km ?? 'n.d.'}</td><td>${n(c.litri)}</td><td>${n(c.carburante)}</td><td>${n(c.pedaggio)}</td><td>${n(c.totale)}</td><td>${n(c.costoKm)}</td></tr>`; }), 'Nessuna tratta.')}<p class="note">Valori mai inventati: i campi mancanti restano “non calcolabile”. I costi aziendali non sono compensi degli autisti.</p></section>
  <section class="card"><h2>Congestione portuale e orari migliori</h2>${S.locations.filter(l => l.porto || l.tipo === 'terminal').map(l => { const t = MEM.termStats(l.id); return `<p><b>${esc(l.nome)}</b>: ${t.convenienti?.[0] ? 'fascia storicamente più rapida <b>' + t.convenienti[0].fascia + '</b> (' + t.convenienti[0].media + ' min)' : 'dati insufficienti'}${l.porto ? ' · congestione appresa ' + (MEM.portCongestion(l.porto) ?? 'n.d.') + ' min' : ''}</p>`; }).join('') || '<p class="note">Nessun terminal.</p>'}<p class="note">Suggerimento compatibile solo con appuntamenti e cut-off: verificare in Torre di controllo.</p></section>
  <section class="card"><h2>Permanenze per modalità</h2>${tbl(['Cliente', 'Modalità', 'Op.', 'Formato', 'n', 'Mediana', 'P80', 'P90', 'Attendibilità'], dwellRows.map(x => { const [c, m, o, fm] = x.k.split('|'), s = [...x.v].sort((a, b) => a - b), p = k => s[Math.min(s.length - 1, Math.ceil(k * s.length) - 1)]; return `<tr><td>${esc(c)}</td><td>${esc(m)}</td><td>${esc(o)}</td><td>${esc(fm)}</td><td>${s.length}</td><td>${p(0.5)}</td><td>${p(0.8)}</td><td>${p(0.9)}</td><td>${s.length >= 10 ? 'alta' : s.length >= 5 ? 'media' : 'bassa'}</td></tr>`; }), 'Nessuna permanenza registrata.')}<p class="note">De Matteis e Prior: operatività predefinita sgancio + aggancio. ACTION e Mondo Convenienza: valori mostrati solo se misurati.</p></section>
  <section class="card"><h2>GPS e geofencing — non attivi</h2><p>Nessun tracciamento è attivo e nessuna posizione viene raccolta. Prima di attivarlo servono: base giuridica e informativa (GDPR), accordo sindacale o autorizzazione ex art. 4 L. 300/1970, valutazione d’impatto, minimizzazione e conservazione limitata. La PWA non garantisce il rilevamento in background; l’app autisti LTS non viene toccata. Funzioni pronte e testate ma non collegate: geofence (raggio), cancellazione punti oltre il periodo di conservazione. Modalità manuale (arrivo/partenza) sempre disponibile in Memoria → Arrivo e partenza.</p></section>`;
}
function bindTruck() {
  const rd = id => Object.fromEntries(new FormData($(id)));
  const keep = () => { const e = rd('#etf'); form.tk = { ...(form.tk || {}), ...e }; };
  $('#etaq').onchange = e => { S.etaQ = +e.target.value; invalidatePlan(); render(); };
  $('#etgo').onclick = () => { keep(); render(); };
  $('#rtgo').onclick = async () => { const r = rd('#rtf'); try { const base = travel(makeEnv(S.locations, S.tt, {}), r.a, r.b); if (base == null) throw new Error('Percorrenza prevista non definita per questa tratta: inseriscila in Impostazioni.'); await MEM.registerRoute({ ...r, previsti: base, effettivi: +r.effettivi, origine: origin() }); flash = 'Tratta registrata.'; render(); } catch (e) { $('#rterr').textContent = e.message; } };
  $('#vsave').onclick = async () => { await MEM.setCatalog('veicolo', 'cid', { id: 'v1', ...rd('#vf') }, 'reale'); flash = 'Profilo veicolo salvato.'; render(); };
  $('#csave').onclick = async () => { await MEM.setCatalog('config', 'cid', { id: 'costi', ...rd('#cf3') }, 'reale'); flash = 'Parametri salvati.'; render(); };
  $('#rsv').onclick = async () => { const r = rd('#rf'); if (!r.ra || !r.rb || r.ra === r.rb) { flash = 'Indica la tratta.'; return render(); } await MEM.setCatalog('restrizione', 'cid', { id: 'R' + Date.now().toString(36), tratta: routeKey(r.ra, r.rb), tipo: r.tipo, valoreMax: r.valoreMax === '' ? null : +r.valoreMax, bloccante: !!r.bloccante, nota: r.nota, fonte: r.fonte, verificato: r.verificato || null }, 'reale'); invalidatePlan(); flash = 'Restrizione registrata.'; render(); };
  document.querySelectorAll('[data-rx]').forEach(b => b.onclick = async () => { await MEM.setCatalog('restrizione', 'cid', { id: b.dataset.rx, tipo: null }, 'reale'); render(); });
}
function replanPanel() {
  const P = S.plan, f = form.rp || {}, r = S.replan;
  if (!P) return '';
  return `<section class="card"><h2>Ricalcolo dinamico</h2><p class="note">Le assegnazioni approvate/bloccate restano fisse: ciò che non è più valido viene mostrato e richiede la tua autorizzazione. Il risultato è una proposta, non viene applicato da solo.</p>
  <form id="rpf" class="grid"><div><label>Evento<select name="tipo">${[['ritardo', 'Ritardo di un viaggio'], ['autista_indisponibile', 'Autista indisponibile / guasto'], ['container_non_disponibile', 'Container non disponibile'], ['cutoff', 'Cut-off modificato']].map(([k, t]) => `<option value="${k}"${f.tipo === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>
  <div><label>Viaggio (ritardo)<select name="tripId">${S.trips.map(t => `<option>${esc(t.id)}</option>`).join('')}</select></label></div><div><label>Minuti<input type="number" name="minuti" value="30"></label></div>
  <div><label>Autista<select name="driverId">${S.drivers.map(d => `<option value="${esc(d.id)}">${esc(d.nome)}</option>`).join('')}</select></label></div><div><label>Data (AAAA-MM-GG)<input name="data" type="date"></label></div>
  <div><label>Container<select name="numero">${CONT().map(c => `<option>${esc(c.numero)}</option>`).join('')}</select></label></div><div><label>Disponibile da<input type="datetime-local" name="fino"></label></div>
  <div><label>Booking<input name="booking"></label></div><div><label>Nuovo cut-off<input type="datetime-local" name="cutoff"></label></div></form><div class="row"><button class="btn" id="rpgo">Calcola alternative</button></div>
  ${r ? `<p><b>${r.cambi.length}</b> assegnazioni approvate non più valide o spostate. Strategia proposta: ${esc(r.best.nome)} (non assegnati ${r.best.m.nonAssegnati}).</p>${tbl(['Viaggio', 'Prima', 'Proposta', 'Motivo'], r.cambi.map(c => `<tr><td>${esc(c.id)}</td><td>${esc(c.da)}</td><td>${esc(c.a || 'non assegnato')}</td><td style="white-space:normal">${esc(c.motivo)}</td>`), 'Nessun impatto sulle assegnazioni approvate.')}<div class="row"><button class="btn alt" id="rpap">Applica proposta (richiede la tua autorizzazione)</button></div>` : ''}</section>`;
}
function bindReplan() {
  const go = $('#rpgo'); if (!go) return;
  go.onclick = () => { const e = Object.fromEntries(new FormData($('#rpf'))); form.rp = e; const ev = { tipo: e.tipo, tripId: e.tripId, minuti: +e.minuti, driverId: e.driverId, data: e.data, numero: e.numero, fino: e.fino, booking: e.booking, cutoff: e.cutoff }; try { S.replan = replan(PT(), S.drivers, env(), cfgEff(), ctx24(), { approved: S.locks || {}, evento: ev }); S.replanEv = ev; } catch (x) { flash = x.message; } render(); };
  const ap = $('#rpap'); if (ap) ap.onclick = () => { if (confirm('Applicare la proposta di ricalcolo? Le assegnazioni approvate coinvolte vengono modificate e la programmazione torna in bozza.')) { applyRes(S.replan.best); S.opt = S.replan; S.replan = null; flash = 'Proposta applicata: la programmazione è in bozza e va riapprovata.'; render(); } };
}

function md53() {
  const P = S.mdProp, extras = S.live?.idx?.extras, pe = pernottoEuro(extras);
  const rows = (P ?? []).map((p, i) => { const s = p.scelta; return `<tr><td>${esc(p.a)} → ${esc(p.b)}</td><td>${esc(p.compagnia ?? '')}</td><td>${p.giorni}</td><td>${p.fattibile ? esc((s.schema === 'street-turn' ? 'Street Turn · ' : '') + s.opzione) : '—'}</td><td>${p.risparmio ?? '—'}</td><td>${s ? s.km : '—'}</td><td>${p.fattibile && s.opzione === 'pernotto' ? (s.compensoPernotto ?? 'n/d') : ''}</td><td>${esc((p.streetTurn?.ammesso ? 'Street Turn ammesso' : 'Street Turn no: ' + (p.streetTurn?.motivi ?? []).join('; ')) + (p.motivi?.length ? ' · ' + p.motivi.join('; ') : '') + (p.fattibile ? '' : ' · ' + p.opzioni?.flatMap(o => o.motivi ?? []).slice(0, 2).join('; ')))}</td><td>${p.fattibile ? `<button class="btn" data-md="${i}">Accetta</button>` : ''}</td></tr>`; }).join('');
  const stc = cmbCat().map(e => ({ e, s: statCombo(e) })).filter(x => x.s.n);
  return `<section class="card" id="md53"><h2>Multi-giorno e pernotto</h2><p class="note">Analizza viaggi su giornate consecutive: IMPORT→EXPORT della stessa compagnia, Street Turn solo se autorizzato (mai presunto), rientro alla base, pernotto o prosecuzione. Costi stimati con parametri modificabili; compenso pernotto da LTS Registro Viaggi (${pe == null ? 'non disponibile: pernotto non stimabile' : pe.toFixed(2) + ' €'}). Sono proposte: la conferma finale resta all’amministratore.</p>
  <div class="row"><button class="btn" id="md-run"${S.trips.some(t => t.esec !== 'completato') ? '' : ' disabled'}>Analizza multi-giorno</button></div>
  ${P ? (rows ? tbl(['Coppia', 'Compagnia', 'Giorni', 'Scelta', 'Risparmio €', 'Km', 'Pernotto €', 'Note', ''], [rows]) : '<p class="note">Nessuna combinazione trovata.</p>') : ''}
  ${stc.length ? tbl(['Appreso da operazioni reali', 'Casi', 'Risparmio mediano €', 'Totale €', 'Affidabilità'], stc.map(x => `<tr><td>${esc(x.e.azienda)} · ${esc(x.e.tipo)}</td><td>${x.s.n}</td><td>${x.s.mediana}</td><td>${x.s.totale}</td><td>${esc(x.s.affidabilita)}</td></tr>`)) : ''}</section>`;
}
function pd53() {
  const P = S.pdProp, f = o => o?.fattibile ? `${o.km} km · ${o.costo} € · ${o.notti} notti · improduttivo ${o.improduttivoMin} min` : '<span class="note">non fattibile: ' + esc((o?.motivi ?? [])[0] ?? '') + '</span>';
  const rows = (P ?? []).map((p, i) => `<tr><td>${esc(p.nome ?? p.autista)}</td><td>${esc(p.orizzonte?.da ?? '')} → ${esc(p.orizzonte?.a ?? '')} (${p.orizzonte?.giorniCalendario ?? ''} g)</td><td>${f(p.confronto.rientro)}</td><td>${f(p.confronto.pernottoAnticipato)}</td><td>${f(p.confronto.pernottoSuccessivo)}</td><td><b>${esc(p.consiglio)}</b>${p.risparmio ? ' · −' + p.risparmio + ' €' : ''}</td><td>${p.stato === 'da-verificare' ? '<span class="tag warn">da verificare</span> ' + esc(p.daVerificare.join('; ')) : '<span class="tag ok">ok</span>'}</td><td>${p.scelta?.sequenza?.[0] && p.consiglio === 'pernotto-anticipato' ? `<button class="btn" data-pd="${i}">Accetta</button>` : ''}</td></tr>`).join('');
  return `<section class="card" id="pd53"><h2>Orizzonte mobile e pernotto predittivo</h2><p class="note">Analizza almeno 7 giorni per autista e confronta rientro, pernotto anticipato e pernotto successivo (guida, pause, riposi, orari dei terminal, luogo di riposo). Le attese non contano come riposo. Se mancano le ore residue o il compenso pernotto LTS la programmazione è “da verificare”. Proposte soggette alla conferma dell’amministratore.</p>
  <div class="row"><button class="btn" id="pd-run"${S.plan ? '' : ' disabled'}>Analizza orizzonte</button></div>${P ? (rows ? tbl(['Autista', 'Orizzonte', 'Rientro', 'Pernotto anticipato', 'Pernotto successivo', 'Consiglio', 'Stato', ''], [rows]) : '<p class="note">Nessun viaggio nell’orizzonte.</p>') : ''}</section>`;
}
function settm53() {
  const p = S.plan; if (!p) return '';
  const days = planDays(p, p.unassigned.map(u => dayIndex(TF(y => y.id === u.id)?.data))); if (!days.length) return '';
  const d0 = form.wk != null ? +form.wk : weekKey(days[0]), wd = Array.from({ length: 7 }, (_, i) => d0 + i), tf = id => TF(y => y.id === id);
  const rows = p.byDriver, nn = p.unassigned.filter(u => wd.includes(dayIndex(tf(u.id)?.data)));
  const cell = (b, d) => { const v = b.ev.per.filter(x => Math.floor(x.begin / 1440) === d).sort((x, y) => x.begin - y.begin); return `<td>${v.length ? v.map(x => `<div class="wc"><b>${hd(x.begin)}</b> ${esc(tf(x.id)?.cliente ?? x.id)}${tf(x.id)?.pernotto ? ' <span class="tag ok">pernotto</span>' : ''}</div>`).join('') + `<small>${dayEarn(b.ev.per, id => tf(id)?.valore, b.ev.navs, d, p.cfg.navettaValue).toFixed(0)} €</small>` : '<span class="note">·</span>'}</td>`; };
  const sug = (S.pdProp ?? []).map((x, i) => ({ x, i })).filter(({ x }) => x.consiglio && x.consiglio !== 'rientro');
  return `<section class="card" id="wk53"><div class="row" style="justify-content:space-between"><h2>Settimana ${esc(dayToDate(d0).slice(5))} → ${esc(dayToDate(d0 + 6).slice(5))}</h2><span><button class="btn alt sm" data-wk="-7" aria-label="Settimana precedente">‹</button> <button class="btn alt sm" data-wk="7" aria-label="Settimana successiva">›</button></span></div>
  ${tbl(['Autista', ...wd.map(d => dayToDate(d).slice(5))], rows.map(b => `<tr><td><b>${esc(b.driver.nome)}</b></td>${wd.map(d => cell(b, d)).join('')}</tr>`), 'Nessun viaggio assegnato in questa settimana.')}
  ${nn.length ? `<p class="al warn">${ico('triangle-alert', 18)}<span><b>${nn.length} viaggi non assegnati</b><small>${nn.map(u => esc(u.id + ' · ' + (u.reason ?? u.code))).join(' · ')}</small></span></p>` : ''}
  ${sug.length ? `<h3>Pernotti suggeriti</h3>${sug.map(({ x, i }) => `<p class="al ${x.stato === 'da-verificare' ? 'warn' : 'ok'}">${ico('moon', 18)}<span><b>${esc(x.nome ?? x.autista)} · ${esc(x.consiglio)}${x.risparmio ? ' · −' + x.risparmio + ' €' : ''}</b><small>${x.stato === 'da-verificare' ? 'da verificare: ' + esc((x.daVerificare ?? []).join('; ')) : 'verificato'}</small></span>${x.scelta?.sequenza?.[0] && x.consiglio === 'pernotto-anticipato' ? `<button class="btn alt sm" data-pd="${i}">Accetta</button>` : ''}</p>`).join('')}` : ''}</section>`;
}
function bindSett53() { document.querySelectorAll('[data-wk]').forEach(b => b.onclick = () => { const d = planDays(S.plan, S.plan.unassigned.map(u => dayIndex(TF(y => y.id === u.id)?.data))), cur = form.wk != null ? +form.wk : weekKey(d[0]); form.wk = cur + +b.dataset.wk; render(); }); }
function bindPd53() {
  const go = $('#pd-run'); if (!go) return;
  go.onclick = () => { S.pdProp = analizzaPiano({ plan: S.plan, drivers: DR(), env: env(), cfg: cfgEff(), extras: S.live?.idx?.extras, da: refDate(), fattore: fattoreUI() }); render(); };
  document.querySelectorAll('[data-pd]').forEach(b => b.onclick = () => {
    const p = S.pdProp[+b.dataset.pd], b0 = S.plan?.byDriver.find(x => x.driver.id === p.autista), g = p.scelta.sequenza[0]?.giorno, last = b0?.trips.filter(t => t.data === g).at(-1), tr = S.trips.find(t => t.id === last?.id); if (!tr) return;
    if (!confirm('Accettare il pernotto anticipato del ' + g + ' per ' + (p.nome ?? p.autista) + '?')) return;
    tr.pernotto = true; tr.md53 = { a: tr.id, tipo: 'pernotto-anticipato', risparmio: p.risparmio ?? 0 }; S.pdProp = null; flash = 'Pernotto anticipato accettato (ricorda: conferma finale della programmazione).'; render();
  });
}
function bindMd53() {
  const go = $('#md-run'); if (!go) return;
  go.onclick = () => { S.mdProp = ordinaConApprendimento(abbina(proposteMd(PT(), { assign: S.assign ?? {}, drivers: DR(), env: env(), cfg: cfgEff(), byNum: byNum(), carrierAllows, extras: S.live?.idx?.extras })), cmbCat()); render(); };
  document.querySelectorAll('[data-md]').forEach(b => b.onclick = () => {
    const p = S.mdProp[+b.dataset.md], tb = S.trips.find(t => t.id === p.b), ta = S.trips.find(t => t.id === p.a); if (!tb || !ta || !p.fattibile) return;
    if (!confirm('Accettare la proposta ' + p.a + ' → ' + p.b + ' (' + p.scelta.opzione + ')? Resta soggetta alla conferma finale della programmazione.')) return;
    S.locks[p.a] = p.autista; S.locks[p.b] = p.autista; tb.md53 = { a: p.a, tipo: p.scelta.schema === 'street-turn' ? 'street-turn' : p.scelta.opzione, risparmio: p.risparmio ?? 0 };
    if (p.scelta.opzione === 'pernotto') tb.pernotto = true; if (p.scelta.schema === 'street-turn') tb.streetTurnDa = p.a;
    S.mdProp = null; invalidatePlan(); flash = 'Proposta accettata: ' + p.a + ' → ' + p.b + ' assegnati allo stesso autista.'; render();
  });
}
const navBtn = (k, n) => `<button class="btn alt" data-nav="${k}">${esc(n)}</button>`;
const navBox = (t, items, nota = '') => `<section class="card"><h2>${t}</h2>${nota ? `<p class="note">${nota}</p>` : ''}<div class="row">${items.map(([k, n]) => navBtn(k, n)).join('')}</div></section>`;
const avanzataProg = () => `<details class="card" id="adv-prog"><summary><b>Programmazione avanzata</b> <small class="note">calendario, mappa, ottimizzatore, abbinamenti, imprevisti</small></summary><div class="row">${[['cal', 'Calendario'], ['mappa', 'Mappa operativa'], ['opt', 'Ottimizzatore'], ['abbin', 'Abbinamenti'], ['genera', 'Genera e imprevisti']].map(([k, n]) => navBtn(k, n)).join('')}</div></details>`;
function sett53() {
  const on = ltsState === 'connesso', sv = SES.st.saved;
  return `${flashMsg()}<div class="qd6"><section class="card"><h2>Collegamento Registro Viaggi</h2><p class="s6">Accesso in sola lettura ai dati autorizzati</p>${chip6(on ? 'ok' : 'gy', 'LTS ' + esc(ltsState))}<p>Clienti · Tariffe · Compagnie · Porti</p><button class="btn pri" data-nav="lts">${on ? 'Apri collegamento LTS' : 'Collega LTS'}</button></section>
  <section class="card"><h2>Archivio D1</h2><p class="s6">${D1.configurato() ? 'Sincronizzazione facoltativa' : 'Sincronizzazione non attiva'}</p>${D1.configurato() ? chip6('gy', 'Configurato') : chip6('wa', 'D1 OFF')}<p>Dati conservati sul dispositivo</p><button class="btn alt" data-nav="d1">Verifica stato</button></section>
  <section class="card"><h2>Apprendimento e memoria</h2><p class="s6">Osservazioni, durate e strategie</p><p class="lk"><button class="lnk" data-nav="stat">Statistiche</button> · <button class="lnk" data-nav="ind">Indicatori avanzati</button></p><p>Archivio viaggi e arrivo/partenza</p><button class="btn alt" data-nav="memv">Apri memoria logistica</button></section>
  <section class="card"><h2>Backup e ripristino</h2><p class="s6">Controllo integrità e conservazione dati</p>${sv ? chip6('ok', 'Ultimo salvataggio: ' + esc(sv.slice(0, 16).replace('T', ' '))) : chip6('wa', 'Ultimo salvataggio: da verificare')}<p>Ripristino solo dopo conferma</p><button class="btn alt" data-nav="bk">Gestisci backup</button></section></div>
  ${navBox('Dati e collegamenti', [['bk', 'Backup e ripristino'], ['d1', 'Archivio D1'], ['lts', 'Collegamento LTS'], ['imp', 'Configurazione tecnica']])}
  ${navBox('Diagnostica e controlli', [['norm', 'Monitoraggio normativo'], ['reg', 'Arrivo e partenza'], ['stat', 'Statistiche'], ['ind', 'Indicatori avanzati']])}
  ${navBox('Container e mezzi', [['cont', 'Container'], ['inv', 'Inventario container'], ['recup', 'Recupero e scadenze'], ['risorse', 'Semirimorchi e Drop & Hook'], ['truck', 'Truck Intelligence']])}`;
}
function sost53() {
  const L = sostCat().sort((a, b) => a.dal.localeCompare(b.dal)), opt = S.drivers.map(d => `<option value="${esc(d.id)}">${esc(d.nome)}</option>`).join('');
  return `<section class="card" id="sost"><h2>Sostituzioni temporanee</h2><p class="note">Cambio temporaneo di mezzo o semirimorchio, valido solo nel periodo indicato: l’anagrafica non cambia. Con semirimorchio “Sì” l’autista resta escluso da sgancio e aggancio.</p>
  <form id="sf" class="grid"><div><label>Autista<select name="autista">${opt}</select></label></div><div><label>Cosa<select name="tipo"><option value="mezzo">Mezzo (targa)</option><option value="semirimorchio">Semirimorchio</option></select></label></div>
  <div><label>Targa sostitutiva<input name="valore" placeholder="AB123CD" autocomplete="off"></label></div><div><label>Semirimorchio nel periodo<select name="sr"><option value="no">No</option><option value="si">Sì</option></select></label></div>
  <div><label>Dal<input type="date" name="dal"></label></div><div><label>Al<input type="date" name="al"></label></div></form>
  <div class="row"><button class="btn" id="s-add" type="button">Salva sostituzione</button></div><p class="err" id="smsg" role="status"></p>
  ${L.length ? `<ul class="list" id="list-s">${L.map(x => `<li>${esc(nomeAut(x.autista, S.drivers, autCat()))} · ${x.tipo === 'mezzo' ? 'mezzo ' + esc(x.valore) : 'semirimorchio ' + (x.valore === 'si' ? 'Sì' : 'No')} · ${esc(x.dal)} → ${esc(x.al)} <button class="btn alt" data-sdel="${esc(x.id)}">Elimina</button></li>`).join('')}</ul>` : '<p class="note">Nessuna sostituzione.</p>'}</section>`;
}
function bindSost() {
  const add = $('#s-add'); if (!add) return;
  add.onclick = async () => {
    const f = Object.fromEntries(new FormData($('#sf'))), r = validaSost({ autista: f.autista, tipo: f.tipo, valore: f.tipo === 'mezzo' ? f.valore : f.sr, dal: f.dal, al: f.al }, S.drivers, sostCat());
    if (r.error) { $('#smsg').textContent = r.error; return; }
    await saveSost(r.ok); invalidatePlan(); flash = 'Sostituzione salvata.'; render();
  };
  document.querySelectorAll('[data-sdel]').forEach(b => b.onclick = async () => { const x = sostCat().find(e => e.id === b.dataset.sdel); if (!x || !confirm('Eliminare la sostituzione?')) return; await saveSost({ ...x, eliminato: true }); invalidatePlan(); flash = 'Sostituzione eliminata.'; render(); });
}
function tariffe53() {
  const sites = S.locations.filter(l => l.cliente), con = sites.filter(l => S.live?.idx && tripValue(S.live.idx, { client: l.cliente, city: l.citta }) != null).length;
  return `<section class="card" id="tar"><h2>Tariffe e compensi</h2><p class="note">Fonte ufficiale: LTS Registro Viaggi, in sola lettura. Le tariffe non vengono inventate né modificate qui: se manca, il compenso resta “non stimato”.</p>
  <p>${S.live?.idx ? `Sedi con tariffa LTS: <b>${con}</b> su <b>${sites.length}</b>.` : 'LTS non collegato: tariffe non disponibili (Impostazioni → Collegamento LTS).'}</p></section>`;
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
function appren53() {
  const cat = cmpCat(), az = [...new Set(cat.map(e => e.azienda))].sort(), now = Date.now();
  const rows = az.flatMap(a => RUOLI.flatMap(r => classifica(cat, a, r, now).map(x => `<tr><td>${esc(a)}</td><td>${esc(RUOLO_LAB[r])}</td><td>${esc(locName(x.struttura))}</td><td>${Math.round(x.quota * 100)}%</td><td>${x.confermati}</td><td>${esc(String(x.ultima).slice(0, 10))}</td><td>${esc(x.affidabilita)}</td></tr>`)));
  const dw = ['carico', 'scarico'].map(op => ({ op, st: statR(MEM.live('permanenza').filter(o => o.op === op).map(o => o.min)) })), sc = scostamenti(MEM);
  return `${flashMsg()}<p class="note">Impara solo da operazioni confermate (viaggi completati): i suggerimenti del sistema non diventano dati. Ogni azienda è appresa separatamente per ritiro vuoto, riconsegna vuoto, ritiro pieno e consegna pieno. È una probabilità statistica, non la disponibilità reale del container.</p>
  <section class="card"><h2>Strutture per compagnia</h2>${rows.length ? tbl(['Compagnia', 'Ruolo', 'Struttura', 'Probabilità', 'Operazioni confermate', 'Ultima osservazione', 'Affidabilità'], rows) : '<p class="note">Nessuna operazione confermata: l’apprendimento parte dai viaggi completati.</p>'}</section>
  <section class="card"><h2>Tempi di permanenza (reali)</h2>${tbl(['Operazione', 'Misure', 'Mediana min', 'P90 min', 'Margine ± min', 'Scartati (anomali)', 'Stato'], dw.map(x => x.st.n ? `<tr><td>${x.op}</td><td>${x.st.n}</td><td>${x.st.mediana.toFixed(0)}</td><td>${x.st.p90.toFixed(0)}</td><td>${x.st.margine}</td><td>${x.st.scartati}</td><td>${esc(x.st.stato)}</td></tr>` : `<tr><td>${x.op}</td><td colspan="6">mancante: nessuna misura reale</td></tr>`))}<p class="note">Le attese non sono mai classificate come riposo.</p></section>
  ${sc.length ? `<section class="card"><h2>Errori delle previsioni</h2>${tbl(['Grandezza', 'Misure', 'Scostamento medio min', 'Errore medio %', 'Affidabilità'], sc.map(x => `<tr><td>${esc(x.grandezza)}</td><td>${x.n}</td><td>${x.bias}</td><td>${x.mape}</td><td>${esc(x.affidabilita)}</td></tr>`))}</section>` : ''}
  ${navBox('Strumenti avanzati', [['appr', 'Apprendimento e strategie'], ['memv', 'Memoria logistica'], ['stat', 'Statistiche'], ['ind', 'Indicatori avanzati']])}`;
}
// <debug>
window.__ltsGo = k => { tab = k; flash = ''; scrollTo(0, 0); render(); };
// </debug>
const jump6 = id => { const e = document.getElementById(id); if (!e) return; if (e.tagName === 'DETAILS') e.open = true; e.scrollIntoView({ block: 'start' }); e.querySelector('input:not([type=hidden]):not([readonly])')?.focus({ preventScroll: true }); };
$('#view').addEventListener('click', e => { const b = e.target.closest('[data-nav],[data-jump]'); if (!b) return; const { nav, jump } = b.dataset; if (nav && (nav !== tab || !jump)) { tab = nav; flash = ''; scrollTo(0, 0); render(); } if (jump) jump6(jump); });
const menu6 = () => `<nav class="me6" aria-label="Tutte le sezioni">${[['clitar', 'Clienti e compagnie'], ['aut', 'Autisti'], ['terminal', 'Porti e terminal'], ['risorse', 'Risorse e container'], ['compensi', 'Compensi autisti'], ['appren', 'Apprendimento'], ['arch', 'Archivio viaggi'], ['sett', 'Impostazioni e backup'], ['lts', 'Collegamento LTS']].map(([k, n]) => `<button type="button" data-nav="${k}">${n}<i aria-hidden="true">›</i></button>`).join('')}</nav>`;
const VIEWS = { menu: menu6, d1: () => D1.carta(), aut: () => aut6() + autisti() + sost53(), clitar: clienti, compensi: compensi53, appren: appren53, sett: sett53, arch, ind, nuovo, truck, viaggi: viaggi34, inv, risorse, torre, cont, recup, cal, mappa, opt, dash, comp, term, porti: () => term('pieni'), terminal: () => term('vuoti'), genera, abbin, turni: () => turni() + settm53() + `<details class="card" id="adv-tools"><summary><b>Strumenti avanzati</b> <small class="note">pernotto predittivo, multi-day, calendario, mappa, ottimizzatore</small></summary>${pd53()}${md53()}${avanzataProg()}</details>`, econ, norm, reg, clienti, intel, memv, appr, stat, imp: () => autisti() + config(), bk, lts };
const BIND = { menu() {}, d1: () => D1.lega(), aut() { bindAutisti(); bindSost(); }, clitar: bindClienti, compensi: bindCompensi, appren() {}, sett() {}, arch: bindArch, ind: bindDash, nuovo() { bindViaggi(); bindViaggi30(); }, truck: bindTruck, inv: bindDash, viaggi: bindViaggi34, risorse: bindRisorse, torre: bindTorre, cont: bindCont, recup: bindRecup, cal: bindCal, mappa() {}, opt: bindOpt,  dash() { bindDash(); bindTorre(); }, comp: bindComp, term: bindTerm, porti: bindTerm, terminal: bindTerm, genera: bindGenera, abbin: bindAbbin, turni() { bindTurni(); bindMd53(); bindPd53(); bindSett53(); },  econ: bindEcon, norm: bindNorm, reg: bindReg, clienti: bindClienti, intel: bindIntel, memv() { $('#pf-go').onclick = async () => { const v = $('#pf').value.replace(/[^a-z0-9_-]/gi, '').slice(0, 40); const rp = await SES.impostaProfilo(v); if (rp?.ricarica) return location.reload(); PROFILE = SES.st.profilo; await openMem(); applyMem(); invalidatePlan(); flash = 'Profilo memoria: ' + (v || 'predefinito'); render(); }; const b = $('#leg-del'); if (b) b.onclick = async () => { if (confirm('Eliminare definitivamente la memoria dimostrativa simulata? La memoria reale non viene toccata.')) { await idbStore('lts-sp-memory-demo').del('obs'); legacy = 0; render(); } }; }, stat() {}, appr: bindAppr, imp: bindImp, bk: bindBk, lts: bindLts };
function render() {
  if (SES.st.bloccato) return; queueMicrotask(per.wake);
  tabs(); document.body.dataset.tab = tab; document.body.classList.toggle('login', tab === 'lts' && !client?.authenticated);
  const v = $('#view'); v.onchange = null;
  v.innerHTML = head6() + VIEWS[tab]();
  BIND[tab]();
  const m = $('#mode'); if (m) { m.textContent = 'LTS ' + ltsState + (sync.info().lastOk ? ' · agg. ' + ltsStamp() : '') + (memSalvata ? ' · memoria salvata' : ' · memoria solo sessione'); m.title = 'Sincronizzazione LTS e salvataggio della memoria logistica su questo dispositivo'; m.className = 'pill ' + (ltsState === 'connesso' ? '' : 'liv'); }
  SES.queue();
  const b = $('#banner'); if (b) { b.className = 'banner' + (SES.st.err ? ' on ko' : ltsState === 'connesso' ? '' : ' on'); $('#foot').textContent = 'LTS ' + ltsState; b.innerHTML = SES.st.err ? esc(SES.st.err) : ltsState === 'connesso' ? '' : 'LTS ' + esc(ltsState) + ' · dati reali da inserire a mano o importare (Impostazioni → Collegamento LTS).'; }
}
$('#genbtn').innerHTML = ico('zap', 16) + ' Genera programmazione'; $('#newbtn').innerHTML = ico('plus', 16) + ' Nuovo viaggio'; $('#newbtn').setAttribute('aria-label', 'Nuovo viaggio'); $('#fab').innerHTML = ico('plus', 24); $('#morebtn').innerHTML = ico('ellipsis', 20);
const goNew = () => { tab = 'nuovo'; scrollTo(0, 0); render(); }; $('#newbtn').onclick = goNew; $('#fab').onclick = goNew;
$('#morebtn').onclick = () => { const m = $('#more'); m.hidden = !m.hidden; menuAria(); if (!m.hidden) $('#more button')?.focus(); };
const menuAria = () => $('#morebtn').setAttribute('aria-expanded', String(!$('#more').hidden));
addEventListener('pointerdown', e => { const m = $('#more'); if (!m.hidden && !m.contains(e.target) && !e.target.closest('#morebtn')) { m.hidden = true; menuAria(); } });
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#more').hidden) { $('#more').hidden = true; menuAria(); $('#morebtn').focus(); } });
$('#genbtn').onclick = () => { if (!S.trips.length) { flash = 'Nessun viaggio: inseriscili a mano.'; tab = 'viaggi'; return render(); } generate(); flash = 'Programmazione generata.'; if (S.drivers.length) { try { runAssist(); flash = 'Programmazione generata e autisti suggeriti: bozza da approvare.'; try { S.pdProp = analizzaPiano({ plan: S.plan, drivers: DR(), env: env(), cfg: cfgEff(), extras: S.live?.idx?.extras, da: refDate(), fattore: fattoreUI() }); } catch { S.pdProp = null; } } catch {} } tab = 'turni'; render(); };
const setTheme = t => { document.documentElement.dataset.theme = t; document.querySelector('meta[name=theme-color]').content = t === 'dark' ? '#0a1c2c' : '#0e2c46'; $('#theme').innerHTML = ico(t === 'dark' ? 'sun' : 'moon', 18); $('#theme').setAttribute('aria-pressed', String(t === 'dark')); };
setTheme(matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
$('#theme').onclick = async () => { const n = (document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark' ? 'light' : 'dark'; setTheme(n); await SES.meta.set('theme', n); };
{ const th = await SES.meta.get('theme'); if (th) setTheme(th); }
$('#q').oninput = e => globalSearch(e.target.value);
const net = () => { $('#net').textContent = navigator.onLine ? 'online' : 'offline'; };
const netChange = () => {
  net();
  if (client?.authenticated && navigator.onLine === false) ltsState = 'rete assente';
  if (client?.authenticated && navigator.onLine && ltsState === 'rete assente') ltsState = 'in attesa di sincronizzazione';
  if (tab === 'lts' && client?.authenticated && !ltsBusy && !editing()) render();
  per.wake();
};
addEventListener('online', netChange);
addEventListener('offline', netChange);
addEventListener('pageshow', per.wake);
document.addEventListener('visibilitychange', per.wake);
document.addEventListener('focusout', () => setTimeout(per.wake, 0));
net();
function fermoUI() { per.stop?.(); document.body.innerHTML = '<main class="card" role="alert" id="blocco"><h2>Archivio non disponibile</h2><p id="blocco-motivo"></p><p class="note">Per proteggere i dati, visualizzazione, salvataggio e sincronizzazione sono sospesi finché l\'archivio corretto non viene riaperto. Nessun altro archivio viene usato al suo posto.</p><button class="btn" id="blocco-r" type="button">Riprova</button></main>'; document.getElementById('blocco-motivo').textContent = SES.st.bloccato; document.getElementById('blocco-r').onclick = () => location.reload(); return new Promise(() => {}); } await SES.init(); if (SES.st.bloccato) await fermoUI();
await openMem().catch(e => SES.blocca('Memoria logistica non leggibile: ' + (e?.message ?? e))); if (SES.st.bloccato) await fermoUI();
await SES.apri(); if (SES.st.bloccato) await fermoUI();
applyMem(); ripristinaPiano();
render();
// <debug>
window.__lts = { t: { saveCont, CONT, get S() { return S; }, get vw() { return vw; }, R: () => render(), impara, riapprendi, dimenticaViaggio, invalidatePlan, prd: prdCat, cmp: cmpCat, cmb: cmbCat, attendi: () => coda, sync: () => MEM.sync() }, flush: SES.flush, aggiorna: SES.aggiorna, mem: () => MEM, gen: () => { generate(); }, appr: approvaOra, hash: () => inHash(), ses: () => ({ rev: SES.archivio?.cache.rev, ...SES.st }), ids: () => S.trips.map(t => [t.id, t.uid]), st: () => ({ trips: S.trips.length, drivers: S.drivers.length, ready: SES.st.ready, err: SES.st.err }) };
// </debug>
if ('serviceWorker' in navigator) { const reg = () => navigator.serviceWorker.register('sw.js').catch(() => {}); document.readyState === 'complete' ? reg() : addEventListener('load', reg); }
