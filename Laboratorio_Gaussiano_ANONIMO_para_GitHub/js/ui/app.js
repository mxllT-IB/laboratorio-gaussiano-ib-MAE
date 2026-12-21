/* ============================================================================
   LABORATORIO GAUSSIANO — js/ui/app.js
   Interfaz de usuario: estado de la aplicación, controles T/R/L, secciones,
   animaciones, experimentos, figuras y exportaciones. Toda la matemática
   procede de los módulos js/core; aquí sólo se orquesta y se presenta.
   ============================================================================ */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const X = LG.exact, P = LG.primes, G = LG.graph, M = LG.minimax, V = LG.verify, S = LG.store, E = LG.exportar, CH = LG.charts, F = LG.figures;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  /* ---------------- avisos y estado ---------------- */
  function toast(msg, type) {
    const el = document.createElement('div'); el.className = 'toast ' + (type || ''); el.textContent = msg; $('toasts').appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .4s'; setTimeout(() => el.remove(), 450); }, type === 'error' ? 7000 : 3500);
  }
  function status(text, frac, busy) { $('status-text').textContent = text; $('status-fill').style.width = (frac == null ? 0 : Math.round(frac * 100)) + '%'; $('status').classList.toggle('busy', !!busy); }
  LG.ui = { toast, status };
  let jsErrors = 0; window.addEventListener('error', e => { jsErrors++; console.error(e.error || e.message); toast('Error de JavaScript: ' + e.message, 'error'); });

  /* ---------------- estado ---------------- */
  const cfg = S.config;
  const app = {
    T: cfg.T || 150, Lcap2: cfg.Lcap2 || 64, L2: cfg.L2 || 2, R2: cfg.R2 || 5, start: cfg.start || [1, 1], theme: cfg.theme || 'pub',
    dom: null, res: null, prof: null, ths: [], comp: null, rhoRows: [], verif: null, verifStatus: 'pendiente', verifNote: '',
    selected: [], path: null, pathTarget: -1, explain: null, explainK: -1, anim: null, calcToken: 0, activeExpId: null, edgeList: null, Ls: [],
    dirty: { minimax: true, umbrales: true, experimentos: true, figuras: true }
  };
  LG.app = app;
  const plane = new LG.PlaneView($('plane'));
  LG.plane = plane;
  if (cfg.layers) plane.setLayers(cfg.layers);
  if (cfg.labelDensity) plane.labelDensity = cfg.labelDensity;
  function saveCfg() { S.setConfig({ T: app.T, Lcap2: app.Lcap2, L2: app.L2, R2: app.R2, start: app.start, theme: app.theme, layers: plane.layers, labelDensity: plane.labelDensity }); }

  const fmt = n2 => n2 === Infinity ? '+∞' : n2 === -1 ? 'no determinado' : X.sqrtStr(n2);
  const fmtDec = n2 => n2 === Infinity || n2 === -1 ? '' : '≈ ' + Math.sqrt(n2).toFixed(4);
  const isVariant = () => !(app.start[0] === 1 && app.start[1] === 1);
  const gauss = id => X.gaussStr(app.dom.ax[id], app.dom.bx[id]);

  /* ---------------- cálculo principal ---------------- */
  async function recompute() {
    const token = ++app.calcToken;
    app.anim = null; app.explain = null; app.explainK = -1; app.path = null; app.pathTarget = -1; app.selected = []; app.verif = null; app.verifStatus = 'pendiente';
    let dom;
    try { status('Generando primos gaussianos para T = ' + app.T + '…', 0.05, true); await new Promise(r => setTimeout(r, 10)); dom = P.buildDomain(app.T); }
    catch (e) { toast(e.message, 'error'); status('Error al generar el dominio', 0, false); return; }
    const startId = dom.idOf(app.start[0], app.start[1]);
    if (startId < 0) { toast('El punto inicial ' + X.gaussStr(app.start[0], app.start[1]) + ' no es un primo gaussiano del dominio. Se usa 1 + i.', 'error'); app.start = [1, 1]; return recompute(); }
    app.dom = dom;
    plane.setState({ dom, res: null, comp: null, path: null, explain: null, anim: null, selected: [], R2: app.R2, L2: app.L2 });
    if (!app._viewInit) { plane.resize(); plane.fitRadius(Math.min(dom.T, 24)); app._viewInit = true; }
    $('txt-nprimos').textContent = dom.n.toLocaleString('es-ES');
    let res;
    try {
      res = await M.computeCostsAsync(dom, startId, app.Lcap2, {
        onProgress: (done, n, cur) => status(`Dijkstra minimax: ${done.toLocaleString('es-ES')} / ${n.toLocaleString('es-ES')} vértices · coste actual ${X.sqrtStr(Math.min(cur, app.Lcap2))}`, 0.1 + 0.8 * done / n, true),
        isCancelled: () => token !== app.calcToken
      });
    } catch (e) { if (token === app.calcToken) toast('Cálculo cancelado', 'warn'); return; }
    if (token !== app.calcToken) return;
    app.res = res; app.prof = M.profile(dom, res); app.ths = M.thresholds(app.prof);
    app.rhoRows = G.latticeDistances(app.Lcap2).map(L2 => { const r = M.rho(dom, res, L2); return { L2, rho2: r.norm2, vertices: r.count, ids: r.ids }; });
    app.Ls = G.latticeDistances(app.Lcap2);
    if (!app.Ls.includes(app.L2)) app.L2 = app.Ls[Math.min(app.Ls.length - 1, 1)];
    for (const k in app.dirty) app.dirty[k] = true;
    status(`Listo: ${dom.n.toLocaleString('es-ES')} primos gaussianos, ${res.unknown ? res.unknown + ' con coste no determinado (> L máx.)' : 'todos los costes determinados'}`, 1, false);
    if (res.unknown) toast(`${res.unknown} vértices exigen saltos mayores que L máx. = ${X.sqrtStr(app.Lcap2)}; sus costes quedan como «no determinado».`, 'warn');
    updateComp(); refreshAll();
    setTimeout(() => runVerification(token), 50);
  }
  function runVerification(token) {
    if (token !== app.calcToken || !app.res) return;
    const big = app.dom.n > 12000;
    status('Verificando con algoritmos independientes (Kruskal/Union-Find, BFS, caminos)…', 0.5, true);
    setTimeout(() => {
      if (token !== app.calcToken) return;
      try {
        const v = V.verifyAll(app.dom, app.res, app.prof, { skipEquivalence: big, pathSample: 2000 });
        app.verif = v; app.verifStatus = v.ok ? 'comprobado' : 'discrepancia';
        app.verifNote = big ? 'Equivalencia BFS omitida por tamaño (> 12 000 vértices); Kruskal, caminos y monotonía comprobados.' : 'Kruskal/Union-Find, equivalencia BFS, reconstrucción de caminos y monotonía comprobados.';
        if (!v.ok) { toast('¡ATENCIÓN! Los algoritmos independientes DISCREPAN. Los resultados no son fiables. Consulta la consola.', 'error'); console.error('Verificación fallida', v); }
        status(v.ok ? 'Verificación independiente superada · ' + app.verifNote : 'VERIFICACIÓN FALLIDA: los métodos discrepan', 1, false);
      } catch (e) { app.verifStatus = 'error'; app.verifNote = e.message; status('Error en la verificación: ' + e.message, 0, false); }
      for (const k in app.dirty) app.dirty[k] = true;
      refreshAll();
    }, 20);
  }
  function updateComp() {
    if (!app.res) return;
    app.comp = G.componentBFS(app.dom, app.res.start, app.L2);
    if (plane.layers.edges) { const r = G.listEdges(app.dom, app.L2, 40000); app.edgeList = r.truncated ? null : r.edges; $('txt-edges').textContent = r.truncated ? '(> 40 000 conexiones: no se dibujan)' : `(${r.edges.length.toLocaleString('es-ES')} conexiones)`; }
    else { app.edgeList = null; $('txt-edges').textContent = ''; }
    plane.setState({ res: app.res, comp: app.comp, edgeList: app.edgeList, L2: app.L2, R2: app.R2, path: app.path, explain: app.explain, anim: app.anim, selected: app.selected });
    const r = app.rhoRows.find(x => x.L2 === app.L2);
    $('txt-rho').textContent = r && r.rho2 >= 0 ? X.sqrtStr(r.rho2) : '–'; $('txt-rho-dec').textContent = r && r.rho2 >= 0 ? fmtDec(r.rho2) : '';
    $('txt-comp').textContent = app.comp ? `Componente de ${X.gaussStr(app.start[0], app.start[1])} con saltos ≤ ${X.sqrtStr(app.L2)}: ${app.comp.count.toLocaleString('es-ES')} vértices, ${app.comp.layers.length - 1} capas de saltos (BFS). Máximo módulo: ${X.sqrtStr(app.comp.maxNorm)} (${app.comp.maxIds.length} vértice${app.comp.maxIds.length > 1 ? 's' : ''}).` : '';
    $('an-info').textContent = app.comp ? `${app.comp.layers.length} capas (0…${app.comp.layers.length - 1} saltos) · ${app.comp.count} vértices alcanzables con L = ${X.sqrtStr(app.L2)}` : '–';
  }
  function refreshAll() {
    updateParamTexts(); updateSide(); renderCert(); renderThresholdSelect(); renderSelection();
    const sec = document.querySelector('.nav-btn.active').dataset.sec; renderSection(sec);
  }

  /* ---------------- textos de parámetros ---------------- */
  function updateParamTexts() {
    $('inp-T').value = app.T;
    const LcapSel = $('sel-Lcap'); if (!LcapSel.options.length) { for (const v of G.latticeDistances(400)) if (v >= 8) { const o = document.createElement('option'); o.value = v; o.textContent = X.sqrtStr(v) + '  (L² = ' + v + ')'; LcapSel.appendChild(o); } }
    LcapSel.value = app.Lcap2;
    const Rk = app.prof ? M.M_of(app.prof, app.R2) : { value: null, k: -1 };
    $('txt-R').textContent = X.sqrtStr(app.R2); $('txt-R-dec').textContent = fmtDec(app.R2); $('inp-R').value = Math.sqrt(app.R2).toFixed(3);
    $('txt-M').textContent = Rk.value === null ? '–' : fmt(Rk.value); $('txt-M-dec').textContent = Rk.value === null ? '' : fmtDec(Rk.value);
    const rng = $('rng-L'); rng.max = Math.max(0, app.Ls.length - 1); rng.value = Math.max(0, app.Ls.indexOf(app.L2));
    $('txt-L').textContent = X.sqrtStr(app.L2); $('txt-L-dec').textContent = fmtDec(app.L2); $('txt-L2').textContent = app.L2;
    $('inp-start').value = app.start.join(','); $('txt-variant').textContent = isVariant() ? '⚠ VARIANTE: punto inicial ' + X.gaussStr(app.start[0], app.start[1]) + '. Estos resultados no forman parte de la investigación principal (z₀ = 1 + i).' : 'Investigación principal: z₀ = 1 + i (norma 2, módulo √2).';
    document.title = 'Laboratorio Gaussiano · Edición de consulta — T=' + app.T + (isVariant() ? ' (variante)' : '');
  }
  function certInfo(R2, m) {
    const c = app.dom ? M.certification(app.dom, R2, m) : { level: 'pendiente' };
    const names = { certificado: 'Certificado globalmente', finito: 'Resultado del disco finito', indeterminado: 'Indeterminado (supera L máx.)', inalcanzable: 'Sin objetivo en el dominio (+∞)', pendiente: 'Pendiente' };
    let text = names[c.level];
    if (c.level === 'certificado') text += ` — T = ${app.dom.T} ≥ R + L = ${X.sqrtStr(R2)} + ${X.sqrtStr(m)} ≈ ${(Math.sqrt(R2) + Math.sqrt(m)).toFixed(3)}: por el teorema de suficiencia, M∞(R) = M_T(R).`;
    if (c.level === 'finito') text += ` — T = ${app.dom.T} < R + L ≈ ${(Math.sqrt(R2) + Math.sqrt(m)).toFixed(3)}. Un disco de radio T ≥ ${c.minT} certificaría este valor; el resultado podría cambiar al ampliar T.`;
    if (c.level === 'indeterminado') text += ' — aumenta «L máximo analizado» para determinarlo.';
    return Object.assign(c, { text, verif: app.verifStatus });
  }
  function renderCert() {
    const box = $('cert-box');
    if (!app.prof) { box.innerHTML = ''; return; }
    const Rk = M.M_of(app.prof, app.R2), c = certInfo(app.R2, Rk.value);
    const vtxt = { pendiente: 'verificación independiente pendiente', comprobado: 'comprobado con algoritmos independientes', discrepancia: '¡DISCREPANCIA entre métodos: no fiable!', error: 'error en la verificación' }[app.verifStatus];
    box.innerHTML = `<span class="badge cert-${c.level}">${esc(c.text.split(' — ')[0])}</span> <span class="badge cert-${app.verifStatus === 'comprobado' ? 'certificado' : app.verifStatus === 'discrepancia' ? 'indeterminado' : 'pendiente'}">${esc(vtxt)}</span><div class="hint">Calculado por Dijkstra minimax en V_${app.dom.T}. ${esc(c.text.split(' — ')[1] || '')}</div>`;
  }
  function updateSide() {
    $('side-T').textContent = app.T; $('side-R').textContent = X.sqrtStr(app.R2); $('side-L').textContent = X.sqrtStr(app.L2);
    const Rk = app.prof ? M.M_of(app.prof, app.R2) : null; $('side-M').textContent = Rk ? fmt(Rk.value) : '–'; $('side-n').textContent = app.dom ? app.dom.n.toLocaleString('es-ES') : '–';
    const c = Rk ? certInfo(app.R2, Rk.value) : { level: 'pendiente', text: 'Pendiente' }; const b = $('side-cert'); b.className = 'badge cert-' + c.level; b.textContent = c.text.split(' — ')[0];
  }

  /* ---------------- controles T / R / L ---------------- */
  function setT(v) { v = Math.max(2, Math.min(1500, Math.round(v))); if (v > 700 && !confirm(`T = ${v} genera un dominio grande (~${Math.round(3.14 * v * v / Math.log(v * v) / 1000)} mil primos). El cálculo puede tardar y usar bastante memoria. ¿Continuar?`)) { $('inp-T').value = app.T; return; } app.T = v; saveCfg(); recompute(); }
  function setL2(v) { if (!app.Ls.includes(v)) return; app.L2 = v; saveCfg(); if (app.anim && app.anim.type === 'critical') exitCritical(false); else if (app.anim) { app.anim = null; plane.setState({ anim: null }); } updateComp(); updateParamTexts(); updateSide(); renderSelection(); }
  function setR2(v, quiet) { app.R2 = v; saveCfg(); plane.setState({ R2: v }); updateParamTexts(); updateSide(); renderCert(); if (!quiet) renderSelection(); }
  function snapR(R) {
    const n = app.prof.norms, R2 = R * R;
    if (Number.isInteger(R)) return R2;
    for (const v of n) if (v >= R2 - 1e-9) { toast('Radio ajustado al módulo exacto √' + v + ' ≈ ' + Math.sqrt(v).toFixed(4)); return v; }
    return Math.ceil(R2);
  }
  function normIndex(R2) { const n = app.prof.norms; let lo = 0; while (lo < n.length && n[lo] < R2) lo++; return lo; }
  $('btn-T-apply').onclick = () => setT(+$('inp-T').value); $('inp-T').onkeydown = e => { if (e.key === 'Enter') setT(+$('inp-T').value); };
  $('btn-T-minus').onclick = () => setT(app.T - 10); $('btn-T-plus').onclick = () => setT(app.T + 10);
  $('sel-Lcap').onchange = e => { app.Lcap2 = +e.target.value; saveCfg(); recompute(); };
  $('btn-R-apply').onclick = () => setR2(snapR(+$('inp-R').value)); $('inp-R').onkeydown = e => { if (e.key === 'Enter') setR2(snapR(+$('inp-R').value)); };
  $('btn-R-next').onclick = () => { const i = normIndex(app.R2 + 1e-9); if (app.prof.norms[i] === app.R2) { if (i + 1 < app.prof.norms.length) setR2(app.prof.norms[i + 1]); } else if (i < app.prof.norms.length) setR2(app.prof.norms[i]); };
  $('btn-R-prev').onclick = () => { const i = normIndex(app.R2); if (i - 1 >= 0) setR2(app.prof.norms[i - 1]); };
  $('btn-R-nextc').onclick = () => { const t = app.ths.find(t => !t.trivial && t.r2 > app.R2); if (t) { setR2(t.r2); toast(`Radio crítico ${t.index}: al superar R = ${X.sqrtStr(t.r2)}, M pasa de ${X.sqrtStr(t.mBefore)} a ${X.sqrtStr(t.mAfter)}`); } else toast('No hay más radios críticos en este dominio', 'warn'); };
  $('btn-R-prevc').onclick = () => { const l = app.ths.filter(t => !t.trivial && t.r2 < app.R2); if (l.length) setR2(l[l.length - 1].r2); else toast('No hay radios críticos anteriores', 'warn'); };
  $('rng-L').oninput = e => setL2(app.Ls[+e.target.value]);
  $('btn-L-prev').onclick = () => { const i = app.Ls.indexOf(app.L2); if (i > 0) setL2(app.Ls[i - 1]); };
  $('btn-L-next').onclick = () => { const i = app.Ls.indexOf(app.L2); if (i + 1 < app.Ls.length) setL2(app.Ls[i + 1]); };
  $('btn-start-apply').onclick = () => { const p = $('inp-start').value.split(',').map(s => parseInt(s.trim(), 10)); if (p.length !== 2 || p.some(isNaN)) return toast('Formato esperado: a,b', 'error'); app.start = p; saveCfg(); recompute(); };
  $('btn-start-reset').onclick = () => { app.start = [1, 1]; saveCfg(); recompute(); };

  /* CALCULAR SALTO MÍNIMO */
  $('btn-calc-M').onclick = () => {
    if (!app.prof) return;
    const Rk = M.M_of(app.prof, app.R2);
    if (Rk.value === Infinity) return toast('No existe ningún primo gaussiano con |z| ≥ R en el dominio: M_T(R) = +∞. Aumenta T.', 'warn');
    if (Rk.value === -1) return toast('M_T(R) no está determinado: todos los vértices con |z| ≥ R exigen saltos mayores que L máx. Aumenta «L máximo analizado».', 'warn');
    if (app.anim && app.anim.type === 'critical') exitCritical(false);
    app.L2 = Rk.value; saveCfg();
    const targets = M.optimalTargets(app.dom, app.res, app.prof, Rk.k);
    const w = app.prof.witness[Rk.k];
    app.path = M.pathTo(app.dom, app.res, w); app.pathTarget = w; app.selected = [w];
    updateComp(); updateParamTexts(); updateSide(); renderCert(); renderSelection(); startPathAnim();
    toast(`M_T(R) = ${X.sqrtStr(Rk.value)}. Camino testigo hasta ${gauss(w)} (${app.path.hops} saltos, salto máximo ${X.sqrtStr(app.path.max2)}). ${app.prof.ties[Rk.k] > 1 ? app.prof.ties[Rk.k] + ' destinos de módulo mínimo alcanzan el mismo coste minimax (' + targets.length + ' en total con |z| ≥ R).' : 'Un único destino óptimo de módulo mínimo (' + targets.length + ' en total con |z| ≥ R).'}`);
  };
  /* MOSTRAR RADIO MÁXIMO ALCANZABLE */
  $('btn-calc-rho').onclick = () => {
    if (!app.res) return;
    const r = M.rho(app.dom, app.res, app.L2);
    if (r.norm2 < 0) return toast('Ningún vértice alcanzable', 'warn');
    if (app.anim && app.anim.type === 'critical') exitCritical(false);
    setR2(r.norm2, true);
    app.path = M.pathTo(app.dom, app.res, r.ids[0]); app.pathTarget = r.ids[0]; app.selected = [r.ids[0]];
    plane.setState({ path: app.path, selected: app.selected }); renderSelection(); startPathAnim();
    toast(`ρ_T(L) = ${X.sqrtStr(r.norm2)} ≈ ${Math.sqrt(r.norm2).toFixed(4)} con L = ${X.sqrtStr(app.L2)}; ${r.count} vértices alcanzables; ${r.ids.length} vértice${r.ids.length > 1 ? 's' : ''} a esa distancia máxima.`);
  };

  /* ---------------- plano: interacción ---------------- */
  plane.on('hover', h => { $('coords').textContent = h ? `z = ${X.gaussStr(Math.round(h.a), Math.round(h.b))}   (${h.a.toFixed(2)}, ${h.b.toFixed(2)})${h.id >= 0 ? '   primo: ' + gauss(h.id) : ''}` : 'z = –'; });
  plane.on('click', c => {
    if (c.id < 0) { if (!c.shift) { app.selected = []; plane.setState({ selected: [] }); renderSelection(); } return; }
    if (c.shift && app.selected.length >= 1) app.selected = [app.selected[0], c.id]; else app.selected = [c.id];
    plane.setState({ selected: app.selected }); renderSelection(); switchTab('sel');
  });
  plane.on('view', () => { });
  $('btn-view-reset').onclick = () => plane.resetView(); $('btn-view-T').onclick = () => plane.fitRadius(app.T); $('btn-view-R').onclick = () => plane.fitRadius(Math.sqrt(app.R2) * 1.15 + 1);
  $('btn-view-start').onclick = () => plane.centerOn(app.start[0], app.start[1], Math.max(plane.s, 24));
  $('label-density').value = plane.labelDensity; $('label-density').onchange = e => { plane.labelDensity = e.target.value; plane.invalidate(); saveCfg(); };
  $('chk-hide-panel').onchange = e => { $('sec-explorador').classList.toggle('panel-hidden', e.target.checked); setTimeout(() => plane.resize(), 30); };
  document.querySelectorAll('[data-layer]').forEach(ch => { ch.checked = !!plane.layers[ch.dataset.layer]; ch.onchange = () => { plane.setLayers({ [ch.dataset.layer]: ch.checked }); if (ch.dataset.layer === 'edges') updateComp(); saveCfg(); }; });
  window.addEventListener('resize', () => plane.resize());
  window.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
    if (e.key === 'r') plane.resetView(); if (e.key === 'f') toggleFullscreen();
    if (e.code === 'Space' && $('sec-explorador').classList.contains('active')) { e.preventDefault(); if (app.anim && app.anim.type === 'expansion') app.anim.playing = !app.anim.playing; else startExpansion(); }
  });
  function toggleFullscreen() { if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => toast('El navegador no permite pantalla completa', 'warn')); else document.exitFullscreen(); }
  $('btn-fullscreen').onclick = toggleFullscreen; document.addEventListener('fullscreenchange', () => setTimeout(() => plane.resize(), 100));

  /* ---------------- selección ---------------- */
  function renderSelection() {
    const box = $('sel-info');
    if (!app.dom || !app.selected.length) { box.innerHTML = 'Ningún primo seleccionado.'; return; }
    const d = app.dom, id = app.selected[0], a = d.ax[id], b = d.bx[id], n = d.norm[id];
    const c = app.res ? app.res.cost[id] : -1, inC = app.comp && app.comp.inComp[id];
    const st = d.ax[app.res.start], sb = d.bx[app.res.start], dd = (a - st) ** 2 + (b - sb) ** 2;
    const p = app.res ? M.pathTo(d, app.res, id) : { ids: [] };
    const assoc = P.associates(a, b).map(([x, y]) => `<span class="link" data-go="${x},${y}">${esc(X.gaussStr(x, y))}</span>`).join(', ');
    const conj = P.conjugate(a, b);
    let html = `<table>
      <tr><td>z</td><td><b>${esc(X.gaussStr(a, b))}</b></td></tr>
      <tr><td>N(z)</td><td>${n}</td></tr>
      <tr><td>|z|</td><td>${esc(X.sqrtStr(n))} <span class="muted">≈ ${Math.sqrt(n).toFixed(5)}</span></td></tr>
      <tr><td>tipo</td><td>${esc(P.CLASS_NAMES[d.cls[id]])}</td></tr>
      <tr><td>cuadrante</td><td>${esc(P.quadrant(a, b))}</td></tr>
      <tr><td>asociados</td><td>${assoc}</td></tr>
      <tr><td>conjugado</td><td><span class="link" data-go="${conj[0]},${conj[1]}">${esc(X.gaussStr(conj[0], conj[1]))}</span></td></tr>
      <tr><td>d_T(z)</td><td><b>${esc(fmt(c))}</b> <span class="muted">${fmtDec(c)}</span> <span class="muted">(d² = ${c === -1 ? '?' : c})</span></td></tr>
      <tr><td>|z − z₀|</td><td>${esc(X.sqrtStr(dd))} <span class="muted">≈ ${Math.sqrt(dd).toFixed(4)}</span></td></tr>
      <tr><td>alcanzable con L = ${esc(X.sqrtStr(app.L2))}</td><td>${inC ? 'sí (' + app.comp.hop[id] + ' saltos BFS)' : 'no'}</td></tr>
      <tr><td>camino minimax</td><td>${p.ids.length ? p.hops + ' saltos, máximo ' + esc(X.sqrtStr(p.max2)) : '—'}</td></tr>`;
    if (p.ids.length) html += `<tr><td>recorrido</td><td class="mono">${p.ids.map(gauss).map(esc).join(' → ')}</td></tr>`;
    html += '</table>';
    if (app.selected.length === 2) { const j = app.selected[1], d2 = G.dist2(d, id, j); html += `<div style="margin-top:6px">Distancia exacta |${esc(gauss(id))} − ${esc(gauss(j))}| = <b>${esc(X.sqrtStr(d2))}</b> <span class="muted">(d² = ${d2}, ≈ ${Math.sqrt(d2).toFixed(5)})</span> — ${d2 <= app.L2 ? 'conectados con el L actual' : 'NO conectados con el L actual'}</div>`; }
    box.innerHTML = html;
    box.querySelectorAll('[data-go]').forEach(el => el.onclick = () => { const [x, y] = el.dataset.go.split(',').map(Number); const gid = d.idOf(x, y); if (gid >= 0) { app.selected = [gid]; plane.setState({ selected: app.selected }); plane.centerOn(x, y); renderSelection(); } else toast('Fuera del dominio', 'warn'); });
  }
  $('sel-path').onclick = () => { if (!app.selected.length) return; const id = app.selected[0]; const p = M.pathTo(app.dom, app.res, id); if (!p.ids.length) return toast('Coste no determinado: no hay camino con saltos ≤ L máx.', 'warn'); app.path = p; app.pathTarget = id; plane.setState({ path: p }); startPathAnim(); };
  $('sel-clear').onclick = () => { app.selected = []; plane.setState({ selected: [] }); renderSelection(); };
  function switchTab(name) { document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name)); document.querySelectorAll('.tabpane').forEach(p => p.classList.toggle('active', p.id === 'tab-' + name)); }
  document.querySelectorAll('.tab').forEach(t => t.onclick = () => switchTab(t.dataset.tab));

  /* ---------------- animaciones ---------------- */
  let lastFrame = 0;
  function animLoop(now) {
    const a = app.anim, dt = Math.min(0.1, (now - lastFrame) / 1000); lastFrame = now;
    if (a && a.playing) {
      if (a.type === 'expansion') { a.acc += dt * a.speed; while (a.acc >= 1) { a.acc -= 1; a.cursor++; } if (a.cursor >= app.comp.layers.length - 1) { a.cursor = app.comp.layers.length - 1; a.playing = false; } $('an-info').textContent = `Capa ${a.cursor} de ${app.comp.layers.length - 1}: ${app.comp.layers.slice(0, a.cursor + 1).reduce((s, l) => s + l.length, 0)} vértices (BFS por número de saltos, L = ${X.sqrtStr(app.L2)})`; }
      else if (a.type === 'path') { a.progress += dt * a.speed; const n = app.path.ids.length - 1; if (a.progress >= n) { a.progress = n; a.playing = false; } updatePathInfo(); }
      else if (a.type === 'critical' && a.alternate) { a.acc += dt; if (a.acc > 1.2) { a.acc = 0; a.mode = a.mode === 'antes' ? 'despues' : 'antes'; document.querySelectorAll('.cr-mode').forEach(b => b.classList.toggle('active', b.dataset.mode === a.mode)); } }
      plane.invalidate();
    }
    requestAnimationFrame(animLoop);
  }
  requestAnimationFrame(animLoop);
  function startExpansion() { if (!app.comp) return; if (app.anim && app.anim.type === 'critical') exitCritical(false); app.anim = { type: 'expansion', cursor: 0, playing: true, speed: +$('an-speed').value, acc: 0 }; plane.setState({ anim: app.anim }); }
  $('an-play').onclick = () => { if (app.anim && app.anim.type === 'expansion') { app.anim.playing = true; if (app.anim.cursor >= app.comp.layers.length - 1) app.anim.cursor = 0; } else startExpansion(); };
  $('an-pause').onclick = () => { if (app.anim) app.anim.playing = false; };
  $('an-reset').onclick = () => { startExpansion(); app.anim.playing = false; plane.invalidate(); };
  $('an-step').onclick = () => { if (!(app.anim && app.anim.type === 'expansion')) { startExpansion(); app.anim.playing = false; } else { app.anim.playing = false; app.anim.cursor = Math.min(app.comp.layers.length - 1, app.anim.cursor + 1); } plane.invalidate(); $('an-info').textContent = `Capa ${app.anim.cursor} de ${app.comp.layers.length - 1}`; };
  $('an-end').onclick = () => { app.anim = null; plane.setState({ anim: null }); $('an-info').textContent = 'Estado final: ' + app.comp.count + ' vértices alcanzables.'; };
  $('an-speed').oninput = e => { if (app.anim && app.anim.type === 'expansion') app.anim.speed = +e.target.value; };
  function startPathAnim() { if (!app.path || app.path.ids.length < 2) { plane.setState({ anim: null }); if (app.path && app.path.ids.length === 1) $('pa-info').textContent = 'El destino es el propio punto inicial: camino de 0 saltos.'; return; } app.anim = { type: 'path', progress: 0, playing: true, speed: +$('pa-speed').value }; plane.setState({ anim: app.anim, path: app.path }); updatePathInfo(); }
  function updatePathInfo() {
    const p = app.path, a = app.anim; if (!p || !a || a.type !== 'path') return;
    const seg = Math.min(p.d2s.length, Math.ceil(a.progress)); let acc = 0; for (let i = 0; i < seg; i++) if (p.d2s[i] > acc) acc = p.d2s[i];
    $('pa-info').innerHTML = `Salto ${Math.min(seg, p.d2s.length)} de ${p.d2s.length} · longitud ${seg > 0 ? esc(X.sqrtStr(p.d2s[seg - 1])) : '–'} · <b>máximo acumulado ${esc(X.sqrtStr(acc))}</b> · salto más largo del camino ${esc(X.sqrtStr(p.max2))}${p.d2s.filter(v => v === p.max2).length > 1 ? ' (se alcanza ' + p.d2s.filter(v => v === p.max2).length + ' veces)' : ''}`;
  }
  $('pa-play').onclick = () => { if (!app.path) return toast('Primero calcula un camino (botón «Calcular salto mínimo» o «Resaltar camino»)', 'warn'); if (app.anim && app.anim.type === 'path' && app.anim.progress < app.path.ids.length - 1) app.anim.playing = true; else startPathAnim(); };
  $('pa-pause').onclick = () => { if (app.anim && app.anim.type === 'path') app.anim.playing = false; };
  $('pa-reset').onclick = () => { if (app.path) { startPathAnim(); app.anim.playing = false; plane.invalidate(); } };
  $('pa-speed').oninput = e => { if (app.anim && app.anim.type === 'path') app.anim.speed = +e.target.value; };

  /* cambio crítico */
  function renderThresholdSelect() {
    const fill = sel => { const cur = sel.value; sel.innerHTML = '<option value="">— elegir umbral —</option>'; for (const t of app.ths) if (!t.trivial) { const o = document.createElement('option'); o.value = t.k; o.textContent = `Umbral ${t.index}: R_c = ${X.sqrtStr(t.r2)} · M: ${X.sqrtStr(t.mBefore)} → ${X.sqrtStr(t.mAfter)}`; sel.appendChild(o); } sel.value = cur; };
    fill($('cr-select')); fill($('fg-umbral'));
  }
  function enterCritical(k, mode) {
    const th = app.ths.find(t => t.k === k); if (!th) return;
    status('Calculando la explicación geométrica del umbral…', 0.5, true);
    setTimeout(() => {
      const ex = M.explainThreshold(app.dom, app.res.start, th);
      app.explain = ex; app.explainK = k; app.L2 = th.mAfter; app.R2 = th.nextNorm; saveCfg();
      app.anim = { type: 'critical', mode: mode || 'superponer', playing: true, alternate: false, acc: 0 };
      app.comp = ex.after; app.path = null; app.selected = [];
      plane.setState({ comp: ex.after, explain: ex, anim: app.anim, L2: app.L2, R2: app.R2, path: null, selected: [] });
      document.querySelectorAll('.cr-mode').forEach(b => b.classList.toggle('active', b.dataset.mode === app.anim.mode));
      $('cr-select').value = k; updateParamTexts(); updateSide(); renderCert();
      const bridgesTxt = ex.bridges.slice(0, 6).map(([u, v]) => gauss(u) + ' — ' + gauss(v)).join('; ');
      $('cr-info').innerHTML = `<b>R<sub>c</sub> = ${esc(X.sqrtStr(th.r2))}</b> · Salto L: ${esc(X.sqrtStr(th.mBefore))} → ${esc(X.sqrtStr(th.mAfter))}. Componente anterior: ${ex.before.count} vértices, radio ${esc(X.sqrtStr(ex.before.maxNorm))}. Componente posterior: ${ex.after.count} vértices, radio ${esc(X.sqrtStr(ex.after.maxNorm))}. Puentes al nuevo objetivo: ${ex.bridges.length}. <span class="muted">Se muestran datos calculados, no interpretaciones automáticas.</span>`;
      status('Explicación del umbral lista', 1, false); switchTab('anim');
    }, 20);
  }
  function exitCritical(recomp) { app.explain = null; app.explainK = -1; app.anim = null; plane.setState({ explain: null, anim: null }); $('cr-select').value = ''; $('cr-info').textContent = '–'; document.querySelectorAll('.cr-mode').forEach(b => b.classList.remove('active')); if (recomp !== false) updateComp(); }
  $('cr-select').onchange = e => { if (e.target.value === '') exitCritical(); else enterCritical(+e.target.value); };
  document.querySelectorAll('.cr-mode').forEach(b => b.onclick = () => { if (!(app.anim && app.anim.type === 'critical')) { if ($('cr-select').value) enterCritical(+$('cr-select').value, b.dataset.mode); return; } app.anim.mode = b.dataset.mode; app.anim.alternate = false; document.querySelectorAll('.cr-mode').forEach(x => x.classList.toggle('active', x === b)); plane.invalidate(); });
  $('cr-alternar').onclick = () => { if (app.anim && app.anim.type === 'critical') { app.anim.alternate = !app.anim.alternate; app.anim.mode = 'antes'; app.anim.acc = 0; plane.invalidate(); } };
  $('cr-exit').onclick = () => exitCritical();
  app.enterCritical = enterCritical;

  /* ---------------- navegación y secciones ---------------- */
  document.querySelectorAll('.nav-btn').forEach(b => b.onclick = () => { document.querySelectorAll('.nav-btn').forEach(x => x.classList.toggle('active', x === b)); document.querySelectorAll('.sec').forEach(s => s.classList.toggle('active', s.id === 'sec-' + b.dataset.sec)); if (b.dataset.sec === 'explorador') setTimeout(() => plane.resize(), 20); renderSection(b.dataset.sec); });
  $('btn-sidebar').onclick = () => { document.body.classList.toggle('sidebar-hidden'); setTimeout(() => plane.resize(), 20); };
  $('mode-toggle').checked = app.theme === 'pub'; applyTheme();
  $('mode-toggle').onchange = e => { app.theme = e.target.checked ? 'pub' : 'lab'; saveCfg(); applyTheme(); };
  function applyTheme() { document.body.classList.toggle('theme-pub', app.theme === 'pub'); document.body.classList.toggle('theme-lab', app.theme !== 'pub'); plane.setTheme(app.theme); for (const k in app.dirty) app.dirty[k] = true; const sec = document.querySelector('.nav-btn.active').dataset.sec; renderSection(sec); }
  function renderSection(sec) {
    if (!app.prof) return;
    if (sec === 'minimax' && app.dirty.minimax) { renderMinimax(); app.dirty.minimax = false; }
    if (sec === 'umbrales' && app.dirty.umbrales) { renderThresholds(); app.dirty.umbrales = false; }
    if (sec === 'experimentos' && app.dirty.experimentos) { renderExperiments(); app.dirty.experimentos = false; }
    if (sec === 'figuras') renderFigure();
  }
  document.querySelector('.nav-btn.active') || document.querySelector('.nav-btn').classList.add('active');
  /* tooltips */
  const tip = $('tooltip');
  document.addEventListener('mouseover', e => { const t = e.target.closest('[data-tip]'); if (!t) { tip.hidden = true; return; } tip.textContent = t.dataset.tip; tip.hidden = false; const r = t.getBoundingClientRect(); tip.style.left = Math.min(window.innerWidth - 330, r.left) + 'px'; tip.style.top = (r.bottom + 6) + 'px'; });

  /* ---------------- sección: función minimax ---------------- */
  let mmX = { min: null, max: null };
  function thresholdCert(t) { return X.domainCertifies(app.dom.T2, t.r2, t.mBefore) && X.domainCertifies(app.dom.T2, t.nextNorm, t.mAfter); }
  function renderMinimax() {
    const theme = app.theme, exact = $('mm-exact').checked;
    const hiK = app.explainK >= 0 ? app.explainK + 1 : -1;
    $('mm-chart').innerHTML = CH.stepChart(app.prof, app.ths, { theme, xMin: mmX.min, xMax: mmX.max, exact, interactive: true, highlightK: hiK, title: `M_${app.dom.T}(R) — ${app.dom.n} primos gaussianos, L máx. = ${X.sqrtStr(app.Lcap2)}` });
    $('mm-chart').querySelectorAll('[data-k]').forEach(el => el.onclick = () => showStep(+el.dataset.k));
    const sel = $('mm-compare'); const cur = sel.value; sel.innerHTML = '<option value="">— ninguno —</option>'; for (const e of S.experimentos) { const o = document.createElement('option'); o.value = e.id; o.textContent = `${e.nombre} (T = ${e.T})`; sel.appendChild(o); } sel.value = cur;
    renderCompareChart();
    if (app.explainK >= 0) showStep(app.explainK + 1); else $('mm-step-info').innerHTML = '<span class="muted">Haz clic en un escalón para ver su explicación.</span>';
    // análisis adicional
    const ths = app.ths.filter(t => !t.trivial);
    const lab = v => exact ? X.sqrtStr(v) : Math.sqrt(v).toFixed(2);
    $('ch-incr').innerHTML = CH.barChart(ths.map(t => ({ label: 'R_c=' + lab(t.r2), value: Math.sqrt(t.mAfter) - Math.sqrt(t.mBefore), note: X.diffStr(t.mAfter, t.mBefore) })), { theme, height: 260, yLabel: 'Δm_k', valueFormat: v => v.toFixed(4) });
    const gaps = []; for (let i = 1; i < ths.length; i++) gaps.push({ label: `${ths[i - 1].index}→${ths[i].index}`, value: Math.sqrt(ths[i].r2) - Math.sqrt(ths[i - 1].r2) });
    $('ch-gaps').innerHTML = CH.barChart(gaps, { theme, height: 260, yLabel: 'r_c(k) − r_c(k−1)', valueFormat: v => v.toFixed(3) });
    const hist = new Map(); for (let i = 0; i < app.dom.n; i++) { const c = app.res.cost[i]; hist.set(c, (hist.get(c) || 0) + 1); }
    const costItems = [...hist.entries()].sort((a, b) => (a[0] === -1 ? 1e9 : a[0]) - (b[0] === -1 ? 1e9 : b[0])).map(([c, n]) => ({ label: c === -1 ? '> L máx.' : lab(c), value: n }));
    $('ch-costs').innerHTML = CH.barChart(costItems, { theme, height: 260, yLabel: 'número de vértices', valueFormat: v => String(v), xLabel: 'coste minimax d_T(z)' });
    $('ch-rho').innerHTML = CH.rhoChart(app.rhoRows, { theme, height: 280, exact });
    $('ch-reach').innerHTML = CH.barChart(app.rhoRows.map(r => ({ label: lab(r.L2), value: r.vertices })), { theme, height: 260, yLabel: 'vértices alcanzables', xLabel: 'L', valueFormat: v => String(v) });
    renderDomainsChart();
  }
  function renderCompareChart() {
    const id = $('mm-compare').value, box = $('mm-compare-chart');
    if (!id) { box.innerHTML = ''; return; }
    const e = S.getExperimento(id); if (!e) return;
    const prof = { norms: e.perfil.map(p => p.norma), m: e.perfil.map(p => p.M2) }, ths = e.umbrales.map(t => ({ k: t.k, r2: t.r2, nextNorm: t.siguiente_norma, mBefore: t.m_antes2, mAfter: t.m_despues2, trivial: t.trivial, index: t.indice }));
    box.innerHTML = CH.stepChart(prof, ths, { theme: app.theme, xMin: mmX.min, xMax: mmX.max, exact: $('mm-exact').checked, title: `Comparación: ${e.nombre} (T = ${e.T}, inicio ${e.inicio})` });
  }
  function renderDomainsChart() {
    const box = $('ch-domains'); const others = S.experimentos.filter(e => e.T !== app.T && !e.variante).slice(-3);
    if (!others.length) { box.innerHTML = '<div class="hint">Guarda experimentos con otros valores de T para compararlos aquí.</div>'; return; }
    const pal = CH.PALETTES[app.theme], W = 860, H = 300, ml = 56, mr = 20, mt = 36, mb = 44, w = W - ml - mr, h = H - mt - mb;
    const series = [{ name: 'actual T=' + app.T, norms: app.prof.norms, m: app.prof.m, color: pal.line }, ...others.map((e, i) => ({ name: e.nombre + ' T=' + e.T, norms: e.perfil.map(p => p.norma), m: e.perfil.map(p => p.M2), color: [pal.line2, pal.accent, pal.hi][i % 3] }))];
    const xmax = Math.max(...series.map(s => Math.sqrt(s.norms[s.norms.length - 1]))) * 1.03, ymax = Math.sqrt(Math.max(1, ...series.flatMap(s => s.m.filter(v => v >= 0)))) * 1.15;
    const fx = v => ml + v / xmax * w, fy = v => mt + h - v / ymax * h;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="Helvetica, Arial, sans-serif" font-size="12"><text x="${W / 2}" y="22" text-anchor="middle" font-weight="bold" fill="${pal.text}">M_T(R) para distintos radios de exploración</text><path d="M${ml} ${mt}V${mt + h}H${ml + w}" stroke="${pal.axis}" fill="none"/>`;
    for (const t of CH.niceTicks(0, xmax, 8)) s += `<text x="${fx(t)}" y="${mt + h + 16}" text-anchor="middle" fill="${pal.text}">${t}</text>`;
    for (const t of CH.niceTicks(0, ymax, 5)) s += `<text x="${ml - 6}" y="${fy(t) + 4}" text-anchor="end" fill="${pal.text}">${t}</text>`;
    series.forEach((sr, si) => { let d = ''; for (let k = 1; k < sr.norms.length; k++) { if (sr.m[k] < 0) continue; const y = fy(Math.sqrt(sr.m[k])); d += `M${fx(Math.sqrt(sr.norms[k - 1]))} ${y}H${fx(Math.sqrt(sr.norms[k]))}`; } s += `<path d="${d}" stroke="${sr.color}" stroke-width="${si === 0 ? 2.5 : 1.6}" fill="none" opacity="${si === 0 ? 1 : .8}"/><rect x="${ml + 10 + si * 190}" y="${mt + 6}" width="12" height="4" fill="${sr.color}"/><text x="${ml + 26 + si * 190}" y="${mt + 11}" fill="${pal.text}">${esc(sr.name)}</text>`; });
    box.innerHTML = s + '</svg>';
  }
  function showStep(k) {
    const prof = app.prof, norms = prof.norms; if (k < 1 || k >= norms.length) return;
    const th = app.ths.find(t => t.k === k - 1 || t.k === k);
    const cert = certInfo(norms[k], prof.m[k]);
    let html = `<b>Escalón (${esc(X.sqrtStr(norms[k - 1]))}, ${esc(X.sqrtStr(norms[k]))}]</b>: M_T(R) = <b>${esc(fmt(prof.m[k]))}</b> ${fmtDec(prof.m[k])} para ${Math.sqrt(norms[k - 1]).toFixed(4)} < R ≤ ${Math.sqrt(norms[k]).toFixed(4)}. <span class="badge cert-${cert.level}">${esc(cert.text.split(' — ')[0])}</span><div class="hint">${esc(cert.text.split(' — ')[1] || '')}</div>`;
    const tAt = app.ths.find(t => t.k === k - 1 && !t.trivial), tNext = app.ths.find(t => t.k === k && !t.trivial);
    if (tAt) html += `<div>El extremo izquierdo ${esc(X.sqrtStr(tAt.r2))} es el radio crítico ${tAt.index}: al superarlo, M pasa de ${esc(X.sqrtStr(tAt.mBefore))} a ${esc(X.sqrtStr(tAt.mAfter))} (Δ = ${esc(X.diffStr(tAt.mAfter, tAt.mBefore))} ≈ ${(Math.sqrt(tAt.mAfter) - Math.sqrt(tAt.mBefore)).toFixed(4)}). <button class="small" data-cr="${tAt.k}">Ver el cambio en el plano</button></div>`;
    if (tNext) html += `<div>El extremo derecho ${esc(X.sqrtStr(tNext.r2))} es el radio crítico ${tNext.index}: justo después hace falta ${esc(X.sqrtStr(tNext.mAfter))}. <button class="small" data-cr="${tNext.k}">Ver el cambio en el plano</button></div>`;
    html += `<div class="row"><button class="small" data-goR="${norms[k]}">Fijar R = ${esc(X.sqrtStr(norms[k]))} en el explorador</button></div>`;
    $('mm-step-info').innerHTML = html;
    $('mm-step-info').querySelectorAll('[data-cr]').forEach(b => b.onclick = () => { goExplorer(); enterCritical(+b.dataset.cr); });
    $('mm-step-info').querySelectorAll('[data-goR]').forEach(b => b.onclick = () => { setR2(+b.dataset.goR); goExplorer(); $('btn-calc-M').click(); });
  }
  function goExplorer() { document.querySelector('[data-sec=explorador]').click(); }
  $('mm-zoom').onclick = () => { mmX = { min: +$('mm-xmin').value || null, max: +$('mm-xmax').value || null }; renderMinimax(); };
  $('mm-zoom-reset').onclick = () => { mmX = { min: null, max: null }; $('mm-xmin').value = ''; $('mm-xmax').value = ''; renderMinimax(); };
  $('mm-exact').onchange = renderMinimax; $('mm-compare').onchange = renderCompareChart;
  $('mm-export-svg').onclick = () => E.downloadSVG(`minimax_T${app.T}.svg`, CH.stepChart(app.prof, app.ths, { theme: 'pub', xMin: mmX.min, xMax: mmX.max, exact: $('mm-exact').checked, title: `Función minimax M_${app.dom.T}(R)` }));
  $('mm-export-csv').onclick = () => E.downloadCSV(`perfil_minimax_T${app.T}.csv`, datasetPerfil(), COLS.perfil);

  /* ---------------- sección: umbrales ---------------- */
  let thSort = { key: 'indice', dir: 1 };
  function thresholdRows() {
    const ths = app.ths.filter(t => !t.trivial); let prev = null;
    return ths.map(t => {
      const cert = thresholdCert(t), row = {
        indice: t.index, r_exacto: X.sqrtStr(t.r2), r2: t.r2, r_decimal: +Math.sqrt(t.r2).toFixed(6), norma: t.r2, siguiente_modulo: X.sqrtStr(t.nextNorm), siguiente_norma: t.nextNorm,
        m_antes: X.sqrtStr(t.mBefore), m_antes2: t.mBefore, m_despues: X.sqrtStr(t.mAfter), m_despues2: t.mAfter,
        incremento_exacto: X.diffStr(t.mAfter, t.mBefore), incremento_decimal: +(Math.sqrt(t.mAfter) - Math.sqrt(t.mBefore)).toFixed(6),
        separacion_exacta: prev ? X.diffStr(t.r2, prev.r2) : '—', separacion_decimal: prev ? +(Math.sqrt(t.r2) - Math.sqrt(prev.r2)).toFixed(6) : null,
        T: app.dom.T, certificacion: cert ? 'certificado globalmente' : 'dominio finito', verificacion: app.verifStatus, k: t.k, destinos: app.prof.ties[t.k + 1]
      };
      prev = t; return row;
    });
  }
  const TH_COLS = [['indice', 'Nº'], ['r_exacto', 'Radio crítico R_c'], ['norma', 'R_c² (norma)'], ['r_decimal', 'R_c ≈'], ['siguiente_modulo', 'Primer módulo posterior'], ['m_antes', 'M antes'], ['m_despues', 'M después'], ['incremento_exacto', 'Δ exacto'], ['incremento_decimal', 'Δ ≈'], ['separacion_exacta', 'Separación respecto al anterior'], ['separacion_decimal', 'Sep. ≈'], ['destinos', 'Destinos óptimos (módulo mín.)'], ['T', 'T'], ['certificacion', 'Certificación'], ['verificacion', 'Verificación'], ['ver', '']];
  function renderThresholds() {
    const exact = $('th-exact').checked, filter = $('th-filter').value.trim().toLowerCase();
    let rows = thresholdRows();
    if (filter) rows = rows.filter(r => Object.values(r).some(v => String(v).toLowerCase().includes(filter)));
    rows.sort((a, b) => { const x = a[thSort.key], y = b[thSort.key]; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * thSort.dir; });
    const thead = $('th-table').querySelector('thead'), tbody = $('th-table').querySelector('tbody');
    thead.innerHTML = '<tr>' + TH_COLS.map(([k, l]) => `<th data-key="${k}">${esc(l)}${thSort.key === k ? (thSort.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('') + '</tr>';
    thead.querySelectorAll('th').forEach(th => th.onclick = () => { if (th.dataset.key === 'ver') return; if (thSort.key === th.dataset.key) thSort.dir *= -1; else thSort = { key: th.dataset.key, dir: 1 }; renderThresholds(); });
    tbody.innerHTML = rows.map(r => `<tr>${TH_COLS.map(([k]) => {
      if (k === 'ver') return `<td><span class="link" data-ver="${r.k}">ver</span></td>`;
      if (k === 'certificacion') return `<td><span class="badge cert-${r.certificacion.startsWith('cert') ? 'certificado' : 'finito'}">${esc(r.certificacion)}</span></td>`;
      if (k === 'verificacion') return `<td><span class="badge cert-${r.verificacion === 'comprobado' ? 'certificado' : r.verificacion === 'discrepancia' ? 'indeterminado' : 'pendiente'}">${esc(r.verificacion)}</span></td>`;
      if (!exact && (k === 'r_exacto' || k === 'm_antes' || k === 'm_despues' || k === 'siguiente_modulo')) return `<td class="num">${Math.sqrt(r[k === 'r_exacto' ? 'r2' : k === 'm_antes' ? 'm_antes2' : k === 'm_despues' ? 'm_despues2' : 'siguiente_norma']).toFixed(4)}</td>`;
      const v = r[k]; return `<td class="${typeof v === 'number' ? 'num' : ''}">${v === null ? '—' : esc(v)}</td>`;
    }).join('')}</tr>`).join('') || '<tr><td colspan="16" class="muted">No hay umbrales críticos (no triviales) en este dominio.</td></tr>';
    tbody.querySelectorAll('[data-ver]').forEach(el => el.onclick = () => showThresholdDetail(+el.dataset.ver));
    renderPhenomena();
  }
  function showThresholdDetail(k) {
    const t = app.ths.find(x => x.k === k); if (!t) return;
    const box = $('th-detail'); status('Calculando explicación del umbral…', 0.5, true);
    setTimeout(() => {
      const ex = M.explainThreshold(app.dom, app.res.start, t), cert = thresholdCert(t);
      const targets = M.optimalTargets(app.dom, app.res, app.prof, t.k + 1);
      const paths = targets.slice(0, 3).map(id => M.pathTo(app.dom, app.res, id));
      box.innerHTML = `<h4>Umbral ${t.index}: R_c = ${esc(X.sqrtStr(t.r2))} ≈ ${Math.sqrt(t.r2).toFixed(5)}</h4>
        <p>Para R ≤ ${esc(X.sqrtStr(t.r2))} basta un salto máximo de ${esc(X.sqrtStr(t.mBefore))}; para ${esc(X.sqrtStr(t.r2))} < R ≤ ${esc(X.sqrtStr(t.nextNorm))} (el primer módulo posterior) hace falta ${esc(X.sqrtStr(t.mAfter))}. Incremento Δ = ${esc(X.diffStr(t.mAfter, t.mBefore))} ≈ ${(Math.sqrt(t.mAfter) - Math.sqrt(t.mBefore)).toFixed(5)}.</p>
        <p>Región alcanzable antes: ${ex.before.count} vértices (módulo máximo ${esc(X.sqrtStr(ex.before.maxNorm))}); después: ${ex.after.count} vértices (módulo máximo ${esc(X.sqrtStr(ex.after.maxNorm))}). Nuevos vértices: ${ex.newIds.length}, de los cuales ${ex.targets.length} con |z| ≥ ${esc(X.sqrtStr(t.nextNorm))}.</p>
        <p><b>Conexiones que explican el cambio</b> (todas las de longitud exacta ${esc(X.sqrtStr(t.mAfter))} que abren una ruta al nuevo objetivo; ${ex.bridges.length} en total): ${esc(ex.bridges.slice(0, 12).map(([u, v]) => gauss(u) + ' — ' + gauss(v)).join('; '))}${ex.bridges.length > 12 ? ' …' : ''}</p>
        <p><b>Destinos óptimos</b> con coste ${esc(X.sqrtStr(t.mAfter))} y |z| ≥ ${esc(X.sqrtStr(t.nextNorm))}: ${targets.length}${targets.length > 1 ? ' (varias rutas distintas consiguen el mismo coste minimax)' : ''}. ${paths.map(p => 'Camino: ' + esc(p.ids.map(gauss).join(' → ')) + ' (' + p.hops + ' saltos)').join('<br>')}</p>
        <p>Certificación: <span class="badge cert-${cert ? 'certificado' : 'finito'}">${cert ? 'certificado globalmente' : 'resultado del disco finito'}</span> ${cert ? `— T = ${app.dom.T} ≥ R + L para ambos valores (M(${esc(X.sqrtStr(t.r2))}) y M(${esc(X.sqrtStr(t.nextNorm))})), luego el umbral y su incremento valen en todo el plano.` : `— se necesitaría T ≥ ${Math.max(X.minCertifyingT(t.r2, t.mBefore), X.minCertifyingT(t.nextNorm, t.mAfter))} para certificarlo; al ampliar T este umbral podría desplazarse o desaparecer.`} Verificación independiente: ${esc(app.verifStatus)}.</p>
        <div class="row"><button class="small" data-cr="${t.k}">Ver antes/después en el plano</button></div>`;
      box.querySelector('[data-cr]').onclick = () => { goExplorer(); enterCritical(t.k); };
      status('Listo', 1, false);
    }, 20);
  }
  function renderPhenomena() {
    const ths = app.ths.filter(t => !t.trivial), box = $('th-phenomena'), items = [];
    if (!ths.length) { box.innerHTML = '<span class="muted">Sin umbrales que analizar.</span>'; return; }
    const incs = ths.map(t => Math.sqrt(t.mAfter) - Math.sqrt(t.mBefore)), maxI = Math.max(...incs);
    ths.forEach((t, i) => { if (incs[i] === maxI) items.push(`Cambio crítico más grande: umbral ${t.index} (R_c = ${X.sqrtStr(t.r2)}), Δ = ${X.diffStr(t.mAfter, t.mBefore)} ≈ ${maxI.toFixed(4)}.`); });
    const gaps = []; for (let i = 1; i < ths.length; i++) gaps.push(Math.sqrt(ths[i].r2) - Math.sqrt(ths[i - 1].r2));
    if (gaps.length >= 2) { const med = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)]; gaps.forEach((g, i) => { if (g > 2.5 * med) items.push(`Separación radial inusual entre los umbrales ${ths[i].index} y ${ths[i + 1].index}: ${g.toFixed(3)} (mediana ${med.toFixed(3)}).`); }); }
    ths.forEach(t => { const n = app.prof.ties[t.k + 1], w = app.prof.witness[t.k + 1]; if (n > 1) items.push(`Umbral ${t.index}: ${n} destinos distintos de módulo mínimo ${X.sqrtStr(app.dom.norm[w])} alcanzan el mismo coste minimax ${X.sqrtStr(t.mAfter)} (varias rutas óptimas; por las simetrías de Z[i] suelen aparecer en grupos de 4 u 8).`); });
    ths.forEach(t => { if (!thresholdCert(t)) items.push(`Umbral ${t.index} (R_c = ${X.sqrtStr(t.r2)}) NO está certificado: podría ser un efecto del borde del disco T = ${app.dom.T}. Compruébalo con T ≥ ${Math.max(X.minCertifyingT(t.r2, t.mBefore), X.minCertifyingT(t.nextNorm, t.mAfter))}.`); });
    // estabilidad respecto a experimentos guardados
    for (const e of S.experimentos) { if (e.variante || e.T === app.T || e.inicio !== app.start.join(',')) continue; for (const t of ths) { const o = e.umbrales.find(u => !u.trivial && u.r2 === t.r2); if (o && o.m_antes2 === t.mBefore && o.m_despues2 === t.mAfter) items.push(`Umbral ${t.index} (R_c = ${X.sqrtStr(t.r2)}) coincide con el experimento «${e.nombre}» (T = ${e.T}): resultado estable al cambiar el dominio.`); else if (!o && e.T > app.T && Math.sqrt(t.r2) < e.T) items.push(`Umbral ${t.index} (R_c = ${X.sqrtStr(t.r2)}) NO aparece en «${e.nombre}» (T = ${e.T}): posible artefacto del dominio finito.`); } }
    if (app.res.unknown) items.push(`${app.res.unknown} vértices tienen coste no determinado (> ${X.sqrtStr(app.Lcap2)}): la estructura local de esos primos los aísla de la componente de 1 + i con saltos pequeños.`);
    box.innerHTML = '<ul>' + items.map(i => '<li>' + esc(i) + '</li>').join('') + '</ul><div class="hint">Estas observaciones son señales para investigar, no resultados demostrados.</div>';
  }
  $('th-filter').oninput = renderThresholds; $('th-exact').onchange = renderThresholds;
  $('th-export-csv').onclick = () => E.downloadCSV(`umbrales_T${app.T}.csv`, thresholdRows(), COLS.umbrales);
  $('th-export-xlsx').onclick = () => E.downloadXLSX(`umbrales_T${app.T}.xlsx`, [{ name: 'Umbrales', rows: thresholdRows(), cols: COLS.umbrales }]);

  /* ---------------- conjuntos de datos exportables ---------------- */
  const COLS = {
    primos: [['a', 'a'], ['b', 'b'], ['norma', 'norma N(z)'], ['modulo_exacto', '|z| exacto'], ['modulo_decimal', '|z| decimal'], ['clase', 'clase'], ['tipo', 'tipo de primo'], ['cuadrante', 'cuadrante'], ['d2', 'd_T(z)² (entero)'], ['d_exacto', 'd_T(z) exacto'], ['d_decimal', 'd_T(z) decimal'], ['alcanzable', 'alcanzable con L actual'], ['saltos_bfs', 'saltos BFS (L actual)']].map(([key, label]) => ({ key, label })),
    perfil: [['k', 'k'], ['norma', 'r_k² (norma)'], ['r_exacto', 'r_k exacto'], ['r_decimal', 'r_k decimal'], ['M2', 'M_T(r_k)² (entero)'], ['M_exacto', 'M_T(r_k) exacto'], ['M_decimal', 'M_T(r_k) decimal'], ['certificacion', 'certificación'], ['n_vertices_modulo', 'vértices con ese módulo']].map(([key, label]) => ({ key, label })),
    umbrales: TH_COLS.filter(([k]) => k !== 'ver').map(([key, label]) => ({ key, label })),
    rho: [['L2', 'L² (entero)'], ['L_exacto', 'L exacto'], ['L_decimal', 'L decimal'], ['rho2', 'ρ_T(L)² (norma)'], ['rho_exacto', 'ρ_T(L) exacto'], ['rho_decimal', 'ρ_T(L) decimal'], ['vertices', 'vértices alcanzables']].map(([key, label]) => ({ key, label })),
    conexiones: [['a1', 'a1'], ['b1', 'b1'], ['a2', 'a2'], ['b2', 'b2'], ['d2', 'd² (entero)'], ['d_exacto', 'd exacto'], ['d_decimal', 'd decimal']].map(([key, label]) => ({ key, label })),
    caminos: [['umbral', 'umbral'], ['destino', 'destino'], ['paso', 'paso'], ['a', 'a'], ['b', 'b'], ['norma', 'norma'], ['salto2', 'salto² desde el anterior'], ['salto_exacto', 'salto exacto'], ['es_maximo', 'es el salto máximo']].map(([key, label]) => ({ key, label })),
    meta: [['clave', 'clave'], ['valor', 'valor']].map(([key, label]) => ({ key, label }))
  };
  function datasetPrimos() { const d = app.dom, r = app.res; const out = []; for (let i = 0; i < d.n; i++) { const c = r.cost[i]; out.push({ a: d.ax[i], b: d.bx[i], norma: d.norm[i], modulo_exacto: X.sqrtStr(d.norm[i]), modulo_decimal: +Math.sqrt(d.norm[i]).toFixed(6), clase: d.cls[i], tipo: P.CLASS_NAMES[d.cls[i]], cuadrante: P.quadrant(d.ax[i], d.bx[i]), d2: c, d_exacto: fmt(c), d_decimal: c >= 0 ? +Math.sqrt(c).toFixed(6) : null, alcanzable: !!(app.comp && app.comp.inComp[i]), saltos_bfs: app.comp && app.comp.inComp[i] ? app.comp.hop[i] : null }); } return out; }
  function datasetPerfil() { const p = app.prof; return p.norms.map((n, k) => ({ k: k + 1, norma: n, r_exacto: X.sqrtStr(n), r_decimal: +Math.sqrt(n).toFixed(6), M2: p.m[k], M_exacto: fmt(p.m[k]), M_decimal: p.m[k] >= 0 ? +Math.sqrt(p.m[k]).toFixed(6) : null, certificacion: certInfo(n, p.m[k]).level, n_vertices_modulo: (k + 1 < p.norms.length ? app.dom.normStart[k + 1] : app.dom.n) - app.dom.normStart[k] })); }
  function datasetRho() { return app.rhoRows.map(r => ({ L2: r.L2, L_exacto: X.sqrtStr(r.L2), L_decimal: +Math.sqrt(r.L2).toFixed(6), rho2: r.rho2, rho_exacto: r.rho2 >= 0 ? X.sqrtStr(r.rho2) : '—', rho_decimal: r.rho2 >= 0 ? +Math.sqrt(r.rho2).toFixed(6) : null, vertices: r.vertices })); }
  function datasetConexiones() { const d = app.dom, r = G.listEdges(d, app.L2, 200000); if (r.truncated) toast('Más de 200 000 conexiones: exportación truncada', 'warn'); return r.edges.map(([u, v, d2]) => ({ a1: d.ax[u], b1: d.bx[u], a2: d.ax[v], b2: d.bx[v], d2, d_exacto: X.sqrtStr(d2), d_decimal: +Math.sqrt(d2).toFixed(6) })); }
  function datasetCaminos() { const out = []; for (const t of app.ths) { if (t.trivial) continue; const w = app.prof.witness[t.k + 1], p = M.pathTo(app.dom, app.res, w); p.ids.forEach((id, i) => out.push({ umbral: t.index, destino: gauss(w), paso: i, a: app.dom.ax[id], b: app.dom.bx[id], norma: app.dom.norm[id], salto2: i ? p.d2s[i - 1] : 0, salto_exacto: i ? X.sqrtStr(p.d2s[i - 1]) : '—', es_maximo: i ? p.d2s[i - 1] === p.max2 : false })); } return out; }
  function datasetMeta() { const m = experimentSnapshot(); return Object.entries({ aplicacion: 'Laboratorio Gaussiano', fecha: m.fecha, version_algoritmo: m.version_algoritmo, punto_inicial: m.inicio, variante: m.variante, T: m.T, T2: m.T2, L_max2: m.Lcap2, L_max: X.sqrtStr(m.Lcap2), n_primos: m.n_primos, metodos: m.metodos.join(', '), verificacion: m.verificacion, nota_verificacion: m.nota_verificacion, no_determinados: m.no_determinados, umbrales: m.umbrales.filter(t => !t.trivial).length, R_actual2: app.R2, L_actual2: app.L2, navegador: navigator.userAgent }).map(([clave, valor]) => ({ clave, valor: String(valor) })); }
  const DATASETS = { primos: datasetPrimos, perfil: datasetPerfil, umbrales: thresholdRows, rho: datasetRho, conexiones: datasetConexiones, caminos: datasetCaminos, meta: datasetMeta };
  document.querySelectorAll('[data-exp]').forEach(b => b.onclick = () => { if (!app.res) return; const k = b.dataset.exp; E.downloadCSV(`${k}_T${app.T}.csv`, DATASETS[k](), COLS[k]); });
  $('dat-xlsx').onclick = () => { if (!app.res) return; status('Generando libro Excel…', 0.5, true); setTimeout(() => { E.downloadXLSX(`Laboratorio_Gaussiano_T${app.T}.xlsx`, ['meta', 'umbrales', 'perfil', 'rho', 'caminos', 'primos', 'conexiones'].map(k => ({ name: { meta: 'Metadatos', umbrales: 'Umbrales', perfil: 'Perfil M_T(R)', rho: 'Rho(L)', caminos: 'Caminos', primos: 'Primos', conexiones: 'Conexiones' }[k], rows: DATASETS[k](), cols: COLS[k] }))); status('Libro Excel generado', 1, false); }, 20); };
  $('dat-json').onclick = () => { if (!app.res) return; E.downloadJSON(`experimento_T${app.T}.json`, Object.assign(experimentSnapshot(), { primos: datasetPrimos(), rho: datasetRho() })); };
  document.querySelectorAll('[name=csvfmt]').forEach(r => r.onchange = () => E.csvFormat(r.value === 'es' ? { sep: ';', decimal: ',' } : { sep: ',', decimal: '.' }));
  $('prj-export').onclick = () => E.download('laboratorio_gaussiano_proyecto.json', S.exportProject(), 'application/json');
  $('prj-import').onchange = e => { const f = e.target.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => { try { const r = S.importProject(rd.result, document.querySelector('[name=prjmode]:checked').value); $('prj-info').textContent = `Proyecto importado: ${r.experimentos} experimentos, ${r.notas} anotaciones, ${r.figuras} figuras.`; toast('Proyecto importado'); for (const k in app.dirty) app.dirty[k] = true; } catch (err) { toast('Error al importar: ' + err.message, 'error'); } }; rd.readAsText(f); e.target.value = ''; };

  /* ---------------- experimentos ---------------- */
  function experimentSnapshot() {
    return {
      nombre: `T=${app.T} L≤${X.sqrtStr(app.Lcap2)}${isVariant() ? ' (variante ' + X.gaussStr(app.start[0], app.start[1]) + ')' : ''}`, fecha: new Date().toISOString(), version_algoritmo: M.ALGORITHM_VERSION, inicio: app.start.join(','), variante: isVariant(), T: app.T, T2: app.dom.T2, Lcap2: app.Lcap2,
      n_primos: app.dom.n, metodos: ['dijkstra-minimax-dial'].concat(app.verif ? app.verif.methods.slice(1) : []), verificacion: app.verifStatus, nota_verificacion: app.verifNote, no_determinados: app.res.unknown,
      perfil: app.prof.norms.map((n, k) => ({ k, norma: n, M2: app.prof.m[k] })),
      umbrales: app.ths.map(t => ({ k: t.k, indice: t.index, trivial: t.trivial, r2: t.r2, siguiente_norma: t.nextNorm, m_antes2: t.mBefore, m_despues2: t.mAfter, certificado: thresholdCert(t), destinos: app.prof.ties[t.k + 1] })),
      rho: app.rhoRows.map(r => ({ L2: r.L2, rho2: r.rho2, vertices: r.vertices })), R2: app.R2, L2: app.L2
    };
  }
  $('exp-save').onclick = () => { if (!app.res) return; if (app.verifStatus === 'pendiente') toast('La verificación independiente aún no ha terminado; el experimento se guarda como «pendiente».', 'warn'); const e = S.addExperimento(Object.assign(experimentSnapshot(), { notas: $('exp-notes').value })); app.activeExpId = e.id; $('exp-notes').value = ''; toast('Experimento guardado: ' + e.nombre); app.dirty.experimentos = true; app.dirty.minimax = true; app.dirty.umbrales = true; renderExperiments(); };
  function renderExperiments() {
    const tb = $('exp-table').querySelector('tbody');
    tb.innerHTML = S.experimentos.map(e => `<tr><td>${esc(e.nombre)}<div class="muted" style="font-size:11px">${esc(e.id)}</div></td><td>${new Date(e.fecha).toLocaleString('es-ES')}</td><td>${esc(e.inicio)}${e.variante ? ' <span class="badge">variante</span>' : ''}</td><td class="num">${e.T}</td><td>${esc(X.sqrtStr(e.Lcap2))}</td><td class="num">${e.n_primos}</td><td class="num">${e.umbrales.filter(t => !t.trivial).length}</td><td><span class="badge cert-${e.verificacion === 'comprobado' ? 'certificado' : 'pendiente'}">${esc(e.verificacion)}</span></td><td><input type="text" value="${esc(e.notas || '')}" data-notes="${e.id}" style="width:160px"></td><td><button class="small" data-load="${e.id}">Cargar</button> <button class="small" data-json="${e.id}">JSON</button> <button class="small" data-del="${e.id}">Eliminar</button></td></tr>`).join('') || '<tr><td colspan="10" class="muted">No hay experimentos guardados.</td></tr>';
    tb.querySelectorAll('[data-notes]').forEach(i => i.onchange = () => S.updateExperimento(i.dataset.notes, { notas: i.value }));
    tb.querySelectorAll('[data-load]').forEach(b => b.onclick = () => { const e = S.getExperimento(b.dataset.load); app.T = e.T; app.Lcap2 = e.Lcap2; app.start = e.inicio.split(',').map(Number); app.R2 = e.R2 || app.R2; app.L2 = e.L2 || app.L2; app.activeExpId = e.id; saveCfg(); recompute(); toast('Experimento cargado: se recalcula de forma reproducible.'); });
    tb.querySelectorAll('[data-json]').forEach(b => b.onclick = () => E.downloadJSON(`experimento_${b.dataset.json}.json`, S.getExperimento(b.dataset.json)));
    tb.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { if (confirm('¿Eliminar este experimento y sus figuras asociadas?')) { S.removeExperimento(b.dataset.del); renderExperiments(); } });
    for (const id of ['exp-A', 'exp-B']) { const sel = $(id), cur = sel.value; sel.innerHTML = '<option value="actual">experimento actual</option>' + S.experimentos.map(e => `<option value="${e.id}">${esc(e.nombre)}</option>`).join(''); sel.value = cur || 'actual'; }
    renderNotebook();
  }
  function expData(id) { if (id === 'actual') return Object.assign(experimentSnapshot(), { id: 'actual' }); return S.getExperimento(id); }
  $('exp-compare').onclick = () => {
    const A = expData($('exp-A').value), B = expData($('exp-B').value); if (!A || !B) return;
    const out = [];
    if (A.inicio !== B.inicio) out.push(`<p class="diff-warn">Los puntos iniciales difieren (${esc(A.inicio)} frente a ${esc(B.inicio)}): los resultados no son comparables como investigación principal.</p>`);
    const tA = A.umbrales.filter(t => !t.trivial), tB = B.umbrales.filter(t => !t.trivial);
    let rows = '';
    const all = [...new Set([...tA.map(t => t.r2), ...tB.map(t => t.r2)])].sort((x, y) => x - y);
    for (const r2 of all) {
      const a = tA.find(t => t.r2 === r2), b = tB.find(t => t.r2 === r2); let diag = '', cls = 'diff-ok';
      if (a && b) { if (a.m_antes2 === b.m_antes2 && a.m_despues2 === b.m_despues2) diag = 'coinciden' + (a.certificado && b.certificado ? ' (ambos certificados)' : ''); else { diag = 'valores distintos'; cls = 'diff-bad'; } }
      else { const have = a ? A : B, miss = a ? B : A, t = a || b; cls = 'diff-warn'; if (Math.sqrt(r2) > miss.T) diag = `fuera del dominio de T = ${miss.T}`; else diag = `sólo aparece en T = ${have.T}` + (!t.certificado ? ` — allí no estaba certificado (T < R + L): artefacto esperable del disco finito` : ' — pese a estar certificado: ¡revisar!'); }
      rows += `<tr><td>${esc(X.sqrtStr(r2))}</td><td>${a ? esc(X.sqrtStr(a.m_antes2) + ' → ' + X.sqrtStr(a.m_despues2)) : '—'}</td><td>${b ? esc(X.sqrtStr(b.m_antes2) + ' → ' + X.sqrtStr(b.m_despues2)) : '—'}</td><td class="${cls}">${esc(diag)}</td></tr>`;
    }
    const mapB = new Map(B.perfil.map(p => [p.norma, p.M2])); let nDiff = 0, firstDiff = null;
    for (const p of A.perfil) { const v = mapB.get(p.norma); if (v !== undefined && v !== p.M2 && v >= 0 && p.M2 >= 0) { nDiff++; if (!firstDiff) firstDiff = p.norma; } }
    out.push(`<p>Comparación de <b>${esc(A.nombre)}</b> (T = ${A.T}, ${A.n_primos} primos, verificación ${esc(A.verificacion)}) con <b>${esc(B.nombre)}</b> (T = ${B.T}, ${B.n_primos} primos, verificación ${esc(B.verificacion)}).</p>`);
    out.push(`<p>Valores de M_T(R) distintos en módulos comunes: ${nDiff}${firstDiff ? ' (el primero en R = ' + esc(X.sqrtStr(firstDiff)) + ')' : ''}. ${nDiff ? 'Como M_T(R) no aumenta con T, el valor del disco mayor es menor o igual: los módulos donde difieren no estaban certificados en el disco menor.' : 'Los perfiles coinciden en todos los módulos comunes.'}</p>`);
    out.push(`<table class="table"><thead><tr><th>Radio crítico</th><th>${esc(A.nombre)}</th><th>${esc(B.nombre)}</th><th>Diagnóstico</th></tr></thead><tbody>${rows || '<tr><td colspan="4">Sin umbrales</td></tr>'}</tbody></table>`);
    $('exp-compare-out').innerHTML = out.join('');
  };
  function renderNotebook() {
    const list = $('nb-list');
    list.innerHTML = S.cuaderno.slice().reverse().map(n => `<div class="nb-item"><div class="nb-head"><span><b>${esc(n.tipo)}</b> · ${new Date(n.fecha).toLocaleString('es-ES')} · T=${n.T}, R=${esc(n.R)}, L=${esc(n.L)}${n.experimentoId ? ' · exp. ' + esc(n.experimentoId) : ''}</span><span><button class="small" data-ndel="${n.id}">eliminar</button></span></div><div contenteditable="true" data-nedit="${n.id}">${esc(n.texto)}</div></div>`).join('') || '<div class="hint">El cuaderno está vacío.</div>';
    list.querySelectorAll('[data-ndel]').forEach(b => b.onclick = () => { S.removeNota(b.dataset.ndel); renderNotebook(); });
    list.querySelectorAll('[data-nedit]').forEach(d => d.onblur = () => S.updateNota(d.dataset.nedit, { texto: d.textContent }));
  }
  $('nb-add').onclick = () => { const t = $('nb-text').value.trim(); if (!t) return; S.addNota({ tipo: $('nb-type').value, texto: t, T: app.T, R: X.sqrtStr(app.R2), L: X.sqrtStr(app.L2), experimentoId: app.activeExpId }); $('nb-text').value = ''; renderNotebook(); };

  /* ---------------- estudio de figuras ---------------- */
  const fgPreset = $('fg-preset'); for (const p of F.PRESETS) { const o = document.createElement('option'); o.value = p.id; o.textContent = p.nombre; fgPreset.appendChild(o); }
  let fgCfg = F.mergeCfg({ region: { cx: 2, cy: 2, r: 8 } });
  function readFgCfg() {
    const c = fgCfg;
    c.tipo = $('fg-tipo').value; c.tamano = $('fg-tamano').value; c.fondo = $('fg-fondo').value; c.numero = $('fg-numero').value; c.titulo = $('fg-titulo').value; c.ejeX = $('fg-ejex').value; c.ejeY = $('fg-ejey').value;
    c.leyenda = $('fg-leyenda').checked; c.exacto = $('fg-exacto').checked; c.fontSize = +$('fg-font').value; c.lineWidth = +$('fg-lw').value; c.pointSize = +$('fg-ps').value; c.opacity = +$('fg-op').value;
    c.region = { cx: +$('fg-cx').value, cy: +$('fg-cy').value, r: Math.max(2, +$('fg-r').value) };
    document.querySelectorAll('[data-fg]').forEach(ch => c.capas[ch.dataset.fg] = ch.checked); c.capas.etiquetas = $('fg-etiquetas').value; c.conexiones = $('fg-conexiones').checked; c.G = $('fg-G').value; c.umbralK = $('fg-umbral').value;
    const pal = F.palette(c.fondo), cols = {}; const ids = { 'fg-c0': ['prime', 0], 'fg-c1': ['prime', 1], 'fg-c2': ['prime', 2], 'fg-c3': ['prime', 3], 'fg-ccomp': ['comp'], 'fg-cpath': ['path'], 'fg-ctarget': ['target'] };
    let custom = false;
    for (const id in ids) { const v = $(id).value, [key, idx] = ids[id]; const def = idx === undefined ? pal[key] : pal[key][idx]; if (v && v.toLowerCase() !== def.toLowerCase()) { custom = true; if (idx === undefined) cols[key] = v; else { cols.prime = cols.prime || pal.prime.slice(); cols.prime[idx] = v; } } }
    c.colores = custom ? cols : null;
    for (const id of ['fg-font', 'fg-lw', 'fg-ps', 'fg-op']) $(id + '-v').textContent = $(id).value;
    $('fg-G-wrap').style.display = c.tipo === 'G' ? '' : 'none'; $('fg-D-wrap').style.display = c.tipo === 'D' ? '' : 'none';
    return c;
  }
  function writeFgCfg(c) {
    $('fg-tipo').value = c.tipo; $('fg-tamano').value = c.tamano; $('fg-fondo').value = c.fondo; $('fg-numero').value = c.numero || ''; $('fg-titulo').value = c.titulo || ''; $('fg-ejex').value = c.ejeX; $('fg-ejey').value = c.ejeY;
    $('fg-leyenda').checked = c.leyenda; $('fg-exacto').checked = c.exacto; $('fg-font').value = c.fontSize; $('fg-lw').value = c.lineWidth; $('fg-ps').value = c.pointSize; $('fg-op').value = c.opacity;
    $('fg-cx').value = c.region.cx; $('fg-cy').value = c.region.cy; $('fg-r').value = c.region.r;
    document.querySelectorAll('[data-fg]').forEach(ch => ch.checked = !!c.capas[ch.dataset.fg]); $('fg-etiquetas').value = c.capas.etiquetas || 'camino'; $('fg-conexiones').checked = !!c.conexiones; if (c.G) $('fg-G').value = c.G; if (c.umbralK !== undefined) $('fg-umbral').value = c.umbralK;
    resetFgColors(c.fondo, c.colores);
  }
  function resetFgColors(fondo, cols) { const pal = F.palette(fondo || $('fg-fondo').value); const pr = (cols && cols.prime) || pal.prime; $('fg-c0').value = pr[0]; $('fg-c1').value = pr[1]; $('fg-c2').value = pr[2]; $('fg-c3').value = pr[3]; $('fg-ccomp').value = (cols && cols.comp) || pal.comp; $('fg-cpath').value = (cols && cols.path) || pal.path; $('fg-ctarget').value = (cols && cols.target) || pal.target; }
  resetFgColors('claro');
  let lastFigure = { svg: '', data: null };
  function figureData(c) {
    const d = app.dom, Rk = M.M_of(app.prof, app.R2);
    const witnessPath = () => { if (app.path && app.path.ids.length) return app.path; if (Rk.k >= 0 && Rk.value >= 0) return M.pathTo(d, app.res, app.prof.witness[Rk.k]); return null; };
    switch (c.tipo) {
      case 'A': return { kind: 'plane', data: { dom: d, res: app.res, R2: c.capas.radioObjetivo ? app.R2 : 0, caption: [`T = ${d.T}, ${d.n} primos gaussianos`] } };
      case 'B': { const p = witnessPath(); return { kind: 'plane', data: { dom: d, res: app.res, path: p, R2: app.R2, caption: p ? [`M_T(R) = ${X.sqrtStr(p.max2)}, ${p.hops} saltos`, `destino ${gauss(p.ids[p.ids.length - 1])}`] : ['sin camino disponible'] } }; }
      case 'C': { const comp = app.comp; let edges = null; if (c.conexiones) { const r = G.listEdges(d, app.L2, 20000); edges = r.truncated ? null : r.edges.filter(([u, v]) => comp.inComp[u] && comp.inComp[v]); if (r.truncated) toast('Demasiadas conexiones para la figura (> 20 000)', 'warn'); } return { kind: 'plane', data: { dom: d, res: app.res, comp, edges, R2: c.capas.radioObjetivo ? app.R2 : 0, compLabel: `alcanzable con L = ${X.sqrtStr(app.L2)}`, caption: [`L = ${X.sqrtStr(app.L2)}: ${comp.count} vértices`, `ρ_T(L) = ${X.sqrtStr(comp.maxNorm)}`] } }; }
      case 'D': { const k = c.umbralK !== '' && c.umbralK !== undefined ? +c.umbralK : (app.ths.find(t => !t.trivial) || {}).k; const th = app.ths.find(t => t.k === k); if (!th) return { kind: 'none', msg: 'No hay umbrales críticos.' }; const ex = app.explainK === k && app.explain ? app.explain : M.explainThreshold(d, app.res.start, th); return { kind: 'compare', th, left: { dom: d, res: app.res, comp: ex.before, R2: th.nextNorm, title: `Antes: L = ${X.sqrtStr(th.mBefore)}`, compLabel: `alcanzable con L = ${X.sqrtStr(th.mBefore)}`, caption: [`${ex.before.count} vértices`] }, right: { dom: d, res: app.res, comp: ex.before, newIds: ex.newIds, bridges: ex.bridges, targets: ex.targets, R2: th.nextNorm, title: `Después: L = ${X.sqrtStr(th.mAfter)}`, compLabel: `alcanzable con L = ${X.sqrtStr(th.mBefore)}`, caption: [`${ex.after.count} vértices`, `${ex.bridges.length} conexiones explicativas`] }, ex }; }
      case 'E': return { kind: 'step' };
      case 'F': { const p = witnessPath(); return { kind: 'proof', data: { dom: d, path: p, R2: app.R2 } }; }
      case 'G': return { kind: 'stat' };
    }
  }
  function renderFigure() {
    if (!app.res) return;
    const c = readFgCfg(), theme = c.fondo === 'oscuro' ? 'lab' : 'pub', [W, H] = F.SIZES[c.tamano];
    const fd = figureData(c); let svg = '', dataRows = null, cols = null;
    try {
      if (fd.kind === 'plane') { svg = F.planeSVG(c, fd.data); dataRows = fd.data.path ? datasetCaminosFrom(fd.data.path) : datasetPrimos(); cols = fd.data.path ? COLS.caminos : COLS.primos; }
      else if (fd.kind === 'compare') { svg = F.comparisonSVG(c, fd.left, fd.right); dataRows = fd.ex.bridges.map(([u, v]) => ({ a1: app.dom.ax[u], b1: app.dom.bx[u], a2: app.dom.ax[v], b2: app.dom.bx[v], d2: G.dist2(app.dom, u, v), d_exacto: X.sqrtStr(G.dist2(app.dom, u, v)), d_decimal: +Math.sqrt(G.dist2(app.dom, u, v)).toFixed(6) })); cols = COLS.conexiones; }
      else if (fd.kind === 'step') { svg = CH.stepChart(app.prof, app.ths, { theme, width: W, height: H, exact: c.exacto, fontSize: c.fontSize, lineWidth: c.lineWidth, pointSize: c.pointSize, title: (c.numero ? 'Figura ' + c.numero + '. ' : '') + (c.titulo || `Función minimax M_${app.dom.T}(R)`) }); dataRows = datasetPerfil(); cols = COLS.perfil; }
      else if (fd.kind === 'proof') { svg = F.proofSVG(c, fd.data); dataRows = fd.data.path ? datasetCaminosFrom(fd.data.path) : []; cols = COLS.caminos; }
      else if (fd.kind === 'stat') {
        const ths = app.ths.filter(t => !t.trivial), lab = v => c.exacto ? X.sqrtStr(v) : Math.sqrt(v).toFixed(2), title = (c.numero ? 'Figura ' + c.numero + '. ' : '') + (c.titulo || '');
        const o = { theme, width: W, height: H, fontSize: c.fontSize, lineWidth: c.lineWidth, pointSize: c.pointSize, opacity: c.opacity, title, exact: c.exacto };
        if (c.G === 'incr') { svg = CH.barChart(ths.map(t => ({ label: 'R_c=' + lab(t.r2), value: Math.sqrt(t.mAfter) - Math.sqrt(t.mBefore) })), Object.assign(o, { yLabel: 'incremento Δm_k', valueFormat: v => v.toFixed(4) })); dataRows = thresholdRows(); cols = COLS.umbrales; }
        else if (c.G === 'gaps') { const g = []; for (let i = 1; i < ths.length; i++) g.push({ label: `${ths[i - 1].index}→${ths[i].index}`, value: Math.sqrt(ths[i].r2) - Math.sqrt(ths[i - 1].r2) }); svg = CH.barChart(g, Object.assign(o, { yLabel: 'separación entre radios críticos', valueFormat: v => v.toFixed(3) })); dataRows = thresholdRows(); cols = COLS.umbrales; }
        else if (c.G === 'costs') { const hist = new Map(); for (let i = 0; i < app.dom.n; i++) hist.set(app.res.cost[i], (hist.get(app.res.cost[i]) || 0) + 1); const items = [...hist.entries()].sort((a, b) => (a[0] === -1 ? 1e9 : a[0]) - (b[0] === -1 ? 1e9 : b[0])).map(([k, n]) => ({ label: k === -1 ? '> L máx.' : lab(k), value: n })); svg = CH.barChart(items, Object.assign(o, { yLabel: 'número de vértices', xLabel: 'coste minimax d_T(z)', valueFormat: v => String(v) })); dataRows = items.map(i => ({ coste: i.label, vertices: i.value })); cols = [{ key: 'coste', label: 'coste' }, { key: 'vertices', label: 'vértices' }]; }
        else if (c.G === 'rho') { svg = CH.rhoChart(app.rhoRows, o); dataRows = datasetRho(); cols = COLS.rho; }
        else { svg = CH.barChart(app.rhoRows.map(r => ({ label: lab(r.L2), value: r.vertices })), Object.assign(o, { yLabel: 'vértices alcanzables', xLabel: 'L', valueFormat: v => String(v) })); dataRows = datasetRho(); cols = COLS.rho; }
      } else svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 80"><text x="10" y="40" fill="#999">${esc(fd.msg || '')}</text></svg>`;
    } catch (e) { console.error(e); svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 80"><text x="10" y="40" fill="#c44">Error al generar la figura: ${esc(e.message)}</text></svg>`; }
    lastFigure = { svg, data: dataRows, cols, cfg: JSON.parse(JSON.stringify(c)) };
    $('fg-preview').innerHTML = svg;
    $('fg-meta').textContent = `Figura vinculada al experimento ${app.activeExpId || '(no guardado)'} · T = ${app.T}, R = ${X.sqrtStr(app.R2)}, L = ${X.sqrtStr(app.L2)} · SVG vectorial ${(svg.length / 1024).toFixed(0)} kB`;
  }
  function datasetCaminosFrom(p) { return p.ids.map((id, i) => ({ umbral: '', destino: gauss(p.ids[p.ids.length - 1]), paso: i, a: app.dom.ax[id], b: app.dom.bx[id], norma: app.dom.norm[id], salto2: i ? p.d2s[i - 1] : 0, salto_exacto: i ? X.sqrtStr(p.d2s[i - 1]) : '—', es_maximo: i ? p.d2s[i - 1] === p.max2 : false })); }
  document.querySelectorAll('.fig-controls input, .fig-controls select').forEach(el => { if (el.id === 'fg-preset' || el.id === 'fg-name') return; el.addEventListener(el.type === 'range' || el.type === 'text' || el.type === 'number' ? 'input' : 'change', () => { if (el.id === 'fg-fondo') resetFgColors(el.value); renderFigure(); }); });
  fgPreset.onchange = () => { const p = F.PRESETS.find(x => x.id === fgPreset.value); if (!p) return; const c = F.mergeCfg(Object.assign({}, p.cfg, { tipo: p.tipo })); if (!p.cfg.region) c.region = { cx: 0, cy: 0, r: Math.min(app.dom.T, Math.max(8, Math.ceil(Math.sqrt(app.R2) * 1.2))) }; c.conexiones = !!p.cfg.conexiones; if (p.id === 'grafo') { app.L2 = 2; saveCfg(); updateComp(); updateParamTexts(); } fgCfg = c; writeFgCfg(c); renderFigure(); };
  $('fg-region-plane').onclick = () => { $('fg-cx').value = Math.round(plane.cx); $('fg-cy').value = Math.round(plane.cy); $('fg-r').value = Math.max(2, Math.round(Math.min(plane.W, plane.H) / plane.s / 2)); renderFigure(); };
  $('fg-region-R').onclick = () => { $('fg-cx').value = 0; $('fg-cy').value = 0; $('fg-r').value = Math.ceil(Math.sqrt(app.R2) * 1.15) + 1; renderFigure(); };
  $('fg-colors-reset').onclick = () => { resetFgColors(); renderFigure(); };
  $('fg-svg').onclick = () => E.downloadSVG(figName() + '.svg', lastFigure.svg);
  $('fg-png').onclick = () => E.downloadPNG(figName() + '.png', lastFigure.svg, 3).catch(e => toast(e.message, 'error'));
  $('fg-csv').onclick = () => { if (!lastFigure.data) return toast('Esta figura no tiene tabla de datos asociada', 'warn'); E.downloadCSV(figName() + '_datos.csv', lastFigure.data, lastFigure.cols); };
  $('fg-json').onclick = () => E.downloadJSON(figName() + '_datos.json', { figura: lastFigure.cfg, experimento: experimentSnapshot(), datos: lastFigure.data });
  function figName() { return `figura${lastFigure.cfg.numero ? '_' + lastFigure.cfg.numero : ''}_${lastFigure.cfg.tipo}_T${app.T}`; }
  $('fg-save').onclick = () => { const f = S.addFigura({ nombre: $('fg-name').value || figName(), cfg: lastFigure.cfg, experimentoId: app.activeExpId, T: app.T, R2: app.R2, L2: app.L2, start: app.start.slice(), svg: lastFigure.svg.length < 400000 ? lastFigure.svg : null }); toast('Figura guardada: ' + f.nombre); renderSavedFigures(); };
  function renderSavedFigures() {
    const box = $('fg-saved');
    box.innerHTML = S.figuras.length ? '<h4>Figuras guardadas</h4>' + S.figuras.map(f => `<div class="row"><span style="flex:1">${esc(f.nombre)} <span class="muted">(T=${f.T}, R=${esc(X.sqrtStr(f.R2))}, L=${esc(X.sqrtStr(f.L2))})</span></span><button class="small" data-fload="${f.id}">cargar</button>${f.svg ? `<button class="small" data-fsvg="${f.id}">SVG</button>` : ''}<button class="small" data-fdel="${f.id}">×</button></div>`).join('') : '';
    box.querySelectorAll('[data-fload]').forEach(b => b.onclick = () => { const f = S.figuras.find(x => x.id === b.dataset.fload); fgCfg = F.mergeCfg(f.cfg); fgCfg.conexiones = f.cfg.conexiones; fgCfg.G = f.cfg.G; fgCfg.umbralK = f.cfg.umbralK; if (f.T !== app.T || f.start.join() !== app.start.join()) { app.T = f.T; app.start = f.start; app.R2 = f.R2; app.L2 = f.L2; saveCfg(); recompute().then(() => { writeFgCfg(fgCfg); renderFigure(); }); } else { app.R2 = f.R2; app.L2 = f.L2; saveCfg(); updateComp(); updateParamTexts(); writeFgCfg(fgCfg); renderFigure(); } });
    box.querySelectorAll('[data-fsvg]').forEach(b => b.onclick = () => { const f = S.figuras.find(x => x.id === b.dataset.fsvg); E.downloadSVG(f.nombre + '.svg', f.svg); });
    box.querySelectorAll('[data-fdel]').forEach(b => b.onclick = () => { S.removeFigura(b.dataset.fdel); renderSavedFigures(); });
  }
  renderSavedFigures();

  /* ---------------- pruebas ---------------- */
  $('tests-run').onclick = () => {
    const results = LG_TESTS.runAll();
    // pruebas visuales / de interfaz
    const vis = [];
    const vt = (name, fn) => { try { fn(); vis.push({ name, ok: true }); } catch (e) { vis.push({ name, ok: false, error: e.message }); } };
    vt('visual: misma escala en ambos ejes', () => { const dx = plane.sx(1) - plane.sx(0), dy = plane.sy(0) - plane.sy(1); if (Math.abs(dx - dy) > 1e-9) throw new Error(dx + ' ≠ ' + dy); });
    vt('visual: coordenadas correctas (ida y vuelta)', () => { for (const [a, b] of [[3, 4], [-7, 2], [0, 0]]) { if (Math.abs(plane.wx(plane.sx(a)) - a) > 1e-9 || Math.abs(plane.wy(plane.sy(b)) - b) > 1e-9) throw new Error('fallo en ' + a + ',' + b); } });
    vt('visual: zoom mantiene fijo el punto bajo el cursor', () => { const x = 120, y = 90, wx = plane.wx(x), wy = plane.wy(y), s0 = plane.s; plane.zoomAt(x, y, 1.5); if (Math.abs(plane.wx(x) - wx) > 1e-6 || Math.abs(plane.wy(y) - wy) > 1e-6) throw new Error('el punto se desplazó'); plane.zoomAt(x, y, s0 / plane.s); });
    vt('visual: circunferencia no deformada (radio igual en 4 direcciones)', () => { const r = 5, c = [plane.sx(r) - plane.sx(0), plane.sy(0) - plane.sy(r), plane.sx(0) - plane.sx(-r), plane.sy(-r) - plane.sy(0)]; if (c.some(v => Math.abs(v - c[0]) > 1e-9)) throw new Error(c.join(',')); });
    vt('visual: cancelación de animaciones anteriores al cambiar L', () => { startExpansion(); setL2(app.L2); if (app.anim && app.anim.type === 'expansion') throw new Error('la animación no se canceló'); });
    vt('visual: animación de camino sin índices fuera de rango (camino de 0 y 1 vértices)', () => { const save = app.path; app.path = { ids: [], d2s: [], max2: 0, hops: 0 }; plane.setState({ path: app.path, anim: { type: 'path', progress: 5, playing: false } }); plane.render(); app.path = { ids: [app.res.start], d2s: [], max2: 0, hops: 0 }; plane.setState({ path: app.path }); plane.render(); app.path = save; plane.setState({ path: save, anim: null }); });
    vt('visual: exportación SVG válida (XML bien formado)', () => { const svg = CH.stepChart(app.prof, app.ths, { theme: 'pub' }); const doc = new DOMParser().parseFromString(svg, 'image/svg+xml'); if (doc.getElementsByTagName('parsererror').length) throw new Error('SVG mal formado'); if (/<image/.test(svg)) throw new Error('contiene imágenes rasterizadas'); const f = F.planeSVG(F.mergeCfg({}), { dom: app.dom, res: app.res, R2: app.R2 }); if (new DOMParser().parseFromString(f, 'image/svg+xml').getElementsByTagName('parsererror').length) throw new Error('figura SVG mal formada'); });
    vt('visual: importación/exportación de datos (proyecto JSON)', () => { const j = S.exportProject(); const o = JSON.parse(j); if (!Array.isArray(o.experimentos)) throw new Error('sin experimentos'); const csv = E.toCSV([{ a: 1, b: 'x;y' }], ['a', 'b']); if (!csv.includes('"x;y"')) throw new Error('CSV mal escapado'); });
    vt('visual: funcionamiento de los controles (R siguiente módulo / anterior)', () => { const r0 = app.R2; $('btn-R-next').click(); if (app.R2 <= r0) throw new Error('no avanzó'); $('btn-R-prev').click(); if (app.R2 !== r0) throw new Error('no retrocedió a ' + r0 + ' (está en ' + app.R2 + ')'); });
    vt('visual: ausencia de errores JavaScript al cargar', () => { if (jsErrors) throw new Error(jsErrors + ' errores registrados'); });
    const all = results.concat(vis), fail = all.filter(r => !r.ok).length;
    $('tests-summary').innerHTML = `<b class="${fail ? 'test-fail' : 'test-ok'}">${all.length - fail}/${all.length} pruebas superadas</b>`;
    $('tests-out').innerHTML = all.map(r => `<div class="${r.ok ? 'test-ok' : 'test-fail'}">${r.ok ? 'OK    ' : 'FALLO '}${esc(r.name)}${r.ok ? '' : '\n      → ' + esc(r.error)}</div>`).join('');
  };


  /* ---------- Edición de consulta: accesos guiados a resultados ---------- */
  const CONSULTA_PRESETS = [
    { r2: 5, next2: 9, before2: 1, after2: 2, beforeCount: 3 },
    { r2: 137, next2: 149, before2: 2, after2: 4, beforeCount: 100 },
    { r2: 2053, next2: 2069, before2: 4, after2: 8, beforeCount: 720 },
    { r2: 8737, next2: 8741, before2: 8, after2: 10, beforeCount: 2996 }
  ];
  let consultaK = -1;
  app.consultaPreset = async function (index, mode) {
    const p = CONSULTA_PRESETS[index]; if (!p) return;
    const needsCompute = !app.prof || app.T !== 150 || app.Lcap2 !== 64 || isVariant();
    consultaK = index;
    app.T = 150; app.Lcap2 = 64; app.start = [1, 1];
    app.R2 = p.next2;
    app.L2 = mode === 'despues' ? p.after2 : p.before2;
    if (app.anim && app.anim.type === 'critical') exitCritical(false);
    if (needsCompute) { saveCfg(); await recompute(); }
    else { updateComp(); updateParamTexts(); updateSide(); renderCert(); saveCfg(); }
    document.querySelector('[data-sec="explorador"]').click();
    if (app.comp && app.comp.count !== (mode === 'despues' ? app.comp.count : p.beforeCount)) console.warn('Componente no coincide con el preset mostrado');
    const radius = Math.sqrt(p.r2);
    plane.fitRadius(Math.max(6, Math.min(150, radius * 1.35)));
    const lab = document.getElementById('consulta-selected');
    if (lab) lab.textContent = 'Umbral ' + (index + 1) + ': ' + X.sqrtStr(p.r2);
    document.querySelectorAll('#consulta-before,#consulta-after').forEach(b=>b.classList.toggle('active', b.id === (mode === 'despues'?'consulta-after':'consulta-before')));
  };
  app.consultaMode = function (mode) { if (consultaK >= 0) return app.consultaPreset(consultaK, mode); };

  /* ---------------- arranque ---------------- */
  E.csvFormat({ sep: ';', decimal: ',' });
  plane.resize();
  recompute();
})();
