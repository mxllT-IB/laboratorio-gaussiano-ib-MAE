/* ============================================================================
   LABORATORIO GAUSSIANO — js/viz/figures.js
   Estudio de figuras: SVG vectoriales auténticos (nada rasterizado) con una
   identidad gráfica común, construidos únicamente a partir de los datos del
   motor. Tipos: A plano de primos, B camino minimax, C componente conexa,
   D comparación antes/después, E función minimax, F ilustración de la
   demostración (desigualdad triangular), G gráficos estadísticos.
   ============================================================================ */
(function (root) {
  'use strict';
  const LG = root.LG || (root.LG = {});
  const X = () => LG.exact;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const SIZES = {
    cuadrada: [700, 700], horizontal: [900, 560], vertical: [560, 800], columna: [480, 480], pagina: [1000, 620]
  };
  const DEFAULTS = {
    tipo: 'A', tamano: 'cuadrada', fondo: 'claro', titulo: '', numero: '', ejeX: 'Re(z)', ejeY: 'Im(z)', leyenda: true, fontSize: 12, lineWidth: 1.6, pointSize: 5, opacity: 1,
    exacto: true, region: { cx: 0, cy: 0, r: 8 }, capas: { ejes: true, reticula: true, noPrimos: true, clasificar: true, circulos: true, radioObjetivo: true, radioExploracion: false, etiquetas: 'camino' },
    colores: null
  };

  function palette(fondo) {
    const T = LG.PLANE_THEMES[fondo === 'oscuro' ? 'lab' : 'pub'], C = LG.charts.PALETTES[fondo === 'oscuro' ? 'lab' : 'pub'];
    return Object.assign({}, T, { chart: C, text: C.text, muted: C.muted, pageBg: fondo === 'oscuro' ? '#07282c' : '#ffffff' });
  }

  /** Dibuja el plano complejo (región cuadrada) como SVG. data = { dom, res, comp, newIds, path, bridges, R2, targets, compColor } */
  function planeSVG(cfg, data) {
    cfg = mergeCfg(cfg);
    const [W, H] = SIZES[cfg.tamano] || SIZES.cuadrada;
    const P = Object.assign(palette(cfg.fondo), cfg.colores || {});
    const d = data.dom, fs = cfg.fontSize, lw = cfg.lineWidth, ps = cfg.pointSize;
    const mt = cfg.titulo || cfg.numero ? fs * 2.6 : fs * 1.2, mb = fs * 3, ml = fs * 3.4, mr = cfg.leyenda ? fs * 15 : fs * 1.2;
    const w = W - ml - mr, h = H - mt - mb, s = Math.min(w, h) / (2 * cfg.region.r);   // misma escala en ambos ejes
    const ox = ml + w / 2, oy = mt + h / 2, cx = cfg.region.cx, cy = cfg.region.cy;
    const sx = a => ox + (a - cx) * s, sy = b => oy - (b - cy) * s;
    const a0 = Math.max(-d.T, Math.floor(cx - w / 2 / s)), a1 = Math.min(d.T, Math.ceil(cx + w / 2 / s)), b0 = Math.max(-d.T, Math.floor(cy - h / 2 / s)), b1 = Math.min(d.T, Math.ceil(cy + h / 2 / s));
    const inView = (a, b) => a >= a0 && a <= a1 && b >= b0 && b <= b1;
    const L = cfg.capas;
    let g = `<rect width="${W}" height="${H}" fill="${P.pageBg}"/>`;
    g += `<clipPath id="plano"><rect x="${ml}" y="${mt}" width="${w}" height="${h}"/></clipPath>`;
    g += `<rect x="${ml}" y="${mt}" width="${w}" height="${h}" fill="${P.bg}" stroke="${P.axis}" stroke-width="${lw * 0.6}"/>`;
    g += `<g clip-path="url(#plano)">`;
    const cells = (a1 - a0 + 1) * (b1 - b0 + 1);
    if (L.reticula && s >= 9) {
      g += `<g stroke="${P.lattice}" stroke-width="${Math.max(0.4, lw * 0.35)}">`;
      for (let a = a0; a <= a1; a++) g += `<line x1="${sx(a).toFixed(2)}" y1="${mt}" x2="${sx(a).toFixed(2)}" y2="${mt + h}"/>`;
      for (let b = b0; b <= b1; b++) g += `<line x1="${ml}" y1="${sy(b).toFixed(2)}" x2="${ml + w}" y2="${sy(b).toFixed(2)}"/>`;
      g += '</g>';
    }
    if (L.noPrimos && cells <= 40000) {
      const r = Math.max(0.6, Math.min(ps * 0.35, s * 0.12));
      g += `<g fill="${P.lattice}">`;
      for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) { if (a * a + b * b > d.T2 || d.idOf(a, b) >= 0) continue; g += `<circle cx="${sx(a).toFixed(1)}" cy="${sy(b).toFixed(1)}" r="${r}"/>`; }
      g += '</g>';
    }
    if (L.circulos) {
      const step = [1, 2, 5, 10, 20, 50, 100].find(v => v * s >= 28) || 200;
      g += `<g fill="none" stroke="${P.circle}" stroke-width="${lw * 0.5}">`;
      for (let r = step; r <= d.T; r += step) g += `<circle cx="${sx(0)}" cy="${sy(0)}" r="${(r * s).toFixed(1)}"/>`;
      g += '</g>';
    }
    if (L.ejes) g += `<g stroke="${P.axis}" stroke-width="${lw * 0.8}"><line x1="${ml}" y1="${sy(0)}" x2="${ml + w}" y2="${sy(0)}"/><line x1="${sx(0)}" y1="${mt}" x2="${sx(0)}" y2="${mt + h}"/></g>`;
    if (L.radioExploracion) g += `<circle cx="${sx(0)}" cy="${sy(0)}" r="${d.T * s}" fill="none" stroke="${P.explore}" stroke-width="${lw}" stroke-dasharray="6 4"/>`;
    // conexiones (componente) si se piden
    if (data.edges && data.edges.length) { g += `<g stroke="${P.edge}" stroke-width="${lw * 0.6}">`; for (const [u, v] of data.edges) if (inView(d.ax[u], d.bx[u]) || inView(d.ax[v], d.bx[v])) g += `<line x1="${sx(d.ax[u]).toFixed(1)}" y1="${sy(d.bx[u]).toFixed(1)}" x2="${sx(d.ax[v]).toFixed(1)}" y2="${sy(d.bx[v]).toFixed(1)}"/>`; g += '</g>'; }
    // primos
    const pr = Math.max(1.2, Math.min(ps, s * 0.36));
    const groups = [[], [], [], []];
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) { const id = d.idOf(a, b); if (id >= 0) groups[d.cls[id]].push(id); }
    for (let c = 0; c < 4; c++) { if (!groups[c].length) continue; g += `<g fill="${L.clasificar ? P.prime[c] : P.primeMono}" opacity="${cfg.opacity}">`; for (const id of groups[c]) g += `<circle cx="${sx(d.ax[id]).toFixed(1)}" cy="${sy(d.bx[id]).toFixed(1)}" r="${pr}"/>`; g += '</g>'; }
    // componente conexa / nuevos vértices
    if (data.comp) { g += `<g fill="${data.compColor || P.comp}" opacity="${cfg.opacity}">`; for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) { const id = d.idOf(a, b); if (id >= 0 && data.comp.inComp[id]) g += `<circle cx="${sx(a).toFixed(1)}" cy="${sy(b).toFixed(1)}" r="${pr + 1.2}"/>`; } g += '</g>'; }
    if (data.newIds) { g += `<g fill="${P.compNew}" opacity="${cfg.opacity}">`; for (const id of data.newIds) if (inView(d.ax[id], d.bx[id])) g += `<circle cx="${sx(d.ax[id]).toFixed(1)}" cy="${sy(d.bx[id]).toFixed(1)}" r="${pr + 2}"/>`; g += '</g>'; }
    if (data.bridges) { g += `<g stroke="${P.bridge}" stroke-width="${lw * 1.6}" stroke-linecap="round">`; for (const [u, v] of data.bridges) g += `<line x1="${sx(d.ax[u]).toFixed(1)}" y1="${sy(d.bx[u]).toFixed(1)}" x2="${sx(d.ax[v]).toFixed(1)}" y2="${sy(d.bx[v]).toFixed(1)}"/>`; g += '</g>'; }
    if (data.targets) { g += `<g fill="none" stroke="${P.bridge}" stroke-width="${lw}">`; for (const id of data.targets) g += `<circle cx="${sx(d.ax[id]).toFixed(1)}" cy="${sy(d.bx[id]).toFixed(1)}" r="${pr + 5}"/>`; g += '</g>'; }
    if (L.radioObjetivo && data.R2 > 0) g += `<circle cx="${sx(0)}" cy="${sy(0)}" r="${(Math.sqrt(data.R2) * s).toFixed(1)}" fill="none" stroke="${P.target}" stroke-width="${lw}"/>`;
    // camino
    if (data.path && data.path.ids.length > 1) {
      const p = data.path;
      for (let i = 0; i + 1 < p.ids.length; i++) {
        const u = p.ids[i], v = p.ids[i + 1], isMax = p.d2s[i] === p.max2;
        g += `<line x1="${sx(d.ax[u]).toFixed(1)}" y1="${sy(d.bx[u]).toFixed(1)}" x2="${sx(d.ax[v]).toFixed(1)}" y2="${sy(d.bx[v]).toFixed(1)}" stroke="${isMax ? P.pathMax : P.path}" stroke-width="${isMax ? lw * 2.2 : lw * 1.6}" stroke-linecap="round"/>`;
      }
      if (s >= 16) for (let i = 0; i + 1 < p.ids.length; i++) {
        const u = p.ids[i], v = p.ids[i + 1], mx = (sx(d.ax[u]) + sx(d.ax[v])) / 2, my = (sy(d.bx[u]) + sy(d.bx[v])) / 2;
        const t = cfg.exacto ? X().sqrtStr(p.d2s[i]) : Math.sqrt(p.d2s[i]).toFixed(3);
        g += `<text x="${mx.toFixed(1)}" y="${(my - 5).toFixed(1)}" text-anchor="middle" font-size="${fs - 1}" fill="${p.d2s[i] === p.max2 ? P.pathMax : P.text}" paint-order="stroke" stroke="${P.pageBg}" stroke-width="3">${esc(t)}</text>`;
      }
      const f = p.ids[0], l = p.ids[p.ids.length - 1];
      g += `<circle cx="${sx(d.ax[f])}" cy="${sy(d.bx[f])}" r="${pr + 4}" fill="none" stroke="${P.start}" stroke-width="${lw}"/><circle cx="${sx(d.ax[l])}" cy="${sy(d.bx[l])}" r="${pr + 4}" fill="none" stroke="${P.path}" stroke-width="${lw}"/>`;
    }
    // origen y punto inicial
    g += `<g fill="none" stroke="${P.origin}" stroke-width="${lw}"><circle cx="${sx(0)}" cy="${sy(0)}" r="${Math.max(3, s * 0.25)}"/></g>`;
    if (data.res && data.res.start >= 0 && !data.path) g += `<circle cx="${sx(d.ax[data.res.start])}" cy="${sy(d.bx[data.res.start])}" r="${pr + 3}" fill="none" stroke="${P.start}" stroke-width="${lw}"/>`;
    // etiquetas
    const labelMode = L.etiquetas;
    if (labelMode !== 'ninguna' && s >= 20) {
      g += `<g font-size="${fs - 2}" fill="${P.text}" text-anchor="middle" paint-order="stroke" stroke="${P.pageBg}" stroke-width="2.5">`;
      const put = id => { g += `<text x="${sx(d.ax[id]).toFixed(1)}" y="${(sy(d.bx[id]) + pr + fs - 1).toFixed(1)}">${esc(X().gaussStr(d.ax[id], d.bx[id]))}</text>`; };
      if (labelMode === 'camino' && data.path) for (const id of data.path.ids) put(id);
      if (labelMode === 'todas') for (const grp of groups) for (const id of grp) put(id);
      if (labelMode === 'componente' && data.comp) for (const grp of groups) for (const id of grp) if (data.comp.inComp[id]) put(id);
      g += '</g>';
    }
    g += '</g>';
    // marcas de los ejes
    const tick = [1, 2, 5, 10, 20, 50, 100].find(v => v * s >= 40) || 200;
    g += `<g font-size="${fs - 1}" fill="${P.text}" text-anchor="middle">`;
    for (let a = Math.ceil(a0 / tick) * tick; a <= a1; a += tick) if (sx(a) >= ml && sx(a) <= ml + w) g += `<text x="${sx(a).toFixed(1)}" y="${mt + h + fs + 4}">${a}</text><line x1="${sx(a).toFixed(1)}" y1="${mt + h}" x2="${sx(a).toFixed(1)}" y2="${mt + h + 4}" stroke="${P.axis}"/>`;
    g += `</g><g font-size="${fs - 1}" fill="${P.text}" text-anchor="end">`;
    for (let b = Math.ceil(b0 / tick) * tick; b <= b1; b += tick) if (sy(b) >= mt && sy(b) <= mt + h) g += `<text x="${ml - 6}" y="${(sy(b) + fs * 0.35).toFixed(1)}">${b}</text><line x1="${ml - 4}" y1="${sy(b).toFixed(1)}" x2="${ml}" y2="${sy(b).toFixed(1)}" stroke="${P.axis}"/>`;
    g += '</g>';
    g += `<text x="${ml + w / 2}" y="${H - 6}" text-anchor="middle" font-size="${fs}" fill="${P.text}">${esc(cfg.ejeX)}</text>`;
    g += `<text transform="translate(${fs} ${mt + h / 2}) rotate(-90)" text-anchor="middle" font-size="${fs}" fill="${P.text}">${esc(cfg.ejeY)}</text>`;
    if (cfg.titulo || cfg.numero) g += `<text x="${ml}" y="${fs * 1.6}" font-size="${fs + 1}" font-weight="bold" fill="${P.text}">${esc((cfg.numero ? 'Figura ' + cfg.numero + '. ' : '') + cfg.titulo)}</text>`;
    // leyenda
    if (cfg.leyenda) {
      const items = [];
      if (L.clasificar) ['eje: p ≡ 3 (mod 4)', 'norma 2 (1 + i y asociados)', 'norma ≡ 1 (mod 8)', 'norma ≡ 5 (mod 8)'].forEach((n, i) => items.push([P.prime[i], n])); else items.push([P.primeMono, 'primo gaussiano']);
      if (data.comp) items.push([data.compColor || P.comp, data.compLabel || 'componente alcanzable']);
      if (data.newIds) items.push([P.compNew, 'nuevos vértices alcanzados']);
      if (data.bridges) items.push([P.bridge, 'conexiones que explican el cambio']);
      if (data.path) { items.push([P.path, 'camino minimax']); items.push([P.pathMax, 'salto más largo']); }
      if (L.radioObjetivo && data.R2 > 0) items.push([P.target, 'radio objetivo R = ' + (cfg.exacto ? X().sqrtStr(data.R2) : Math.sqrt(data.R2).toFixed(3))]);
      items.push([P.start, 'punto inicial z₀ = 1 + i']);
      let y = mt + 4; const lx = ml + w + fs;
      g += `<g font-size="${fs - 1}" fill="${P.text}">`;
      for (const [c, t] of items) { g += `<circle cx="${lx + 5}" cy="${y + 5}" r="4.5" fill="${c}"/><text x="${lx + 15}" y="${y + 9}">${esc(t)}</text>`; y += fs + 6; }
      if (data.caption) for (const line of data.caption) { y += 4; g += `<text x="${lx}" y="${y + 9}" fill="${P.muted}">${esc(line)}</text>`; y += fs + 2; }
      g += '</g>';
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Helvetica, Arial, sans-serif">${g}</svg>`;
  }

  /** Figura F: ilustración de la desigualdad triangular |B| < R + L (datos reales del camino testigo). */
  function proofSVG(cfg, data) {
    cfg = mergeCfg(cfg);
    const [W, H] = SIZES[cfg.tamano] || SIZES.cuadrada, P = Object.assign(palette(cfg.fondo), cfg.colores || {}), fs = cfg.fontSize, lw = cfg.lineWidth;
    const d = data.dom, p = data.path;
    if (!p || p.ids.length < 2) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${P.pageBg}"/><text x="20" y="40" fill="${P.text}">Se necesita un camino testigo con al menos un salto.</text></svg>`;
    const A = p.ids[p.ids.length - 2], B = p.ids[p.ids.length - 1], R = Math.sqrt(data.R2), Lv = Math.sqrt(p.max2);
    const mt = fs * 2.8, w = W - 2 * fs, h = H - mt - fs * 4, s = Math.min(w, h) / (2 * (R + Lv) * 1.12), ox = W / 2, oy = mt + h / 2;
    const sx = a => ox + a * s, sy = b => oy - b * s;
    let g = `<rect width="${W}" height="${H}" fill="${P.pageBg}"/>`;
    g += `<circle cx="${sx(0)}" cy="${sy(0)}" r="${R * s}" fill="none" stroke="${P.target}" stroke-width="${lw}"/>`;
    g += `<circle cx="${sx(0)}" cy="${sy(0)}" r="${(R + Lv) * s}" fill="none" stroke="${P.explore}" stroke-width="${lw}" stroke-dasharray="6 4"/>`;
    g += `<circle cx="${sx(d.ax[A])}" cy="${sy(d.bx[A])}" r="${Lv * s}" fill="${P.fill || 'rgba(0,0,0,.05)'}" stroke="${P.path}" stroke-width="${lw * 0.7}" stroke-dasharray="3 3"/>`;
    g += `<line x1="${sx(0)}" y1="${sy(0)}" x2="${sx(d.ax[A])}" y2="${sy(d.bx[A])}" stroke="${P.axis}" stroke-width="${lw}"/>`;
    g += `<line x1="${sx(d.ax[A])}" y1="${sy(d.bx[A])}" x2="${sx(d.ax[B])}" y2="${sy(d.bx[B])}" stroke="${P.path}" stroke-width="${lw * 1.8}"/>`;
    g += `<line x1="${sx(0)}" y1="${sy(0)}" x2="${sx(d.ax[B])}" y2="${sy(d.bx[B])}" stroke="${P.axis}" stroke-width="${lw}" stroke-dasharray="4 3"/>`;
    for (const [id, name] of [[A, 'A'], [B, 'B']]) g += `<circle cx="${sx(d.ax[id])}" cy="${sy(d.bx[id])}" r="${cfg.pointSize + 1}" fill="${P.path}"/><text x="${sx(d.ax[id]) + 8}" y="${sy(d.bx[id]) - 8}" font-size="${fs + 2}" font-weight="bold" fill="${P.text}">${name} = ${esc(X().gaussStr(d.ax[id], d.bx[id]))}</text>`;
    g += `<circle cx="${sx(0)}" cy="${sy(0)}" r="${cfg.pointSize}" fill="${P.text}"/><text x="${sx(0) + 8}" y="${sy(0) + fs + 4}" font-size="${fs + 2}" font-weight="bold" fill="${P.text}">O</text>`;
    const txt = [
      `|A| = ${cfg.exacto ? X().sqrtStr(d.norm[A]) : Math.sqrt(d.norm[A]).toFixed(3)} < R = ${cfg.exacto ? X().sqrtStr(data.R2) : R.toFixed(3)}`,
      `|B − A| = ${cfg.exacto ? X().sqrtStr(p.d2s[p.d2s.length - 1]) : Math.sqrt(p.d2s[p.d2s.length - 1]).toFixed(3)} ≤ L = ${cfg.exacto ? X().sqrtStr(p.max2) : Lv.toFixed(3)}`,
      `|B| ≤ |A| + |B − A| < R + L   ⇒   |B| = ${cfg.exacto ? X().sqrtStr(d.norm[B]) : Math.sqrt(d.norm[B]).toFixed(3)} < ${(R + Lv).toFixed(3)}`,
      `Todo camino de salto máximo ≤ L que alcanza R por primera vez queda dentro del disco |z| < R + L.`
    ];
    let y = H - fs * 3.6; for (const t of txt) { g += `<text x="${fs}" y="${y}" font-size="${fs}" fill="${P.text}">${esc(t)}</text>`; y += fs + 4; }
    g += `<text x="${sx(0) + R * s * 0.72}" y="${sy(0) - R * s * 0.72}" font-size="${fs}" fill="${P.target}">|z| = R</text><text x="${sx(0) + (R + Lv) * s * 0.72}" y="${sy(0) - (R + Lv) * s * 0.72}" font-size="${fs}" fill="${P.explore}">|z| = R + L</text>`;
    if (cfg.titulo || cfg.numero) g += `<text x="${fs}" y="${fs * 1.6}" font-size="${fs + 1}" font-weight="bold" fill="${P.text}">${esc((cfg.numero ? 'Figura ' + cfg.numero + '. ' : '') + cfg.titulo)}</text>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Helvetica, Arial, sans-serif">${g}</svg>`;
  }

  /** Figura D: dos paneles coordinados con exactamente la misma región y escala. */
  function comparisonSVG(cfg, left, right) {
    const a = planeSVG(Object.assign({}, cfg, { tamano: 'cuadrada', titulo: left.title, numero: '' }), left);
    const b = planeSVG(Object.assign({}, cfg, { tamano: 'cuadrada', titulo: right.title, numero: '' }), right);
    const [W, H] = SIZES.cuadrada, P = palette(cfg.fondo), fs = cfg.fontSize || 12;
    const inner = s => s.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
    const title = cfg.titulo || cfg.numero ? `<text x="${fs}" y="${fs * 1.6}" font-size="${fs + 1}" font-weight="bold" fill="${P.text}">${esc((cfg.numero ? 'Figura ' + cfg.numero + '. ' : '') + cfg.titulo)}</text>` : '';
    const top = title ? fs * 2.2 : 0;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${2 * W + 20} ${H + top}" width="${2 * W + 20}" height="${H + top}" font-family="Helvetica, Arial, sans-serif"><rect width="${2 * W + 20}" height="${H + top}" fill="${P.pageBg}"/>${title}<g transform="translate(0 ${top})">${inner(a)}</g><g transform="translate(${W + 20} ${top})">${inner(b)}</g></svg>`;
  }

  function mergeCfg(cfg) {
    const out = JSON.parse(JSON.stringify(DEFAULTS));
    if (cfg) { for (const k in cfg) { if (k === 'capas' || k === 'region') Object.assign(out[k], cfg[k]); else if (cfg[k] !== undefined) out[k] = cfg[k]; } }
    return out;
  }

  const PRESETS = [
    { id: 'fundamentos', nombre: 'Fundamentos: primos gaussianos', tipo: 'A', cfg: { titulo: 'Primos gaussianos en el disco |z| ≤ 12', region: { cx: 0, cy: 0, r: 12.5 }, capas: { etiquetas: 'ninguna', radioObjetivo: false } } },
    { id: 'grafo', nombre: 'Grafo inicial (conexiones con L = √2)', tipo: 'C', cfg: { titulo: 'Componente de 1 + i con salto permitido L = √2', region: { cx: 0, cy: 0, r: 14 }, capas: { etiquetas: 'ninguna', radioObjetivo: false }, conexiones: true } },
    { id: 'camino', nombre: 'Camino minimax', tipo: 'B', cfg: { titulo: 'Camino minimax hasta el radio objetivo', capas: { etiquetas: 'camino' } } },
    { id: 'region', nombre: 'Región alcanzable', tipo: 'C', cfg: { titulo: 'Componente conexa de 1 + i para el salto permitido actual', capas: { etiquetas: 'ninguna' } } },
    { id: 'umbral', nombre: 'Umbral crítico (antes / después)', tipo: 'D', cfg: { titulo: 'Cambio crítico: región alcanzable antes y después del umbral', capas: { etiquetas: 'ninguna' } } },
    { id: 'dominios', nombre: 'Comparación de dominios (M_T para varios T)', tipo: 'E', cfg: { titulo: 'Función minimax M_T(R) según el radio de exploración' } },
    { id: 'demostracion', nombre: 'Demostración geométrica (R + L)', tipo: 'F', cfg: { titulo: 'Suficiencia del disco de radio R + L', tamano: 'horizontal' } },
    { id: 'final', nombre: 'Gráfico final de resultados', tipo: 'E', cfg: { titulo: 'Función minimax M_T(R) y umbrales críticos', tamano: 'pagina' } }
  ];

  LG.figures = { SIZES, DEFAULTS, PRESETS, planeSVG, proofSVG, comparisonSVG, mergeCfg, palette };
})(typeof globalThis !== 'undefined' ? globalThis : this);
