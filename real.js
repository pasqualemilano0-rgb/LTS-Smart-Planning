import { cfgRealDefaults } from './engine.js';
export const STRUCT = ['porto', 'terminal', 'terminal_esterno', 'deposito'];
export const key = s => String(s ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleUpperCase('it-IT');
export const PORTI = [{ id: 'NA', nome: 'Porto di Napoli', tipo: 'porto', porto: 'NA' }, { id: 'SA', nome: 'Porto di Salerno', tipo: 'porto', porto: 'SA' }];
/** Il posizionamento tra porti non prova il lavorato porto. Il vecchio
 * importo resta nella configurazione storica; solo i nuovi calcoli non
 * accreditano automaticamente la navetta legacy. Le fasce V7.3 richiedono
 * attestazione distinta e non vengono promosse in produzione da qui. */
export function cfgEconomiaOperativa(cfg){return {...cfg,navettaValue:0};}
export function portoDaVerificare(trips){return (trips??[]).filter(t=>t.esec!=='completato'&&(t.servizio==='Lavorato Porto'||t.mag64?.tipo==='porto'||t.porto73)).map(t=>t.id);}
export const realState = () => ({ mode: 'lts', cfg: cfgRealDefaults(), locations: structuredClone(PORTI), tt: {}, drivers: [], trips: [], plan: null, approval: null, seq: 1, locks: {}, learn: true, live: null, adv: true, derived: {}, opt: null });
/** Applica alla situazione corrente le informazioni inserite a mano e conservate nella memoria (per nome, mai per indice). */
export function applyMemory(st, MEM) {
  for (const l of MEM.catalog('anagrafica', 'lid')) { const i = st.locations.findIndex(x => key(x.nome) === key(l.nome) || x.id === l.id); if (i >= 0) st.locations[i] = { ...l, id: st.locations[i].id }; else st.locations.push(l); }
  const id = Object.fromEntries(st.locations.map(l => [key(l.nome), l.id]));
  for (const t of MEM.catalog('tratta', 'tid')) { const a = id[t.ka], b = id[t.kb], v=valoriTratta(t); if(a&&b&&v){(st.tt[a]||={})[b]=v.ab;(st.tt[b]||={})[a]=v.ba;} }
  for (const p of MEM.catalog('profilo', 'did')) { const d = st.drivers.find(x => key(x.nome) === p.k); if (d) { d.formati = p.formati; d.compagnie = p.compagnie; d.base = id[p.base] ?? d.base; } }
  return st;
}
const tempoValido=v=>Number.isFinite(v)&&v>=0;
export function valoriTratta(t){
 if(t?.direzionale===true)return tempoValido(t.minAB)&&tempoValido(t.minBA)?{ab:t.minAB,ba:t.minBA}:null;
 return tempoValido(t?.min)?{ab:t.min,ba:t.min}:null;
}
/** Un solo record per la coppia: il vecchio valore simmetrico resta valido,
 * due direzioni esplicite sostituiscono la coppia atomicamente. */
export const trattaOf = (st,a,b,min,ritorno=min)=>{
 const ka=key(st.locations.find(l=>l.id===a)?.nome),kb=key(st.locations.find(l=>l.id===b)?.nome),[x,y]=ka<kb?[ka,kb]:[kb,ka];
 const base={id:x+'|'+y,ka:x,kb:y};
 return min===ritorno?{...base,min}:{...base,direzionale:true,minAB:ka===x?min:ritorno,minBA:ka===x?ritorno:min};
};
export function coppiePercorrenze(tt){
 const pairs=new Map();for(const [a,rows]of Object.entries(tt??{}))for(const b of Object.keys(rows??{})){if(a===b)continue;const [da,verso]=[a,b].sort(),k=JSON.stringify([da,verso]);pairs.set(k,{da,verso,andata:tt[da]?.[verso]??null,ritorno:tt[verso]?.[da]??null});}
 return [...pairs.values()].sort((a,b)=>a.da.localeCompare(b.da)||a.verso.localeCompare(b.verso));
}
export function valoriTrattaPrivata(v){
 return typeof v==='number'?tempoValido(v)?{ab:v,ba:v}:null:tempoValido(v?.ab)&&tempoValido(v?.ba)?{ab:v.ab,ba:v.ba}:null;
}
/** Condizioni che impediscono la conferma della programmazione. */
export function blockers(st) {
  const p = st.plan; if (!p) return ['Nessuna programmazione generata.'];
  const out = [], tr = st.trips, L = Object.fromEntries(st.locations.map(l => [l.id, l]));
  if (!st.drivers.length) out.push('Nessun autista: importali da LTS o inseriscili.');
  if (p.unassigned.length) { const c = {}; p.unassigned.forEach(u => c[u.code] = (c[u.code] || 0) + 1); out.push(p.unassigned.length + ' viaggi non assegnabili (' + Object.entries(c).map(([k, v]) => k + ': ' + v).join(', ') + ').'); }
  const nv = tr.filter(t => t.valore === null || t.valore === undefined || t.valore === ''); if (nv.length) out.push(nv.length + ' viaggi senza tariffa/compenso: inseriscila (nessuna stima).');
  const used = new Set(tr.flatMap(t => [t.ritiro, t.destinazione, t.tipo === 'diretto' ? t.riconsegna : t.riconsegna || null].filter(Boolean)));
  const no = [...used].map(i => L[i]).filter(l => l && STRUCT.includes(l.tipo) && !l.orari).map(l => l.nome); if (no.length) out.push('Orari non disponibili (apertura non verificabile): ' + no.join(', ') + '.');
  out.push(...(st.extraBlock || []));
  if (!st.cfg.svcOk) out.push('Parametri di servizio (permanenze e tempi in porto) non confermati dall’amministratore.');
  return out;
}
