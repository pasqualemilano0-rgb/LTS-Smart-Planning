import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, makeEnv, dayIndex, normalizeTrip, evaluate, rng } from '../engine.js';
import { giornataDisponibile, giornateUtili72, controllaSequenza72, valutaDisponibilita72, storicoDaViaggi72, confermabile72 } from '../disponibilita72.mjs';
const data='2027-01-12', now='2027-01-12T10:00:00Z', D=dayIndex(data)*1440;
const meta={verificato:true,fonte:'dichiarazione operatore sintetica',rilevatoIl:now};
const d={id:'D1',base:'B',formati:['40'],compagnie:['MSC'],semirimorchio:false};
const env=makeEnv(['B','N','C','S'].map(id=>({id,nome:id,tipo:id==='C'?'cliente':id==='B'?'deposito':'porto',orari:{'*':[[0,1440]]}})),Object.fromEntries(['B','N','C','S'].map(a=>[a,Object.fromEntries(['B','N','C','S'].map(b=>[b,a===b?0:30]))])));
const cfg={...DEFAULTS,portService:0};const O={env,cfg};
const T=(ora='10:00',extra={})=>({id:'s',cliente:'UNO',tipo:'sgancio',operazione:'scarico',ritiro:'N',destinazione:'C',compagnia:'MSC',formato:'40',ora,data,valore:null,...extra});
const W=(stato,finestre,extra={})=>({autista:d.id,data,stato,finestre,...meta,...extra});
const H=(da,a,tipo,extra={})=>({autista:d.id,da:D+da,a:D+a,tipo,...meta,...extra});
const check=(trips,opts={},driver=d)=>valutaDisponibilita72(driver,trips,{...O,...opts});
const blocked=(r,c)=>{assert.equal(r.fattibile,false);assert.equal(r.stato,'non_disponibile');assert.ok(r.blocchi.some(b=>b.codice===c),JSON.stringify(r.blocchi));assert.equal(confermabile72(r,true),false);};
const warn=(r,c)=>{assert.equal(r.fattibile,true);assert.equal(r.stato,'da_verificare');assert.ok(r.avvisi.some(a=>a.codice===c),JSON.stringify(r.avvisi));assert.equal(confermabile72(r),false);assert.equal(confermabile72(r,true),true);};
const fake=(from,to,kind='guida-carico')=>({ok:true,duties:[{start:D+from,end:D+to}],seg:[{from:D+from,to:D+to,k:kind}]});
const history=(ev,storico,extra={})=>controllaSequenza72(d,ev,{cfg,storico,...extra});

test('assenza dichiarata esclude anche da giornate utili e media, senza cancellare viaggi',()=>{
  const ds=[data,'2027-01-13','2027-01-14'];const driver={...d,indisponibile:[data]};
  const r=giornateUtili72(driver,[...ds,data],{disponibilita:[W('disponibile',null,{data:ds[1]})]});
  assert.deepEqual(r.assenze,[data]);assert.deepEqual(r.disponibili,[ds[1]]);assert.deepEqual(r.daVerificare,[ds[2]]);assert.equal(r.utiliCerti,1);assert.equal(r.utiliPotenziali,2);
  blocked(check([T()],{},driver),'ASSENTE');
});
test('assenza comunicata prevale su disponibilità positiva, nessuna deroga manuale',()=>{
  blocked(check([T()],{disponibilita:[W('assente'),W('disponibile')]}),'ASSENTE');
});
test('assenza non verificata resta informativa (non esclude)',()=>warn(check([T()],{disponibilita:[W('assente',null,{verificato:false})]}),'DISPONIBILITA_DA_VERIFICARE'));
test('nessuna disponibilità dichiarata: avviso con conferma esplicita, non blocco',()=>warn(check([T()]),'DISPONIBILITA_DA_VERIFICARE'));
test('inizio alle 10:00: appuntamento 10:00 richiederebbe 30 minuti di guida prima',()=>blocked(check([T('10:00')],{disponibilita:[W('parziale',[['10:00','18:00']])]}),'FUORI_DISPONIBILITA'));
test('partenza 10:00 e arrivo 10:30: ammessa, ore pregresse ancora da verificare',()=>{
  const r=check([T('10:30')],{disponibilita:[W('parziale',[['10:00','18:00']])]});warn(r,'ORE_PREGRESSE_DA_VERIFICARE');assert.equal(r.ev.duties[0].start,D+600);
});
test('fine turno oltre la fascia è esclusa anche se ritiro in fascia',()=>blocked(check([T('10:30')],{disponibilita:[W('parziale',[['10:00','11:00']])]}),'FUORI_DISPONIBILITA'));
test('finestre disgiunte: non unire impegno attraverso intervallo indisponibile',()=>blocked(check([T('10:30')],{disponibilita:[W('parziale',[['09:30','10:45'],['11:00','12:00']])]}),'FUORI_DISPONIBILITA'));
test('vincoli noti si intersecano e non si estendono',()=>{
  const r=giornataDisponibile(d,data,{disponibilita:[W('parziale',[['08:00','12:00'],['11:00','16:00']]),W('parziale',[['10:00','18:00']]),W('disponibile')]});assert.deepEqual(r.finestre,[[600,960]]);assert.equal(r.minutiDisponibili,360);
});
test('finestra invalida o data errata: segnalazione e nessuna assenza inventata',()=>{
  warn(check([T()],{disponibilita:[W('parziale',[['18:00','09:00']])]}),'DISPONIBILITA_DA_VERIFICARE');assert.throws(()=>giornataDisponibile(d,'2027-02-30'),/Data/);
});
test('impegno che attraversa la mezzanotte rispetta anche la disponibilità del giorno successivo',()=>{
  const ev=fake(1430,1460);const r=history(ev,[],{disponibilita:[W('disponibile'),W('assente',null,{data:'2027-01-13'})]});blocked(r,'FUORI_DISPONIBILITA');
});
test('semirimorchio fisso blocca; sostituzione effettiva nella data consente',()=>{
  const driver={...d,semirimorchio:true};blocked(check([T()],{},driver),'SEMIRIMORCHIO');
  const sost={lista:[{autista:'D1',tipo:'semirimorchio',dal:data,al:data,valore:'no'}],anag:[driver]};warn(check([T()],{sost},driver),'ORE_PREGRESSE_DA_VERIFICARE');
});
test('forma e compagnia incompatibili note sono bloccanti; sconosciute non sono assenza',()=>{
  blocked(check([T()],{}, {...d,formati:['20']}),'COMPAT');blocked(check([T()],{}, {...d,compagnie:['ALTRO']}),'COMPAT');
  warn(check([T()],{}, {...d,formati:[],compagnie:[],semirimorchio:undefined}),'COMPATIBILITA_DA_VERIFICARE');
});
test('viaggio storico o annullato non è ripianificato',()=>blocked(check([T('10:00',{esec:'completato'})]),'STATO_VIAGGIO'));
test('storico mancante non equivale a zero ore',()=>warn(check([T()],{disponibilita:[W('disponibile')]}),'ORE_PREGRESSE_DA_VERIFICARE'));
test('conferma consentita solo con stato ok o esplicita se mancano dati',()=>{
  const w=dayIndex('2027-01-11'); const storico=[H((w-7)*1440-D,570,'riposo')];
  const r=check([T()],{disponibilita:[W('disponibile')],storico});assert.equal(r.stato,'ok');assert.equal(confermabile72(r),true);
  assert.equal(confermabile72(null,true),false);assert.equal(confermabile72({stato:'ok',fattibile:true,blocchi:[{}]},true),false);
});
test('sovrapposizione di attività pregressa nota, inclusa guida di avvicinamento',()=>blocked(check([T()],{storico:[H(575,595,'lavoro')]}),'ATTIVITA_PREGRESSA_SOVRAPPOSTA'));
test('impegno storico non verificato non blocca',()=>warn(check([T()],{storico:[H(575,595,'lavoro',{verificato:false})]}),'ORE_PREGRESSE_DA_VERIFICARE'));
test('limite di guida continua sommando guida reale e pianificata',()=>blocked(history(fake(600,680),[H(350,590,'guida')]),'GUIDA_CONTINUA'));
test('gap sufficientemente lungo per una pausa non viene chiamato violazione certa',()=>warn(history(fake(600,650),[H(300,550,'guida')]),'ORE_PREGRESSE_DA_VERIFICARE'));
test('guida giornaliera oltre limite massimo con pausa sufficiente ma non riposo giornaliero',()=>blocked(history(fake(900,990),[H(60,300,'guida'),H(360,640,'guida')]),'GUIDA_GIORNALIERA'));
test('impegno massimo pregresso e pianificato',()=>blocked(history(fake(1000,1050,'servizio'),[H(100,300,'lavoro'),H(600,750,'lavoro')]),'IMPEGNO_GIORNALIERO'));
test('tetto notturno con lavoro pregresso e futuro',()=>blocked(history(fake(650,700,'servizio'),[H(30,610,'lavoro')]),'LAVORO_NOTTURNO'));
test('guida settimanale con intervalli noti (limite configurato per isolare il ramo)',()=>blocked(history(fake(600,680),[H(-1400,-1200,'guida')],{cfg:{...cfg,weekDrive:250}}),'GUIDA_SETTIMANALE'));
test('lavoro settimanale totale in minuti unici',()=>blocked(history(fake(600,680,'servizio'),[H(-1400,-1200,'lavoro')],{cfg:{...cfg,maxWorkWeek:250}}),'LAVORO_SETTIMANALE'));
test('limite bisettimanale calcolato sul confine di lunedì',()=>blocked(history(fake(600,680),[H(-10000,-9800,'guida')],{cfg:{...cfg,fortnightDrive:250}}),'GUIDA_BISETTIMANALE'));
test('storico identico ripetuto e supplementi sovrapposti contati una volta',()=>{
  const s=H(-1400,-1300,'guida');const r=history(fake(600,680),[s,s,H(-1400,-1300,'lavoro')],{cfg:{...cfg,weekDrive:220,maxWorkWeek:220}});warn(r,'ORE_PREGRESSE_DA_VERIFICARE');assert.equal(r.orePerSettimana['2027-01-11'].guida,180);assert.equal(r.orePerSettimana['2027-01-11'].lavoro,180);
});
test('storico di altro autista non entra nei totali',()=>{
  const r=history(fake(600,680),[H(600,680,'guida',{autista:'D2'})]);warn(r,'ORE_PREGRESSE_DA_VERIFICARE');assert.equal(r.orePerSettimana['2027-01-11'].guida,80);
});
test('viaggio completato: orari epoch convertiti in minuti locali, occupazione non ore di guida',()=>{
  const t={autista:d.id,esec:'completato',tsIn:Date.parse('2027-01-12T08:30:00Z'),tsFine:Date.parse('2027-01-12T09:00:00Z')};
  const a=storicoDaViaggi72(d,[t],{osservatoIl:now});assert.equal(a.intervalli.length,1);assert.deepEqual([a.intervalli[0].da,a.intervalli[0].a,a.intervalli[0].tipo],[D+570,D+600,'occupato']);
  blocked(check([T()],{viaggiEseguiti:[t],osservatoIl:now}),'ATTIVITA_PREGRESSA_SOVRAPPOSTA');
});
test('viaggio in corso: solo occupazione nota fino alla rilevazione, fine ignota',()=>{
  const t={autista:d.id,esec:'in_viaggio',tsIn:Date.parse('2027-01-12T08:30:00Z')};const a=storicoDaViaggi72(d,[t],{osservatoIl:now});assert.equal(a.intervalli[0].a,D+660);assert.equal(a.avvisi.length,1);
  warn(check([T('13:00')],{viaggiEseguiti:[t],osservatoIl:now}),'ORE_PREGRESSE_DA_VERIFICARE');
});
test('manca inizio, fine futura o cambio ora: nessuna durata inventata',()=>{
  const t={autista:d.id,esec:'completato',tsFine:Date.parse('2027-01-12T09:00:00Z')};assert.equal(storicoDaViaggi72(d,[t],{osservatoIl:now}).intervalli.length,0);
  const dst={...t,tsIn:Date.parse('2026-10-25T00:30:00Z'),tsFine:Date.parse('2026-10-25T01:30:00Z')};assert.equal(storicoDaViaggi72(d,[dst],{osservatoIl:now}).intervalli.length,0);
});
test('assenza di dati da fonte non verificata non viene trasformata in certezza',()=>{
  const r=giornataDisponibile(d,data,{disponibilita:[W('disponibile',null,{rilevatoIl:'non valido'})]});assert.equal(r.finestre,null);assert.equal(r.stato,'da_verificare');
});
test('dati e piano non mutati, nessun accesso ad archivio o cloud',()=>{
  const trips=[T()],options={...O,disponibilita:[W('disponibile')],storico:[H(100,120,'guida')]};const before=JSON.stringify({d,trips,options});check(trips,options);assert.equal(JSON.stringify({d,trips,options}),before);
});
// Oracolo indipendente: per ogni minuto dell'impegno verifica la presenza
// nella finestra. Per 1000 scenari include partenze tardive e fine oltre fascia.
for(let batch=0;batch<10;batch++)test('oracolo finestre: 100 casi '+batch,()=>{
  const r=rng(219+batch);for(let n=0;n<100;n++){
    const a=120+Math.floor(r()*800),b=a+1+Math.floor(r()*300),x=120+Math.floor(r()*800),y=x+1+Math.floor(r()*300);
    const hm=m=>`${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
    const ev=fake(x,y,'servizio');const out=history(ev,[],{disponibilita:[W('parziale',[[hm(a),hm(b)]])]});
    const expected=Array.from({length:y-x},(_,i)=>x+i).every(m=>m>=a&&m<b);assert.equal(out.fattibile,expected);
  }
});
test('la sola occupazione storica non prova un turno continuo o ore di guida',()=>{
  const r=history(fake(1150,1180,'servizio'),[H(100,1050,'occupato')]);warn(r,'ORE_PREGRESSE_DA_VERIFICARE');
});
test('estensioni settimanali: limite aggiuntivo non superabile con conferma',()=>{
  const r=history(fake(800,900),[H(100,300,'guida'),H(360,580,'guida'),H(640,760,'guida')],{cfg:{...cfg,maxDrive:500,maxDriveExt:700,extPerWeek:0}});blocked(r,'ESTENSIONI_SETTIMANALI');
});
test('riposo ridotto/impegno esteso: durata certa delle attività',()=>{
  const r=history(fake(900,920,'servizio'),[H(100,200,'lavoro'),H(600,680,'lavoro')],{cfg:{...cfg,reducedPerWeek:0}});blocked(r,'RIPOSI_RIDOTTI');
});
test('rotazioni isolate rispettano finestre Fase 2 e ore pregresse vere',async()=>{
  const {candidatiRotazioni,proponiRotazioni}=await import('../rotazioni72.mjs');
  const s=T('10:00'),h=T('12:00',{id:'h',tipo:'diretto',recupero:true,ritiro:'C',destinazione:'S',riconsegna:'S'});
  assert.equal(candidatiRotazioni([s,h],[d],O).length,1);
  assert.equal(candidatiRotazioni([s,h],[d],{...O,disponibilita:[W('parziale',[['10:00','18:00']])]}).length,0);
  assert.equal(candidatiRotazioni([s,h],[d],{...O,storico:[H(575,595,'lavoro')]}).length,0);
  const trips=[s,h].map(normalizeTrip),p={byDriver:[{driver:d,trips,ev:evaluate(d,trips,env,cfg)}],unassigned:[]};
  assert.equal(proponiRotazioni(p,{...O,disponibilita:[W('assente')]}).ok,false);
});
test('oracolo indipendente dei totali per settimana: 200 storici con duplicati e confini lunedì',()=>{
  const r=rng(60);const monday=D-1440;
  for(let i=0;i<200;i++){
    const source=Array.from({length:8},()=>{const a=monday-40+Math.floor(r()*80),b=a+1+Math.floor(r()*40);return H(a-D,b-D,r()<.5?'guida':'lavoro');});
    const o=history(fake(600,680),[...source,...source]);
    for(const [w,a,b]of [['2027-01-04',monday-7*1440,monday],['2027-01-11',monday,monday+7*1440]]){
      const g=new Set(),l=new Set();for(const t of source)for(let m=t.da;m<t.a;m++)if(m>=a&&m<b){if(t.tipo==='guida')g.add(m);l.add(m);}
      if(w==='2027-01-11')for(let m=D+600;m<D+680;m++){g.add(m);l.add(m);}
      assert.deepEqual(o.orePerSettimana[w],{guida:g.size,lavoro:l.size});
    }
  }
});
