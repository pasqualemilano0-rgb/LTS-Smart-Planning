/** Synthetic demo only; never reads observed operational files. */
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {CAMPI65} from '../qualita65.mjs';
export function demo66(){
 const cohorte='DEMO_SINTETICO_25',data='2026-11-16',giorno=data+'T08:00:00+01:00';
 const add=(start,minutes)=>new Date(Date.parse(start)+minutes*60000).toISOString();
 const manifest={versione:1,tipoDati:'sintetici',cohorte,dal:data,al:data,fonte:'fixture sintetica dichiarata',estrattoIl:'2026-11-17T12:00:00+01:00',universoRichiesteCompleto:true,evidenzaUniverso:'50 richieste sintetiche create dal generatore',richiesteAttese:50,autistiAttesi:25};
 const osservazioni=[],aa=[],bb=[];
 for(let i=0;i<50;i++){
  const id='V'+String(i+1).padStart(3,'0'),autista='D'+String(i%25+1).padStart(2,'0'),start=add(giorno,i<25?0:240),eff=add(start,i%7*5),end=add(eff,100+i%4*10),unknown=i%11===0;
  osservazioni.push({idViaggio:id,autista,data,esito:'completato',ritiroPrevisto:start,ritiroEffettivo:unknown?null:eff,fineEffettiva:end,minutiVuoto:i%9===0?null:20+i%15,minutiCarico:50,minutiAttesa:20,minutiServizio:30,compensoCents:2000,fonte:'fixture sintetica',rilevatoIl:'2026-11-17T10:00:00+01:00',verificato:true});
  const a={idViaggio:id,autista,data,ritiroPrevisto:start,inizioPrevisto:start,finePrevista:add(start,100),minutiVuotoPrevisti:20,compensoPrevistoCents:2000};
  aa.push(a);bb.push({...a,autista:i%5===0?'D'+String((i+1)%25+1).padStart(2,'0'):autista,inizioPrevisto:add(start,10),finePrevista:add(start,115),minutiVuotoPrevisti:25});
 }
 const snap=(id,viaggi)=>({versione:1,cohorte,idPiano:id,generatoIl:'2026-11-15T17:00:00+01:00',viaggi});
 return {manifest,osservazioni,pianoA:snap('A',aa),pianoB:snap('B',bb),tolleranzaMin:15};
}
if(process.argv[1]&&import.meta.url===new URL('file://'+resolve(process.argv[1])).href){
 if(!process.argv[2])throw Error('Passare directory destinazione esplicita');
 const out=resolve(process.argv[2]),d=demo66();mkdirSync(out,{recursive:true});
 for(const k of ['manifest','pianoA','pianoB'])writeFileSync(out+'/'+k+'.json',JSON.stringify(d[k],null,2)+'\n');
 const cell=x=>x==null?'':String(x).replaceAll('"','""');
 writeFileSync(out+'/osservazioni.csv',CAMPI65.join(';')+'\n'+d.osservazioni.map(r=>CAMPI65.map(k=>'"'+cell(r[k])+'"').join(';')).join('\n')+'\n');
}
