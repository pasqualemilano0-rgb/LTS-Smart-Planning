/** V6.0 HEALTH MONITOR — autodiagnosi di persistenza, memoria, sincronizzazione e programmazione; registro SANIFICATO delle anomalie (solo area, codice e conteggi: nessun nome, numero container, identificativo o testo libero). */
import { verifica, NS } from './core60.mjs';
import { valido } from './recovery60.mjs';
import { orfani } from './appr53.mjs';

export const AREE = ['persistenza', 'memoria', 'sincronizzazione', 'programmazione', 'aggiornamento'], MAX_LOG = 100, CHIAVE_LOG = NS.diario + 'log';
const COD = /^[a-z0-9-]{1,40}$/;
/** Sanifica un evento: lista bianca di campi; qualunque altro contenuto è scartato. */
export function sanifica(e) {
  if (!e || !AREE.includes(e.area) || !COD.test(String(e.codice ?? ''))) return null;
  return { t: new Date(Number.isFinite(+e.t) ? +e.t : Date.now()).toISOString().slice(0, 19) + 'Z', area: e.area, codice: String(e.codice), n: Number.isFinite(+e.n) ? Math.max(0, Math.min(1e6, Math.trunc(+e.n))) : 0 };
}
export async function registra(core, e) { const s = sanifica(e); if (!s) return false; await core.tx([CHIAVE_LOG], cur => [[CHIAVE_LOG, [...(cur[CHIAVE_LOG] ?? []), s].slice(-MAX_LOG)]]); return true; }
export const leggiRegistro = async core => (await core.get(CHIAVE_LOG)) ?? [];

const c = (area, ok, codice, n = 0) => ({ area, ok, codice, n });
/** Diagnosi: restituisce {stato: 'ok'|'attenzione'|'errore', controlli:[{area, ok, codice, n}]}. Non modifica i dati di lavoro (solo una chiave di prova). */
export async function diagnosi({ S, archivio, core, MEM, adesso = Date.now() }) {
  const r = [];
  try { const k = NS.meta + 'probe', v = String(adesso) + ':' + Math.random(); await core.put([[k, v]]); r.push(c('persistenza', (await core.get(k)) === v, 'lettura-scrittura')); } catch { r.push(c('persistenza', false, 'lettura-scrittura')); }
  try { const st = await core.get(NS.lavoro + 'state'); r.push(c('persistenza', st == null || !!valido(st), 'archivio-valido')); } catch { r.push(c('persistenza', false, 'archivio-valido')); }
  const viol = verifica({ trips: S.trips, sospesi: S.sospesi, tomb: S.tomb, locks: S.locks, prog: { assign: S.assign ?? {}, conf53: S.conf53 ?? {}, approval: S.approval ?? null, revocata: S.revocata ?? '' } }); r.push(c('persistenza', viol.length === 0, 'invarianti', viol.length));
  try { const ob = MEM ? MEM.obs : (await core.get(NS.memoria + 'reale:obs')) ?? [], idd = new Set(), dup = ob.filter(o => idd.has(o.id) || !idd.add(o.id)).length; r.push(c('memoria', dup === 0, 'osservazioni-duplicate', dup)); const no = contaOrfane(MEM, S); r.push(c('memoria', no === 0, 'osservazioni-orfane', no)); } catch { r.push(c('memoria', false, 'lettura')); }
  try { const st = await core.get(NS.lavoro + 'state'), indietro = st && archivio ? Math.max(0, (+st.rev || 0) - (archivio.cache.rev ?? 0)) : 0; r.push(c('sincronizzazione', indietro === 0, 'revisione-aggiornata', indietro)); } catch { r.push(c('sincronizzazione', false, 'lettura')); }
  const ids = new Set(S.trips.map(t => t.id)), dr = new Set(S.drivers.map(d => d.id)); const as = Object.entries(S.assign ?? {}), orf = as.filter(([t, d]) => !ids.has(t) || !dr.has(d)).length;
  r.push(c('programmazione', orf === 0, 'assegnazioni-valide', orf));
  const ap = S.approval, inc = ap && (typeof ap.hash !== 'string' || (S.revocata && String(S.revocata) >= String(ap.at ?? ''))) ? 1 : 0; r.push(c('programmazione', inc === 0, 'approvazione-coerente', inc));
  const ko = r.filter(x => !x.ok), stato = ko.length === 0 ? 'ok' : ko.some(x => x.area === 'persistenza') ? 'errore' : 'attenzione';
  return { stato, controlli: r };
}
const contaOrfane = (MEM, S) => { if (!MEM) return 0; const ids = orfani(S); return ids.length ? MEM.catalog('profilo', 'did').filter(e => { const j = JSON.stringify(e); return ids.some(i => j.includes(i)); }).length : 0; };
/** Registra nel diario le anomalie della diagnosi (solo codici e conteggi). */
export async function registraAnomalie(core, d) { let n = 0; for (const x of d.controlli) if (!x.ok && await registra(core, { area: x.area, codice: x.codice, n: x.n })) n++; return n; }
