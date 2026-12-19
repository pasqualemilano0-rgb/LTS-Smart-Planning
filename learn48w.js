import { completate } from './learn48.js';

const num = v => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
/** Unico punto di scrittura: esito reale di una coppia di viaggi già completati, una sola volta, mai per dati LTS. */
export async function registraEsito(mem, { id, esito, kmVuoto = null, risparmioStimato = null, risparmioReale = null }, { trips, locations, byNum, carrierAllows }) {
  if (!['riuscita', 'inefficiente'].includes(esito)) throw new Error('Esito non valido (riuscita/inefficiente).');
  const p = completate(mem, trips, { locations, byNum, carrierAllows }).find(x => x.id === id);
  if (!p) throw new Error('Esito registrabile solo per viaggi entrambi completati e concatenabili.');
  if (p.lts) throw new Error('Viaggi o strutture da LTS: esito non salvato (dati LTS solo in memoria).');
  if (p.tipo === 'riuso_non_autorizzato') throw new Error('Riutilizzo container non autorizzato: esito non registrabile.');
  if (p.registrata) throw new Error('Esito già registrato per questa coppia di viaggi.');
  for (const [k, v] of Object.entries({ kmVuoto, risparmioStimato, risparmioReale })) if (v !== null && v !== '' && !(num(v) >= 0)) throw new Error('Valore non valido: ' + k + '.');
  return mem.add({ tipo: 'combinazione', origine: 'reale', firma: p.firma, dir: p.dir, esito, kmVuoto: num(kmVuoto), nota: '', rif: p.id, ctx: p.ctx, risparmioStimato: num(risparmioStimato), risparmioReale: num(risparmioReale) });
}
