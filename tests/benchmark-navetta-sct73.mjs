import fs from 'node:fs';
import assert from 'node:assert/strict';
import {rng,parseTime} from '../engine.js';
import {stimaVisitaSct73} from '../tempiTerminal73.mjs';
import {scegliNavettaSct73,quoteNavetteSct73,stimaPercorrenzaNavettaSct73,stimaPiazzaleNavetta73} from '../navettaSct73.mjs';
import {fixtureNavettaSct73 as fixture} from '../prototipi/navetta-sct73/fixture.mjs';
const hm=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const profilo=process.argv[3]??'fixture';assert.ok(['fixture','dichiarato','stress25'].includes(profilo));const profiloPiazzale=process.argv[4]??'fixture';assert.ok(['fixture','dichiarato','attesa10'].includes(profiloPiazzale));
const calendarioPiazzale=process.argv[5]??'fixture';assert.ok(['fixture','dichiarato'].includes(calendarioPiazzale));
const quotaMattinaSct=process.argv[6]??'fixture';assert.ok(['fixture','confermata'].includes(quotaMattinaSct));
const N=400,rows=[],tot={candidati:0,gateCompatibili:0,prima:0,dopo:0,recuperate:0,fisse:0,flessibili:0,assenti:0,quotaPrima:0,quotaDopo:0,quotaIgnotePrima:0,quotaIgnoteDopo:0,feriali:0,sabati:0,ferialiCompatibili:0,sabatiCompatibili:0},motivi={};
let esempio=null;
for(let i=0;i<N;i++){
 const seed=92000+i,r=rng(seed),sabato=i%23>=21,data=sabato?'2027-01-16':'2027-01-13',d={seed,sabato,candidati:25,gateCompatibili:0,prima:0,dopo:0,recuperate:0,fisse:0,flessibili:0,assenti:0,quotaPrima:0,quotaDopo:0,quotaIgnotePrima:0,quotaIgnoteDopo:0},before=[],after=[];
 const range=(a,b)=>a+Math.floor(r()*(b-a+1));
 for(let j=1;j<=25;j++){
  const autista='D'+String(j).padStart(2,'0'),id='NAV-'+i+'-'+j,fascia=r()<.65?'M':'P',start=(fascia==='M'?330:690)+range(0,8)*15,partenza=hm(start),andataFixture=range(42,85),ritornoFixture=range(42,85),preparazioneFixture=range(5,20),consegnaFixture=range(5,20),assente=r()<.08,flessibile=r()<.60,cutoff=sabato?'13:00':r()<.12?'11:00':'18:00',impegni=r()<.25?[{autista,data,da:fascia==='M'?'11:30':'16:30',a:fascia==='M'?'12:45':'18:00',verificato:true}]:[];
  const stima=profilo==='fixture'?null:stimaPercorrenzaNavettaSct73({data,corridoio:'napoli_salerno',profilo}),andata=stima?.andataMin??andataFixture,ritorno=stima?.ritornoMin??ritornoFixture;
  const piazzale=profiloPiazzale==='fixture'?null:stimaPiazzaleNavetta73({data,citta:'Napoli',profilo:profiloPiazzale}),preparazione=piazzale?.preparazioneMin??preparazioneFixture,consegna=piazzale?.consegnaMin??consegnaFixture;
  const options=flessibile?[hm(fascia==='M'?360:720),hm(fascia==='M'?390:735),hm(fascia==='M'?405:750)]:[];
  const x=fixture({data,partenza,andata:andataFixture,ritorno:ritornoFixture,profiloPercorrenza:profilo,profiloPiazzale,calendarioPiazzale,quotaMattinaSct,autista,id,fascia,flessibile,alternative:options,assente,impegni,cutoff,preparazione:preparazioneFixture,consegna:consegnaFixture});
  if(r()<.10){x.disponibilita[0].stato='parziale';x.disponibilita[0].finestre=[['10:00','18:00']];}
  if(r()<.05)x.richiesta.ritiro.stato='attesa';
  const base=stimaVisitaSct73({data,ingresso:hm(start+preparazione+andata),consegna:'scarico_pieno',ritiro:'ritiro_vuoto',stessaVisita:true});
  if(base.stato==='compatibile_orario_ordinario')d.gateCompatibili++;
  const raw=JSON.stringify(x),p=scegliNavettaSct73(x);assert.equal(JSON.stringify(x),raw);assert.equal(p.proposta.assegna,false);assert.equal(p.originale.assegna,false);
  const a=p.originale.stato==='compatibile_stima',b=p.proposta.stato==='compatibile_stima';if(assente)assert.equal(b,false);
  if(!flessibile)assert.equal(p.spostata,false);
  assert.ok(!a||b);if(p.spostata){assert.ok(!a&&b&&flessibile&&options.includes(p.proposta.partenza));assert.equal(p.proposta.compensoCents,1500);}
  if(b){assert.equal(p.proposta.guidaMin,andata+ritorno);assert.equal(p.proposta.impegnoMin,andata+ritorno+180+preparazione+consegna);assert.equal(p.proposta.minutiSct,180);assert.equal(p.proposta.intermedio,null);assert.equal(parseTime(p.proposta.uscita)-parseTime(p.proposta.ingresso),180);assert.ok(parseTime(p.proposta.uscita)<=parseTime(cutoff));if(sabato)assert.ok(parseTime(p.proposta.uscita)<=780);if(calendarioPiazzale==='dichiarato'){assert.ok(parseTime(p.proposta.partenza)>=420);assert.ok(parseTime(p.proposta.fine)<=(sabato?780:1080));}}
  if(a){d.prima++;if(p.originale.compensoCents==null)d.quotaIgnotePrima++;}
  if(b){d.dopo++;if(p.proposta.compensoCents==null)d.quotaIgnoteDopo++;}
  if(p.spostata)d.recuperate++;if(flessibile)d.flessibili++;else d.fisse++;if(assente)d.assenti++;
  if(!b)motivi[p.proposta.motivo]=(motivi[p.proposta.motivo]??0)+1;
  before.push({richiesta:x.richiesta,esito:p.originale});after.push({richiesta:x.richiesta,esito:p.proposta});
  if(!esempio&&p.spostata&&!sabato&&fascia==='M')esempio={seed,autista,inizioOriginario:partenza,nuovo:p.proposta,percorrenze:{andata,ritorno,preparazione,consegna},id};
 }
 const a=quoteNavetteSct73(before),b=quoteNavetteSct73(after);assert.ok(a.ok&&b.ok);d.quotaPrima=a.compensoCents;d.quotaDopo=b.compensoCents;assert.equal(d.dopo-d.prima,d.recuperate);rows.push(d);
 for(const k of Object.keys(d).filter(k=>!['seed','sabato'].includes(k)))tot[k]+=d[k];
 tot[sabato?'sabati':'feriali']++;tot[sabato?'sabatiCompatibili':'ferialiCompatibili']+=d.dopo;
}
assert.equal(tot.candidati,10000);assert.equal(tot.recuperate,tot.dopo-tot.prima);
const summary={tipo:'simulazione sintetica',...(profilo==='fixture'?{}:{profilo}),...(profiloPiazzale==='fixture'?{}:{profiloPiazzale}),...(calendarioPiazzale==='fixture'?{}:{calendarioPiazzale}),...(quotaMattinaSct==='fixture'?{}:{quotaMattinaSct}),giornate:N,autisti:25,tot,motivi,esempio,rows};fs.writeFileSync(process.argv[2]??'/tmp/navetta-sct73.json',JSON.stringify(summary,null,2));
console.log(JSON.stringify({tot,motivi,esempio},null,2));
