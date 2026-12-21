/** Menu laterale comprimibile (solo presentazione; stato solo in memoria, nessun salvataggio). */
const b = document.getElementById('navtoggle');
if (b) { const set = on => { document.body.classList.toggle('nav-min', on); b.setAttribute('aria-expanded', String(!on)); b.title = on ? 'Espandi menu' : 'Comprimi menu'; b.setAttribute('aria-label', b.title); }; b.onclick = () => set(!document.body.classList.contains('nav-min')); set(false); }
