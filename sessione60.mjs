/** V6.0 SESSIONE DI LAVORO — unico punto in cui l'interfaccia apre, legge, salva e sincronizza i dati persistenti. app.js non accede direttamente ad alcun archivio: usa solo questa sessione (salvataggio coalescente, aggiornamento da altre schede, backup automatici, migrazione, recupero). */
import { idbCore, lsCore, Archivio, vista, NS } from './core60.mjs';
import { migra, recupera, recuperaMemoria, backup, daIntegrare } from './recovery60.mjs';
import { idbWork, ripulisci, daLegacy, ripristina, haContenuto, unisci, snapshot } from './lavoro.js';
import { idbStore } from './memory.js';
import { registra } from './health60.mjs';

const LEG = 'lts-smart-planning-v1', pulisciNome = v => String(v || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 40);
export function creaSessione({ S, dopoUnione = () => {}, suAggiornato = () => {}, dopoCommit = () => {} }) {
  const st = { ready: false, err: '', saved: '', msg: '', memoriaSalvata: true, profilo: '', recupero: null }; let core = null, arch = null, bc = null, ancora = false;
  const esiste = async n => { try { const l = await indexedDB.databases?.(); return l ? l.some(d => d.name === n) : true; } catch { return true; } };
  /** Vecchi archivi (solo se esistono: nessun database vuoto creato in una installazione nuova). */
  const sorgenti = async profilo => { const m = 'lts-sp-memory-real' + (profilo ? '-' + profilo : ''); return { lavoro: (await esiste('lts-sp-work')) ? idbWork('lts-sp-work') : null, memorie: (await esiste(m)) ? { ['reale' + (profilo ? '-' + profilo : '')]: idbStore(m) } : {}, ls: () => localStorage.getItem(LEG), daLegacy }; };
  const log = e => { if (core) registra(core, e).catch(() => {}); };
  const meta = { get: async k => core?.get(NS.meta + k), set: async (k, v) => { await core?.put([[NS.meta + k, v]]); } };
  /** Apertura dell'archivio, migrazione dai vecchi archivi (una volta sola) e lettura del profilo di memoria. */
  async function init() {
    for (const mk of [() => idbCore(), () => lsCore()]) { try { const c = mk(); await c.apri(); await c.get(NS.meta + 'mig'); core = c; break; } catch {} }
    if (!core) { st.err = 'Salvataggio locale non disponibile su questo browser: i dati inseriti si perdono alla chiusura.'; return false; }
    arch = new Archivio(core, { log }).attacca(S, { dopoUnisci: u => unito(u, 'Salvataggio da due schede') });
    arch.suCommit = () => { st.saved = arch.ultimo || st.saved; bc?.postMessage(arch.cache.rev); backup(core, null, 'auto', { auto: true }).catch(() => {}); try { dopoCommit(); } catch {} };
    try {
      let prof = await core.get(NS.meta + 'profile'); if (prof === undefined) { prof = ''; if (await esiste('lts-sp-meta')) { try { prof = (await idbStore('lts-sp-meta').get('profile')) || ''; const th = await idbStore('lts-sp-meta').get('theme'); await core.put([[NS.meta + 'profile', prof], ...(th ? [[NS.meta + 'theme', th]] : [])]); } catch { prof = ''; } } }
      st.profilo = pulisciNome(prof); const rep = await migra(core, await sorgenti(st.profilo)); if (rep.scartati.length) log({ area: 'persistenza', codice: 'migrazione-scartati', n: rep.scartati.length });
    } catch (e) { log({ area: 'persistenza', codice: 'migrazione-errore' }); }
    return true;
  }
  const memStore = () => { if (!arch) return null; arch.mem = 'reale' + (st.profilo ? '-' + st.profilo : ''); return arch.memoria(arch.mem); };
  /** Apprendimento da dimenticare per viaggi eliminati: scritto nella STESSA transazione dello stato (eliminazione + oblio tutto-o-niente). Torna a commit avvenuto. */
  const oblio = async ids => { if (!arch) return false; for (const i of ids) arch.oblio.add(i); await flush(); return !ids.some(i => arch.oblio.has(i)); };
  async function impostaProfilo(v) { st.profilo = pulisciNome(v); await core?.put([[NS.meta + 'profile', st.profilo]]); if (core) await migra(core, await sorgenti(st.profilo)).catch(() => {}); return st.profilo; }
  /** Lettura dello stato salvato (con recupero automatico da archivio danneggiato) e avvio della sincronizzazione tra schede. */
  async function apri() {
    if (!arch) return; const w = arch.lav;
    try {
      const rec = await recupera(core); const mr = await recuperaMemoria(core).catch(() => []); if (mr.length) log({ area: 'persistenza', codice: 'recupero-memoria', n: mr.length }); await ripulisci(w).catch(() => {}); if (rec.riparato) { st.recupero = rec.origine; log({ area: 'persistenza', codice: 'recupero-' + (rec.origine.startsWith('backup') ? 'backup' : rec.origine) }); }
      let snap = await arch.leggi(); if (!snap) { const lg = localStorage.getItem(LEG); if (lg) snap = daLegacy(lg); } ripristina(S, snap);
      const di = await daIntegrare(core, await sorgenti(st.profilo)); if (di.stato) { unisci(S, di.stato); log({ area: 'sincronizzazione', codice: 'integrati-vecchi-archivi' }); const rc = await arch.salva(S, { dopoUnisci: u => unito(u, 'Salvataggio da due schede'), extra: di.conferma }); if (!rc.ok) throw new Error('integrazione dei vecchi archivi non committata'); }
      st.saved = snap?.salvato ?? ''; st.ready = true; canale(); if (snap) backup(core, null, 'avvio', { auto: true }).catch(() => {}); 
    } catch (e) { st.err = 'Lettura dei dati salvati non riuscita (' + e.message + '): il salvataggio automatico è sospeso per non sovrascriverli.'; log({ area: 'persistenza', codice: 'lettura-errore' }); }
  }
  const unito = (u, quando) => { dopoUnione(); if (u.conflitti.length || u.rinumerati.length) st.msg = quando + ': ' + u.conflitti.length + ' conflitti risolti (vince la modifica più recente), ' + u.rinumerati.length + ' viaggi rinumerati' + (quando === 'Salvataggio da due schede' ? '; nessun dato perso.' : '.'); };
  /** Salvataggio coalescente: le richieste ravvicinate producono al massimo un salvataggio in corso e uno in coda. */
  let incorso = null, sospeso = 0;
  /** Transazione di interfaccia: il salvataggio automatico dello stato è sospeso finché `f` non termina; `f` scrive la memoria in un lotto unico (tutto o niente con lo stato). */
  async function transazione(f) { if (!arch || !st.ready) return f(); sospeso++; try { return await arch.eseguiLotto(S, f); } finally { if (!--sospeso) queue(); } }
  function flush() {
    if (!st.ready || !arch || sospeso) return Promise.resolve(); ancora = true;
    return incorso ??= (async () => {
      try { while (ancora) { ancora = false; const r = await arch.salva(S, { dopoUnisci: u => unito(u, 'Salvataggio da due schede') }); if (r.conflitti) ancora = true; st.err = r.bloccato ? 'Salvataggio sospeso: i dati non superano i controlli di coerenza (' + r.violazioni[0] + '). Nessun dato è stato scritto.' : ''; } }
      catch (e) { st.err = 'Salvataggio locale non riuscito: ' + e.message; log({ area: 'persistenza', codice: 'salvataggio-errore' }); } finally { incorso = null; }
    })();
  }
  async function aggiorna() { if (!st.ready || !arch) return; try { const u = await arch.aggiorna(S, { dopoUnisci: () => {} }); if (u) { unito(u, 'Aggiornato da un\'altra scheda'); suAggiornato(st.msg); } } catch { log({ area: 'sincronizzazione', codice: 'aggiornamento-errore' }); } }
  function canale() { try { bc = new BroadcastChannel('lts-sp-work'); bc.onmessage = () => { if (document.visibilityState === 'visible') aggiorna(); }; } catch {} }
  const queue = () => { if (st.ready) queueMicrotask(flush); };
  return { st, init, apri, transazione, flush, aggiorna, queue, memStore, oblio, impostaProfilo, meta, log, get work() { return arch?.lav ?? null; }, get core() { return core; }, get archivio() { return arch; }, snapshot: () => snapshot(S) };
}
