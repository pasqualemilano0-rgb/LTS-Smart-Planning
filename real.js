import { cfgRealDefaults, dayIndex, dayToDate } from './engine.js';
export const STRUCT = ['porto', 'terminal', 'terminal_esterno', 'deposito'];
export const key = s => String(s ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleUpperCase('it-IT');
export const PORTI = [{ id: 'NA', nome: 'Porto di Napoli', tipo: 'porto', porto: 'NA' }, { id: 'SA', nome: 'Porto di Salerno', tipo: 'porto', porto: 'SA' }];
/** Il posizionamento tra porti non prova il lavorato porto. Il vecchio
 * importo resta nella configurazione storica; solo i nuovi calcoli non
 * accreditano automaticamente la navetta legacy. Le fasce V7.3 richiedono
 * attestazione distinta e non vengono promosse in produzione da qui. */
export function cfgEconomiaOperativa(cfg){return {...cfg,navettaValue:0};}
export const PORTO_FASCIA_CENTS=1500;
export const candidatoLavoratoPorto=t=>t?.mag64?.tipo==='porto'||t?.servizio==='Lavorato Porto'||!!t?.porto73;
export function portoDaVerificare(trips){return (trips??[]).filter(t=>t.esec!=='completato'&&candidatoLavoratoPorto(t)).map(t=>t.id);}
export function basePortoFasce(mattina,pomeriggio){if(![mattina,pomeriggio].every(s=>['si','no'].includes(s)))return null;return PORTO_FASCIA_CENTS*[mattina,pomeriggio].filter(s=>s==='si').length;}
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

/** F15.2: confronto economico shadow riferito ESCLUSIVAMENTE alla
 * programmazione corrente. Nessun aggiornamento dello stato, delle tariffe,
 * delle prenotazioni o del piano. Le fasce sono dichiarate, mai ricavate dal
 * percorso, dai minuti, dai passaggi o dal numero del container. */
const aliasF15=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,119}$/.test(x);
const giornoF15=x=>typeof x==='string'&&dayIndex(x)!=null&&dayToDate(dayIndex(x))===x;
const intCents=x=>Number.isSafeInteger(x)&&x>=0&&x<=10000000;
export function centsF15(v){
 if(typeof v!=='number'||!Number.isFinite(v)||v<0)return null;
 const n=Math.round(v*100);return intCents(n)&&Math.abs(v*100-n)<1e-6?n:null;
}
const euroF15=v=>{if(typeof v!=='string'||!/^\d{1,5}([.,]\d{1,2})?$/.test(v.trim()))return null;return centsF15(Number(v.trim().replace(',','.')));};
export const classiF15=Object.freeze(['porto_M','porto_P','porto_MP','trasferta','trasferta_inclusa','posizionamento']);
const statiF15=['non_contabilizzata','gia_contabilizzata','ignota'];
const compareF15=(a,b)=>a<b?-1:a>b?1:0;
const scopeF15=(autista,data)=>JSON.stringify([autista,data]);
const snapshotGenerati15=new WeakSet();
export function snapshotFasce15(S,impronta,oggi){
 if(!S?.plan||!Array.isArray(S.plan.byDriver)||!Array.isArray(S.trips)||!giornoF15(oggi)||typeof impronta!=='string')return {giornate:[],nonAssegnati:0,stato:'PIANO_ASSENTE'};
 const plan=S.plan,byId=new Map(),used=new Map(),groups=new Map(),errori=[];
 for(const t of S.trips){const a=byId.get(t.id)??[];a.push(t);byId.set(t.id,a);}
 for(const b of plan.byDriver){
  if(!b?.driver?.id||!Array.isArray(b.trips)||!Array.isArray(b.ev?.per)||b.ev?.ok!==true){errori.push('SEQUENZA_NON_VALIDATA');continue;}
  const tm=new Map();for(const t of b.trips){const a=tm.get(t.id)??[];a.push(t);tm.set(t.id,a);}
  const perIds=new Set();for(const x of b.ev.per){
   if(perIds.has(x.id)){errori.push('DOPPIO_MOVIMENTO_NEL_PIANO');continue;}perIds.add(x.id);
   const p=tm.get(x.id),source=byId.get(x.id),t=p?.[0],r=source?.[0];
   if(p?.length!==1||source?.length!==1||!r||!t||!giornoF15(t.data)||r.data!==t.data||typeof r.uid!=='string'||!r.uid||r.uid!==t.uid){errori.push('IDENTITA_MOVIMENTO_DA_VERIFICARE');continue;}
   if(used.has(r.uid)){errori.push('MOVIMENTO_ASSEGNATO_PIU_VOLTE');continue;}used.set(r.uid,true);
   const a=b.driver.id,data=t.data,k=scopeF15(a,data),g=groups.get(k)??{key:k,autista:a,data,righe:[],problemi:[]};groups.set(k,g);
   const d=dayIndex(data)*1440;
   // Non dedurre la fascia dall'ora: solo verifica che il giorno sia coerente.
   if(!Number.isSafeInteger(x.begin)||!Number.isSafeInteger(x.end)||x.begin<d||x.end>d+1440||x.end<=x.begin)g.problemi.push('INTERVALLO_MULTIGIORNO_O_MANCANTE');
   const protetto=!!S.approval||!!S.locks?.[r.id]||!!S.conf53?.[r.id]||!!t.approvato||!!r.approvato||!!r.esec&&!['da_ritirare','pronto','attesa_disp','da_verificare','programmato'].includes(r.esec);
   g.righe.push({id:r.id,uid:r.uid,cliente:String(r.cliente??''),sede:String(r.destinazione??''),servizio:String(r.servizio??''),portoEsplicito:candidatoLavoratoPorto(r),valoreCents:centsF15(r.valore),valorePianoCents:centsF15(t.valore),inizio:x.begin,fine:x.end,protetto,esec:r.esec??null,container:r.container??null,booking:r.booking??null});
   if(protetto)g.problemi.push('IMPEGNO_O_STORICO_PROTETTO');
  }
  if(b.trips.some(t=>!perIds.has(t.id)))errori.push('PARTIZIONE_PIANO_INCOMPLETA');
 }
 const giorni=[...groups.values()].sort((a,b)=>compareF15(a.key,b.key));
 for(const g of giorni){
  g.righe.sort((a,b)=>a.inizio-b.inizio||compareF15(a.uid,b.uid));
  // Giorni storici, corse completate fuori piano o assegnazioni sospese con
  // stesso autista-giorno: non attribuire incrementi al piano parziale.
  if(g.data<=oggi)g.problemi.push('GIORNATA_IN_CORSO_O_STORICA');
  if(S.trips.some(t=>t.data===g.data&&!g.righe.some(r=>r.uid===t.uid)&&(t.autista===g.autista||S.assign?.[t.id]===g.autista||S.locks?.[t.id]===g.autista)))g.problemi.push('ALTRO_MOVIMENTO_DEL_GIORNO_NON_INCLUSO');
  if(g.righe.some((r,i)=>i>0&&r.inizio<g.righe[i-1].fine))g.problemi.push('INTERVALLI_SOVRAPPOSTI');
  if(plan.cfg?.navettaValue!==0)g.problemi.push('PIANO_LEGACY_DA_NON_RICALCOLARE');
  g.problemi=[...new Set([...g.problemi,...errori])];
  g.firma=JSON.stringify([impronta,g.key,g.righe,g.problemi,plan.unassigned??[]]);
  Object.freeze(g.problemi);for(const r of g.righe)Object.freeze(r);Object.freeze(g.righe);Object.freeze(g);snapshotGenerati15.add(g);
 }
 return {giornate:giorni,nonAssegnati:(plan.unassigned??[]).length,stato:errori.length?'PIANO_DA_VERIFICARE':'SOLO_ANTEPRIMA',errori};
}
export function stimaFasce15(g,input){
 const risultato={stato:'DA_VERIFICARE',motivi:[],assegna:false,aggiornaPiano:false,autorizza:false,basePortoCents:null,trasferteCents:null,baseTotaleCents:null,extraCents:null,totaleConExtraCents:null,portoNuovoCents:null,portoGiaCents:null,precedentePortoCents:null,fasce:[],movimenti:0};
 if(!g||!snapshotGenerati15.has(g)||!input||input.firma!==g.firma)return {...risultato,motivi:['PIANO_CAMBIATO_O_NON_IDENTIFICATO']};
 const fail=m=>risultato.motivi.push(m);
 if(g.problemi.length)return {...risultato,motivi:g.problemi.slice()};
 const attestazioni=input.attestazioni;if(!Array.isArray(attestazioni)||attestazioni.length!==g.righe.length||new Set(attestazioni.map(a=>a?.uid)).size!==g.righe.length||!attestazioni.every(a=>g.righe.some(r=>r.uid===a?.uid)))return {...risultato,motivi:['ATTESTAZIONI_INCOMPLETE_O_DUPLICATE']};
 const fasce=new Set(),pagate=new Map(),incluse=[];let trasf=0,prima=0,primaNota=true,mov=0;
 for(const r of g.righe){
  const a=attestazioni.find(a=>a.uid===r.uid);
  if(!classiF15.includes(a.classe)||!aliasF15(a.riferimento)){fail('FONTE_O_CLASSE_MANCANTE:'+r.id);continue;}
  const porto=a.classe.startsWith('porto_');
  if(r.portoEsplicito&&!porto){fail('MOVIMENTO_PORTO_NON_CLASSIFICATO:'+r.id);continue;}
  if(porto){
   if(a.importo!==''&&a.importo!=null){fail('PORTO_NON_PER_MOVIMENTO:'+r.id);continue;}
   // Nessun importo per movimento somma automaticamente la fascia.
   if(((r.valoreCents??0)>0||(r.valorePianoCents??0)>0)&&a.riconcilia!==true){fail('VALORE_PORTO_PREESISTENTE_DA_RICONCILIARE:'+r.id);continue;}
   if(r.valoreCents===null||r.valorePianoCents!==r.valoreCents)primaNota=false;else prima+=r.valoreCents;
   if(a.classe==='porto_M'||a.classe==='porto_MP')fasce.add('M');if(a.classe==='porto_P'||a.classe==='porto_MP')fasce.add('P');mov++;
  }else if(a.classe==='trasferta'){
   const v=euroF15(a.importo);if(!intCents(v)||r.valoreCents!==null&&v!==r.valoreCents||r.valorePianoCents!==null&&v!==r.valorePianoCents){fail('TARIFFA_SEPARATA_DA_VERIFICARE:'+r.id);continue;}
   const ref=key(a.riferimento);if(pagate.has(ref)){fail('TRASFERTA_RIFERIMENTO_DUPLICATO:'+r.id);continue;}
   pagate.set(ref,r);trasf+=v;
  }else if(a.classe==='trasferta_inclusa'){
   if(a.importo!==''&&a.importo!=null||((r.valoreCents??0)>0||(r.valorePianoCents??0)>0)&&a.riconcilia!==true){fail('TRASFERTA_INCLUSA_DA_RICONCILIARE:'+r.id);continue;}
   incluse.push({r,rif:key(a.riferimento)});
  }else if((r.valoreCents??0)>0||(r.valorePianoCents??0)>0||a.importo!==''&&a.importo!=null){fail('POSIZIONAMENTO_CON_COMPENSO_DA_VERIFICARE:'+r.id);}
 }
 for(const {r,rif}of incluse){const principale=pagate.get(rif);if(!principale||!r.cliente||key(principale.cliente)!==key(r.cliente))fail('TRASFERTA_INCLUSA_SENZA_RIFERIMENTO_UNIVOCO:'+r.id);}
 if(pagate.size&&input.tariffeSeparate!==true)fail('TARIFFE_NON_CONFERMATE_SEPARATE');
 if(fasce.size===2&&(pagate.size||incluse.length))fail('DUE_FASCE_CON_TRASFERTA_CLIENTE');
 if(risultato.motivi.length)return risultato;
 const base=basePortoFasce(fasce.has('M')?'si':'no',fasce.has('P')?'si':'no');
 const f=[...fasce].sort(),baseTotale=trasf+base;
 const contabilita=input.contabilita??{};
 let nuovo=0,gia=0,contabile=true;for(const k of f){const c=contabilita[k];if(!c||!statiF15.includes(c.stato)||c.stato==='ignota'||!aliasF15(c.riferimento)){contabile=false;fail('FASCIA_GIA_CONTABILIZZATA_DA_VERIFICARE:'+k);}else if(c.stato==='gia_contabilizzata')gia+=PORTO_FASCIA_CENTS;else nuovo+=PORTO_FASCIA_CENTS;}
 const extra=euroF15(input.extra?.importo),extraNoto=intCents(extra)&&aliasF15(input.extra?.riferimento);
 if(!extraNoto)fail('EXTRA_DA_VERIFICARE');
 return {...risultato,stato:risultato.motivi.length?'BASE_DESCRITTIVA_DA_VERIFICARE':'PROPOSTA_ECONOMICA_SHADOW',basePortoCents:base,trasferteCents:trasf,baseTotaleCents:baseTotale,extraCents:extraNoto?extra:null,totaleConExtraCents:extraNoto?baseTotale+extra:null,portoNuovoCents:contabile?nuovo:null,portoGiaCents:contabile?gia:null,precedentePortoCents:primaNota?prima:null,fasce:f,movimenti:mov};
}
