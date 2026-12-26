import fs from 'node:fs';
import assert from 'node:assert/strict';
import {rng,parseTime} from '../engine.js';
import {fixtureGiornataMista73 as fixture,opzioniRobusteFixture73 as options,dichiarazioneOrdineFixture73 as ordineFixture,dichiarazioneLibertaPausaFixture73 as libera} from '../prototipi/giornata-mista73/fixture.mjs';
import {valutaGiornataMista73 as v} from '../giornataMista73.mjs';
import {revisioneRobustaMista73 as robust} from '../robustaMista73.mjs';
import {confrontoMista73 as compare} from "../confrontoMista73.mjs";
import {revisioneAnticipoMista73 as advance} from "../anticipoMista73.mjs";
import {revisionePausaFlessibileMista73 as flexible} from "../pausaFlessibileMista73.mjs";
const N=400,rows=[],tot={candidati:0,assenti:0,fissi:0,flessibili:0,iniziali:0,finali:0,recuperati:0,navettaPrima:0,clientePrima:0,quoteNote:0,quoteIgnote:0,compensiNotiCents:0,guidaMin:0,impegnoMin:0,vuotoMin:0,stressCompatibili:0,stressConfermati:0,robusti:0,robustiRecuperati:0,stressQuotaIgnote:0,robusti112:0,recuperatiOrdine112:0,soloNominali112:0,stressQuotaIgnote112:0,robusti113:0,soloNominali113:0,diagnosi113:0,anticipoMassimoZero113:0,anticipoImpossibile113:0,intervalloVuoto113:0,pausaSlitta113:0,robusti114:0,pausaRecuperati114:0,soloNominali114:0,stressQuotaIgnote114:0,attestazioni114:0,sabati:0},motivi={},motiviStress={},motiviResidui111={},motiviResidui112={},alternative112={},slittamentoPausa113={},datiNecessari113={},esitiPausa114={},slittamentoPausa114={};
const compat=r=>r.stato==='compatibile_stima';
for(let i=0;i<N;i++){
 const seed=94000+i,r=rng(seed),sabato=i%23>=21,data=sabato?'2027-01-16':'2027-01-13',row=Object.fromEntries(Object.keys(tot).map(k=>[k,0]));row.seed=seed;row.sabati=sabato?1:0;
 const choose=a=>a[Math.floor(r()*a.length)],range=(a,b)=>a+Math.floor(r()*(b-a+1));
 for(let j=0;j<25;j++){
  const id='M'+i+'-'+j,autista='D'+(j+1),prefer=r()<.5?'navetta_cliente':'cliente_navetta',flex=r()<.45,assente=r()<.08,servizioMin=r()<.15?240:range(30,120),tragitti=Array.from({length:4},()=>range(10,40)),tariffaCents=r()<.08?null:choose([2000,2500,3000]),oraM=choose(['07:15','07:30','07:45','08:00']),oraP=choose(['13:15','13:30','14:00']),revoca=r()<.06,mancaPausa=r()<.10,impegno=r()<.08,late=r()<.08;
  const create=(ordine,stress=false)=>{
   const x=fixture({id,autista,data,ordine,clienteOra:ordine==='navetta_cliente'?oraP:oraM,servizioMin,tragitti:stress?tragitti.map(m=>Math.ceil(m*1.25)):tragitti,tariffaCents,assente,pausa:!mancaPausa,profiloPercorrenza:stress?'stress25':'dichiarato'});
   if(revoca)x.provaCliente.ritiro.stato='attesa';
   if(impegno)x.impegni=[{autista,data,da:'12:00',a:'12:30',verificato:true}];
   if(late){x.disponibilita[0].stato=assente?'assente':'parziale';x.disponibilita[0].finestre=[['09:00','18:00']];}
   return x;
  };
  const x=create(prefer),before=JSON.stringify(x),a=v(x);assert.equal(JSON.stringify(x),before);
  let b=a,used=prefer;if(!compat(a)&&flex){const alt=prefer==='navetta_cliente'?'cliente_navetta':'navetta_cliente',q=v(create(alt));if(compat(q)){b=q;used=alt;row.recuperati++;}}
  row.candidati++;row[flex?'flessibili':'fissi']++;if(assente)row.assenti++;if(compat(a))row.iniziali++;
  assert.equal(a.assegna,false);assert.equal(b.assegna,false);assert.ok(!compat(a)||compat(b));if(!flex)assert.equal(used,prefer);
  if(compat(b)){
   assert.ok(!assente&&!revoca&&!mancaPausa&&!late&&!impegno&&!sabato);assert.equal(b.includeNelPiano,false);assert.equal(b.pausaMin,45);assert.equal(b.impegnoMin,b.lavoroMin+b.pausaMin);assert.ok(b.guidaMin<=600);assert.ok(parseTime(b.inizio)>=420&&parseTime(b.fine)<=1080);
   assert.equal(b.compensoCents,tariffaCents==null||b.compensoNavettaCents==null?null:tariffaCents+b.compensoNavettaCents);
   row.finali++;row[used==='navetta_cliente'?'navettaPrima':'clientePrima']++;row.guidaMin+=b.guidaMin;row.impegnoMin+=b.impegnoMin;row.vuotoMin+=b.vuotoMin;
   if(b.compensoCents==null)row.quoteIgnote++;else{row.quoteNote++;row.compensiNotiCents+=b.compensoCents;}
  }else motivi[b.motivo]=(motivi[b.motivo]??0)+1;
  const s=v(create(used,true));
  if(compat(b)){
   const q=create(used),auth=options(q,{appuntamenti:(seed+j)%3===0,pause:(seed+j)%4!==0});
   const original=JSON.stringify(q),z=robust(q,auth);
   assert.equal(JSON.stringify(q),original);assert.equal(z.nominale.compensoCents,b.compensoCents);
   assert.ok(!compat(s)||z.robusta);assert.equal(z.assegna,false);
   if(z.robusta){row.robusti++;if(z.alternativa)row.robustiRecuperati++;if(z.stress.compensoCents==null)row.stressQuotaIgnote++;}
   if(!z.robusta){const m=z.stressBase?.motivo??'NON_IDENTIFICATO';motiviResidui111[m]=(motiviResidui111[m]??0)+1;}
   const y=create(used==='navetta_cliente'?'cliente_navetta':'navetta_cliente'),alt=ordineFixture(q,y,flex,options(y,{appuntamenti:(seed+j)%3===0,pause:(seed+j)%4!==0}));
   const k=compare(q,auth,alt);
   assert.equal(k.baseNominale.compensoCents,b.compensoCents);assert.ok(!z.robusta||k.priorita==='robusta');assert.equal(k.assegna,false);assert.equal(JSON.stringify(q),original);
   if(k.alternativaOrdine){assert.ok(flex);row.recuperatiOrdine112++;}
   if(k.priorita==='robusta'){row.robusti112++;if(k.revisione.stress.compensoCents==null)row.stressQuotaIgnote112++;}else{row.soloNominali112++;const m=k.motivoStress??'NON_IDENTIFICATO';motiviResidui112[m]=(motiviResidui112[m]??0)+1;}
   if(!z.robusta)alternative112[k.esitoAlt]=(alternative112[k.esitoAlt]??0)+1;
   const a113=advance(q,auth,alt,[]);
   assert.equal(a113.priorita,k.priorita);assert.equal(a113.baseNominale.compensoCents,b.compensoCents);
   if(a113.priorita==='robusta')row.robusti113++;else{
     row.soloNominali113++;const d=a113.diagnosiAnticipo;
     if(d){row.diagnosi113++;if(d.anticipoMassimoTeoricoMin===0)row.anticipoMassimoZero113++;if(d.anticipoImpossibileAperturaOFascia)row.anticipoImpossibile113++;if(d.intervalloNecessarioVuoto)row.intervalloVuoto113++;
     if(d.slittamentoPausaMin>0)row.pausaSlitta113++;if(d.motivo==='PAUSA_NON_COMPATIBILE73'){const m=d.slittamentoPausaMin;slittamentoPausa113[m]=(slittamentoPausa113[m]??0)+1;}
     datiNecessari113[d.motivo]=(datiNecessari113[d.motivo]??0)+1;}
   }
   // Sensitivity scenario: explicit conditional yard freedom is added to the
   // same nominal candidate as a synthetic declaration only, not inferred.
   const proof=libera(q,{offerta:a113.priorita==='solo_nominale'&&a113.motivoStress==='PAUSA_NON_COMPATIBILE73'});
   if(proof)row.attestazioni114++;
   const w=flexible(q,auth,alt,[],proof);
   assert.equal(w.baseNominale.compensoCents,b.compensoCents);assert.equal(JSON.stringify(w.baseNominale),JSON.stringify(b));assert.equal(w.assegna,false);
   if(w.priorita==='robusta'){row.robusti114++;if(w.revisione.stress.compensoCents==null)row.stressQuotaIgnote114++;}
   else row.soloNominali114++;
   if(w.esitoPausa==='robusta'){row.pausaRecuperati114++;assert.ok(proof);assert.equal(w.revisione.stress.viaggio,q.viaggio.id);const s=parseTime(w.pausaFlessibile.stress.da)-parseTime(w.pausaFlessibile.nominale.da);slittamentoPausa114[s]=(slittamentoPausa114[s]??0)+1;}
   if(a113.priorita==='solo_nominale')esitiPausa114[w.esitoPausa]=(esitiPausa114[w.esitoPausa]??0)+1;



  }assert.equal(s.assegna,false);if(compat(s)){row.stressCompatibili++;if(compat(b))row.stressConfermati++;}else motiviStress[s.motivo]=(motiviStress[s.motivo]??0)+1;
 }
 assert.equal(row.finali-row.iniziali,row.recuperati);rows.push(row);for(const k of Object.keys(tot))tot[k]+=row[k];
}
assert.equal(tot.candidati,10000);assert.equal(tot.finali-tot.iniziali,tot.recuperati);assert.equal(tot.quoteNote+tot.quoteIgnote,tot.finali);
const result={tipo:'simulazione sintetica',giornate:N,autisti:25,tot,motivi,motiviStress,motiviResidui111,motiviResidui112,alternative112,slittamentoPausa113,datiNecessari113,esitiPausa114,slittamentoPausa114,rows};fs.writeFileSync(process.argv[2]??'/tmp/mista73.json',JSON.stringify(result,null,2));console.log(JSON.stringify({tot,motivi,motiviStress,motiviResidui111,motiviResidui112,alternative112,slittamentoPausa113,datiNecessari113,esitiPausa114,slittamentoPausa114},null,2));
