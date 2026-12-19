import { completate, isLtsDriver } from './learn48.js';

const num = v => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
const compatDrv = (d, t) => (d.formati || []).includes(t.formato) && (!d.compagnie?.length || d.compagnie.includes(t.compagnia));
/** Unico punto di scrittura: esito reale di una strategia ESEGUITA su viaggi completati (anche in perdita), una volta sola, mai per dati LTS. */
export async function registraEsito(mem, { id, esito, autista, kmVuoto = null, risparmioStimato = null, risparmioReale = null }, { trips, locations, byNum, carrierAllows, drivers = [] }) {
  if (!['riuscita', 'inefficiente'].includes(esito)) throw new Error('Esito non valido (riuscita/inefficiente).');
  const p = completate(mem, trips, { locations, byNum, carrierAllows }).find(x => x.id === id);
  if (!p) throw new Error('Esito registrabile solo per viaggi entrambi completati e concatenabili.');
  if (p.lts) throw new Error('Viaggi o strutture da LTS: esito non salvato (dati LTS solo in memoria).');
  if (p.tipo === 'riuso_non_autorizzato') throw new Error('Riutilizzo container non autorizzato o incompatibile: esito non registrabile.');
  if (p.registrata) throw new Error('Esito già registrato per questa coppia di viaggi.');
  if (p.conflitto) throw new Error('Esito incompatibile: ' + p.conflitto + ' (un viaggio può avere un solo esito come precedente e uno come successivo).');
  const d = drivers.find(x => x.id === autista); if (!d) throw new Error('Autista esecutore obbligatorio: la strategia deve essere stata realmente eseguita.');
  if (isLtsDriver(d, locations)) throw new Error('Autista o base da LTS: esito non salvato (identificativi LTS solo in memoria).');
  if (!p.trips.every(t => compatDrv(d, t))) throw new Error('Autista non compatibile con formato/compagnia dei viaggi.');
  for (const [k, v] of Object.entries({ kmVuoto, risparmioStimato })) if (v !== null && v !== '' && !(num(v) >= 0)) throw new Error('Valore non valido: ' + k + '.');
  const rr = num(risparmioReale); if (risparmioReale !== null && risparmioReale !== '' && rr == null) throw new Error('Valore non valido: risparmioReale.');
  if (rr != null && rr < 0 && esito === 'riuscita') throw new Error('Esito incompatibile: risparmio reale negativo (perdita) non può essere «riuscita».');
  const concat = p.tipo !== 'riuso_autorizzato', base = concat ? d.base ?? null : null;
  if (rr != null && concat && !(locations.find(l => l.id === base)?.baseOperativa === true && locations.find(l => l.id === base)?.verificatoIl)) throw new Error('Base operativa dell’autista non verificata: risparmio reale non associabile.');
  return mem.add({ tipo: 'combinazione', origine: 'reale', eseguita: true, firma: p.firma, dir: p.dir, esito, kmVuoto: num(kmVuoto), nota: '', rif: p.id, viaggi: [p.a, p.b], autista: d.id, ctx: { ...p.ctx, base }, risparmioStimato: num(risparmioStimato), risparmioReale: rr });
}
