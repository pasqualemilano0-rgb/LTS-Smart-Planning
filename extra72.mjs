/** Fase 6.1 — extra di proposta, in centesimi. Non legge né ricalcola
 * il Registro Viaggi: le righe congelate rimangono opache. Nessun extra
 * implicito per giorno, tariffa, cliente o tipo di viaggio.
 *
 * extraDettaglio sul viaggio e statoExtraGiornaliero richiedono evidenza;
 * le regole sono per codice + cliente/sede/servizio operativo/data.
 * Il legacy extraCents continua a funzionare quando il dettaglio manca,
 * ma non può essere sommato a un nuovo dettaglio di origine incerta. */
import { parseTime,dayIndex,dayToDate } from './engine.js';
export const EXTRA_ATTIVI72=Object.freeze(['facchinaggioBilico','facchinaggioReefer','adr','pernotto','sabatoPorto','sabatoTrasferta','preOrario']);
const active=new Set(EXTRA_ATTIVI72),dailyCode='sabatoTrasferta';
const meta=r=>r?.verificato===true&&typeof r.fonte==='string'&&r.fonte.trim()&&typeof r.rilevatoIl==='string'&&Number.isFinite(Date.parse(r.rilevatoIl));
const cents=x=>Number.isSafeInteger(x)&&x>=0?x:null;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const dayKey=r=>JSON.stringify([r.autista,r.data]);
const isSaturday=data=>new Date(data+'T00:00:00Z').getUTCDay()===6;
function sum(xs){let n=0;for(const x of xs){if(cents(x)==null)return null;n+=x;if(!Number.isSafeInteger(n))throw Error('Totale extra oltre precisione in centesimi');}return n;}
function setVoce(v,stato,amount,reason){v.stato=stato;v.cents=amount;if(reason)v.motivo=reason;}

/** Applies only to new rows carrying an explicit verified selection.
 * rows is the local ledger, built by calcolaEconomia72, never caller data.
 * risolvi uses the same specificity/conflict/validity resolver as fares. */
export function applicaExtra72({rows,T,regoleExtra,statoExtraGiornaliero,oggi,chiave,risolvi,issue}){
  if(![...rows.values()].some(r=>!r.congelato&&Object.hasOwn(T.get(r.id),'extraDettaglio')))return;
  if(!Array.isArray(regoleExtra)||!Array.isArray(statoExtraGiornaliero))throw Error('Configurazione extra non valida');
  const ids=new Set(),byCode=new Map();
  for(const rule of regoleExtra){
    if(typeof rule?.id!=='string'||!rule.id.trim()||ids.has(rule.id)||!active.has(rule.codice))throw Error('Regola extra non valida o duplicata');
    ids.add(rule.id);const list=byCode.get(rule.codice)??[];list.push(rule);byCode.set(rule.codice,list);
  }
  const daily=new Map(),opaque=new Set(),frozen=new Set(),invalid=new Set(),resolved=[];
  const flags=new Map();
  for(const s of statoExtraGiornaliero){if(s?.codice!==dailyCode||typeof s.autista!=='string'||!s.autista.trim()||dayIndex(s.data)==null||dayToDate(dayIndex(s.data))!==s.data)throw Error('Stato extra giornaliero non valido');const k=dayKey(s),g=flags.get(k)??[];g.push(s);flags.set(k,g);}
  for(const r of rows.values()){
    const t=T.get(r.id),k=dayKey(r);
    if(r.congelato){frozen.add(k);continue;}
    if(!Object.hasOwn(t,'extraDettaglio')){if(r.extraCents!==0)opaque.add(k);continue;}
    r.extraVoci=[];
    const d=t.extraDettaglio;
    if(r.extraCents!==0||!meta(d)||!Array.isArray(d.servizi)||d.servizi.some(x=>typeof x!=='string'||!active.has(x))){
      r.extraCents=null;issue(r,'EXTRA_DETTAGLIO_DA_VERIFICARE');invalid.add(k);continue;
    }
    resolved.push(r);
    for(const codice of [...new Set(d.servizi)].sort(cmp)){
      const v={codice,stato:'da_verificare',cents:null};r.extraVoci.push(v);
      // Historical selection outside Saturday is preserved in frozen
      // snapshots. A new Saturday benefit outside Saturday is not assumed.
      if((codice==='sabatoPorto'||codice===dailyCode)&&!isSaturday(r.data)){
        setVoce(v,'da_verificare',null,'EXTRA_SABATO_GIORNO_DA_VERIFICARE');issue(r,v.motivo);continue;
      }
      const result=risolvi(byCode.get(codice)??[],chiave(t)),value=result.stato==='ok'?cents(result.regola.extraCents):null;
      if(codice!==dailyCode){
        setVoce(v,value==null?'da_verificare':'programmato',value,value==null?'IMPORTO_EXTRA_DA_VERIFICARE':null);
        if(v.motivo)issue(r,v.motivo);
      }else{
        const g=daily.get(k)??[];g.push({r,t,v,value});daily.set(k,g);
      }
    }
  }
  for(const [k,g]of daily){
    const records=flags.get(k)??[],states=new Set(records.map(s=>s.stato));
    const valid=records.every(meta)&&states.size<=1&&[...states].every(s=>s==='nessuna'||s==='contabilizzata');
    const fail=reason=>{for(const {r,v}of g){setVoce(v,'da_verificare',null,reason);issue(r,reason);}};
    // Opaque aggregate draft extras may already include the allowance.
    // Unknown selections on another row cannot be treated as no allowance.
    if(!valid||opaque.has(k)||invalid.has(k)){fail('EXTRA_GIORNALIERO_DA_VERIFICARE');continue;}
    if(states.has('contabilizzata')){for(const {v}of g)setVoce(v,'gia_contabilizzato',0);continue;}
    if(!states.has('nessuna')&&(frozen.has(k)||g[0].r.data<=oggi)){fail('EXTRA_GIORNALIERO_DA_VERIFICARE');continue;}
    // Planned rows have no historical creation-order pricing authority.
    // Equal known amounts permit deterministic attribution, conflicting
    // or missing ones require a human economic decision (no min/max).
    if(g.some(x=>x.value==null)||new Set(g.map(x=>x.value)).size!==1){fail('IMPORTO_EXTRA_GIORNALIERO_DA_VERIFICARE');continue;}
    g.sort((a,b)=>(parseTime(a.t.ora)??Infinity)-(parseTime(b.t.ora)??Infinity)||cmp(a.r.id,b.r.id));
    const first=g[0];
    setVoce(first.v,'programmato',first.value);
    for(const {v}of g.slice(1)){setVoce(v,'incluso_giornaliero',0);v.viaggioAccreditato=first.r.id;}
  }
  for(const r of resolved)r.extraCents=sum(r.extraVoci.map(v=>v.cents));
}
