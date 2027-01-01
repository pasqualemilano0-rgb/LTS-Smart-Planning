import test from 'node:test';import assert from 'node:assert/strict';
import {ripianificaFlotta73 as plan,pianificaFlotta73 as baseline} from '../flotta73.mjs';
import {fixtureRipianifica73 as fixture} from '../prototipi/operativo73/ripianifica-fixture.mjs';
import {opzioniFlotta73} from '../alternativeOperative73.mjs';
import {recuperaPausa73} from '../ripianifica73.mjs';
const selected=(f,p)=>{const c=f.candidati.find(c=>c.x.id===p.id);return opzioniFlotta73(c.x,c.offerte).find(o=>o.offerta===p.offerta);};
test('F13.3 with no evidence preserves every F13.2 commitment and economic amount',()=>{for(let i=0;i<8;i++){const f=fixture(i);f.candidati=f.candidati.map(p=>({...p,pauseAttestate:[]}));const {prima,dopo,motivo}=plan(f);assert.equal(motivo,null);assert.deepEqual(prima,baseline(f));assert.equal(prima.proposte.length,dopo.proposte.length);for(const p of prima.proposte){const q=dopo.proposte.find(a=>a.id===p.id);assert.equal(q.offerta,p.offerta);assert.equal(q.compensoCents,p.compensoCents);assert.equal(q.conservata,true);}}});
test('only separately proven windows can repair, timeline bounds and pay unchanged, inputs immutable',()=>{let found=0;for(let i=0;i<32;i++){const f=fixture(i);const before=JSON.stringify(f);for(const p of f.candidati)for(const opt of opzioniFlotta73(p.x,p.offerte)){const q=recuperaPausa73(opt,p.pauseAttestate);if(!q)continue;found++;assert.ok(p.pauseAttestate.some(a=>a.riferimento===q.pausaAttestata));for(const v of ['corretto','stress']){const a=opt.z[v],b=q.z[v];assert.equal(a.inizio,b.inizio);assert.equal(a.fine,b.fine);assert.equal(a.compensoCents,b.compensoCents);assert.deepEqual(a.appuntamenti,b.appuntamenti);assert.deepEqual(a.timeline.filter(s=>s.k.startsWith('guida')),b.timeline.filter(s=>s.k.startsWith('guida')));}for(const field of ['liberoDaCompiti','noGuida','noAttesaServizio','noObblighi','sostaSicura','attesaSeparata','verificato','confermato'])assert.equal(recuperaPausa73(opt,p.pauseAttestate.map(a=>({...a,[field]:false}))),null);assert.equal(recuperaPausa73(opt,p.pauseAttestate.map(a=>({...a,data:'2027-01-01'}))),null);if(p.pauseAttestate.find(a=>a.riferimento===q.pausaAttestata)?.rilascioOperativo)assert.equal(recuperaPausa73(opt,p.pauseAttestate.map(a=>({...a,rilascioOperativo:false}))),null);}
 assert.equal(JSON.stringify(f),before);}assert.ok(found>0,'fixture intentionally includes separately declared free intervals');});
test('incidents suspend affected baseline decisions without deleting reservations, remaining choices are collision-free',()=>{let hits=0;for(let i=0;i<24;i++){const f=fixture(i);const {prima,dopo,motivo}=plan(f,f.incidenti);assert.equal(motivo,null);assert.equal(dopo.proposte.length+dopo.sospesi.length+dopo.esclusi.length,25);for(const p of prima.proposte){const q=[...dopo.proposte,...dopo.sospesi].find(a=>a.id===p.id);assert.ok(q);assert.equal(q.offerta,p.offerta);assert.deepEqual(q.risorse,p.risorse);assert.equal(q.compensoCents,p.compensoCents);}for(const p of dopo.sospesi){hits++;assert.equal(p.prenotazioneConservata,true);assert.ok(prima.proposte.some(a=>a.id===p.id));assert.ok(p.incidenti.length);}
 const all=[...dopo.proposte,...dopo.sospesi],rs=all.flatMap(a=>a.risorse);assert.equal(new Set(rs).size,rs.length);assert.equal(new Set(all.map(a=>a.autista)).size,all.length);assert.ok(dopo.slot.every(s=>s.occupati+s.proposti<=s.capienza));}assert.ok(hits>0);});
test('invalid incident cannot trigger replanning or cancellation',()=>{const f=fixture(0);assert.equal(plan(f,[{...f.incidenti[0],confermato:false}]).dopo,null);assert.equal(plan(f,[{...f.incidenti[0],data:'2027-01-31'}]).motivo,'IMPREVISTI_DA_VERIFICARE');});
test('replacement after a targeted synthetic incident is independently checked; old booking not released',()=>{
 let n=0;
 // Positive control, not used in the benchmark: select an original-vs-offer
 // timeline pair with a different visit interval, then attest a one-minute
 // disturbance only at that original interval.
 outer:for(let i=0;i<80;i++){
  const f=fixture(i),base=baseline(f);
  for(const p of base.proposte){
   const c=f.candidati.find(c=>c.x.id===p.id),opts=opzioniFlotta73(c.x,c.offerte),original=opts.find(o=>o.offerta===p.offerta);
   for(const opt of opts.filter(o=>o.offerta&&o.offerta!==p.offerta)){
    for(const s of original.z.corretto.timeline.filter(s=>s.site!=='P'&&s.k==='servizio')){
     const da=s.from,a=da+1;
     if([opt.z.corretto.timeline,opt.z.stress.timeline].some(t=>t.some(k=>k.site===s.site&&k.from<a&&da<k.to)))continue;
     const incident={fonte:'fixture sintetica',verificato:true,confermato:true,riferimento:'TEST-INC',data:f.data,tipo:'ritardo_operativo',sede:s.site,da,a};
     const r=plan(f,[incident]);
     const q=r.alternativeDaConfermare.find(q=>q.id===p.id);if(!q)continue;
     const old=r.dopo.sospesi.find(p=>p.id===q.id);assert.ok(old&&old.prenotazioneConservata);assert.equal(q.assegna,false);assert.equal(q.daConfermare,true);assert.equal(q.nonCombinare,true);assert.ok(q.offerta&&q.offerta!==old.offerta);assert.ok(q.notiCents>=old.notiCents);n++;break outer;
    }
   }
  }
 }
 assert.ok(n>0);
});
