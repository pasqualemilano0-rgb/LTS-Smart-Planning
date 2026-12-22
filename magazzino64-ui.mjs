/** V6.4 SMART CONTAINER POOL — sezione Magazzino dell'Inventario container (solo presentazione: regole e scritture in magazzino64.mjs). */
import { esc, chip6, navBtn } from './desk53.js';
import { risk } from './containers.js';
import { ico } from './icons.js';
import { sedeAttiva } from './clienti65.mjs';
import { CATEGORIE, INTENTI, categoria, saldo, ordina, ignoti, prenotato, attivi, suggerimenti, valutaRiconsegna, anomalie, inMagazzino, versione, esegui, OPS, testa } from './magazzino64.mjs';

const CHIP = { scarico: ['inf', 'In scarico'], disponibili: ['ok', 'Vuoto disponibile'], riconsegna: ['wa', 'Da riconsegnare'], riservati: ['te', 'Riservato'], usciti: ['gy', 'Uscito'] };
const FORM = ['20', '40', '40HC', '45'], quando = ms => (ms ? new Date(ms).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' }) : '—'), dataIt = v => (v ? String(v).slice(0, 10).split('-').reverse().join('/') + ' ' + String(v).slice(11, 16) : '');
const opz = (L, v, vuoto) => (vuoto != null ? `<option value="">${vuoto}</option>` : '') + L.map(([k, n]) => `<option value="${esc(k)}"${k === (v ?? '') ? ' selected' : ''}>${esc(n)}</option>`).join('');
/** X: { S, ses, mem(), ctx(), CONT, locName, nowMin(), companies(), salvaRif(id), dopo(msg, viaggiCambiati), apriViaggio(id), render } */
export function creaMagazzino(X) {
  const st = { f: '', aperti: new Set(), bozze: {}, err: '', occupato: false }, { S } = X, voci = () => X.CONT().filter(c => c.mag);
  const b = (k, n) => st.bozze[k]?.[n];
  async function fai(op, numero, args = {}) {
    if (st.occupato) return; st.occupato = true; st.err = '';
    try {
      const amb = { S, ses: X.ses, mem: X.mem(), ctx: X.ctx }; let r;
      try { r = await esegui(amb, op, numero, args); } catch (e) { if (!e.conferma) throw e; if (!confirm(e.message + '\n\nConfermi?')) return X.render(); r = await esegui(amb, op, numero, { ...args, conferma: true }); }
      if (r.c) { delete st.bozze[numero]; if (op === 'ingresso') delete st.bozze.nuovo; } X.dopo(r.msg ?? '', !!r.viaggiCambiati);
    } catch (e) { if (!e.mag) console.error(e); st.err = e.message; X.render(); } finally { st.occupato = false; }
  }
  const risp = r => (r.minuti > 0 || r.km > 0 ? ' · evitabili ' + [r.minuti > 0 && r.minuti + ' min', r.km > 0 && r.km + ' km', r.costo > 0 && r.costo.toFixed(2).replace('.', ',') + ' € di carburante'].filter(Boolean).join(', ') : r.minuti == null ? ' · risparmio non misurabile' : ' · nessun risparmio');
  function proposte(c, x) {
    const s = suggerimenti(c, S, x), r = risk(c, X.nowMin()), v = s.ok.slice(0, 3);
    return `<div class="mz-p"><b>Riutilizzi possibili</b>${v.map(p => `<div class="mz-r"><span>${esc(p.t.id)} · ${esc(p.t.cliente)} · ${dataIt(p.t.data + 'T' + p.t.ora)}<small>${esc(risp(p).slice(3))}${p.avvisi.length ? '. Da verificare: ' + esc(p.avvisi.join('; ')) : ''}</small></span><button type="button" class="btn sm" data-mzo="riserva" data-u="${esc(p.t.uid)}">Riserva</button></div>`).join('') || `<p class="note">${s.no.length ? 'Nessun ordine export compatibile adesso.' : 'Nessun ordine export senza container: resta disponibile per il futuro.'}</p>`}
    ${r.level !== 'ok' && !v.length ? '<p class="hint warn">Scadenza vicina e nessun riutilizzo compatibile: valuta Riconsegna.</p>' : ''}${s.no.length ? `<details><summary>${s.no.length} ${s.no.length === 1 ? "ordine non compatibile" : "ordini non compatibili"}</summary><ul class="slist">${s.no.slice(0, 8).map(p => `<li>${esc(p.t.id)}: ${esc(p.blocchi.join('; '))}</li>`).join('')}</ul></details>` : ''}</div>`;
  }
  function ritorno(c, x) {
    const a = { data: b(c.numero, 'data') ?? '', ora: b(c.numero, 'ora') ?? '', terminal: b(c.numero, 'terminal') ?? c.riconsegnaA ?? '' }, r = valutaRiconsegna(c, a, S, x), T = S.locations.filter(l => ['porto', 'terminal', 'terminal_esterno', 'deposito'].includes(l.tipo) && l.id !== x.magazzino).map(l => [l.id, l.nome]);
    return `<form class="mz-p" data-mzr="${esc(c.numero)}"><b>Proposta di riconsegna</b><div class="grid"><div><label>Terminal o deposito<select name="terminal">${opz(T, a.terminal, 'da confermare')}</select></label></div><div><label>Data<input type="date" name="data" value="${esc(a.data)}"></label></div><div><label>Ora<input type="time" name="ora" value="${esc(a.ora)}"></label></div></div>
    ${r.blocchi.length ? `<p class="hint warn">Manca per programmare: ${esc(r.blocchi.join('; '))}.</p>` : ''}${r.avvisi.length ? `<p class="note">Da verificare: ${esc(r.avvisi.join('; '))}.</p>` : ''}<button class="btn sm">Conferma e crea viaggio</button></form>`;
  }
  function dati(c, k, ris) {
    const L = S.locations.filter(l => ['porto', 'terminal', 'terminal_esterno', 'deposito'].includes(l.tipo)).map(l => [l.id, l.nome]), v = (n, d) => b(c.numero, 'm_' + n) ?? d ?? '', cicli = [...(c.magCicli ?? [])].reverse();
    return `<details class="mz-d" data-mzd="${esc(c.numero)}"${st.aperti.has(c.numero) ? ' open' : ''}><summary>Dati e storico</summary>${k === 'usciti' ? '' : `<form class="grid" data-mzm="${esc(c.numero)}"><div><label>Compagnia<input name="m_compagnia" list="mz-comp" value="${esc(v('compagnia', c.compagnia))}"></label></div><div><label>Formato<select name="m_formato">${opz(FORM.map(f => [f, f]), v('formato', c.formato), 'non noto')}</select></label></div><div><label>Scadenza riconsegna<input type="datetime-local" name="m_scadenzaRiconsegna" value="${esc(v('scadenzaRiconsegna', c.scadenzaRiconsegna))}"></label></div><div><label>Condizioni<select name="m_condizioni">${opz([['idoneo', 'idoneo'], ['da_verificare', 'da verificare'], ['danneggiato', 'danneggiato']], v('condizioni', c.condizioni), 'non verificate')}</select></label></div><div><label>Riferimento autorizzazione al riutilizzo<input name="m_stRif" value="${esc(v('stRif', c.streetTurn?.riferimento))}" placeholder="rilasciato dalla compagnia"></label></div><div><label>Terminal di restituzione<select name="m_riconsegnaA">${opz(L, v('riconsegnaA', c.riconsegnaA), 'non noto')}</select></label></div><div class="row"><button class="btn alt sm">Salva dati</button>${ris ? '' : '<button type="button" class="btn alt sm" data-mzo="annulla">Annulla inserimento</button>'}</div></form>`}
    <h3>Storico</h3><ul class="slist">${[...(c.storico ?? [])].reverse().slice(0, 40).map(e => `<li>${esc(quando(e.ts * 60000))} · ${esc(e.ev)}${e.nota ? ' · ' + esc(e.nota) : ''}</li>`).join('')}</ul>${cicli.length ? `<h3>Permanenze precedenti</h3><ul class="slist">${cicli.map(m => `<li>n. ${m.n}: ${esc(quando(m.ingresso))} → ${esc(quando(m.uscita))} · ${esc(m.esito ?? '')}</li>`).join('')}</ul>` : ''}</details>`;
  }
  function scheda(c, x) {
    const k = categoria(c, S), t = prenotato(c, S), r = risk(c, X.nowMin()), [cl, n] = c.mag.fase === 'annullato' ? ['gy', 'Annullato'] : CHIP[k], ign = ignoti(c), dentro = k !== 'usciti', arrivo = dentro && !t && attivi(S, c.numero)[0], vuoto = c.mag.fase === 'vuoto';
    return `<article class="card mz-c" data-mzc="${esc(c.numero)}"><header><h3>${esc(c.numero)}</h3>${chip6(cl, n)}</header><p>${esc(c.compagnia || 'compagnia non nota')} · ${esc(c.formato || 'formato non noto')} · ${dentro ? 'arrivato ' + esc(quando(c.mag.ingresso)) + (vuoto ? ', vuoto dal ' + esc(quando(c.mag.vuoto)) : '') : esc(c.mag.esito ?? '') + ' · ' + esc(quando(c.mag.uscita))}</p>
    ${dentro ? `${c.scadenzaRiconsegna ? `<p><span class="tag ${r.level === 'ok' ? 'ok' : r.level}">Scadenza ${esc(dataIt(c.scadenzaRiconsegna))}${r.level === 'ok' ? '' : ' · ' + (r.level === 'bad' ? 'scaduta' : 'meno di 48 ore')}</span></p>` : ''}
    <div class="mz-a"><label class="ck mz-v"><input type="checkbox" data-mzv${vuoto ? ' checked' : ''}${t ? ' disabled' : ''}> <b>Vuoto</b></label>${vuoto ? `<div class="mz-i" role="group" aria-label="Destinazione di ${esc(c.numero)}">${Object.entries(INTENTI).map(([i, l]) => `<button type="button" data-mzi="${i}" aria-pressed="${c.mag.intento === i}">${l}</button>`).join('')}</div>` : ''}</div>
    ${t ? `<div class="mz-p mz-r"><span><b>${t.mag64.tipo === 'riconsegna' ? 'Riconsegna' : 'Riutilizzo'} ${esc(t.id)}</b><small>${esc(t.cliente || '')} · ${dataIt(t.data + 'T' + t.ora)} · ${t.esec ? 'viaggio iniziato' : 'da eseguire'}</small></span><span class="row"><button type="button" class="btn sm" data-mzo="uscita">Conferma uscita</button><button type="button" class="btn alt sm" data-mzt="${esc(t.id)}">Vedi viaggio</button>${t.esec ? '' : '<button type="button" class="btn alt sm" data-mzo="rilascia">Annulla prenotazione</button>'}</span></div>` : arrivo ? `<p class="hint warn">Ancora nel viaggio ${esc(arrivo.id)}: completalo o scollegalo prima di riservare il container.</p>` : k === 'disponibili' ? proposte(c, x) : k === 'riconsegna' ? ritorno(c, x) : ''}
    ${vuoto && !t ? `${ign.length ? `<p class="note">Non noto: ${esc(ign.join(', '))}.</p>` : ''}<button type="button" class="lnk" data-mzo="uscita">Già uscito senza viaggio</button>` : ''}` : c.mag.fase === 'uscito' ? '<button type="button" class="lnk" data-mzo="annullaUscita">Correggi uscita</button>' : ''}${dati(c, k, !!t)}</article>`;
  }
  function vista() {
    const x = X.ctx(), L = voci(), tot = saldo(L, S), an = anomalie(L, S), f = st.f, V = ordina(L.filter(c => (f ? categoria(c, S) === f : categoria(c, S) !== 'usciti')), X.nowMin()), sede = S.locations.filter(l => ['cliente', 'deposito', 'terminal_esterno'].includes(l.tipo) && (sedeAttiva(l) || l.id === x.magazzino)).map(l => [l.id, l.nome]), fuori = X.CONT().filter(c => !inMagazzino(c));
    return `<section class="card" id="mz"><h2>Magazzino</h2><p class="note">Container import scaricati: spunta <b>Vuoto</b> e il container è subito disponibile per i prossimi riutilizzi. Nessuna posizione da indicare.</p>
    <nav class="pl6" aria-label="Filtri del magazzino">${[['', 'Presenti'], ...CATEGORIE].map(([k, n]) => `<button type="button" data-mzf="${k}"${k === f ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"'}>${n} <b>${k ? tot[k] : tot.presenti}</b></button>`).join('')}</nav>
    ${st.err ? `<p class="hint warn" role="alert" id="mz-err">${esc(st.err)}</p>` : ''}${an.map(a => `<p class="hint warn">${esc(a.motivo)}. <button type="button" class="lnk" data-mzs="${esc(a.numero)}" data-u="${esc(a.uid)}">Scollega</button></p>`).join('')}
    <form id="mz-n" class="grid"><div><label>Numero container<input name="numero" list="mz-num" value="${esc(b('nuovo', 'numero') ?? '')}" autocomplete="off" autocapitalize="characters" required></label></div><div><label>Compagnia (se nota)<input name="compagnia" list="mz-comp" value="${esc(b('nuovo', 'compagnia') ?? '')}"></label></div><div><label>Formato<select name="formato">${opz(FORM.map(q => [q, q]), b('nuovo', 'formato'), 'non noto')}</select></label></div><div class="row"><button class="btn">${ico('plus', 16)} In scarico</button></div></form>
    <datalist id="mz-num">${fuori.map(c => `<option value="${esc(c.numero)}">`).join('')}</datalist><datalist id="mz-comp">${X.companies().map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    <details${x.magazzino && x.env.loc[x.magazzino] ? '' : ' open'}><summary>Riferimento del magazzino per i viaggi${x.env.loc[x.magazzino] ? ': ' + esc(X.locName(x.magazzino)) : ' (da configurare una volta)'}</summary>${sede.length ? `<label>Struttura in anagrafica<select id="mz-rif">${opz(sede, x.magazzino, '—')}</select></label>` : `<p class="note">Aggiungi prima il magazzino tra le strutture.</p>${navBtn('clienti', 'Stabilimenti')}`}</details></section>
    <div class="mz-l">${V.map(c => scheda(c, x)).join('') || `<p class="note card">${f ? 'Nessun container in questo filtro.' : 'Nessun container in magazzino.'}</p>`}</div>`;
  }
  function lega() {
    const v = document.getElementById('view'), Q = (s, f) => v.querySelectorAll(s).forEach(f), num = e => e.closest('[data-mzc]').dataset.mzc, ver = n => versione(testa(X.mem().obs, n)); const att = Object.fromEntries(voci().map(c => [c.numero, ver(c.numero)]));
    const bozza = (f, k) => { f.oninput = e => { (st.bozze[k] ??= {})[e.target.name] = e.target.value; }; };
    Q('[data-mzf]', e => { e.onclick = () => { st.f = e.dataset.mzf; st.err = ''; X.render(); }; }); Q('[data-mzt]', e => { e.onclick = () => X.apriViaggio(e.dataset.mzt); });
    Q('[data-mzv]', e => { e.onchange = () => fai('vuoto', num(e), { si: e.checked, atteso: att[num(e)] }); }); Q('[data-mzi]', e => { e.onclick = () => fai('intento', num(e), { intento: e.dataset.mzi, atteso: att[num(e)] }); });
    Q('[data-mzo]', e => { e.onclick = () => fai(e.dataset.mzo, num(e), { uid: e.dataset.u, atteso: att[num(e)] }); }); Q('[data-mzs]', e => { e.onclick = () => fai('risolvi', e.dataset.mzs, { uid: e.dataset.u }); });
    Q('[data-mzd]', e => { e.ontoggle = () => { st.aperti[e.open ? 'add' : 'delete'](e.dataset.mzd); }; });
    Q('[data-mzr]', f => { const n = f.dataset.mzr; bozza(f, n); f.onchange = () => X.render(); f.onsubmit = e => { e.preventDefault(); fai('riconsegna', n, { ...Object.fromEntries(new FormData(f)), atteso: att[n] }); }; });
    Q('[data-mzm]', f => { const n = f.dataset.mzm; bozza(f, n); f.onsubmit = e => { e.preventDefault(); const d = Object.fromEntries([...new FormData(f)].map(([k, w]) => [k.slice(2), w])); fai('modifica', n, { ...d, st: !!d.stRif.trim(), atteso: att[n] }); }; });
    const n = v.querySelector('#mz-n'); bozza(n, 'nuovo'); n.onsubmit = e => { e.preventDefault(); fai('ingresso', n.numero.value, { compagnia: n.compagnia.value, formato: n.formato.value }); };
    const r = v.querySelector('#mz-rif'); if (r) r.onchange = async () => { await X.salvaRif(r.value); X.dopo('Riferimento del magazzino salvato.', false); };
  }
  /** Prenotazioni rimaste senza viaggio (eliminato in Viaggi): registrate nello storico; la disponibilità è già corretta. */
  async function riconcilia() { for (const c of voci()) if (inMagazzino(c) && c.mag.pren && !prenotato(c, S)) try { await esegui({ S, ses: X.ses, mem: X.mem(), ctx: X.ctx }, 'rilascia', c.numero, { atteso: versione(c) }); } catch (e) { if (!e.mag) throw e; } }
  return { vista, lega, riconcilia, apri: n => { st.f = ''; st.err = ''; st.aperti.add(n); }, st, OPS };
}
