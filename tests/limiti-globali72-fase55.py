"""Exact rational dual verification of an integer LP relaxation.
HiGHS proposes multipliers; the certificate is checked with Python integers.
Every variable has nonnegative coefficient in its correction row. Repair
rounding deficits by increasing those multipliers, then floor the exact
rational objective. Covers physical/known-pay subclasses, not an optimal plan.
"""
import json,sys,math,pathlib
import numpy as np
from scipy.sparse import coo_matrix
from scipy.optimize import linprog
SCALE=1_000_000

def certify(model,nrows,iso=False):
    n=len(model['variables']); rows=model['rows'][:nrows]+(model.get('isolateRows',[]) if iso else []);nrows=len(rows); c=[v['c'] for v in model['variables']]
    rr=[];cc=[];aa=[]
    for r,row in enumerate(rows):
        for i,a in row['entries']: rr.append(r);cc.append(i);aa.append(a)
    A=coo_matrix((aa,(rr,cc)),shape=(nrows,n)).tocsr(); b=[r['b'] for r in rows]
    if n==0:return {'upper':0,'dual':[],'scale':SCALE,'status':'empty','objectiveNumerator':0}
    res=linprog(-np.array(c,dtype=float),A_ub=A,b_ub=np.array(b,dtype=float),bounds=(0,None),method='highs',options={'time_limit':30.0})
    # Conservative fallback: repair from zero if no finite multipliers.
    raw=getattr(getattr(res,'ineqlin',None),'marginals',None)
    status=str(res.status)
    y=[max(0,math.ceil(-float(m)*SCALE)) for m in raw] if raw is not None and len(raw)==nrows and np.all(np.isfinite(raw)) else [0]*nrows
    cov=[0]*n
    for k,row in enumerate(rows):
        if y[k]:
            for i,a in row['entries']:cov[i]+=a*y[k]
    for i,ci in enumerate(c):
        need=ci*SCALE-cov[i]
        if need>0:
            k=model['correction'][i]; assert k<nrows; assert any(j==i and a==1 for j,a in rows[k]['entries']);assert all(a>=0 for _,a in rows[k]['entries'])
            y[k]+=need
            for j,a in rows[k]['entries']:cov[j]+=a*need
    # Verify from scratch, never trust floating objective or solver status.
    tested=[0]*n
    for k,row in enumerate(rows):
        assert y[k]>=0
        for i,a in row['entries']:tested[i]+=int(a)*int(y[k])
    assert all(v>=ci*SCALE for v,ci in zip(tested,c))
    num=sum(int(bi)*int(yi) for bi,yi in zip(b,y)); upper=num//SCALE
    return {'upper':upper,'dual':[[i,yi] for i,yi in enumerate(y) if yi],'scale':SCALE,'status':status,'objectiveNumerator':num,'lpUpperFloat':None if res.fun is None else float(-res.fun)}

def check_witness(m,nrows,iso=False):
    w=set(m['witness']);
    if iso:w={i for i in w if m['variables'][i]['type']!='pair' or m['variables'][i].get('isolated')};
    assert sum(m['variables'][i]['c'] for i in w)==m['lowerIsolated' if iso else 'lower']
    for row in m['rows'][:nrows]+(m.get('isolateRows',[]) if iso else []): assert sum(a for i,a in row['entries'] if i in w)<=row['b'],row['name']

def main():
    root=pathlib.Path(sys.argv[1]);out=pathlib.Path(sys.argv[2]);reports=[]
    for p in sorted(root.glob('*.json')):
        m=json.loads(p.read_text());n=m['operationalRows'];check_witness(m,n);op=certify(m,n);assert op['upper']>=m['lower'];check_witness(m,n,True);iso=certify(m,n,True);assert iso['upper']>=m['lowerIsolated'];econ=None;econiso=None
        if m['economic'] is not None and m['knownWitness']:
            check_witness(m,len(m['rows']));econ=certify(m,len(m['rows']));assert econ['upper']>=m['lower'];check_witness(m,len(m['rows']),True);econiso=certify(m,len(m['rows']),True);assert econiso['upper']>=m['lowerIsolated']
        r={k:m[k] for k in ['network','i','j','seed','strato','trips','drivers','isolated','lower','lowerIsolated','knownWitness']};r.update({'operational':op,'economic':econ,'isolatedOperational':iso,'isolatedEconomic':econiso,'nVars':len(m['variables']),'nRows':len(m['rows'])});reports.append(r)
        print(json.dumps({k:r[k] for k in ['network','j','lower','isolated']}|{'upperOperational':op['upper'],'upperKnownPay':econ['upper'] if econ else None,'upperIsolated':iso['upper'],'upperIsolatedKnownPay':econiso['upper'] if econiso else None}),flush=True)
    known=[r for r in reports if r['economic'] is not None]; summary={'cases':len(reports),'isolated':sum(r['isolated'] for r in reports),'lower':sum(r['lower'] for r in reports),'upperOperational':sum(r['operational']['upper'] for r in reports),'knownCases':len(known),'isolatedKnown':sum(r['isolated'] for r in known),'lowerKnown':sum(r['lower'] for r in known),'upperKnownPay':sum(min(r['operational']['upper'],r['economic']['upper']) for r in known),'operationalBelow85':sum(r['operational']['upper']*100<r['isolated']*85 for r in reports),'knownPayBelow85':sum(min(r['operational']['upper'],r['economic']['upper'])*100<r['isolated']*85 for r in known),'optimalOperationalCases':sum(r['lower']==r['operational']['upper'] for r in reports),'optimalKnownPayCases':sum(r['lower']==min(r['operational']['upper'],r['economic']['upper']) for r in known),'lowerIsolated':sum(r['lowerIsolated'] for r in reports),'upperIsolated':sum(r['isolatedOperational']['upper'] for r in reports),'lowerIsolatedKnown':sum(r['lowerIsolated'] for r in known),'upperIsolatedKnownPay':sum(min(r['isolatedOperational']['upper'],r['isolatedEconomic']['upper']) for r in known),'isolatedUpperBelow85':sum(r['isolatedOperational']['upper']*100<r['isolated']*85 for r in reports),'isolatedKnownPayBelow85':sum(min(r['isolatedOperational']['upper'],r['isolatedEconomic']['upper'])*100<r['isolated']*85 for r in known)};out.write_text(json.dumps({'summary':summary,'rows':reports},indent=2)+'\n');print(json.dumps(summary,indent=2))
def verify_saved(root,report):
    root=pathlib.Path(root); report=json.loads(pathlib.Path(report).read_text()); seen=set()
    for r in report['rows']:
        k=(r['i'],r['j']);assert k not in seen;seen.add(k);m=json.loads((root/f'{k[0]}-{k[1]}.json').read_text());assert m['seed']==r['seed'] and m['lower']==r['lower'] and m['isolated']==r['isolated'];
        for field,n,iso in [('operational',m['operationalRows'],False),('economic',len(m['rows']),False),('isolatedOperational',m['operationalRows'],True),('isolatedEconomic',len(m['rows']),True)]:
            c=r.get(field);if_missing=(c is None)
            if if_missing:assert field in ['economic','isolatedEconomic'] and not m['knownWitness'];continue
            check_witness(m,n,iso);rows=m['rows'][:n]+(m.get('isolateRows',[]) if iso else []);scale=c['scale'];assert isinstance(scale,int) and scale>0;cov=[0]*len(m['variables']);num=0;inds=set()
            for i,y in c['dual']:
                assert isinstance(i,int) and 0<=i<len(rows) and i not in inds and isinstance(y,int) and y>=0;inds.add(i);num+=rows[i]['b']*y
                for j,a in rows[i]['entries']:cov[j]+=a*y
            assert all(v>=x['c']*scale for v,x in zip(cov,m['variables']));assert num==c['objectiveNumerator'] and num//scale==c['upper'];assert c['upper']>=m['lowerIsolated' if iso else 'lower']
    assert len(seen)==len(list(root.glob('*.json')))==report['summary']['cases'];print(json.dumps({'verifiedModels':len(seen),'exactDuals':sum(2+2*(r.get('economic') is not None) for r in report['rows']),'result':'PASS'}))
if __name__=='__main__':
    if len(sys.argv)>1 and sys.argv[1]=='--verify':verify_saved(sys.argv[2],sys.argv[3])
    else:main()
