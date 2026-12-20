/** V6.0 RECOVERY MANAGER — migrazione sicura dei vecchi archivi, backup locali versionati (anello), recupero da scritture interrotte o archivi danneggiati, rollback verificato. I vecchi archivi non sono mai modificati né cancellati. */
import { sanitize, somma, conMeta, haContenuto } from './lavoro.js';
import { verifica, ripara, contenutoUguale, NS } from './core60.mjs';

const K = { stato: NS.lavoro + 'state', prec: NS.lavoro + 'prev', nv: NS.lavoro + 'nonvuoto', anello: NS.backup + 'ring', mig: NS.meta + 'mig' };
const MAX = 12, OGNI = 10 * 60 * 1000;
/** Documento valido = leggibile, con somma di controllo corretta e senza violazioni residue dopo la riparazione dei riferimenti. */
const strutturaOk = r => r && typeof r === 'object' && Array.isArray(r.trips) && ['drivers', 'locations', 'sospesi'].every(k => r[k] === undefined || Array.isArray(r[k])) && (r.tomb === undefined || (r.tomb && typeof r.tomb === 'object')) && (r.locks === undefined || (r.locks && typeof r.locks === 'object' && !Array.isArray(r.locks)));
export const valido = raw => { if (!strutturaOk(raw)) return null; const s = sanitize(raw); if (!s) return null; const r = ripara(s).snap; return verifica(r).length ? null : { ...r, id: s.id, rev: s.rev, writer: s.writer, salvato: s.salvato }; };
const ora = () => new Date().toISOString();

export async function elencaBackup(core) { return ((await core.get(K.anello)) ?? []).map(({ snap, ...m }, i) => ({ ...m, i, viaggi: snap?.trips?.length ?? 0 })); }
/** Aggiunge un backup all'anello (massimo `max`, il più vecchio esce) in una transazione. Con `auto` salta se l'ultimo è recente o identico. */
export async function backup(core, snap, motivo, { max = MAX, auto = false, ogni = OGNI, adesso = Date.now() } = {}) {
  const s = valido(snap); if (!s) return { fatto: false, motivo: 'non valido' }; let fatto = false;
  await core.tx([K.anello], cur => { const a = cur[K.anello] ?? [], ult = a[a.length - 1];
    if (auto && ult && (adesso - ult.t < ogni || contenutoUguale(ult.snap, s))) return null; if (auto && !haContenuto(s)) return null;
    fatto = true; const v = { t: adesso, motivo, rev: s.rev ?? 0, sum: somma(s), snap: structuredClone(s) }; return [[K.anello, [...a, v].slice(-max)]]; });
  return { fatto };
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

/** Rollback VERIFICATO a un backup: valida il backup, salva lo stato attuale in un backup di sicurezza, scrive, rilegge e confronta; se qualcosa non torna ripristina lo stato precedente. */
export async function rollback(core, i, { writer = 'rollback' } = {}) {
  const anello = (await core.get(K.anello)) ?? [], b = anello[i]; if (!b) throw new Error('backup inesistente');
  if (b.sum !== somma(b.snap)) throw new Error('backup alterato (somma di controllo)'); const s = valido(b.snap); if (!s) throw new Error('backup non valido');
  const prima = await core.get(K.stato), vp = valido(prima); if (vp) await backup(core, vp, 'prima-rollback');
  const rv = Math.max(+prima?.rev || 0, ...(anello.map(x => +x.rev || 0))) + 1, nuovo = conMeta({ ...s, id: undefined }, { rev: rv, writer }); nuovo.salvato = ora(); nuovo.sum = somma(nuovo);
  await core.put([[K.stato, nuovo]]); const letto = valido(await core.get(K.stato));
  if (!letto || !contenutoUguale(letto, s)) { if (prima !== undefined) await core.put([[K.stato, prima]]); throw new Error('verifica del rollback non riuscita: stato precedente ripristinato'); }
  return { rev: rv, viaggi: s.trips.length };
}

const MM = n => NS.meta + 'migm:' + n, OBS = n => NS.memoria + n + ':obs', obsValide = o => (Array.isArray(o) ? o.filter(x => x && typeof x === 'object' && typeof x.id === 'string') : null);
/** Memoria logistica di un profilo: copia atomica (una volta per profilo) delle osservazioni dal vecchio archivio, senza modificarlo. */
export async function migraMemoria(core, nome, store) {
  if (await core.get(MM(nome))) return false; let o = null; try { o = obsValide(await store.get('obs')); } catch {}
  let fatto = false; await core.tx([MM(nome), OBS(nome)], cur => { if (cur[MM(nome)]) return null; fatto = true; const out = [[MM(nome), { v: 1, t: ora(), ids: (o ?? []).map(x => x.id) }]]; if (o && cur[OBS(nome)] === undefined) out.push([OBS(nome), o]); return out; }); return fatto;
}
/** Migrazione dai vecchi archivi (lts-sp-work, lts-sp-memory-*): una sola volta, atomica (anche con più schede), non distruttiva. `sorgenti = { lavoro: store con get, memorie: { nome: store con get }, ls: () => testo|null, daLegacy }`. */
export async function migra(core, sorgenti) {
  const rep = { migrato: false, scartati: [], fonti: {} };
  for (const [n, st] of Object.entries(sorgenti.memorie ?? {})) { try { await migraMemoria(core, n, st); } catch { rep.scartati.push('memoria:' + n); } }
  if (await core.get(K.mig)) return rep;
  const raw = {}; for (const k of ['state', 'prev', 'nonvuoto']) { try { raw[k] = await sorgenti.lavoro?.get(k); } catch (e) { rep.scartati.push('lavoro:' + k); } }
  let ls = null; try { ls = sorgenti.ls?.() ?? null; } catch {}
  const voci = {}, buoni = {}; for (const k of ['state', 'prev', 'nonvuoto']) { if (raw[k] == null) continue; const v = valido(raw[k]); if (v) buoni[k] = v; else rep.scartati.push('lavoro:' + k); }
  const best = buoni.state ?? buoni.prev ?? buoni.nonvuoto ?? (ls && sorgenti.daLegacy ? sorgenti.daLegacy(ls) : null);
  if (best) { const rv = Math.max(1, +best.rev || 0), d = conMeta({ ...best, id: undefined }, { rev: rv, writer: best.writer ?? 'migrazione' }); d.salvato = best.salvato || ora(); d.sum = somma(d); voci[K.stato] = d; rep.fonti.stato = somma(best); }
  await core.tx([K.mig, K.stato], cur => { if (cur[K.mig]) return null; const out = []; if (voci[K.stato] && cur[K.stato] === undefined) out.push([K.stato, voci[K.stato]]); out.push([K.mig, { v: 1, t: ora(), fonti: rep.fonti }]); rep.migrato = true; return out; });
  if (rep.migrato && voci[K.stato]) await backup(core, voci[K.stato], 'migrazione');
  return rep;
}

/** Modifiche scritte nei vecchi archivi dopo la migrazione (scheda di una versione precedente ancora aperta): restituisce lo stato legacy da integrare con `unisci` e le osservazioni nuove; ogni modifica è integrata una sola volta. */
export async function daIntegrare(core, sorgenti) {
  const m = await core.get(K.mig); if (!m) return { stato: null, obs: {} }; let st = null; const obs = {};
  try { const raw = await sorgenti.lavoro?.get('state'), v = raw && valido(raw); if (v && somma(v) !== m.fonti.stato) { st = v; await core.tx([K.mig], cur => [[K.mig, { ...cur[K.mig], fonti: { ...cur[K.mig].fonti, stato: somma(v) } }]]); } } catch {}
  for (const [n, s] of Object.entries(sorgenti.memorie ?? {})) { try { const mm = await core.get(MM(n)), o = obsValide(await s.get('obs')); if (!mm || !o) continue; const noti = new Set(mm.ids), nuove = o.filter(x => !noti.has(x.id)); if (!nuove.length) continue; obs[n] = nuove;
    await core.tx([MM(n), OBS(n)], cur => [[MM(n), { ...cur[MM(n)], ids: [...noti, ...nuove.map(x => x.id)] }], [OBS(n), [...(cur[OBS(n)] ?? []), ...nuove.filter(x => !(cur[OBS(n)] ?? []).some(y => y.id === x.id))]]]); } catch {} }
  return { stato: st, obs };
}
export { K as CHIAVI_RECOVERY };
