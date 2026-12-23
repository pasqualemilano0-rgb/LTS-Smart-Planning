/** Scheda SINTETICA con archivio, memoria e transazioni veri: usata dalle prove di dominio e dalla simulazione V6.8. */
import { memCore, Archivio } from '../core60.mjs';
import { MemoriaAtomica } from '../memoria53.mjs';
import { ripristina } from '../lavoro.js';
import { iso6346Check } from '../containers.js';
import { makeEnv, DEFAULTS } from '../engine.js';
import { registro, eseguiBk, naviConRegistro } from '../booking68.mjs';
import { esegui, teste, testa, applica } from '../magazzino64.mjs';
export const num = i => { const b = 'TSTU' + (400000 + i); return b + iso6346Check(b); }, ms = s => Date.parse(s + ':00Z') + new Date(s).getTimezoneOffset() * 60000;
export const LOC = [{ id: 'MAG', nome: 'Piazzale', tipo: 'cliente', cliente: 'Piazzale' }, { id: 'DEP', nome: 'Deposito', tipo: 'deposito', compagnie: ['MSC'], orari: { '*': [[0, 1440]] } }, { id: 'NA', nome: 'Terminal', tipo: 'terminal', orari: { '*': [[0, 1440]] } }, { id: 'CLI', nome: 'Cliente', tipo: 'cliente', cliente: 'Cliente' }], TT = Object.fromEntries(LOC.map(a => [a.id, Object.fromEntries(LOC.filter(b => b !== a).map(b => [b.id, 40]))]));
export const V = (i, o = {}) => ({ id: 'V' + String(i).padStart(4, '0'), uid: 'u' + i, uv: 2, cliente: 'Cliente', compagnia: 'MSC', formato: '40', data: '2027-01-13', ora: '09:00', tipo: 'diretto', operazione: 'carico', priorita: 'normale', booking: 'BK1', ritiro: 'DEP', destinazione: 'CLI', riconsegna: 'NA', valore: 35, ...o });
export async function scheda(core, ora = '2027-01-12T17:40') {
  const S = { cfg: {}, locations: structuredClone(LOC), tt: TT, drivers: [{ id: 'D0', nome: 'Autista 0', base: 'DEP', formati: ['20', '40'], compagnie: [] }], inattivi: [], trips: [], sospesi: [], seq: 50, locks: {}, tomb: {}, priv: { loc: {}, tt: {}, prof: {} } }, arch = new Archivio(core).attacca(S); arch.mem = 'reale'; const sn = await arch.leggi(); if (sn) ripristina(S, sn);
  const mem = await new MemoriaAtomica(arch.memoria('reale'), { origini: ['reale'], vieta: ['simulazione'] }).load(), s = { S, arch, mem, now: ms(ora) }, ses = { aggiorna: () => arch.aggiorna(S), unita: async ({ prima, f }) => { const r = await arch.salva(S, { prima, obs: { nome: 'reale', f } }); if (!r.ok) throw new Error('ko'); return r; } };
  const ctx = () => ({ now: s.now, env: makeEnv(S.locations, S.tt), cfg: DEFAULTS, drivers: S.drivers, navi: naviConRegistro({}, registro(mem.obs)), magazzino: 'MAG', byNum: Object.fromEntries(teste(mem.obs).map(c => [c.numero, c])) });
  return Object.assign(s, { amb: { S, ses, mem, ctx, applica }, bk: (o, id, a) => eseguiBk(s.amb, o, id, a), op: (o, n, a) => esegui(s.amb, o, n, a), B: () => registro(mem.obs), c: n => testa(mem.obs, n), t: i => S.trips.find(t => t.uid === 'u' + i), salva: () => arch.salva(S), list: () => teste(mem.obs) });
}
