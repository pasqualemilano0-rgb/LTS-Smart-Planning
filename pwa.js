/** Stato di installazione della PWA da segnali dal vivo: display-mode, beforeinstallprompt, appinstalled. Nessun flag persistente: dopo una disinstallazione lo stato torna a quello reale del browser. */
export const installState = ({ standalone = false, iosStandalone = false, deferred = false, installedEvt = false, related = false } = {}) =>
  standalone || iosStandalone ? 'in-esecuzione' : installedEvt ? 'installata-sessione' : related ? 'installata-rilevata' : deferred ? 'installabile' : 'non-determinabile';
export const LABEL = {
  'in-esecuzione': 'In esecuzione come app installata.', 'installata-sessione': 'App installata ora su questo dispositivo.', 'installata-rilevata': 'App installata rilevata dal browser.',
  installabile: 'Installabile su questo dispositivo.', 'non-determinabile': 'Stato non determinabile dal browser: installa da menu del browser (iPhone: Condividi → Aggiungi a Home).',
};
export function initPwa(win, onChange = () => {}) {
  const s = { deferred: null, installedEvt: false, related: false, standalone: false, iosStandalone: false };
  const mq = win.matchMedia?.('(display-mode: standalone)'), read = () => { s.standalone = !!mq?.matches; s.iosStandalone = win.navigator?.standalone === true; };
  const state = () => installState({ standalone: s.standalone, iosStandalone: s.iosStandalone, deferred: !!s.deferred, installedEvt: s.installedEvt, related: s.related }), emit = () => onChange(state());
  win.addEventListener('beforeinstallprompt', e => { e.preventDefault(); s.deferred = e; s.installedEvt = false; emit(); });
  win.addEventListener('appinstalled', () => { s.deferred = null; s.installedEvt = true; emit(); });
  mq?.addEventListener?.('change', () => { read(); emit(); });
  read();
  /** Rivaluta lo stato dai segnali reali: all'avvio e a ogni ritorno in primo piano (installazione/disinstallazione avvenute mentre l'app era in background). */
  const rivaluta = () => Promise.resolve().then(() => win.navigator?.getInstalledRelatedApps?.()).then(a => { read(); if (Array.isArray(a)) { s.related = a.length > 0; if (!s.related && !s.standalone && !s.iosStandalone) s.installedEvt = false; } else if (!s.standalone && !s.iosStandalone) { s.related = false; s.installedEvt = false; } emit(); }).catch(() => { read(); if (!s.standalone && !s.iosStandalone) { s.related = false; s.installedEvt = false; } emit(); });
  rivaluta();
  win.addEventListener('pageshow', rivaluta); win.document?.addEventListener('visibilitychange', () => { if (win.document.visibilityState === 'visible') rivaluta(); });
  return { state, rivaluta, install: async () => { const d = s.deferred; if (!d) return 'nessun-prompt'; s.deferred = null; d.prompt(); const r = await d.userChoice?.catch(() => null); emit(); return r?.outcome ?? 'sconosciuto'; } };
}
