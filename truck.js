const NUM = v => (v === '' || v == null || !Number.isFinite(+v) ? null : +v);
const DIM = { altezza: 'altezza', larghezza: 'larghezza', lunghezza: 'lunghezza', massa: 'massa', assi: 'assi', asse: 'caricoAsse' };
/** Controllo restrizioni mezzi pesanti per tratta. Nessuna restrizione registrata o dato mancante = NON verificabile (mai "sicuro"). */
export function checkRestrictions(veh, restr, { now = Date.now(), maxAgeDays = 365 } = {}) {
  const viol = [], unv = [];
  if (!restr.length) return { stato: 'non verificabile', violazioni: viol, nonVerificabili: ['nessuna restrizione registrata per la tratta: ponti, sottopassi, ZTL e divieti non verificabili'] };
  for (const r of restr) {
    const age = r.verificato ? (now - Date.parse(r.verificato)) / 864e5 : null;
    if (age == null || age > maxAgeDays) unv.push((r.nota || r.tipo) + ': restrizione ' + (age == null ? 'senza data di verifica' : 'non aggiornata'));
    if (['divieto', 'ztl', 'festivo', 'temporanea'].includes(r.tipo)) { if (r.bloccante) viol.push((r.nota || r.tipo) + ' (' + r.tipo + ')'); else unv.push((r.nota || r.tipo) + ': verifica manuale della validità al momento del transito'); continue; }
    const f = DIM[r.tipo]; if (!f) { unv.push('tipo di restrizione non gestito: ' + r.tipo); continue; }
    const v = NUM(veh?.[f]), max = NUM(r.valoreMax); if (v == null || max == null) { unv.push((r.nota || r.tipo) + ': dato del veicolo o limite mancante'); continue; }
    if (v > max) viol.push((r.nota || r.tipo) + ': ' + f + ' ' + v + ' > ' + max);
  }
  return { stato: viol.length ? 'bloccata' : unv.length ? 'non verificabile' : 'compatibile con le restrizioni registrate', violazioni: viol, nonVerificabili: unv };
}
/** Costo itinerario: solo con tutti i parametri necessari, altrimenti null per voce. Costi aziendali, distinti dai compensi. */
export function routeCost({ kmPieno, kmVuoto, consumoPieno, consumoVuoto, prezzoGasolio, pedaggio }) {
  const kp = NUM(kmPieno), kv = NUM(kmVuoto), cp = NUM(consumoPieno), cv = NUM(consumoVuoto), pr = NUM(prezzoGasolio), pe = NUM(pedaggio);
  const litri = kp != null && kv != null && cp != null && cv != null ? (kp * cp + kv * cv) / 100 : null, carb = litri != null && pr != null ? litri * pr : null;
  return { km: kp != null && kv != null ? kp + kv : null, litri, carburante: carb, pedaggio: pe, totale: carb != null && pe != null ? carb + pe : null, costoKm: carb != null && pe != null && kp + kv > 0 ? (carb + pe) / (kp + kv) : null };
}
export function haversine(a, b) { const R = 6371000, t = x => x * Math.PI / 180, dl = t(b.lat - a.lat), dn = t(b.lon - a.lon), h = Math.sin(dl / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }
export const insideGeofence = (p, g) => haversine(p, g) <= g.raggio;
/** Conservazione limitata dei punti GPS (eventuali): elimina oltre maxHours. */
export const purgeGps = (pts, nowMs, maxHours = 24) => pts.filter(p => nowMs - p.ts <= maxHours * 3600000);
