import { cfgRealDefaults } from './engine.js';
import {porto38,pauseDaVerificare38,pauseConfermate38} from './operativo38.mjs';
export const STRUCT = ['porto', 'terminal', 'terminal_esterno', 'deposito'];
export const key = s => String(s ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleUpperCase('it-IT');
export const PORTI = [{ id: 'NA', nome: 'Porto di Napoli', tipo: 'porto', porto: 'NA' }, { id: 'SA', nome: 'Porto di Salerno', tipo: 'porto', porto: 'SA' }];
export const realState = () => ({ mode: 'lts', cfg: cfgRealDefaults(), locations: structuredClone(PORTI), tt: {}, drivers: [], trips: [], plan: null, approval: null, seq: 1, locks: {}, learn: true, live: null, adv: true, derived: {}, opt: null });
/** Applica alla situazione corrente le informazioni inserite a mano e conservate nella memoria (per nome, mai per indice). */
export function applyMemory(st, MEM) {
  for (const l of MEM.catalog('anagrafica', 'lid')) { const i = st.locations.findIndex(x => key(x.nome) === key(l.nome) || x.id === l.id); if (i >= 0) st.locations[i] = { ...l, id: st.locations[i].id }; else st.locations.push(l); }
  const id = Object.fromEntries(st.locations.map(l => [key(l.nome), l.id]));
  for (const t of MEM.catalog('tratta', 'tid')) { const a = id[t.ka], b = id[t.kb]; if (a && b && Number.isFinite(t.min) && t.min >= 0) { (st.tt[a] ||= {})[b] = t.min; (st.tt[b] ||= {})[a] = t.min; } }
  for (const p of MEM.catalog('profilo', 'did')) { const d = st.drivers.find(x => key(x.nome) === p.k); if (d) { d.formati = p.formati; d.compagnie = p.compagnie; d.base = id[p.base] ?? d.base; } }
  return st;
}
export const trattaOf = (st, a, b, min) => { const ka = key(st.locations.find(l => l.id === a)?.nome), kb = key(st.locations.find(l => l.id === b)?.nome), [x, y] = ka < kb ? [ka, kb] : [kb, ka]; return { id: x + '|' + y, ka: x, kb: y, min }; };
/** Condizioni che impediscono la conferma della programmazione. */
export function blockers(st) {
  const p = st.plan; if (!p) return ['Nessuna programmazione generata.'];
  const out = [], tr = st.trips, L = Object.fromEntries(st.locations.map(l => [l.id, l]));
  if (!st.drivers.length) out.push('Nessun autista: importali da LTS o inseriscili.');
  if (p.unassigned.length) { const c = {}; p.unassigned.forEach(u => c[u.code] = (c[u.code] || 0) + 1); out.push(p.unassigned.length + ' viaggi non assegnabili (' + Object.entries(c).map(([k, v]) => k + ': ' + v).join(', ') + ').'); }
  const stimati=new Set(p.cfg?.operativo38?p.byDriver.flatMap(b=>b.ev.per.filter(x=>[0,15].includes(x.porto38Euro)&&!x.porto38Incerto).map(x=>x.id)):[]);
  const nv = tr.filter(t => (t.valore === null || t.valore === undefined || t.valore === '')&&!(porto38(t)&&stimati.has(t.id)));
  const pause=pauseDaVerificare38(p);if(pause.length&&!pauseConfermate38(p))out.push(pause.length+' pause proposte da verificare: confermare sede e disponibilità del conducente prima di approvare.'); if (nv.length) out.push(nv.length + ' viaggi senza tariffa/compenso: inseriscila (nessuna stima).');
  const used = new Set(tr.flatMap(t => [t.ritiro, t.destinazione, t.tipo === 'diretto' ? t.riconsegna : t.riconsegna || null].filter(Boolean)));
  const no = [...used].map(i => L[i]).filter(l => l && STRUCT.includes(l.tipo) && !l.orari).map(l => l.nome); if (no.length) out.push('Orari non disponibili (apertura non verificabile): ' + no.join(', ') + '.');
  out.push(...(st.extraBlock || []));
  if (!st.cfg.svcOk) out.push('Parametri di servizio (permanenze e tempi in porto) non confermati dall’amministratore.');
  return out;
}
