/* ============================================================================
   LABORATORIO GAUSSIANO — js/viz/charts.js
   Gráficos SVG vectoriales con estilos en línea (válidos en pantalla y en las
   exportaciones). Todos se construyen a partir de los datos reales del motor.

   - stepChart: función escalonada M_T(R) con extremos abiertos/cerrados correctos.
   - rhoChart:  ρ_T(L) escalonada (extremos cerrados a la derecha: ρ(L) se alcanza en L).
   - barChart:  barras genéricas (incrementos, separaciones, distribución de costes).
   ============================================================================ */
(function (root) {
  'use strict';
  const LG = root.LG || (root.LG = {});
  const X = () => LG.exact;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const PALETTES = {
    lab: { bg: 'none', text: '#e8f3f2', muted: 'rgba(232,243,242,.55)', grid: 'rgba(232,243,242,.12)', axis: 'rgba(232,243,242,.6)', line: '#2ad3c0', line2: '#ff8a70', accent: '#ffd166', fill: 'rgba(42,211,192,.18)', hi: '#ff5c8a', bar: '#62d4ff', unknown: 'rgba(255,255,255,.08)' },
    pub: { bg: '#ffffff', text: '#111111', muted: '#555555', grid: 'rgba(0,0,0,.12)', axis: '#222222', line: '#0b6e6b', line2: '#c4451c', accent: '#b8860b', fill: 'rgba(11,110,107,.12)', hi: '#c0135c', bar: '#1f5fbf', unknown: 'rgba(0,0,0,.06)' }
  };

  function niceTicks(min, max, n) {
    const span = max - min || 1, raw = span / Math.max(1, n), p = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(v => v * p).find(v => v >= raw) || 10 * p;
    const out = []; for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(+v.toFixed(10));
    return out;
  }
  function frame(o, pal, inner) {
    const bg = pal.bg !== 'none' ? `<rect width="${o.width}" height="${o.height}" fill="${pal.bg}"/>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${o.width} ${o.height}" width="${o.width}" height="${o.height}" font-family="${o.font || 'Helvetica, Arial, sans-serif'}" font-size="${o.fontSize || 12}">${bg}${inner}</svg>`;
  }
  function axes(o, pal, ml, mt, w, h, xt, yt, xl, yl, fx, fy) {
    let s = `<g stroke="${pal.grid}" stroke-width="1">`;
    for (const t of xt) s += `<line x1="${fx(t)}" y1="${mt}" x2="${fx(t)}" y2="${mt + h}"/>`;
    for (const t of yt) s += `<line x1="${ml}" y1="${fy(t)}" x2="${ml + w}" y2="${fy(t)}"/>`;
    s += `</g><g stroke="${pal.axis}" stroke-width="${o.lineWidth || 1.2}" fill="none"><path d="M${ml} ${mt}V${mt + h}H${ml + w}"/></g><g fill="${pal.text}" text-anchor="middle">`;
    for (const t of xt) s += `<text x="${fx(t)}" y="${mt + h + 16}">${+t.toFixed(6)}</text>`;
    s += `</g><g fill="${pal.text}" text-anchor="end">`;
    for (const t of yt) s += `<text x="${ml - 6}" y="${fy(t) + 4}">${+t.toFixed(6)}</text>`;
    s += `</g><text x="${ml + w / 2}" y="${o.height - 6}" text-anchor="middle" fill="${pal.text}">${esc(xl)}</text>`;
    s += `<text transform="translate(14 ${mt + h / 2}) rotate(-90)" text-anchor="middle" fill="${pal.text}">${esc(yl)}</text>`;
    return s;
  }

  /**
   * Función escalonada M_T(R).  prof = { norms, m }, ths = umbrales.
   * Dominio representado: R ∈ (√norms[0], √norms[K-1]] y, opcionalmente, hasta xMax.
   * Sobre (r_{k-1}, r_k] el valor es √m[k]: extremo abierto a la izquierda, cerrado a la derecha.
   */
  function stepChart(prof, ths, o) {
    o = Object.assign({ width: 860, height: 380, theme: 'lab', xMin: null, xMax: null, exact: true, highlightK: -1, title: '', showDelta: true, interactive: false, lineWidth: 2, pointSize: 4 }, o || {});
    const pal = Object.assign({}, PALETTES[o.theme] || PALETTES.lab, o.colors || {});
    const norms = prof.norms, m = prof.m, K = norms.length;
    const r = norms.map(Math.sqrt);
    const xmin = o.xMin !== null ? o.xMin : r[0], xmax = o.xMax !== null ? o.xMax : r[K - 1] * 1.03;
    let ymax = 0; for (let k = 0; k < K; k++) if (m[k] > ymax) ymax = m[k];
    ymax = Math.sqrt(ymax) * 1.15 || 1;
    const ml = 56, mr = 20, mt = o.title ? 36 : 18, mb = 44, w = o.width - ml - mr, h = o.height - mt - mb;
    const fx = v => ml + (v - xmin) / (xmax - xmin) * w, fy = v => mt + h - v / ymax * h;
    let s = o.title ? `<text x="${o.width / 2}" y="22" text-anchor="middle" font-weight="bold" fill="${pal.text}" font-size="${(o.fontSize || 12) + 2}">${esc(o.title)}</text>` : '';
    s += axes(o, pal, ml, mt, w, h, niceTicks(xmin, xmax, 8), niceTicks(0, ymax, 5), 'radio objetivo R', 'longitud minimax M_T(R)', fx, fy);
    s += `<clipPath id="clipStep"><rect x="${ml}" y="${mt - 6}" width="${w}" height="${h + 6}"/></clipPath><g clip-path="url(#clipStep)">`;
    // zonas no determinadas
    for (let k = 1; k < K; k++) if (m[k] === -1) s += `<rect x="${fx(r[k - 1])}" y="${mt}" width="${Math.max(0.5, fx(r[k]) - fx(r[k - 1]))}" height="${h}" fill="${pal.unknown}"/>`;
    // escalones
    const lw = o.lineWidth, ps = o.pointSize;
    for (let k = 1; k < K; k++) {
      if (m[k] === -1) continue;
      const y = fy(Math.sqrt(m[k])), x0 = fx(r[k - 1]), x1 = fx(r[k]);
      if (x1 < ml - 10 || x0 > ml + w + 10) continue;
      const hi = o.highlightK === k;
      s += `<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" stroke="${hi ? pal.hi : pal.line}" stroke-width="${hi ? lw + 1.5 : lw}"${o.interactive ? ` data-k="${k}" class="step-seg" style="cursor:pointer"` : ''}/>`;
      const changesLeft = k >= 1 && m[k - 1] !== m[k], changesRight = k + 1 < K && m[k + 1] !== -1 && m[k + 1] !== m[k];
      if (changesLeft) s += `<circle cx="${x0}" cy="${y}" r="${ps}" fill="${pal.bg === 'none' ? '#07282c' : pal.bg}" stroke="${hi ? pal.hi : pal.line}" stroke-width="${lw}"/>`;   // abierto
      if (changesRight || k === K - 1) s += `<circle cx="${x1}" cy="${y}" r="${ps}" fill="${hi ? pal.hi : pal.line}"/>`;                                                        // cerrado
      if (changesRight) s += `<line x1="${x1}" y1="${y}" x2="${x1}" y2="${fy(Math.sqrt(m[k + 1]))}" stroke="${pal.line}" stroke-width="1" stroke-dasharray="2 3" opacity=".7"/>`;
    }
    // umbrales
    for (const t of ths) {
      if (t.trivial) continue;
      const x = fx(Math.sqrt(t.r2)); if (x < ml || x > ml + w) continue;
      const hi = o.highlightK === t.k + 1;
      s += `<line x1="${x}" y1="${mt}" x2="${x}" y2="${mt + h}" stroke="${hi ? pal.hi : pal.accent}" stroke-width="1" stroke-dasharray="4 3"${o.interactive ? ` data-k="${t.k + 1}" class="step-th" style="cursor:pointer"` : ''}/>`;
      const lab = `R_c${t.index} = ${o.exact ? X().sqrtStr(t.r2) : Math.sqrt(t.r2).toFixed(3)}`;
      const right = x > ml + w - 110, tx = right ? x - 4 : x + 4, anchor = right ? 'end' : 'start';
      s += `<text x="${tx}" y="${mt + 12}" text-anchor="${anchor}" fill="${pal.accent}" font-size="${(o.fontSize || 12) - 1}">${esc(lab)}</text>`;
      if (o.showDelta) s += `<text x="${tx}" y="${mt + 26}" text-anchor="${anchor}" fill="${pal.muted}" font-size="${(o.fontSize || 12) - 1}">Δ = ${esc(o.exact ? X().diffStr(t.mAfter, t.mBefore) : (Math.sqrt(t.mAfter) - Math.sqrt(t.mBefore)).toFixed(4))}</text>`;
    }
    s += '</g>';
    // leyenda
    s += `<g font-size="${(o.fontSize || 12) - 1}" fill="${pal.muted}"><circle cx="${ml + w - 150}" cy="${mt - 6}" r="4" fill="none" stroke="${pal.line}" stroke-width="2"/><text x="${ml + w - 142}" y="${mt - 2}">extremo abierto</text><circle cx="${ml + w - 50}" cy="${mt - 6}" r="4" fill="${pal.line}"/><text x="${ml + w - 42}" y="${mt - 2}">cerrado</text></g>`;
    return frame(o, pal, s);
  }

  /** ρ_T(L): escalonada en las distancias de retícula. rows = [{L2, rho2}] */
  function rhoChart(rows, o) {
    o = Object.assign({ width: 860, height: 320, theme: 'lab', title: '', lineWidth: 2, pointSize: 4, exact: true }, o || {});
    const pal = Object.assign({}, PALETTES[o.theme] || PALETTES.lab, o.colors || {});
    const pts = rows.filter(r => r.rho2 >= 0).map(r => ({ x: Math.sqrt(r.L2), y: Math.sqrt(r.rho2), L2: r.L2 }));
    if (!pts.length) return frame(o, pal, `<text x="20" y="40" fill="${pal.text}">Sin datos</text>`);
    const xmin = 0, xmax = pts[pts.length - 1].x * 1.08, ymax = Math.max(...pts.map(p => p.y)) * 1.12 || 1;
    const ml = 56, mr = 20, mt = o.title ? 36 : 18, mb = 44, w = o.width - ml - mr, h = o.height - mt - mb;
    const fx = v => ml + (v - xmin) / (xmax - xmin) * w, fy = v => mt + h - v / ymax * h;
    let s = o.title ? `<text x="${o.width / 2}" y="22" text-anchor="middle" font-weight="bold" fill="${pal.text}" font-size="${(o.fontSize || 12) + 2}">${esc(o.title)}</text>` : '';
    s += axes(o, pal, ml, mt, w, h, niceTicks(xmin, xmax, 8), niceTicks(0, ymax, 5), 'salto permitido L', 'radio máximo alcanzable ρ_T(L)', fx, fy);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], xn = i + 1 < pts.length ? pts[i + 1].x : xmax;
      s += `<line x1="${fx(p.x)}" y1="${fy(p.y)}" x2="${fx(xn)}" y2="${fy(p.y)}" stroke="${pal.line2}" stroke-width="${o.lineWidth}"/>`;
      s += `<circle cx="${fx(p.x)}" cy="${fy(p.y)}" r="${o.pointSize}" fill="${pal.line2}"/>`;
      if (i + 1 < pts.length && pts[i + 1].y !== p.y) s += `<line x1="${fx(xn)}" y1="${fy(p.y)}" x2="${fx(xn)}" y2="${fy(pts[i + 1].y)}" stroke="${pal.line2}" stroke-width="1" stroke-dasharray="2 3"/><circle cx="${fx(xn)}" cy="${fy(p.y)}" r="${o.pointSize}" fill="${pal.bg === 'none' ? '#07282c' : pal.bg}" stroke="${pal.line2}" stroke-width="${o.lineWidth}"/>`;
      if (o.exact && (i === 0 || pts[i - 1].y !== p.y)) s += `<text x="${fx(p.x) + 5}" y="${fy(p.y) - 7}" fill="${pal.muted}" font-size="${(o.fontSize || 12) - 1}">L=${esc(X().sqrtStr(p.L2))}</text>`;
    }
    return frame(o, pal, s);
  }

  /** Barras: items = [{label, value, color?, note?}] */
  function barChart(items, o) {
    o = Object.assign({ width: 860, height: 300, theme: 'lab', title: '', xLabel: '', yLabel: '', valueFormat: v => String(+v.toFixed(4)), rotate: false }, o || {});
    const pal = Object.assign({}, PALETTES[o.theme] || PALETTES.lab, o.colors || {});
    if (!items.length) return frame(o, pal, `<text x="20" y="40" fill="${pal.text}">Sin datos</text>`);
    const ymax = Math.max(...items.map(i => i.value)) * 1.18 || 1;
    const ml = 56, mr = 20, mt = o.title ? 36 : 18, mb = o.rotate ? 70 : 44, w = o.width - ml - mr, h = o.height - mt - mb;
    const bw = w / items.length, fy = v => mt + h - v / ymax * h;
    let s = o.title ? `<text x="${o.width / 2}" y="22" text-anchor="middle" font-weight="bold" fill="${pal.text}" font-size="${(o.fontSize || 12) + 2}">${esc(o.title)}</text>` : '';
    s += `<g stroke="${pal.grid}">`; for (const t of niceTicks(0, ymax, 5)) s += `<line x1="${ml}" y1="${fy(t)}" x2="${ml + w}" y2="${fy(t)}"/>`; s += '</g>';
    s += `<g fill="${pal.text}" text-anchor="end">`; for (const t of niceTicks(0, ymax, 5)) s += `<text x="${ml - 6}" y="${fy(t) + 4}">${+t.toFixed(6)}</text>`; s += '</g>';
    s += `<path d="M${ml} ${mt}V${mt + h}H${ml + w}" stroke="${pal.axis}" fill="none" stroke-width="${o.lineWidth || 1.2}"/>`;
    items.forEach((it, i) => {
      const x = ml + i * bw + bw * 0.15, bwidth = bw * 0.7, y = fy(it.value);
      s += `<rect x="${x}" y="${y}" width="${bwidth}" height="${mt + h - y}" fill="${it.color || pal.bar}" opacity="${o.opacity || 0.9}"/>`;
      s += `<text x="${x + bwidth / 2}" y="${y - 4}" text-anchor="middle" fill="${pal.text}" font-size="${(o.fontSize || 12) - 1}">${esc(o.valueFormat(it.value))}</text>`;
      s += o.rotate ? `<text transform="translate(${x + bwidth / 2} ${mt + h + 8}) rotate(45)" fill="${pal.text}" font-size="${(o.fontSize || 12) - 1}">${esc(it.label)}</text>` : `<text x="${x + bwidth / 2}" y="${mt + h + 16}" text-anchor="middle" fill="${pal.text}" font-size="${(o.fontSize || 12) - 1}">${esc(it.label)}</text>`;
    });
    if (o.xLabel) s += `<text x="${ml + w / 2}" y="${o.height - 6}" text-anchor="middle" fill="${pal.text}">${esc(o.xLabel)}</text>`;
    if (o.yLabel) s += `<text transform="translate(14 ${mt + h / 2}) rotate(-90)" text-anchor="middle" fill="${pal.text}">${esc(o.yLabel)}</text>`;
    return frame(o, pal, s);
  }

  LG.charts = { stepChart, rhoChart, barChart, PALETTES, niceTicks };
})(typeof globalThis !== 'undefined' ? globalThis : this);
