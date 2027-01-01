export const KINDS = { porto: 'Porto', terminal: 'Terminal portuale', terminal_esterno: 'Terminal esterno', deposito: 'Deposito container vuoti', cliente: 'Stabilimento cliente' };
export const OPS = { ritiro_pieno: 'Ritiro container pieno', consegna_pieno: 'Consegna container pieno', ritiro_vuoto: 'Ritiro container vuoto', riconsegna_vuoto: 'Riconsegna container vuoto' };
export const DIRL = { export: 'EXPORT', import: 'IMPORT' };
export const dirOf = t => (t.operazione === 'carico' ? 'export' : 'import');
export const faseOf = t => (t.recupero ? 'recupero' : t.tipo === 'sgancio' ? 'sgancio' : t.dh ? 'dh' : 'completa');
const MAGK = ['cliente', 'deposito', 'terminal_esterno'], PORTK = ['porto', 'terminal'], EMPTYK = ['terminal', 'porto', 'terminal_esterno', 'deposito'];
/** Ruoli delle strutture lungo il percorso: ritiro → stabilimento cliente → riconsegna. */
export function roles(t) {
  const d = dirOf(t), f = faseOf(t), cl = { k: ['cliente'], lab: 'stabilimento cliente' };
  const ret = t.deposito68 ? { k: MAGK, lab: 'deposito del pieno al piazzale' } : d === 'import' ? { k: EMPTYK, op: 'riconsegna_vuoto', lab: 'riconsegna container vuoto' } : { k: PORTK, op: 'consegna_pieno', lab: 'consegna container pieno al terminal portuale' };
  if (f === 'recupero') return { ritiro: t.mag64 ? { k: MAGK, lab: 'ritiro in magazzino' } : { ...cl, lab: 'ritiro presso lo stabilimento (container sganciato)' }, destinazione: ret, riconsegna: ret };
  const pick = t.mag64?.tipo === 'consegna' ? { k: MAGK, lab: 'ritiro pieno al piazzale' } : d === 'import' ? { k: PORTK, op: 'ritiro_pieno', lab: 'ritiro container pieno al terminal portuale' } : t.mag64 ? { k: MAGK, lab: 'ritiro vuoto in magazzino' } : { k: EMPTYK, op: 'ritiro_vuoto', lab: 'ritiro container vuoto' };
  return { ritiro: pick, destinazione: cl, riconsegna: f === 'sgancio' ? null : ret };
}
/** Fasi del percorso con stato del container (pieno/vuoto). */
export function phases(t) {
  const d = dirOf(t), f = faseOf(t), A = d === 'import' ? 'pieno' : 'vuoto', B = d === 'import' ? 'vuoto' : 'pieno';
  if (f === 'recupero') return [{ da: 'ritiro', a: 'destinazione', stato: B }];
  return f === 'sgancio' ? [{ da: 'ritiro', a: 'destinazione', stato: A }] : [{ da: 'ritiro', a: 'destinazione', stato: A }, { da: 'destinazione', a: 'riconsegna', stato: B }];
}
const SLOT = { ritiro: 'ritiro', destinazione: 'destinazione', riconsegna: 'riconsegna' };
export function roleProblems(env, t) {
  const out = [], R = roles(t);
  for (const s of Object.keys(SLOT)) {
    const r = R[s], l = env.loc?.[t[s]]; if (!r || !l || !l.tipo || !KINDS[l.tipo]) continue;
    if (!r.k.includes(l.tipo)&&!env.calendarioTerminal73?.role(l,r.op,t)) out.push(['STRUTTURA_RUOLO', l.nome + ' è «' + KINDS[l.tipo] + '»: non ammesso per ' + r.lab]);
    if (l.tipo !== 'cliente') {
      if (r.op && l.operazioni?.length && !l.operazioni.includes(r.op)) out.push(['STRUTTURA_OPERAZIONE', l.nome + ': operazione «' + OPS[r.op] + '» non consentita']);
      if (l.formati?.length && !l.formati.includes(t.formato)) out.push(['STRUTTURA_FORMATO', l.nome + ' non gestisce il formato ' + t.formato]);
    }
  }
  return out;
}
const nz = s => String(s ?? '').trim().toUpperCase();
/** Riutilizzo diretto del vuoto IMPORT per un EXPORT: solo con tutte le condizioni verificate. Nessuna intercambiabilità presunta. */
export function reuseEval(a, b, { byNum = {}, carrierAllows } = {}) {
  const why = [], ca = byNum[a.container];
  if (dirOf(a) !== 'import' || dirOf(b) !== 'export') return { ok: false, motivi: ['serve un IMPORT seguito da un EXPORT'] };
  if (!a.container || !ca) why.push('container IMPORT non registrato');
  else {
    if (!ca.streetTurn?.autorizzato) why.push('riutilizzo non autorizzato dalla compagnia'); else if (!String(ca.streetTurn.riferimento || '').trim()) why.push('riferimento dell’autorizzazione mancante');
    if (carrierAllows && !carrierAllows(ca.compagnia)) why.push('compagnia non abilitata al riutilizzo');
    if (nz(ca.compagnia) !== nz(b.compagnia)) why.push('compagnia del booking EXPORT diversa dal container');
    if (ca.formato !== b.formato) why.push('formato diverso dal booking EXPORT');
    if (ca.condizioni !== 'idoneo') why.push(ca.condizioni ? 'container non idoneo (' + ca.condizioni + ')' : 'condizioni del container non verificate');
  }
  if (!b.booking) why.push('booking EXPORT mancante'); if (nz(a.compagnia) !== nz(b.compagnia)) why.push('compagnia dei due viaggi diversa'); if (a.formato !== b.formato) why.push('formato dei due viaggi diverso');
  return { ok: !why.length, motivi: why };
}
export const isDh = t => t.tipo === 'sgancio' || !!t.dh || !!t.recupero;
/** Combinazioni individuate tra viaggi (suggerimenti: l'abbinamento definitivo resta al motore). */
export function findCombos(trips, { portOf = () => null, byNum = {}, carrierAllows, max = 60 } = {}) {
  const T = trips.filter(t => t.esec !== 'completato' && t.data), out = [], day = d => Date.parse(d + 'T00:00:00Z') / 864e5;
  const near = (x, y) => x && y && (x === y || (portOf(x) && portOf(x) === portOf(y)));
  for (const a of T) for (const b of T) {
    if (a.id === b.id || (a.data + a.ora) > (b.data + b.ora) || ((a.data + a.ora) === (b.data + b.ora) && a.id > b.id) || day(b.data) - day(a.data) > 1) continue;
    const chain = near(a.riconsegna || a.destinazione, b.ritiro), site = a.destinazione && a.destinazione === b.destinazione;
    if (!chain && !site) continue;
    const tags = [], p1 = portOf(a.riconsegna), p2 = portOf(b.ritiro);
    if (site && (isDh(a) || isDh(b))) tags.push('Sgancio + aggancio'); else if (site) tags.push('Stesso stabilimento');
    if (chain && !site) tags.push('Concatenabile (meno km a vuoto)');
    if (p1 && p2 && p1 !== p2) tags.push('Napoli ↔ Salerno');
    if (a.data !== b.data) tags.push('Multigiorno');
    if (b.recupero || a.recupero) tags.push('Recupero container sganciato');
    const reuse = dirOf(a) === 'import' && dirOf(b) === 'export' && chain ? reuseEval(a, b, { byNum, carrierAllows }) : null;
    out.push({ a: a.id, b: b.id, tipo: comboType(a, b), tags, riuso: reuse });
  }
  return out.slice(0, max);
}
export const comboType = (a, b) => DIRL[dirOf(a)] + ' + ' + DIRL[dirOf(b)];
