/* ============================================================================
   LABORATORIO GAUSSIANO — js/viz/plane.js
   Plano complejo interactivo (Canvas). Eje real horizontal, eje imaginario
   vertical, misma escala en ambos ejes: una circunferencia se ve siempre como
   circunferencia y el tamaño de la ventana nunca deforma la geometría.

   Coordenadas: (a, b) ∈ Z[i]  →  pantalla  x = W/2 + (a − cx)·s,  y = H/2 − (b − cy)·s
   (s = píxeles por unidad, (cx, cy) = centro de la vista en coordenadas del plano).

   La capa estática (retícula, no primos, primos) se dibuja en un lienzo oculto
   y sólo se regenera cuando cambia la vista; las capas dinámicas (componente,
   caminos, marcador, etiquetas) se dibujan encima en cada fotograma necesario.
   ============================================================================ */
(function (root) {
  'use strict';
  const LG = root.LG || (root.LG = {});

  const THEMES = {
    lab: {
      bg: '#07282c', outside: '#061f23', grout: '#06262a', tile: v => `hsl(${182 + (v % 4) * 3} 52% ${13 + Math.floor(v / 4) * 2}%)`,
      lattice: 'rgba(160,200,200,.14)', axis: 'rgba(230,240,240,.55)', axisText: 'rgba(230,240,240,.75)',
      prime: ['#ff8a70', '#ffffff', '#62d4ff', '#c9a8ff'], primeMono: '#9fd6d2',
      circle: 'rgba(200,230,230,.16)', circleText: 'rgba(200,230,230,.55)', target: '#ffd166', explore: '#ff8a70',
      comp: '#2ad3c0', compNew: '#ffd166', compOld: '#2ad3c0', edge: 'rgba(42,211,192,.22)', tree: 'rgba(255,255,255,.28)',
      path: '#ff5c8a', pathMax: '#ffd166', bridge: '#ffd166', marker: '#ffffff', sel: '#ffffff', label: '#e8f3f2', labelBg: 'rgba(7,40,44,.75)',
      origin: '#ffffff', start: '#ffd166', front: '#ffffff'
    },
    pub: {
      bg: '#ffffff', outside: '#f5f7f7', grout: '#ffffff', tile: v => `hsl(185 18% ${94 - (v % 4)}%)`,
      lattice: 'rgba(0,0,0,.10)', axis: '#222222', axisText: '#222222',
      prime: ['#c4451c', '#0b6e6b', '#1f5fbf', '#7a3fb5'], primeMono: '#2b5f5c',
      circle: 'rgba(0,0,0,.18)', circleText: '#444444', target: '#b8860b', explore: '#c4451c',
      comp: '#1a9e8d', compNew: '#d99100', compOld: '#1a9e8d', edge: 'rgba(26,158,141,.35)', tree: 'rgba(0,0,0,.30)',
      path: '#c0135c', pathMax: '#b8860b', bridge: '#d99100', marker: '#111111', sel: '#111111', label: '#111111', labelBg: 'rgba(255,255,255,.85)',
      origin: '#111111', start: '#b8860b', front: '#111111'
    }
  };

  class PlaneView {
    constructor(canvas) {
      this.canvas = canvas; this.ctx = canvas.getContext('2d');
      this.base = document.createElement('canvas'); this.bctx = this.base.getContext('2d');
      this.W = 0; this.H = 0; this.DPR = 1;
      this.s = 12; this.cx = 0; this.cy = 0;
      this.theme = 'lab';
      this.layers = { grid: true, axes: true, nonprimes: true, primes: true, classify: true, circles: true, targetR: true, exploreT: true, component: true, edges: false, tree: false, path: true, bridges: true, labels: true };
      this.labelDensity = 'auto';   // 'none' | 'auto' | 'component' | 'path' | 'all'
      this.state = { dom: null, res: null, comp: null, L2: 1, R2: 2, selected: [], path: null, anim: null, explain: null, hover: null };
      this.baseDirty = true; this.baseView = { s: 0, cx: 0, cy: 0 }; this.dirty = true;
      this.listeners = {};
      this._bind();
      this._loop = this._loop.bind(this);
      requestAnimationFrame(this._loop);
    }
    on(ev, fn) { (this.listeners[ev] || (this.listeners[ev] = [])).push(fn); }
    emit(ev, d) { for (const f of this.listeners[ev] || []) f(d); }
    get colors() { return THEMES[this.theme]; }
    setTheme(t) { this.theme = t; this.baseDirty = true; this.dirty = true; }
    setLayers(patch) { Object.assign(this.layers, patch); this.baseDirty = true; this.dirty = true; }
    setState(patch) { Object.assign(this.state, patch); if ('dom' in patch) this.baseDirty = true; this.dirty = true; }
    invalidate() { this.dirty = true; }

    /* ---------- transformaciones ---------- */
    sx(a) { return this.W / 2 + (a - this.cx) * this.s; }
    sy(b) { return this.H / 2 - (b - this.cy) * this.s; }
    wx(x) { return this.cx + (x - this.W / 2) / this.s; }
    wy(y) { return this.cy - (y - this.H / 2) / this.s; }
    resize() {
      const r = this.canvas.getBoundingClientRect();
      this.DPR = window.devicePixelRatio || 1; this.W = Math.max(1, Math.round(r.width)); this.H = Math.max(1, Math.round(r.height));
      for (const c of [this.canvas, this.base]) { c.width = Math.round(this.W * this.DPR); c.height = Math.round(this.H * this.DPR); }
      this.baseDirty = true; this.dirty = true;
    }
    fitRadius(r) { this.cx = 0; this.cy = 0; this.s = Math.max(0.5, Math.min(this.W, this.H) / (2 * r + 2) * 0.96); this.baseDirty = true; this.dirty = true; }
    resetView() { const d = this.state.dom; this.fitRadius(d ? d.T : 20); }
    centerOn(a, b, s) { this.cx = a; this.cy = b; if (s) this.s = s; this.baseDirty = true; this.dirty = true; }
    zoomAt(x, y, f) {
      const ns = Math.min(120, Math.max(0.3, this.s * f)); f = ns / this.s;
      const wx = this.wx(x), wy = this.wy(y);
      this.s = ns; this.cx = wx - (x - this.W / 2) / ns; this.cy = wy + (y - this.H / 2) / ns;
      this.baseDirty = true; this.dirty = true;
    }
    /** Primo más cercano al punto de pantalla (x,y) dentro de una tolerancia en unidades. */
    primeAt(x, y, tol) {
      const d = this.state.dom; if (!d) return -1;
      const a0 = Math.round(this.wx(x)), b0 = Math.round(this.wy(y));
      let best = -1, bd = (tol || 0.6) ** 2;
      for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) {
        const id = d.idOf(a0 + da, b0 + db); if (id < 0) continue;
        const dx = this.wx(x) - d.ax[id], dy = this.wy(y) - d.bx[id], dd = dx * dx + dy * dy;
        if (dd < bd) { bd = dd; best = id; }
      }
      return best;
    }

    /* ---------- interacción ---------- */
    _bind() {
      const c = this.canvas;
      c.addEventListener('wheel', e => { e.preventDefault(); const r = c.getBoundingClientRect(); this.zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0018)); this.emit('view'); }, { passive: false });
      let drag = null;
      c.addEventListener('pointerdown', e => { const r = c.getBoundingClientRect(); drag = { x: e.clientX, y: e.clientY, moved: false, r }; c.setPointerCapture(e.pointerId); });
      c.addEventListener('pointermove', e => {
        const r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        this.state.hover = { x, y, a: this.wx(x), b: this.wy(y), id: this.primeAt(x, y, 0.55) };
        this.emit('hover', this.state.hover);
        if (drag) {
          const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
          if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
          this.cx -= dx / this.s; this.cy += dy / this.s; drag.x = e.clientX; drag.y = e.clientY; c.classList.add('dragging');
        }
        this.dirty = true;
      });
      c.addEventListener('pointerup', e => {
        c.classList.remove('dragging');
        if (drag && !drag.moved) { const r = c.getBoundingClientRect(); const id = this.primeAt(e.clientX - r.left, e.clientY - r.top, 0.6); this.emit('click', { id, shift: e.shiftKey, a: Math.round(this.wx(e.clientX - r.left)), b: Math.round(this.wy(e.clientY - r.top)) }); }
        else if (drag) { this.baseDirty = true; this.emit('view'); }
        drag = null; this.dirty = true;
      });
      c.addEventListener('pointerleave', () => { this.state.hover = null; this.emit('hover', null); this.dirty = true; });
      c.addEventListener('dblclick', e => { const r = c.getBoundingClientRect(); this.centerOn(this.wx(e.clientX - r.left), this.wy(e.clientY - r.top)); this.emit('view'); });
    }

    /* ---------- dibujo ---------- */
    _loop() {
      const anim = this.state.anim;
      if (anim && anim.playing) this.dirty = true;
      if (this.dirty || this.baseDirty) this.render();
      requestAnimationFrame(this._loop);
    }
    visibleRange() {
      const d = this.state.dom, T = d ? d.T : 0;
      return {
        a0: Math.max(-T, Math.floor(this.wx(0)) - 1), a1: Math.min(T, Math.ceil(this.wx(this.W)) + 1),
        b0: Math.max(-T, Math.floor(this.wy(this.H)) - 1), b1: Math.min(T, Math.ceil(this.wy(0)) + 1)
      };
    }
    primeRadius() { return this.s >= 8 ? Math.max(2.2, this.s * 0.28) : Math.max(1, this.s * 0.42); }
    renderBase() {
      const g = this.bctx, C = this.colors, d = this.state.dom, s = this.s;
      g.setTransform(this.DPR, 0, 0, this.DPR, 0, 0);
      g.fillStyle = C.outside; g.fillRect(0, 0, this.W, this.H);
      if (!d) return;
      // disco del dominio
      g.beginPath(); g.arc(this.sx(0), this.sy(0), (d.T + 0.5) * s, 0, Math.PI * 2); g.fillStyle = C.bg; g.fill();
      const { a0, a1, b0, b1 } = this.visibleRange();
      if (a0 > a1 || b0 > b1) return;
      const T2 = d.T2;
      // no primos (mosaico) cuando los puntos son distinguibles
      if (this.layers.nonprimes && s >= 2.5) {
        const tile = s >= 6 ? Math.max(1.5, s * 0.22) : s * 0.5, half = tile / 2, rows = [];
        if (s >= 6) {       // puntos pequeños, estilo atlas
          g.fillStyle = C.lattice;
          for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) { if (a * a + b * b > T2 || d.grid[(a + d.T) + (b + d.T) * d.side] >= 0) continue; g.fillRect(this.sx(a) - half, this.sy(b) - half, tile, tile); }
        } else {            // mosaico de azulejos con lechada
          const tiles = {};
          for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) {
            if (a * a + b * b > T2 || d.grid[(a + d.T) + (b + d.T) * d.side] >= 0) continue;
            let x = Math.imul((a + d.T) + (b + d.T) * d.side, 2654435761) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13;
            (tiles[x & 15] || (tiles[x & 15] = [])).push(a, b);
          }
          const gap = Math.max(0.5, s * 0.12), w = s - gap;
          for (const v in tiles) { g.fillStyle = C.tile(+v); const arr = tiles[v]; for (let i = 0; i < arr.length; i += 2) g.fillRect(this.sx(arr[i]) - w / 2, this.sy(arr[i + 1]) - w / 2, w, w); }
        }
      }
      // retícula
      if (this.layers.grid && s >= 10) {
        g.strokeStyle = C.lattice; g.lineWidth = 1; g.beginPath();
        for (let a = a0; a <= a1; a++) { const x = Math.round(this.sx(a)) + 0.5; g.moveTo(x, 0); g.lineTo(x, this.H); }
        for (let b = b0; b <= b1; b++) { const y = Math.round(this.sy(b)) + 0.5; g.moveTo(0, y); g.lineTo(this.W, y); }
        g.stroke();
      }
      // primos
      if (this.layers.primes) {
        const r = this.primeRadius(), byCls = [[], [], [], []];
        for (let b = b0; b <= b1; b++) { const row = (b + d.T) * d.side + d.T; for (let a = a0; a <= a1; a++) { const id = d.grid[row + a]; if (id >= 0) byCls[d.cls[id]].push(id); } }
        for (let c = 0; c < 4; c++) {
          g.fillStyle = this.layers.classify ? C.prime[c] : C.primeMono;
          const ids = byCls[c];
          if (s >= 8) { g.beginPath(); for (const id of ids) { g.moveTo(this.sx(d.ax[id]) + r, this.sy(d.bx[id])); g.arc(this.sx(d.ax[id]), this.sy(d.bx[id]), r, 0, Math.PI * 2); } g.fill(); }
          else { const w = Math.max(1, s >= 2.5 ? s - Math.max(0.5, s * 0.12) : s); for (const id of ids) g.fillRect(this.sx(d.ax[id]) - w / 2, this.sy(d.bx[id]) - w / 2, w, w); }
        }
      }
      this.baseView = { s, cx: this.cx, cy: this.cy };
    }
    render() {
      const ctx = this.ctx, C = this.colors, S = this.state, d = S.dom;
      if (this.baseDirty) { this.renderBase(); this.baseDirty = false; }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = C.outside; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      const dx = (this.baseView.cx - this.cx) * this.s, dy = -(this.baseView.cy - this.cy) * this.s;
      ctx.drawImage(this.base, dx * this.DPR, dy * this.DPR);
      ctx.setTransform(this.DPR, 0, 0, this.DPR, 0, 0);
      if (!d) { this.dirty = false; return; }
      this.drawAxesAndCircles(ctx);
      this.drawEdges(ctx);
      this.drawComponent(ctx);
      this.drawExplain(ctx);
      this.drawPath(ctx);
      this.drawMarkers(ctx);
      this.drawLabels(ctx);
      this.dirty = false;
    }
    drawAxesAndCircles(ctx) {
      const C = this.colors, d = this.state.dom, s = this.s, x0 = this.sx(0), y0 = this.sy(0);
      if (this.layers.circles) {
        // circunferencias de radio entero, espaciadas al menos 14 px
        const step = Math.max(1, Math.ceil(14 / s)), nice = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find(v => v >= step) || step;
        ctx.strokeStyle = C.circle; ctx.lineWidth = this.theme === 'pub' ? 0.8 : 1; ctx.beginPath();
        for (let r = nice; r <= d.T; r += nice) { ctx.moveTo(x0 + r * s, y0); ctx.arc(x0, y0, r * s, 0, Math.PI * 2); }
        ctx.stroke();
        const every = nice * Math.max(1, Math.ceil(44 / (nice * s)));     // etiquetas separadas al menos 44 px
        ctx.fillStyle = C.circleText; ctx.font = '11px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
        for (let r = every; r <= d.T; r += every) ctx.fillText('|z| = ' + r, x0 + r * s * 0.7071 + 3, y0 - r * s * 0.7071 - 3);
      }
      if (this.layers.axes) {
        ctx.strokeStyle = C.axis; ctx.lineWidth = this.theme === 'pub' ? 1.2 : 1; ctx.beginPath();
        ctx.moveTo(0, y0 + 0.5); ctx.lineTo(this.W, y0 + 0.5); ctx.moveTo(x0 + 0.5, 0); ctx.lineTo(x0 + 0.5, this.H); ctx.stroke();
        ctx.fillStyle = C.axisText; ctx.font = '11px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        const tick = [1, 2, 5, 10, 20, 50, 100, 200, 500].find(v => v * s >= 48) || 1000;
        const { a0, a1, b0, b1 } = this.visibleRange();
        for (let a = Math.ceil(a0 / tick) * tick; a <= a1; a += tick) if (a) ctx.fillText(String(a), this.sx(a), y0 + 3);
        ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
        for (let b = Math.ceil(b0 / tick) * tick; b <= b1; b += tick) if (b) ctx.fillText(b + 'i', x0 - 4, this.sy(b));
        ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText('Re', this.W - 24, y0 - 4); ctx.textBaseline = 'top'; ctx.fillText('Im', x0 + 5, 4);
      }
      if (this.layers.exploreT) { ctx.strokeStyle = C.explore; ctx.setLineDash([6, 4]); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x0, y0, d.T * s, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = C.explore; ctx.font = '11px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText('T = ' + d.T, x0 + d.T * s * 0.7071 + 4, y0 - d.T * s * 0.7071 + 12); }
      if (this.layers.targetR && this.state.R2 > 0) { const r = Math.sqrt(this.state.R2) * s; ctx.strokeStyle = C.target; ctx.lineWidth = this.theme === 'pub' ? 1.6 : 1.5; ctx.beginPath(); ctx.arc(x0, y0, r, 0, Math.PI * 2); ctx.stroke(); ctx.fillStyle = C.target; ctx.font = 'bold 11px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText('R = ' + LG.exact.sqrtStr(this.state.R2), x0 + r * 0.7071 + 4, y0 + r * 0.7071 + 2); }
      // origen y punto inicial
      ctx.strokeStyle = C.origin; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x0, y0, Math.max(3, s * 0.3), 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x0 - 5, y0); ctx.lineTo(x0 + 5, y0); ctx.moveTo(x0, y0 - 5); ctx.lineTo(x0, y0 + 5); ctx.stroke();
      if (this.state.res && this.state.res.start >= 0) { const st = this.state.res.start, x = this.sx(d.ax[st]), y = this.sy(d.bx[st]); ctx.strokeStyle = C.start; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, Math.max(4, this.primeRadius() + 3), 0, Math.PI * 2); ctx.stroke(); }
    }
    drawEdges(ctx) {
      const S = this.state, d = S.dom, C = this.colors;
      if (this.layers.edges && S.edgeList) {
        ctx.strokeStyle = C.edge; ctx.lineWidth = Math.max(0.6, this.s * 0.06); ctx.beginPath();
        for (const [u, v] of S.edgeList) { ctx.moveTo(this.sx(d.ax[u]), this.sy(d.bx[u])); ctx.lineTo(this.sx(d.ax[v]), this.sy(d.bx[v])); }
        ctx.stroke();
      }
      if (this.layers.tree && S.res && S.comp) {
        ctx.strokeStyle = C.tree; ctx.lineWidth = Math.max(0.7, this.s * 0.08); ctx.beginPath();
        const { a0, a1, b0, b1 } = this.visibleRange();
        for (let b = b0; b <= b1; b++) { const row = (b + d.T) * d.side + d.T; for (let a = a0; a <= a1; a++) { const v = d.grid[row + a]; if (v < 0 || !S.comp.inComp[v]) continue; const u = S.res.parent[v]; if (u < 0) continue; ctx.moveTo(this.sx(d.ax[u]), this.sy(d.bx[u])); ctx.lineTo(this.sx(d.ax[v]), this.sy(d.bx[v])); } }
        ctx.stroke();
      }
    }
    drawComponent(ctx) {
      const S = this.state, d = S.dom, C = this.colors, anim = S.anim;
      if (!this.layers.component || !S.comp) return;
      const r = this.primeRadius() + (this.s >= 8 ? 1.5 : 0.5);
      const paint = (ids, color, big) => { ctx.fillStyle = color; if (this.s >= 8) { ctx.beginPath(); for (const id of ids) { const x = this.sx(d.ax[id]), y = this.sy(d.bx[id]); if (x < -10 || x > this.W + 10 || y < -10 || y > this.H + 10) continue; ctx.moveTo(x + r, y); ctx.arc(x, y, big ? r + 1.5 : r, 0, Math.PI * 2); } ctx.fill(); } else { const w = Math.max(1.5, this.s); for (const id of ids) { const x = this.sx(d.ax[id]), y = this.sy(d.bx[id]); if (x < -10 || x > this.W + 10 || y < -10 || y > this.H + 10) continue; ctx.fillRect(x - w / 2, y - w / 2, w, w); } } };
      if (anim && anim.type === 'expansion') {
        const L = S.comp.layers, upto = Math.min(anim.cursor, L.length - 1);
        for (let h = 0; h <= upto; h++) paint(L[h], h === upto && anim.cursor < L.length - 1 ? C.front : this.hopColor(h), h === upto);
        return;
      }
      if (anim && anim.type === 'critical' && S.explain) {
        const ex = S.explain;
        if (anim.mode === 'antes' || anim.mode === 'superponer') { const ids = []; for (let i = 0; i < d.n; i++) if (ex.before.inComp[i]) ids.push(i); paint(ids, C.compOld); }
        if (anim.mode === 'despues' || anim.mode === 'superponer') { if (anim.mode === 'despues') { const ids = []; for (let i = 0; i < d.n; i++) if (ex.before.inComp[i]) ids.push(i); paint(ids, C.compOld); } paint(ex.newIds, C.compNew, true); }
        return;
      }
      const ids = []; const { a0, a1, b0, b1 } = this.visibleRange();
      for (let b = b0; b <= b1; b++) { const row = (b + d.T) * d.side + d.T; for (let a = a0; a <= a1; a++) { const v = d.grid[row + a]; if (v >= 0 && S.comp.inComp[v]) ids.push(v); } }
      paint(ids, C.comp);
    }
    hopColor(h) { return this.theme === 'pub' ? `hsl(${(170 + h * 4) % 360} 55% 38%)` : `hsl(${(168 + h * 3) % 360} 85% ${62 - Math.min(20, h * 0.4)}%)`; }
    drawExplain(ctx) {
      const S = this.state, d = S.dom, C = this.colors;
      if (!this.layers.bridges || !S.explain || !(S.anim && S.anim.type === 'critical')) return;
      if (S.anim.mode === 'antes') return;
      ctx.lineCap = 'round'; ctx.beginPath();
      for (const [u, v] of S.explain.bridges) { ctx.moveTo(this.sx(d.ax[u]), this.sy(d.bx[u])); ctx.lineTo(this.sx(d.ax[v]), this.sy(d.bx[v])); }
      ctx.strokeStyle = C.labelBg; ctx.lineWidth = Math.max(5, this.s * 0.36); ctx.stroke();      // halo
      ctx.strokeStyle = C.front; ctx.lineWidth = Math.max(2.5, this.s * 0.2); ctx.stroke();      // puente
      ctx.strokeStyle = C.bridge; ctx.lineWidth = Math.max(1, this.s * 0.08); ctx.stroke();
      // objetivos alcanzados
      ctx.strokeStyle = C.bridge; ctx.lineWidth = 1.5;
      for (const t of S.explain.targets) { ctx.beginPath(); ctx.arc(this.sx(d.ax[t]), this.sy(d.bx[t]), this.primeRadius() + 5, 0, Math.PI * 2); ctx.stroke(); }
    }
    drawPath(ctx) {
      const S = this.state, d = S.dom, C = this.colors, p = S.path;
      if (!this.layers.path || !p || p.ids.length < 1) return;
      const anim = S.anim && S.anim.type === 'path' ? S.anim : null;
      const nSeg = p.ids.length - 1;
      // progreso de la animación: segmentos completos y fracción del actual
      let segDone = nSeg, u = 1;
      if (anim) { const prog = Math.min(anim.progress, nSeg); segDone = Math.floor(prog); u = prog - segDone; if (segDone >= nSeg) { segDone = nSeg; u = 1; } }
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (let i = 0; i < nSeg; i++) {
        if (anim && i > segDone) break;
        const a = p.ids[i], b = p.ids[i + 1], isMax = p.d2s[i] === p.max2;
        const x0 = this.sx(d.ax[a]), y0 = this.sy(d.bx[a]);
        let x1 = this.sx(d.ax[b]), y1 = this.sy(d.bx[b]);
        if (anim && i === segDone) { if (u >= 1) {} else { x1 = x0 + (x1 - x0) * u; y1 = y0 + (y1 - y0) * u; } }
        ctx.strokeStyle = isMax ? C.pathMax : C.path; ctx.lineWidth = isMax ? Math.max(3, this.s * 0.26) : Math.max(2, this.s * 0.18);
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
      // etiquetas de longitud de cada salto
      if (this.s >= 14 && (!anim || true)) {
        ctx.font = `${Math.max(10, Math.min(13, this.s * 0.5))}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        for (let i = 0; i < nSeg; i++) {
          if (anim && i >= segDone + (u >= 1 ? 1 : 0)) break;
          const a = p.ids[i], b = p.ids[i + 1], mx = (this.sx(d.ax[a]) + this.sx(d.ax[b])) / 2, my = (this.sy(d.bx[a]) + this.sy(d.bx[b])) / 2;
          const txt = LG.exact.sqrtStr(p.d2s[i]), isMax = p.d2s[i] === p.max2;
          const w = ctx.measureText(txt).width + 8;
          ctx.fillStyle = C.labelBg; ctx.fillRect(mx - w / 2, my - 8 - 9, w, 16);
          ctx.fillStyle = isMax ? C.pathMax : C.label; ctx.fillText(txt, mx, my - 9);
        }
      }
      // extremos
      const first = p.ids[0], last = p.ids[p.ids.length - 1];
      ctx.strokeStyle = C.path; ctx.lineWidth = 2;
      for (const id of [first, last]) { ctx.beginPath(); ctx.arc(this.sx(d.ax[id]), this.sy(d.bx[id]), this.primeRadius() + 4, 0, Math.PI * 2); ctx.stroke(); }
      // marcador circular animado con estela
      if (anim && nSeg >= 1) {
        const i = Math.min(segDone, nSeg - 1), uu = segDone >= nSeg ? 1 : u;
        const a = p.ids[i], b = p.ids[i + 1];
        const x = this.sx(d.ax[a]) + (this.sx(d.ax[b]) - this.sx(d.ax[a])) * uu, y = this.sy(d.bx[a]) + (this.sy(d.bx[b]) - this.sy(d.bx[a])) * uu;
        const rr = Math.max(4, this.primeRadius() + 2);
        const grd = ctx.createRadialGradient(x, y, 0, x, y, rr * 3); grd.addColorStop(0, C.marker); grd.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grd; ctx.globalAlpha = 0.35; ctx.beginPath(); ctx.arc(x, y, rr * 3, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
        ctx.fillStyle = C.marker; ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = C.path; ctx.lineWidth = 2; ctx.stroke();
      }
    }
    drawMarkers(ctx) {
      const S = this.state, d = S.dom, C = this.colors;
      ctx.lineWidth = 2;
      S.selected.forEach((id, k) => { if (id < 0) return; ctx.strokeStyle = C.sel; ctx.beginPath(); ctx.arc(this.sx(d.ax[id]), this.sy(d.bx[id]), this.primeRadius() + 5 + k * 2, 0, Math.PI * 2); ctx.stroke(); });
      if (S.selected.length === 2 && S.selected[0] >= 0 && S.selected[1] >= 0) {
        const [u, v] = S.selected; ctx.strokeStyle = C.sel; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(this.sx(d.ax[u]), this.sy(d.bx[u])); ctx.lineTo(this.sx(d.ax[v]), this.sy(d.bx[v])); ctx.stroke(); ctx.setLineDash([]);
        const mx = (this.sx(d.ax[u]) + this.sx(d.ax[v])) / 2, my = (this.sy(d.bx[u]) + this.sy(d.bx[v])) / 2, txt = '|Δ| = ' + LG.exact.sqrtStr(LG.graph.dist2(d, u, v));
        ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const w = ctx.measureText(txt).width + 10;
        ctx.fillStyle = C.labelBg; ctx.fillRect(mx - w / 2, my - 20, w, 18); ctx.fillStyle = C.label; ctx.fillText(txt, mx, my - 11);
      }
      if (S.hover && S.hover.id >= 0) { ctx.strokeStyle = C.sel; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.arc(this.sx(d.ax[S.hover.id]), this.sy(d.bx[S.hover.id]), this.primeRadius() + 3, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1; }
    }
    drawLabels(ctx) {
      const S = this.state, d = S.dom, C = this.colors, mode = this.layers.labels ? this.labelDensity : 'none';
      if (mode === 'none') return;
      const s = this.s;
      const minS = mode === 'all' ? 22 : 30;
      if (s < minS && mode !== 'path') return;
      ctx.font = `${Math.max(9, Math.min(12, s * 0.38))}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillStyle = C.label;
      const put = id => { const x = this.sx(d.ax[id]), y = this.sy(d.bx[id]); if (x < 0 || x > this.W || y < 0 || y > this.H) return; const txt = LG.exact.gaussStr(d.ax[id], d.bx[id]); ctx.fillText(txt, x, y + this.primeRadius() + 2); };
      if (mode === 'path') { if (S.path) for (const id of S.path.ids) put(id); return; }
      const { a0, a1, b0, b1 } = this.visibleRange();
      let count = 0;
      for (let b = b0; b <= b1; b++) { const row = (b + d.T) * d.side + d.T; for (let a = a0; a <= a1; a++) { const id = d.grid[row + a]; if (id < 0) continue; if (mode === 'component' && !(S.comp && S.comp.inComp[id])) continue; put(id); if (++count > 1500) return; } }
    }
  }

  LG.PlaneView = PlaneView; LG.PLANE_THEMES = THEMES;
})(typeof globalThis !== 'undefined' ? globalThis : this);
