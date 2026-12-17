import { readFileSync, writeFileSync } from 'node:fs';
const [out, ...files] = process.argv.slice(2), R = files.map(f => JSON.parse(readFileSync(f, 'utf8'))), A = {};
for (const r of R) for (const [k, v] of Object.entries(r.A)) { const a = (A[k] ||= {}); for (const [m, x] of Object.entries(v)) a[m] = (a[m] || 0) + x; }
const T = Object.fromEntries(Object.entries(A).map(([k, a]) => [k, { scenari: a.n, puntualitaPercent: +(100 * a.punt / a.n).toFixed(2), ritardoMedioMin: +(a.ritardo / a.n).toFixed(2), nonAssegnatiMedi: +(a.nonAss / a.n).toFixed(2), vuotoMinMedio: +(a.vuoto / a.n).toFixed(0), attesaMinMedia: +(a.attesa / a.n).toFixed(0), cvGuadagno: +(a.cv / a.n).toFixed(4), stdOre: +(a.stdOre / a.n).toFixed(2), msMedi: +(a.ms / a.n).toFixed(0) }]));
const o = { scenari: R.reduce((s, r) => s + r.scenari, 0), violazioni: R.reduce((s, r) => s + r.violazioni, 0), durataSecTotale: +R.reduce((s, r) => s + r.durataSec, 0).toFixed(0), risultati: T, nota: 'Risultati simulati: non rappresentano prestazioni reali.' };
writeFileSync(out, JSON.stringify(o, null, 1)); console.log(JSON.stringify(o, null, 1));
