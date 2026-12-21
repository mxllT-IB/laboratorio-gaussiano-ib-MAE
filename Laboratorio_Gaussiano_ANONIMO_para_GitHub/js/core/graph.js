/* ============================================================================
   LABORATORIO GAUSSIANO — js/core/graph.js
   Grafo G_{T,L}: desplazamientos candidatos, vecindad por retícula (índice
   espacial = la propia retícula), Union-Find y componente conexa (BFS por saltos).

   Las aristas nunca se materializan completas: para un vértice u se recorren los
   desplazamientos (dx,dy) con dx²+dy² ≤ L² y se consulta grid[u+(dx,dy)] en O(1).
   ============================================================================ */
(function (root) {
  'use strict';
  const LG = root.LG || (root.LG = {});

  const offsetCache = new Map();
  /** Todos los desplazamientos (dx,dy) ≠ 0 con dx²+dy² ≤ L2, ordenados por d² (exacto, entero). */
  function offsetsUpTo(L2) {
    if (offsetCache.has(L2)) return offsetCache.get(L2);
    const m = Math.floor(Math.sqrt(L2)), out = [];
    for (let dx = -m; dx <= m; dx++) for (let dy = -m; dy <= m; dy++) {
      const d2 = dx * dx + dy * dy;
      if (d2 >= 1 && d2 <= L2) out.push({ dx, dy, d2 });
    }
    out.sort((p, q) => p.d2 - q.d2 || p.dx - q.dx || p.dy - q.dy);
    offsetCache.set(L2, out);
    return out;
  }
  /** Mitad de los desplazamientos (uno por par ±), para recorrer cada arista una sola vez. */
  function halfOffsetsUpTo(L2) {
    return offsetsUpTo(L2).filter(o => o.dx > 0 || (o.dx === 0 && o.dy > 0));
  }
  /** Distancias de retícula distintas (como d² entero) en [1, maxD2]: 1, 2, 4, 5, 8, 9, 10, ... */
  function latticeDistances(maxD2) {
    const s = new Set();
    const m = Math.floor(Math.sqrt(maxD2));
    for (let x = 0; x <= m; x++) for (let y = 0; y <= x; y++) { const n = x * x + y * y; if (n >= 1 && n <= maxD2) s.add(n); }
    return [...s].sort((p, q) => p - q);
  }
  /** Siguiente / anterior distancia de retícula respecto a d2 (exacto). */
  function nextLatticeDistance(d2) {
    const list = latticeDistances(Math.max(4, d2 + 2 * Math.ceil(Math.sqrt(d2)) + 4));
    for (const v of list) if (v > d2) return v;
    return list[list.length - 1];
  }
  function prevLatticeDistance(d2) {
    const list = latticeDistances(d2);
    for (let i = list.length - 1; i >= 0; i--) if (list[i] < d2) return list[i];
    return 1;
  }

  /** Recorre los vecinos de u a distancia ≤ L. cb(v, d2) → devolver false para abortar. */
  function forEachNeighbor(dom, u, L2, cb) {
    const a = dom.ax[u], b = dom.bx[u], T = dom.T, side = dom.side, grid = dom.grid;
    const offs = offsetsUpTo(L2);
    for (let k = 0; k < offs.length; k++) {
      const o = offs[k], na = a + o.dx, nb = b + o.dy;
      if (na < -T || na > T || nb < -T || nb > T) continue;
      const v = grid[(na + T) + (nb + T) * side];
      if (v >= 0 && cb(v, o.d2) === false) return;
    }
  }

  class UnionFind {
    constructor(n) { this.p = new Int32Array(n); for (let i = 0; i < n; i++) this.p[i] = i; this.r = new Uint8Array(n); this.count = n; }
    find(x) { const p = this.p; while (p[x] !== x) { p[x] = p[p[x]]; x = p[x]; } return x; }
    union(a, b) {
      a = this.find(a); b = this.find(b); if (a === b) return false;
      if (this.r[a] < this.r[b]) { const t = a; a = b; b = t; }
      this.p[b] = a; if (this.r[a] === this.r[b]) this.r[a]++; this.count--; return true;
    }
  }

  /**
   * Componente conexa del vértice `start` en G_{T,L} mediante BFS por número de saltos.
   * NOTA: el BFS ordena por NÚMERO de saltos, no es un algoritmo minimax. Sólo se usa para
   * (a) la animación de expansión y (b) verificar conectividad a un L fijo.
   * Devuelve { inComp (Uint8Array), hop (Int32Array, -1 fuera), layers [[ids]], count, maxNorm, maxIds, parent }.
   */
  function componentBFS(dom, start, L2) {
    const n = dom.n, inComp = new Uint8Array(n), hop = new Int32Array(n).fill(-1), parent = new Int32Array(n).fill(-1);
    const layers = [];
    if (start < 0) return { inComp, hop, layers, count: 0, maxNorm: -1, maxIds: [], parent };
    let cur = [start]; inComp[start] = 1; hop[start] = 0; layers.push(cur);
    let count = 1, maxNorm = dom.norm[start], maxIds = [start];
    while (cur.length) {
      const next = [], h = layers.length;
      for (const u of cur) {
        forEachNeighbor(dom, u, L2, v => {
          if (!inComp[v]) {
            inComp[v] = 1; hop[v] = h; parent[v] = u; next.push(v); count++;
            const nv = dom.norm[v];
            if (nv > maxNorm) { maxNorm = nv; maxIds = [v]; } else if (nv === maxNorm) maxIds.push(v);
          }
        });
      }
      if (next.length) layers.push(next);
      cur = next;
    }
    return { inComp, hop, layers, count, maxNorm, maxIds, parent };
  }

  /** Lista explícita de aristas (u<v) con d² ≤ L2, con límite de seguridad. */
  function listEdges(dom, L2, limit) {
    const half = halfOffsetsUpTo(L2), out = [], T = dom.T, side = dom.side, grid = dom.grid;
    for (let u = 0; u < dom.n; u++) {
      const a = dom.ax[u], b = dom.bx[u];
      for (let k = 0; k < half.length; k++) {
        const o = half[k], na = a + o.dx, nb = b + o.dy;
        if (na < -T || na > T || nb < -T || nb > T) continue;
        const v = grid[(na + T) + (nb + T) * side];
        if (v >= 0) { out.push([u, v, o.d2]); if (limit && out.length > limit) return { edges: out, truncated: true }; }
      }
    }
    return { edges: out, truncated: false };
  }

  /** Distancia² exacta entre dos vértices. */
  function dist2(dom, u, v) { const da = dom.ax[u] - dom.ax[v], db = dom.bx[u] - dom.bx[v]; return da * da + db * db; }

  LG.graph = { offsetsUpTo, halfOffsetsUpTo, latticeDistances, nextLatticeDistance, prevLatticeDistance, forEachNeighbor, UnionFind, componentBFS, listEdges, dist2 };
})(typeof globalThis !== 'undefined' ? globalThis : this);
