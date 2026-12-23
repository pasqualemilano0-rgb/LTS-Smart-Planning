import { collect } from './lts-import.mjs';

const KINDS = ['driver', 'site', 'tariff', 'extra'];
const MAX_BYTES = 256 * 1024;
/** V6.9: generazione sp69 = intero (0 = nessuno snapshot ancora pubblicato, job spento o mai eseguito); V5.1: "n:md5". */
const validVersion = v => (typeof v === 'string' && /^\d+:[a-f0-9]{32}$/.test(v)) || (Number.isSafeInteger(v) && v >= 0);
const NUM = ['viaggi', 'autisti', 'autistiInattivi', 'viaggiInattivi', 'giorniConDati', 'autistaGiorni', 'clienti', 'localita', 'importiMancanti', 'senzaImporto', 'giorniObiettivo', 'giornateIncomplete', 'mesiObiettivo', 'autistaMesi', 'mesiIncompleti'];
/** Memoria sp69: solo aggregati numerici (stessi campi del riepilogo memoria67), nessun dato grezzo. */
const memoria69 = m => (m && typeof m === 'object' && !Array.isArray(m) && NUM.every(k => Number.isSafeInteger(m[k]) && m[k] >= 0) && [m.importoRegistrato, m.mediaGiornoAutista].every(v => v === null || Number.isSafeInteger(v)) ? { ...Object.fromEntries(NUM.map(k => [k, m[k]])), importoRegistrato: m.importoRegistrato, mediaGiornoAutista: m.mediaGiornoAutista, dal: typeof m.dal === 'string' ? m.dal.slice(0, 10) : null, al: typeof m.al === 'string' ? m.al.slice(0, 10) : null } : null);

async function readPages(client, previous) {
  const page = await client.cloudPage(previous?.version ?? null);
  if (!validVersion(page.version) || typeof page.enabled !== 'boolean') throw new Error('Risposta cloud non valida.');
  const info = { enabled: page.enabled, lastOk: page.lastOk, lastAttempt: page.lastAttempt, anomaly: page.anomaly };
  if (!page.enabled || !page.lastOk || page.version === 0) return { info };
  if (!Number.isFinite(Date.parse(page.lastOk))) throw new Error('Data cloud non valida.');
  if (page.unchanged === true && page.version === previous?.version) return { ...previous, info };

  const buckets = Object.fromEntries(KINDS.map(kind => [kind, []]));
  const keys = new Set(), cursors = new Set();
  const encoder = new TextEncoder();
  let bytes = 0;
  for (let part = page; ; ) {
    if (part.version !== page.version) throw Object.assign(new Error('Generazione cloud cambiata.'), { status: 409 });
    bytes += encoder.encode(JSON.stringify(part)).length;
    if (bytes > MAX_BYTES) throw new Error('Limite di lettura cloud raggiunto. Controlla la dimensione dello snapshot.');
    if (!part.enabled || !Array.isArray(part.rows) || part.rows.length > 8) throw new Error('Pagina cloud non valida.');
    for (const row of part.rows) {
      if (!KINDS.includes(row.kind) || typeof row.key !== 'string' || keys.has(row.key) || !row.data || keys.size >= 4000) {
        throw new Error('Record cloud non valido o duplicato.');
      }
      keys.add(row.key);
      buckets[row.kind].push(row.data);
    }
    if (part.next === null) break;
    if (typeof part.next !== 'string' || part.next !== part.rows.at(-1)?.key || cursors.has(part.next)) throw new Error('Cursore cloud non valido.');
    cursors.add(part.next);
    part = await client.cloudPage(page.version, part.next);
  }
  const memory = (Array.isArray(page.memory) ? page.memory.slice(0, 20) : []).filter(
    row => typeof row?.city === 'string' && Number.isSafeInteger(row.trips) && row.trips >= 3 && Number.isSafeInteger(row.days) && row.days > 0
  );
  return { version: page.version, info, memory, memoria: memoria69(page.memory), buckets };
}

export async function readCloud(client, previous = null) {
  try { return await readPages(client, previous); }
  catch (error) {
    if (error.status !== 409) throw error;
    return readPages(client, null);
  }
}

export function cloudImport(snapshot, extras = {}) {
  const rows = snapshot.buckets;
  return collect({
    tariffs: { tariffs: rows.tariff, extraRates: rows.extra },
    drivers: { drivers: rows.driver },
    states: [{ customers: rows.site }],
    ...extras,
  });
}
