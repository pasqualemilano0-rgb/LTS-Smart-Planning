/** Reproduce the strictly nondegrading diagnostic witness 74801/13 and
 * compare the original production-shaped search and experimental search.
 * Neither input nor the resulting plan is submitted to the app. */
import assert from 'node:assert/strict';
import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';
import {makeEnv,dayIndex} from '../engine.js';
import {verify} from './verify.mjs';
import {piano72} from '../piano72-fase56.mjs';import {creaBase72} from '../base72-54.mjs';
const [v70,P]=process.argv.slice(2),imp=p=>import(pathToFileURL(resolve(p)));
const {scenario,protocol}=await imp(P+'/tests/benchmark72-fase55.mjs'),{piano72:previous}=await imp(P+'/piano72.mjs'),{rete}=await imp(v70+'/tests/piani70.mjs'),{agganci}=await imp(v70+'/intelligenza70-piani.mjs');
protocol.devNetworkBase=74800;const R=await rete(74801);R.IA.addestra();const S=scenario(R,1,13,true);
const env=makeEnv(S.loc,R.sc.env.tt,agganci(R.IA,{quando:dayIndex(S.oggi)*1440,servizio:S.cfg.serviceDiretto})),args={trips:S.trips,drivers:S.drivers,env,cfg:S.cfg,oggi:S.oggi,esclusioniOperative:S.opEx,tuttiViaggi:[],disponibilita:S.disponibilita,storico:S.storico,statoNumero:S.numero,economia:{...S.economia,rotazioniNote:S.legami},ricercaSnapshotPuro:true};
const plan=creaBase72({...args,snapshotPuro:true}).piano;
const A=previous({...args,pianoBase:plan}),B=piano72({...args,pianoBase:plan});
for(const p of [A,B]){assert(p.ok);assert.deepEqual(verify(p.piano,S.trips,env),[]);}
const details=p=>({metrics:p.metriche,attempts:p.tentativi,rotazioni:p.rotazioni.filter(r=>r.sgancio==='V0007'&&r.aggancio==='V0008'),diagnostic:p.diagnosiRotazioni});
console.log(JSON.stringify({network:S.network,j:13,seed:S.seed,previous:details(A),experimental:details(B)},null,2));
assert.equal(A.metriche.rotazioniProposte,0);assert.equal(B.metriche.rotazioniProposte,1);
assert.equal(B.assegnazioni.V0007,'D09');assert.equal(B.assegnazioni.V0008,'D09');
for(const k of ['assegnati','ritardi','minutiRitardo','vuotoMin','nettoCents','dispersioneCents','minimoGiornoCents'])assert.equal(B.metriche[k],A.metriche[k],k);
assert.equal(A.metriche.attesaMin-B.metriche.attesaMin,75);assert.ok(B.tentativi<=250);assert.equal(B.diagnosiRotazioni.ultimoPassaggioAccettate,1);
