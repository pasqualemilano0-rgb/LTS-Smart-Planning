/** Memory of logistics evidence. Isolated synthetic prototype: ordinary
 * habits never create bookings. Exact site/day/hour and revisions matter. */
const id=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,100}$/.test(s);
const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const group=r=>JSON.stringify([r.cliente,r.sede,r.data,r.ora]);
export function memoriaSlot73(records=[],query={}){
 if(!Array.isArray(records)||!date(query.data)||query.cliente!=='De Matteis'||!id(query.sede))return {slot:[],motivo:'AMBITO_DA_VERIFICARE',misurato:false};
 const groups=new Map(),refs=new Set(),versions=new Set();
 for(const r of records){
  if(r?.cliente!==query.cliente||r?.sede!==query.sede||r?.data!==query.data)continue;
  if(r.fonte!=='fixture sintetica'||r.verificato!==true||!id(r.riferimento)||refs.has(r.riferimento)||!int(r.ora,0,1439)||!int(r.revisione,1,10000000)||!['confermato','revocato'].includes(r.stato)||r.stato==='confermato'&&(!int(r.capienza,0,100)||!int(r.occupati,0,r.capienza)))return {slot:[],motivo:'MEMORIA_INCOERENTE',misurato:false};
  refs.add(r.riferimento);
  const k=group(r),prev=groups.get(k);
  const vk=JSON.stringify([k,r.revisione]);if(versions.has(vk))return {slot:[],motivo:'REVISIONE_AMBIGUA',misurato:false};
  versions.add(vk);if(!prev||r.revisione>prev.revisione)groups.set(k,r);
 }
 const slot=[...groups.values()].filter(r=>r.stato==='confermato').map(r=>({cliente:r.cliente,sede:r.sede,data:r.data,ora:r.ora,capienza:r.capienza,occupati:r.occupati,riferimento:r.riferimento,fonte:r.fonte,verificato:true,confermato:true})).sort((a,b)=>a.ora-b.ora);
 return {slot,motivo:null,misurato:false};
}
