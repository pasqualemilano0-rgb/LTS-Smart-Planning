/** Isolamento dell'anteprima: solo indirizzi locali. Le Edge Functions e GitHub sono sostituite dal backend simulato della stessa origine; ogni altra rete è rifiutata. */
(() => {
  if (!['127.0.0.1', 'localhost'].includes(location.hostname)) { document.documentElement.replaceChildren(); throw new Error('Anteprima disponibile solo in locale.'); }
  const reale = globalThis.fetch.bind(globalThis), rifiutate = [];
  const via = u => {
    if (u.origin === location.origin || u.protocol === 'blob:' || u.protocol === 'data:') return u.href;
    if (u.origin === 'https://otrqynkscpbeyuvdlgpg.supabase.co' && /^\/functions\/v1\/[a-z-]+$/.test(u.pathname)) return '/__mock' + u.pathname;
    if (u.origin === 'https://api.github.com' && u.pathname.endsWith('/actions/runs')) return '/__mock/github';
    rifiutate.push(u.origin); return null;
  };
  globalThis.fetch = (r, o) => { const v = via(new URL(r instanceof Request ? r.url : r, document.baseURI)); return v === null ? Promise.reject(new TypeError('Rete esterna non consentita nell’anteprima.')) : reale(r instanceof Request ? new Request(v, r) : v, v.startsWith('/__mock') ? { ...o, mode: 'same-origin', referrerPolicy: 'same-origin' } : o); };
  /** Il canale Realtime resta spento: il codice reale prosegue con l'aggiornamento periodico. */
  globalThis.WebSocket = class extends EventTarget { constructor() { super(); this.readyState = 3; } send() {} close() {} };
  globalThis.__ltsReteRifiutata = rifiutate;
})();
