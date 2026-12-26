/** Orari ordinari dichiarati dall'operatore il 25/12/2026.
 * Solo per la bozza V7.3: non confermano aperture festive, cutoff nave,
 * numero di contenitori, disponibilità o autorizzazioni al ritiro.
 * Nessuna scrittura o modifica automatica del catalogo esistente. */
import {pt, festivi} from './terminals.js';
const weekdays = ['0','1','2','3','4'];
const schedule = (feriale,sabato) => Object.freeze(Object.fromEntries([...weekdays.map(d=>[d,feriale]),...(sabato?[['5',sabato]]:[])]));
const rec=(id,nome,tipo,feriale,sabato,operazioni,compagnia=null,porto=null,operazioniDal=null)=>Object.freeze({id,nome,tipo,orari:schedule(feriale,sabato),operazioni:Object.freeze(operazioni),compagnia,porto,operazioniDal});
export const FONTE_CALENDARIO73=Object.freeze({tipo:'dichiarazione operatore',data:'2026-12-25',fuso:'Europe/Rome',validita:'orario ordinario; festivi e variazioni da verificare'});
export const CALENDARIO_TERMINAL73=Object.freeze([
 rec('conateco','CONATECO','porto','06:30-20:00','07:00-12:00',['consegna_pieno','ritiro_pieno'],null,'NA'),
 rec('tfg','TFG','porto','07:00-12:00','07:00-12:00',['consegna_pieno'],null,'NA'),
 rec('conateco-dryport','CONATECO DRYPORT','dryport','08:00-18:00',null,['scarico_pieno']),
 rec('tfg-dryport','TFG DRYPORT','dryport','07:00-18:00','08:00-12:00',['consegna_pieno','ritiro_vuoto']),
 rec('intercarrier','Intercarrier','terminal_vuoti','08:00-17:00',null,['ritiro_vuoto','riconsegna_vuoto'],null,null,'2026-12-25'),
 rec('miele','Miele','terminal_vuoti','08:00-17:00',null,['ritiro_vuoto','riconsegna_vuoto'],'MSC',null,'2026-12-25'),
 rec('trasco','Trasco','terminal_vuoti','08:00-17:00',null,['ritiro_vuoto','riconsegna_vuoto'],'MSC',null,'2026-12-25'),
 rec('nct','NCT','terminal_vuoti','08:00-17:00',null,['ritiro_vuoto','riconsegna_vuoto'],null,null,'2026-12-25'),
 rec('sct','SCT','porto','07:00-18:00','07:00-13:00',['ritiro_pieno','ritiro_vuoto','scarico_pieno','scarico_vuoto'],null,'SA'),
]);
// Explicit catalog key, never inferred from generic port or fuzzy name.
export function calendario73(id){return CALENDARIO_TERMINAL73.find(t=>t.id===id)??null;}
export function verificaCalendarioTerminal73({id,operazione,data,ingresso,uscita}){
 const t=calendario73(id),date=new Date(data+'T00:00:00Z'),a=pt(ingresso),b=pt(uscita);
 if(!t||!/^\d{4}-\d{2}-\d{2}$/.test(data??'')||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==data||a==null||b==null||b<a||a>=1440)return {stato:'da_verificare',motivo:'DATI_NON_VALIDI'};
 const giorno=String((date.getUTCDay()+6)%7),orario=t.orari[giorno]??null;
 if(!orario)return {stato:'da_verificare',motivo:'GIORNO_NON_INDICATO'};
 if(festivi(date.getUTCFullYear())[data])return {stato:'da_verificare',motivo:'FESTIVITA_NON_CONFERMATA',orario};
 const [da,fine]=orario.split('-').map(pt);
 if(a<da||b>fine)return {stato:'fuori_orario',motivo:'USCITA_O_INGRESSO_FUORI_ORARIO',orario};
 if(t.operazioniDal&&data<t.operazioniDal)return {stato:'da_verificare',motivo:'OPERAZIONE_NON_CONFERMATA_STORICA',orario};
 if(!t.operazioni.includes(operazione))return {stato:'da_verificare',motivo:'OPERAZIONE_NON_INDICATA',orario};
 return {stato:'compatibile_orario_ordinario',orario};
}

/** Bind exact local location IDs by an explicit, one-to-one mapping. The
 * original environment is not mutated. A warehouse is not a terminal just
 * because it shares a location type. Unmapped gate/role stays unverified. */
import {isOpen,hhmm} from './terminals.js';
const eqName=s=>String(s??'').normalize('NFC').trim().replace(/\s+/gu,' ').toUpperCase();
const eligible=(loc,c)=>c.tipo==='porto'?loc.tipo==='terminal'&&(!c.porto||loc.porto===c.porto):c.tipo==='dryport'?loc.tipo==='terminal_esterno':['deposito','terminal_esterno'].includes(loc.tipo);
const aliases={conateco:['CO.NA.TE.CO.'],tfg:['TERMINAL FLAVIO GIOIA'],sct:['SCT (PORTO SALERNO)']};
const alias=(l,c)=>eqName(l.nome)===eqName(c.nome)||(aliases[c.id]??[]).includes(eqName(l.nome))||!!c.compagnia&&eqName(l.nome)===eqName(c.nome+' ('+c.compagnia+')');
const structure=l=>['porto','terminal','terminal_esterno','deposito'].includes(l?.tipo);
export function conCalendarioTerminal73(env,{associazioni=[],magazzini=[]}={}){
 if(!env?.loc||!Array.isArray(associazioni)||!Array.isArray(magazzini))throw Error('Associazioni calendario non valide');
 const map=new Map(),used=new Set(),mags=new Set();
 for(const a of associazioni){const l=env.loc[a?.id],c=calendario73(a?.calendario);if(!l||!c||map.has(a.id)||used.has(c.id)||!eligible(l,c)||!alias(l,c))throw Error('Identità terminal non verificata: '+a?.id);map.set(a.id,c);used.add(c.id);}
 for(const id of magazzini){const l=env.loc[id];if(!l||!['deposito','cliente','terminal_esterno'].includes(l.tipo)||map.has(id)||CALENDARIO_TERMINAL73.some(c=>alias(l,c)))throw Error('Magazzino non distinto dal terminal: '+id);mags.add(id);}
 // 'Scarico' in questo catalogo significa consegna fisica del container
 // alla struttura, non scarico della merce presso il cliente. La corrispondenza
 // vale solo dove l'operatore ha dichiarato quello specifico movimento.
 const operation=(id,op)=>{const c=map.get(id);return op==='consegna_pieno'&&c?.operazioni.includes('scarico_pieno')?'scarico_pieno':op==='riconsegna_vuoto'&&c?.operazioni.includes('scarico_vuoto')?'scarico_vuoto':op;};
 const role=(loc,op,t)=>{const c=map.get(loc?.id);return !!c&&c.operazioni.includes(operation(loc.id,op,t))&&(c.tipo==='dryport'&&loc.tipo==='terminal_esterno'&&op==='consegna_pieno'||c.tipo==='terminal_vuoti'&&loc.tipo==='deposito'&&op==='ritiro_vuoto'&&typeof t?.data==='string'&&t.data>=c.operazioniDal);};
 const check=(id,op,a,b,t)=>{
  const l=env.loc[id];if(!structure(l)||mags.has(id))return null;
  const c=map.get(id);if(!c)return {code:'CALENDARIO_IDENTITA_DA_VERIFICARE73',reason:'Struttura non associata al calendario: '+l.nome};
  if(c.compagnia&&eqName(t?.compagnia)!==eqName(c.compagnia))return {code:'CALENDARIO_COMPAGNIA_DA_VERIFICARE73',reason:l.nome+': compagnia non confermata nel calendario'};
  if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||b<a||Math.floor(a/1440)!==Math.floor(b/1440))return {code:'CALENDARIO_ORARIO_DA_VERIFICARE73',reason:'Finestra operativa non valida: '+l.nome};
  const day=Math.floor(a/1440),data=new Date(day*86400000).toISOString().slice(0,10),r=verificaCalendarioTerminal73({id:c.id,operazione:operation(id,op,t),data,ingresso:hhmm(a-day*1440),uscita:hhmm(b-day*1440)});
  if(r.stato!=='compatibile_orario_ordinario')return {code:r.stato==='fuori_orario'?'CALENDARIO_FUORI_ORARIO73':'CALENDARIO_DA_VERIFICARE73',reason:l.nome+': '+r.motivo+(r.orario?' ('+r.orario+')':'')};
  // Existing local/manual closures remain binding; the declared ordinary
  // hours never overwrite them or authorise a booking.
  const allDay=Object.keys(l.orari??{}).length===1&&JSON.stringify(l.orari['*'])==='[[0,1440]]';
  const extra=!!(l.chiusure?.length||l.straordinarie?.length||l.ultimoIngresso);
  if((!allDay&&l.orari)||extra){const manual=l.orari?l:{...l,orari:{'*':[[0,1440]]}};for(let m=a;m<=b;m++){const o=isOpen(manual,m);if(!o.ok)return {code:'CALENDARIO_CHIUSURA_LOCALE73',reason:l.nome+': '+o.why};}}
  return null;
 };
 // Project only declared days onto a copy for the existing gate and
 // stress checks. The callback also verifies the original manual calendar,
 // so this projection cannot relax a pre-existing closure or pause.
 const loc=Object.fromEntries(Object.entries(env.loc).map(([id,l])=>{const c=map.get(id);if(!c)return [id,l];
   const orari={};for(const [d,ore] of Object.entries(c.orari)){const [a,b]=ore.split('-').map(pt),prev=l.orari?.[d]??l.orari?.['*'];orari[d]=prev?prev.map(([x,y])=>[Math.max(x,a),Math.min(y,b)]).filter(([x,y])=>x<y):[[a,b]];}
   return [id,{...l,orari}];}));
 return {...env,loc,locations:(env.locations??Object.values(env.loc)).map(l=>loc[l.id]??l),calendarioTerminal73:Object.freeze({check,role})};
}
