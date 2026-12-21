/** V6.0 RECOVERY MANAGER — migrazione sicura dei vecchi archivi, backup locali versionati (anello), recupero da scritture interrotte o archivi danneggiati, rollback verificato. I vecchi archivi non sono mai modificati né cancellati. */
import { sanitize, somma, conMeta, haContenuto } from './lavoro.js';
import { verifica, ripara, verificaMemoria, contenutoUguale, NS } from './core60.mjs';

const K = { stato: NS.lavoro + 'state', prec: NS.lavoro + 'prev', nv: NS.lavoro + 'nonvuoto', anello: NS.backup + 'ring', mig: NS.meta + 'mig' };
const MAX = 12, OGNI = 10 * 60 * 1000;
/** Documento valido = leggibile, con somma di controllo corretta e senza violazioni residue dopo la riparazione dei riferimenti. */
const strutturaOk = r => r && typeof r === 'object' && Array.isArray(r.trips) && ['drivers', 'locations', 'sospesi'].every(k => r[k] === undefined || Array.isArray(r[k])) && (r.tomb === undefined || (r.tomb && typeof r.tomb === 'object')) && (r.locks === undefined || (r.locks && typeof r.locks === 'object' && !Array.isArray(r.locks)));
export const valido = raw => { if (!strutturaOk(raw)) return null; const s = sanitize(raw); if (!s) return null; const r = ripara(s).snap; return verifica(r).length ? null : { ...r, id: s.id, rev: s.rev, writer: s.writer, salvato: s.salvato }; };
const ora = () => new Date().toISOString();

export async function elencaBackup(core) { return ((await core.get(K.anello)) ?? []).map(({ snap, mem, ...m }, i) => ({ ...m, i, viaggi: snap?.trips?.length ?? 0, osservazioni: Object.values(mem ?? {}).reduce((n, o) => n + o.length, 0) })); }
const RE_OBS = /^m:(.+):obs$/, chiaviMemoria = async core => (await core.chiavi()).filter(k => RE_OBS.test(k)), nomeMem = k => RE_OBS.exec(k)[1], sumM = m => somma({ m });
/** Backup COERENTE di tutti i dati persistenti: stato di lavoro (programmazione approvata inclusa) e memoria logistica/apprendimento letti nella STESSA transazione dell'anello. Con `snap` esplicito salva quello stato (con la memoria corrente); senza, legge lo stato archiviato. Con `auto` salta se l'ultimo è recente o identico. */
export async function backup(core, snap, motivo, { max = MAX, auto = false, ogni = OGNI, adesso = Date.now() } = {}) {
  const mk = await chiaviMemoria(core); let fatto = false;
  await core.tx([K.anello, K.stato, ...mk], cur => {
    const s = valido(snap ?? cur[K.stato]); if (!s) return null; const a = cur[K.anello] ?? [], ult = a[a.length - 1], mem = {}; for (const k of mk) if (cur[k] !== undefined && !verificaMemoria(cur[k]).length) mem[nomeMem(k)] = cur[k];
    if (auto && ult && (adesso - ult.t < ogni || (contenutoUguale(ult.snap, s) && ult.sumM === sumM(mem)))) return null; if (auto && !haContenuto(s)) return null;
    fatto = true; const v = { t: adesso, motivo, rev: s.rev ?? 0, sum: somma(s), snap: structuredClone(s), mem: structuredClone(mem), sumM: sumM(mem) }; return [[K.anello, [...a, v].slice(-max)]];
  });
  return fatto ? { fatto } : { fatto, motivo: 'non valido o non necessario' };
}
/** Memoria danneggiata (non è un elenco valido di osservazioni): ripristino dall'ultimo backup che la contiene. */
export async function recuperaMemoria(core) {
  const mk = await chiaviMemoria(core), rip = [];
  await core.tx([K.anello, ...mk], cur => { const a = cur[K.anello] ?? [], out = []; for (const k of mk) { if (cur[k] === undefined || !verificaMemoria(cur[k]).length) continue; for (let i = a.length - 1; i >= 0; i--) { const m = a[i].mem?.[nomeMem(k)]; if (m && a[i].sumM === sumM(a[i].mem) && !verificaMemoria(m).length) { out.push([k, structuredClone(m)]); rip.push(nomeMem(k)); break; } } } return out.length ? out : null; });
  return rip;
}

/** Sceglie il documento da usare: stato corrente, copie precedenti, backup (dal più recente). Se lo stato corrente è danneggiato, lo ripristina con una nuova revisione. */
export async function recupera(core, { writer = 'recovery' } = {}) {
  const sc = []; for (const [n, k] of [['stato', K.stato], ['precedente', K.prec], ['non-vuoto', K.nv]]) sc.push([n, await core.get(k)]);
  const anello = (await core.get(K.anello)) ?? []; for (let i = anello.length - 1; i >= 0; i--) sc.push(['backup:' + i, anello[i].snap && { ...anello[i].snap }]);
  const grezzo = sc.filter(([, d]) => d != null);
  if (!grezzo.length) return { origine: 'nessuno', snap: null, riparato: false };
  for (const [n, d] of sc) { const s = d != null && valido(d); if (!s) continue; if (n === 'stato') return { origine: 'stato', snap: s, riparato: false };
    const rv = Math.max(0, ...sc.map(([, x]) => +x?.rev || 0)) + 1, nuovo = conMeta({ ...s, id: undefined }, { rev: rv, writer }); nuovo.salvato = ora(); nuovo.sum = somma(nuovo);
    await core.tx([K.stato], cur => (valido(cur[K.stato]) ? null : [[K.stato, nuovo]])); return { origine: n, snap: valido(nuovo), riparato: true }; }
  return { origine: 'irrecuperabile', snap: null, riparato: false };
}

/** Rollback ATOMICO e VERIFICATO a un backup, in una sola transazione: lo stato corrente è riletto DENTRO la transazione (con `revAtteso` il rollback è rifiutato se un'altra scheda ha scritto nel frattempo), salvato in un backup di sicurezza (così le modifiche concorrenti non si perdono), le eliminazioni successive al backup restano valide (lapidi unite: nessun viaggio, autista o struttura eliminati risorge) e la memoria è unita (nessuna osservazione persa). */
export async function rollback(core, i, { writer = 'rollback', revAtteso } = {}) {
  const mk = await chiaviMemoria(core); let esito = null, atteso = null, precedente;
  await core.tx([K.anello, K.stato, K.prec, K.nv, ...mk], cur => {
    const anello = cur[K.anello] ?? [], b = anello[i]; if (!b) throw new Error('backup inesistente');
    if (b.sum !== somma(b.snap)) throw new Error('backup alterato (somma di controllo)'); if (b.mem !== undefined && b.sumM !== sumM(b.mem)) throw new Error('backup alterato (somma di controllo della memoria)');
    const s = valido(b.snap); if (!s) throw new Error('backup non valido');
    const prima = cur[K.stato]; precedente = prima; const vp = valido(prima), rv0 = +prima?.rev || 0; if (revAtteso != null && rv0 !== revAtteso) throw new Error('modifiche concorrenti: il rollback è stato annullato, riprovare');
    const tomb = { ...s.tomb }; for (const [k, v] of Object.entries(vp?.tomb ?? {})) if (!(k in tomb) || String(v) > String(tomb[k])) tomb[k] = v;
    const vivo = t => !(t.uid && 'u:' + t.uid in tomb), lapide = (tp, x) => tp + ':' + x.id in tomb, rip = ripara({ ...s, tomb, trips: s.trips.filter(vivo), sospesi: (s.sospesi ?? []).filter(vivo), drivers: (s.drivers ?? []).filter(d => !lapide('d', d)), locations: (s.locations ?? []).filter(l => l.fonte === 'lts' || !lapide('l', l)) });
    const fin = rip.snap; if (rip.rimossi && fin.prog) fin.prog = { ...fin.prog, approval: null, piano: null };
    const rv = rv0 + 1, nuovo = conMeta({ ...fin, id: undefined }, { rev: rv, writer }); nuovo.salvato = ora(); nuovo.sum = somma(nuovo); atteso = valido(nuovo); if (!atteso) throw new Error('stato ripristinato non valido');
    const out = [], memC = {}, memN = {}; for (const k of mk) { const c = cur[k], bm = b.mem?.[nomeMem(k)], ok = c !== undefined && !verificaMemoria(c).length; if (ok) memC[nomeMem(k)] = c; if (bm) { const ids = new Set(ok ? c.map(o => o.id) : []); const u = ok ? [...c, ...bm.filter(o => !ids.has(o.id))] : structuredClone(bm); if (!ok || u.length !== c.length) out.push([k, u]); memN[nomeMem(k)] = u; } }
    const ring = vp ? [...anello, { t: Date.now(), motivo: 'prima-rollback', rev: vp.rev ?? 0, sum: somma(vp), snap: structuredClone(vp), mem: structuredClone(memC), sumM: sumM(memC) }].slice(-MAX) : anello;
    if (prima !== undefined) out.push([K.prec, prima]); if (vp && haContenuto(vp)) out.push([K.nv, prima]); out.push([K.stato, nuovo], [K.anello, ring]); esito = { rev: rv, viaggi: atteso.trips.length }; return out;
  });
  const letto = valido(await core.get(K.stato)); if (!letto || !contenutoUguale(letto, atteso)) { if (precedente !== undefined) await core.tx([K.stato], c => (+c[K.stato]?.rev === esito.rev ? [[K.stato, precedente]] : null)); throw new Error('verifica del rollback non riuscita: stato precedente ripristinato'); }
  return esito;
}

const MM = n => NS.meta + 'migm:' + n, OBS = n => NS.memoria + n + ':obs', obsValide = o => (Array.isArray(o) ? o.filter(x => x && typeof x === 'object' && typeof x.id === 'string') : null);
/** Memoria logistica di un profilo: copia atomica (osservazioni e marcatore nella STESSA transazione) dal vecchio archivio, senza modificarlo. Se la lettura fallisce o il contenuto non è valido NON si scrive alcun marcatore: la migrazione sarà ritentata. Se la memoria nuova esiste già, le osservazioni legacy sono unite (mai scartate). */
export async function migraMemoria(core, nome, store) {
  if (await core.get(MM(nome))) return false; let o; try { o = await store.get('obs'); } catch { return false; }
  if (o !== undefined && o !== null && !Array.isArray(o)) return false; const v = obsValide(o) ?? [], scartate = (o ?? []).length - v.length;
  let fatto = false; await core.tx([MM(nome), OBS(nome)], cur => { if (cur[MM(nome)]) return null; const att = cur[OBS(nome)], out = [], uni = Array.isArray(att) ? [...att, ...v.filter(x => !att.some(y => y.id === x.id))] : v;
    if (v.length && (!Array.isArray(att) || uni.length !== att.length)) out.push([OBS(nome), uni]); out.push([MM(nome), { v: 1, t: ora(), ids: v.map(x => x.id), scartate }]); fatto = true; return out; }); return fatto;
}
/** Migrazione dai vecchi archivi (lts-sp-work, lts-sp-memory-*): una sola volta, atomica (anche con più schede), non distruttiva. `sorgenti = { lavoro: store con get, memorie: { nome: store con get }, ls: () => testo|null, daLegacy }`. */
export async function migra(core, sorgenti) {
  const rep = { migrato: false, scartati: [], fonti: {} };
  for (const [n, st] of Object.entries(sorgenti.memorie ?? {})) { try { await migraMemoria(core, n, st); } catch { rep.scartati.push('memoria:' + n); } }
  if (await core.get(K.mig)) return rep;
  const raw = {}; let errLettura = false; for (const k of ['state', 'prev', 'nonvuoto']) { try { raw[k] = await sorgenti.lavoro?.get(k); } catch (e) { errLettura = true; rep.scartati.push('lavoro:' + k); } }
  let ls = null; try { ls = sorgenti.ls?.() ?? null; } catch { errLettura = true; }
  const buoni = {}; let presenti = 0; for (const k of ['state', 'prev', 'nonvuoto']) { if (raw[k] == null) continue; presenti++; const v = valido(raw[k]); if (v) buoni[k] = v; else rep.scartati.push('lavoro:' + k); }
  const best = buoni.state ?? buoni.prev ?? buoni.nonvuoto ?? (ls && sorgenti.daLegacy ? sorgenti.daLegacy(ls) : null);
  /** Marcatore SOLO se i dati sono effettivamente trasferiti o non c'è nulla da trasferire: lettura fallita o documenti presenti ma non validi → nessun marcatore (si ritenta, il vecchio archivio resta intatto). */
  if (errLettura || (!best && presenti)) { rep.rinviata = true; return rep; }
  let d = null; if (best) { const rv = Math.max(1, +best.rev || 0); d = conMeta({ ...best, id: undefined }, { rev: rv, writer: best.writer ?? 'migrazione' }); d.salvato = best.salvato || ora(); d.sum = somma(d); }
  await core.tx([K.mig, K.stato], cur => { if (cur[K.mig]) return null; const out = [], scritto = d && cur[K.stato] === undefined; if (scritto) out.push([K.stato, d]); rep.fonti = scritto ? { stato: somma(best) } : {}; out.push([K.mig, { v: 1, t: ora(), fonti: rep.fonti }]); rep.migrato = true; return out; });
  if (rep.migrato && rep.fonti.stato) await backup(core, d, 'migrazione');
  return rep;
}

/** Il marcatore incrementale dello STATO non è scritto qui: `conferma` ({chiavi, fn}) va eseguita nella STESSA transazione che committa i viaggi acquisiti (mai prima), altrimenti l'integrazione sarà ripetuta. Modifiche scritte nei vecchi archivi dopo la migrazione (scheda di una versione precedente ancora aperta): restituisce lo stato legacy da integrare con `unisci` e le osservazioni nuove; ogni modifica è integrata una sola volta. */
export async function daIntegrare(core, sorgenti) {
  const m = await core.get(K.mig); if (!m) return { stato: null, obs: {} }; let st = null; const obs = {};
  let conferma = null; try { const raw = await sorgenti.lavoro?.get('state'), v = raw && valido(raw); if (v && somma(v) !== m.fonti.stato) { st = v; const sv = somma(v); conferma = { chiavi: [K.mig], fn: cur => (cur[K.mig] ? [[K.mig, { ...cur[K.mig], fonti: { ...cur[K.mig].fonti, stato: sv } }]] : null) }; } } catch {}
  for (const [n, s] of Object.entries(sorgenti.memorie ?? {})) { try { const mm = await core.get(MM(n)), o = obsValide(await s.get('obs')); if (!mm || !o) continue; const noti = new Set(mm.ids), nuove = o.filter(x => !noti.has(x.id)); if (!nuove.length) continue; obs[n] = nuove;
    await core.tx([MM(n), OBS(n)], cur => [[MM(n), { ...cur[MM(n)], ids: [...noti, ...nuove.map(x => x.id)] }], [OBS(n), [...(cur[OBS(n)] ?? []), ...nuove.filter(x => !(cur[OBS(n)] ?? []).some(y => y.id === x.id))]]]); } catch {} }
  return { stato: st, obs, conferma };
}
export { K as CHIAVI_RECOVERY };
