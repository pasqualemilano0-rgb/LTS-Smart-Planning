/** V6.0 SESSIONE DI LAVORO — unico punto in cui l'interfaccia apre, legge, salva e sincronizza i dati persistenti. app.js non accede direttamente ad alcun archivio: usa solo questa sessione (salvataggio coalescente, aggiornamento da altre schede, backup automatici, migrazione, recupero). */
import { idbCore, Archivio, vista, NS, apriAmbito, scegliAmbito, chiaveAmbito, ADOTTATO, AMBITO_BASE } from './core60.mjs';
import { migra, recupera, recuperaMemoria, backup, daIntegrare } from './recovery60.mjs';
import { idbWork, ripulisci, daLegacy, ripristina, haContenuto, unisci, snapshot } from './lavoro.js';
import { idbStore } from './memory.js';
import { registra } from './health60.mjs';

const LEG = 'lts-smart-planning-v1', pulisciNome = v => String(v || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 40);
export function creaSessione({ S, dopoUnione = () => {}, suAggiornato = () => {}, dopoCommit = () => {}, suAmbito = () => {}, suBlocco = () => {} }) {
  const st = { ready: false, err: '', saved: '', msg: '', memoriaSalvata: true, profilo: '', recupero: null, account: null, base: true, haLocale: false, id: '', bloccato: '' }; let core = null, reg = null, arch = null, bc = null, ba = null, ancora = false;
  const esiste = async n => { try { const l = await indexedDB.databases?.(); return l ? l.some(d => d.name === n) : true; } catch { return true; } };
  /** Vecchi archivi (solo se esistono: nessun database vuoto creato in una installazione nuova). */
  const sorgenti = async profilo => { if (!st.base) return { lavoro: null, memorie: {}, ls: () => null, daLegacy }; const m = 'lts-sp-memory-real' + (profilo ? '-' + profilo : ''); return { lavoro: (await esiste('lts-sp-work')) ? idbWork('lts-sp-work') : null, memorie: (await esiste(m)) ? { ['reale' + (profilo ? '-' + profilo : '')]: idbStore(m) } : {}, ls: () => localStorage.getItem(LEG), daLegacy }; };
  const log = e => { if (core) registra(core, e).catch(g => blocca('Scrittura del diario non riuscita: ' + (g?.message ?? g))); };
  /** FAIL-SAFE: un guasto dell'archivio blocca visualizzazione, scrittura e sincronizzazione; nessun ripiego su un altro archivio. Si esce solo riaprendo l'archivio corretto (ricarica). */
  const blocca = motivo => { if (!st.bloccato) { st.bloccato = String(motivo || 'archivio non disponibile').slice(0, 200); st.ready = false; try { suBlocco(st.bloccato); } catch {} } return false; };
  const meta = { get: async k => core?.get(NS.meta + k), set: async (k, v) => { await core?.put([[NS.meta + k, v]]); } };
  /** Apertura dell'archivio, migrazione dai vecchi archivi (una volta sola) e lettura del profilo di memoria. */
  async function init() {
    try { const c = idbCore(); await c.apri(); await c.get(NS.meta + 'mig'); reg = c; } catch (e) { return blocca('Archivio locale (IndexedDB) non disponibile: ' + (e?.message ?? e)); }
    try { if ((await reg.get(NS.meta + 'profile')) === undefined) { let prof = ''; if (await esiste('lts-sp-meta')) { try { prof = (await idbStore('lts-sp-meta').get('profile')) || ''; const th = await idbStore('lts-sp-meta').get('theme'); await reg.put([[NS.meta + 'profile', prof], ...(th ? [[NS.meta + 'theme', th]] : [])]); } catch { prof = ''; } } else await reg.put([[NS.meta + 'profile', '']]); } } catch {}
    try { const a = await apriAmbito(reg, n => idbCore(n)); core = a.core; st.base = a.base; st.account = a.ambito.account; st.profilo = a.ambito.profilo; st.id = a.id; } catch (e) { return blocca('Archivio dell\'account o del profilo attivo non apribile: ' + (e?.message ?? e)); }
    arch = new Archivio(core, { log }).attacca(S, { dopoUnisci: u => unito(u, 'Salvataggio da due schede') });
    arch.suCommit = () => { st.saved = arch.ultimo || st.saved; bc?.postMessage(arch.cache.rev); backup(core, null, 'auto', { auto: true }).catch(e => blocca('Backup automatico non riuscito: ' + (e?.message ?? e))); try { dopoCommit(); } catch {} };
    try { if (st.base) { const rep = await migra(core, await sorgenti(st.profilo)); if (rep.scartati.length) log({ area: 'persistenza', codice: 'migrazione-scartati', n: rep.scartati.length }); } else st.haLocale = await adottabile(); } catch (e) { log({ area: 'persistenza', codice: 'migrazione-errore' }); }
    return true;
  }
  const memStore = () => { if (!arch) return null; arch.mem = 'reale' + (st.profilo ? '-' + st.profilo : ''); const m = arch.memoria(arch.mem), g = f => async (...a) => { if (st.bloccato) throw new Error('archivio bloccato: ' + st.bloccato); try { return await f(...a); } catch (e) { if (!/commit bloccato/.test(e?.message)) blocca('Salvataggio locale non riuscito: ' + (e?.message ?? e)); throw e; } }; return { ...m, update: g(m.update), set: g(m.set) }; };
  /** Apprendimento da dimenticare per viaggi eliminati: scritto nella STESSA transazione dello stato (eliminazione + oblio tutto-o-niente). Torna a commit avvenuto. */
  const oblio = async ids => { if (!arch) return false; for (const i of ids) arch.oblio.add(i); await flush(); return !ids.some(i => arch.oblio.has(i)); };
  /** Cambio di ambito (account e/o profilo): l'archivio attivo viene salvato e chiuso, l'ambito scelto è registrato e il chiamante ricarica l'applicazione (nessun dato passa da un ambito all'altro). */
  async function cambia(a) {
    const n = { account: a.account ? String(a.account) : null, profilo: pulisciNome(a.profilo) }; if (chiaveAmbito(n) === chiaveAmbito({ account: st.account, profilo: st.profilo })) return { cambiato: false };
    if (!reg || st.bloccato) return { cambiato: false, errore: 'archivio non disponibile' };
    await flush(); st.ready = false; try { await scegliAmbito(reg, n); } catch (e) { return { cambiato: false, errore: blocca('Cambio di archivio non registrato: ' + (e?.message ?? e)) || 'archivio bloccato' }; } try { const c = new BroadcastChannel('lts-sp-ambito'); c.postMessage(1); c.close(); } catch {} return { cambiato: true, ricarica: true };
  }
  const impostaProfilo = v => cambia({ account: st.account, profilo: v });
  /** L'archivio storico contiene dati propri (stato o memoria del suo profilo)? */
  const haDati = async () => { const bp = pulisciNome(await reg.get(NS.meta + 'profile')); return haContenuto(await new Archivio(reg).leggi()) || ((await reg.get(NS.memoria + 'reale' + (bp ? '-' + bp : '') + ':obs')) ?? []).length > 0; };
  /** Stato dell'assegnazione dei dati storici (registro): esclusiva per un solo account, mai ripetibile. */
  /** V6.1.6: lo storico appartiene a UNA coppia (account, profilo); un altro profilo dello stesso account è un altro titolare. */
  const mio = () => chiaveAmbito({ account: st.account, profilo: st.profilo }), titolare = d => d?.ambito ?? chiaveAmbito({ account: d?.account, profilo: '' });
  const adottabile = async () => { const d = await reg.get(ADOTTATO), b = await reg.get(AMBITO_BASE); return !b?.account && (!d || (titolare(d) === mio() && d.stato === 'in-corso')) && (await haDati()); };
  /** Primo accesso di un account: se l'archivio storico è VUOTO, o l'utente conferma ESPLICITAMENTE, viene intestato all'account con una transazione condizionata (mai se già intestato o assegnato ad altri); altrimenti l'account riceve un archivio proprio. */
  async function passaAccount(id, conferma = null) {
    if (id && st.base && !st.account && !st.bloccato && (!(await haDati()) || (conferma && (await conferma())))) {
      const a = String(id); await reg.tx([AMBITO_BASE, ADOTTATO], cur => (cur[AMBITO_BASE]?.account || cur[ADOTTATO] ? null : [[AMBITO_BASE, { ...(cur[AMBITO_BASE] ?? {}), account: a }]]));
      if ((await reg.get(AMBITO_BASE))?.account === a) { st.account = a; return { cambiato: false, intestato: true }; }
    }
    return cambia({ account: id, profilo: st.profilo });
  }
  /** Assegnazione ESPLICITA dei dati storici all'account attivo. 1) prenotazione esclusiva nel registro (transazione condizionata: un solo account, mai se l'archivio storico è intestato); 2) copia additiva e idempotente nell'archivio dell'account, con il marcatore, in UNA transazione; 3) chiusura definitiva. Un'interruzione lascia la prenotazione allo stesso account, che può solo completarla. L'archivio storico resta intatto. */
  async function adotta() {
    if (st.base || !st.account || !reg || st.bloccato) return { errore: 'nessun archivio locale precedente da assegnare' }; const io = st.account, MK = NS.meta + 'adozione';
    await reg.tx([ADOTTATO, AMBITO_BASE], cur => (cur[ADOTTATO] || cur[AMBITO_BASE]?.account ? null : [[ADOTTATO, { account: io, profilo: st.profilo, ambito: mio(), stato: 'in-corso', ts: new Date().toISOString() }]]));
    const d = await reg.get(ADOTTATO); if (titolare(d) !== mio()) return { errore: d?.account === io ? 'dati locali già assegnati a un altro profilo di questo account' : 'dati locali già assegnati a un altro account' }; if (d.stato === 'completata') return { errore: 'archivio locale già assegnato' };
    const bp = pulisciNome(await reg.get(NS.meta + 'profile')), K = NS.memoria + 'reale' + (bp ? '-' + bp : '') + ':obs', snap = await new Archivio(reg).leggi(), obs = (await reg.get(K)) ?? [], Km = NS.memoria + arch.mem + ':obs';
    if (!(await core.get(MK))) {
      if (snap) { unisci(S, snap); dopoUnione(); }
      const rc = await arch.salva(S, { dopoUnisci: u => unito(u, 'Assegnazione dati locali'), extra: { chiavi: [Km, MK], fn: cur => { const a = cur[Km] ?? [], ids = new Set(a.map(o => o.id)), n = obs.filter(o => o && !ids.has(o.id)); return [...(n.length ? [[Km, [...a, ...n]]] : []), [MK, { da: 'archivio-storico', ts: d.ts }]]; } } }); if (!rc.ok) return { errore: 'salvataggio non riuscito: nulla è stato assegnato in modo definitivo' };
    }
    await reg.tx([ADOTTATO], cur => (titolare(cur[ADOTTATO]) === mio() ? [[ADOTTATO, { ...cur[ADOTTATO], stato: 'completata' }]] : null)); st.haLocale = false; return { assegnati: snap?.trips?.length ?? 0, osservazioni: obs.length };
  }
  /** Lettura dello stato salvato (con recupero automatico da archivio danneggiato) e avvio della sincronizzazione tra schede. */
  async function apri() {
    if (!arch) return; const w = arch.lav;
    try {
      const rec = await recupera(core); const mr = await recuperaMemoria(core).catch(() => []); if (mr.length) log({ area: 'persistenza', codice: 'recupero-memoria', n: mr.length }); await ripulisci(w).catch(() => {}); if (rec.riparato) { st.recupero = rec.origine; log({ area: 'persistenza', codice: 'recupero-' + (rec.origine.startsWith('backup') ? 'backup' : rec.origine) }); }
      let snap = await arch.leggi(); if (!snap && st.base) { const lg = localStorage.getItem(LEG); if (lg) snap = daLegacy(lg); } ripristina(S, snap);
      const di = await daIntegrare(core, await sorgenti(st.profilo)); if (di.stato) { unisci(S, di.stato); log({ area: 'sincronizzazione', codice: 'integrati-vecchi-archivi' }); const rc = await arch.salva(S, { dopoUnisci: u => unito(u, 'Salvataggio da due schede'), extra: di.conferma }); if (!rc.ok) throw new Error('integrazione dei vecchi archivi non committata'); }
      st.saved = snap?.salvato ?? ''; st.ready = true; canale(); if (snap) backup(core, null, 'avvio', { auto: true }).catch(e => blocca('Backup automatico non riuscito: ' + (e?.message ?? e))); 
    } catch (e) { log({ area: 'persistenza', codice: 'lettura-errore' }); blocca('Lettura dei dati salvati non riuscita (' + e.message + ')'); }
  }
  const unito = (u, quando) => { dopoUnione(); if (u.conflitti.length || u.rinumerati.length) st.msg = quando + ': ' + u.conflitti.length + ' conflitti risolti (vince la modifica più recente), ' + u.rinumerati.length + ' viaggi rinumerati' + (quando === 'Salvataggio da due schede' ? '; nessun dato perso.' : '.'); };
  /** Salvataggio coalescente: le richieste ravvicinate producono al massimo un salvataggio in corso e uno in coda. */
  let incorso = null, sospeso = 0;
  /** Transazione di interfaccia: il salvataggio automatico dello stato è sospeso finché `f` non termina; `f` scrive la memoria in un lotto unico (tutto o niente con lo stato). */
  async function transazione(f) { if (st.bloccato) throw new Error('archivio bloccato: ' + st.bloccato); if (!arch || !st.ready) return f(); sospeso++; try { return await arch.eseguiLotto(S, f); } catch (e) { log({ area: 'persistenza', codice: 'salvataggio-errore' }); blocca('Salvataggio locale non riuscito: ' + (e?.message ?? e)); throw e; } finally { if (!--sospeso) queue(); } }
  /** V6.4: modifica dello stato (`prima` → annullamento) e della memoria (`f`) in UNA transazione. Un rifiuto di dominio (`e.mag`) non scrive nulla e non blocca l'archivio. */
  async function unita({ prima, f }) {
    if (st.bloccato || !arch || !st.ready) throw new Error('archivio non pronto');
    let r; try { r = await arch.salva(S, { dopoUnisci: u => unito(u, 'Salvataggio da due schede'), prima, obs: { nome: arch.mem, f } }); } catch (e) { if (!e?.mag) blocca('Salvataggio locale non riuscito: ' + (e?.message ?? e)); throw e; }
    if (!r.ok) throw new Error('salvataggio non riuscito' + (r.violazioni[0] ? ': ' + r.violazioni[0] : '')); return r;
  }
  function flush() {
    if (!st.ready || !arch || sospeso) return Promise.resolve(); ancora = true;
    return incorso ??= (async () => {
      try { while (ancora) { ancora = false; const r = await arch.salva(S, { dopoUnisci: u => unito(u, 'Salvataggio da due schede') }); if (r.conflitti) ancora = true; st.err = r.bloccato ? 'Salvataggio sospeso: i dati non superano i controlli di coerenza (' + r.violazioni[0] + '). Nessun dato è stato scritto.' : ''; } }
      catch (e) { log({ area: 'persistenza', codice: 'salvataggio-errore' }); blocca('Salvataggio locale non riuscito: ' + e.message); } finally { incorso = null; }
    })();
  }
  async function aggiorna() { if (!st.ready || !arch) return; try { const u = await arch.aggiorna(S, { dopoUnisci: () => {} }); if (u) { unito(u, 'Aggiornato da un\'altra scheda'); suAggiornato(st.msg); } } catch (e) { log({ area: 'sincronizzazione', codice: 'aggiornamento-errore' }); blocca('Lettura dell\'archivio non riuscita: ' + (e?.message ?? e)); } }
  function canale() { try { bc = new BroadcastChannel('lts-sp-work-' + st.id); bc.onmessage = () => { if (document.visibilityState === 'visible') aggiorna(); }; { ba = new BroadcastChannel('lts-sp-ambito'); ba.onmessage = () => { st.ready = false; suAmbito(); }; } } catch {} }
  const queue = () => { if (st.ready) queueMicrotask(flush); };
  return { st, init, apri, transazione, unita, flush, aggiorna, queue, memStore, oblio, impostaProfilo, passaAccount, cambia, adotta, blocca, meta, log, get work() { return arch?.lav ?? null; }, get core() { return core; }, get archivio() { return arch; }, snapshot: () => snapshot(S) };
}
