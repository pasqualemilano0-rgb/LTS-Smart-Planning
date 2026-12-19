import { Memory, memStore } from '../memory.js';
export const L = [{ id: 'T1', nome: 'Terminal SA', tipo: 'terminal', porto: 'SA' }, { id: 'C1', nome: 'Alfa', tipo: 'cliente' }, { id: 'C2', nome: 'Beta', tipo: 'cliente' }, { id: 'BS', nome: 'Sede', tipo: 'deposito', baseOperativa: true, verificatoIl: '2027-01-01' }, { id: 'D1', nome: 'Deposito', tipo: 'deposito', porto: 'SA' }];
export const mk = async (o = {}) => new Memory(memStore(), { origini: ['reale', 'simulazione', 'stima'], ...o }).load();
export const rt = (m, a, b, km, pv, eff = 40, origine = 'reale') => m.registerRoute({ a, b, previsti: 40, effettivi: eff, km, pienoVuoto: pv, origine });
export const trips = (extra = {}, extraA = {}) => [
  { id: 'A', operazione: 'scarico', data: '2027-02-01', ora: '08:00', ritiro: 'T1', destinazione: 'C1', riconsegna: 'T1', compagnia: 'MSC', formato: '40', container: 'MSCU1234565', cliente: 'Alfa', esec: 'pianificato', autista: 'X', ...extraA },
  { id: 'B', operazione: 'carico', data: '2027-02-01', ora: '14:00', ritiro: 'T1', destinazione: 'C2', riconsegna: 'T1', compagnia: 'MSC', formato: '40', booking: 'BK1', accettazione: { cutoff: '2027-02-02T12:00' }, cliente: 'Beta', esec: 'pianificato', autista: 'X', ...extra },
];
export const cont = st => ({ MSCU1234565: { compagnia: 'MSC', formato: '40', condizioni: 'idoneo', streetTurn: st } });
export const AUT = cont({ autorizzato: true, riferimento: 'RIF-1' });
export const open = () => ({ ok: true });
export const dw = (m, cliente, op, min = 60, n = 3) => Promise.all(Array.from({ length: n }, (_, i) => m.registerDwell({ cliente, op, data: '2027-01-0' + (i + 1), arrivo: '08:00', partenza: String(8 + Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0'), formato: '40', origine: 'reale' })));
/** Evidenze complete per il riuso A→B (vuoto direzionale, permanenze, percorrenza a pieno). */
export async function seedReuse(m, { eff = 40, km = [25, 25, 8] } = {}) {
  for (const [[a, b], k] of [[['C1', 'T1'], km[0]], [['T1', 'C2'], km[1]], [['C1', 'C2'], km[2]]]) for (let i = 0; i < 3; i++) await rt(m, a, b, k, 'vuoto', a === 'C1' && b === 'C2' ? eff : 40);
  for (let i = 0; i < 3; i++) await rt(m, 'C2', 'T1', 30, 'pieno', 60);
  for (let i = 0; i < 3; i++) await rt(m, 'T1', 'C1', 30, 'pieno', 40);
  await dw(m, 'Alfa', 'scarico'); await dw(m, 'Beta', 'carico'); await waits(m);
}
export const DRV = [{ id: 'X', nome: 'Xavier', base: 'BS', formati: ['40'], compagnie: [] }];
export const OKE = () => ({ ok: true });
export const ctxc = (o = {}) => ({ locations: L, byNum: AUT, isOpen: open, drivers: DRV, evaluate: OKE, validate: () => [], ...o });
export const waits = async (m, sito = 'T1', dirs = ['import', 'export'], n = 3) => { for (const d of dirs) for (let i = 0; i < n; i++) await m.registerWait({ sito, kind: 'terminal', dir: d, data: '2027-01-0' + (i + 1), arrivo: '09:00', uscita: '09:30', origine: 'reale' }); };
