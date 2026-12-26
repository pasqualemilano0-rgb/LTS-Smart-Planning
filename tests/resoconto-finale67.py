"""Aggregate frozen synthetic holdout; no external dependencies, no tuning.
Pass private protocol JSON and a directory of completed network JSON files.
Output diagnostics/gates only; no individual records."""
import argparse, hashlib, json, math, random
from pathlib import Path
from collections import defaultdict

def digest(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def pct(a,b):return None if not a else round(100*(b-a)/a,4)
def p95(seq):return round(sorted(seq)[math.ceil(.95*len(seq))-1],1)
def ci(clusters, seed=67001):
    rng=random.Random(seed);d=[];n=len(clusters)
    for _ in range(2000):
        c=[clusters[rng.randrange(n)]for _ in range(n)]
        a=sum(x[0]for x in c);b=sum(x[1]for x in c)
        if a:d.append(100*(b-a)/a)
    if not d:return None
    d.sort();return [round(d[int(.025*(len(d)-1))],4),round(d[int(.975*(len(d)-1))],4)]
def pair_sum(rows, mode, variant, k, stress=None):
    def val(r,v):
        x=r[mode][v]
        return x[k]if stress is None else x['replayStress'][stress][k]
    return [sum(val(r,v)for r in rows)for v in ['control',variant]]
def cluster_ci(rows, mode, variant,k,stress=None):
    g=defaultdict(list)
    for r in rows:g[r['network']].append(r)
    return ci([pair_sum(rs,mode,variant,k,stress)for rs in g.values()])
def metrics(rows,mode,variant,stress=None):
    o={}
    for k in ['assegnati','riusciti','ritardi','vuotoMin','rotazioniEffettive']:
        x=pair_sum(rows,mode,variant,k,stress)
        o[k]={'control':x[0],'candidate':x[1],'delta':x[1]-x[0],'pct':pct(*x),'ic95_pct_sintetico':cluster_ci(rows,mode,variant,k,stress)}
    return o
def no_worse(x):
    return all(x[k]['delta']>=0 for k in ['assegnati','riusciti','rotazioniEffettive']) and all(x[k]['delta']<=0 for k in ['ritardi','vuotoMin'])
def read_all(protocol,path):
    hashes=protocol['sourceHashes'];rows=[]
    for fleet in [11,25]:
        seeds=protocol[f'network{fleet}']
        for n,seed in enumerate(seeds):
            p=path/f'{fleet}-{n}.json'
            d=json.loads(p.read_text())
            assert d['fleet']==fleet and d['n']==n and d['networkBase']+n==seed,p
            assert d['profileHash']==protocol['profileHash'] and d['extraHash']==protocol['extraHash'],p
            for key,source in [('candidateSourceHash','piano72.mjs'),('riskModuleHash','rischio63.mjs'),('rankModuleHash','rischio64.mjs'),('economiaHash','economia72.mjs'),('extraModuleHash','extra72.mjs')]:
                assert d[key]==hashes[source],(p,key)
            assert [r['j']for r in d['rows']]==protocol['cases'],p
            for r in d['rows']:
                assert r['network']==seed and r['fleet']==fleet,p
                for m in ['primary','alternate']:
                    assert r[m]['baseParity'] is True,p
                    for v in ['control','riskOnly','combined']:
                        x=r[m][v]
                        assert x['attempts']<=protocol['gates']['attemptsMax'],p
                        assert not sum(x[k] for k in ['hard','engineErrors','partition','container']),p
                rows.append(r)
    assert len({(r['fleet'],r['network'],r['j'])for r in rows})==len(rows)
    assert len({r['profileInputHash']for r in rows})==len(rows)
    return rows
def aggregate(protocol,rows):
    out={'scenari_distinti':len(rows),'regimi':2,'piani_convalidati':len(rows)*2*3,'varianti':{}}
    keys=['assegnati','plannedLate','plannedLateMin','plannedEmpty','plannedPairs']
    for variant in ['riskOnly','combined']:
        v={'coorti':{},'gate':{},'note':'CI descrittivi per reti sintetiche; non evidenza operativa reale'}
        for fleet in [11,25]:
            rs=[r for r in rows if r['fleet']==fleet]
            v['coorti'][str(fleet)]={}
            for mode in ['primary','alternate']:
                o={'n':len(rs),'richieste':sum(r['requests']for r in rs),'normal':metrics(rs,mode,variant),'stress':{str(i):metrics(rs,mode,variant,i)for i in [0,1]}}
                o['planned']={k:pair_sum(rs,mode,variant,k)for k in keys}
                o['deterioramenti_nominali_per_caso']={k:sum((r[mode][variant][k]<r[mode]['control'][k])if k in ['assegnati','plannedPairs']else (r[mode][variant][k]>r[mode]['control'][k])for r in rs)for k in keys}
                known=[r for r in rs if all(r[mode][vv]['total']is not None and r[mode][vv]['minimum']is not None and r[mode][vv]['dispersion']is not None for vv in ['control',variant])]
                o['economia']={'coppie_complete':len(known),'totaleCents':[sum(r[mode][vv]['total']for r in known)for vv in ['control',variant]],'minimoMedioCents':[round(sum(r[mode][vv]['minimum']for r in known)/len(known),6)if known else None for vv in ['control',variant]],'dispersioneMediaCents':[round(sum(r[mode][vv]['dispersion']for r in known)/len(known),6)if known else None for vv in ['control',variant]],'deterioramenti_per_caso':sum(r[mode][variant]['total']<r[mode]['control']['total'] or r[mode][variant]['minimum']<r[mode]['control']['minimum']-1e-8 or r[mode][variant]['dispersion']>r[mode]['control']['dispersion']+1e-8 for r in known)}
                o['p95ms']=[p95([r[mode][vv]['ms']for r in rs])for vv in ['control',variant]]
                o['indennita_giornaliere_note']=pair_sum(rs,mode,variant,'paidDays')
                o['scarti_extra']=sum(sum(r[mode][variant]['scartiExtra'].values())for r in rs)
                o['mosse_rischio']=sum(r[mode][variant]['mosseRischio']for r in rs)
                o['piani_differenti']=sum(r[mode]['control']['owners']!=r[mode][variant]['owners']for r in rs)
                v['coorti'][str(fleet)][mode]=o
                if fleet==25:
                    e=o['economia'];g={'nominale':not any(o['deterioramenti_nominali_per_caso'].values()),'replay_base':no_worse(o['normal']),'stress_entrambi':all(no_worse(z)for z in o['stress'].values()),'economia_completa':len(known)>0 and e['totaleCents'][1]>=e['totaleCents'][0] and e['minimoMedioCents'][1]>=e['minimoMedioCents'][0] and e['dispersioneMediaCents'][1]<=e['dispersioneMediaCents'][0] and e['deterioramenti_per_caso']==0,'miglioramento_stress_1pct':any(z['ritardi']['pct'] is not None and z['ritardi']['pct']<=-protocol['gates']['meaningfulStressDelayReduction25Pct'] for z in o['stress'].values()),'p95_indicativo':o['p95ms'][1]<=protocol['gates']['p95IndicativeMs']}
                    v['gate'][mode]=g
        v['gate']['zero_violazioni_nominali_note']=True
        v['gate']['evidenze_reali_operativi']=False
        v['gate']['rilascio']='NO_GO'
        out['varianti'][variant]=v
    return out
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('--protocol',required=True);ap.add_argument('--results',required=True);args=ap.parse_args()
    protocol=json.loads(Path(args.protocol).read_text());print(json.dumps(aggregate(protocol,read_all(protocol,Path(args.results))),indent=2))
