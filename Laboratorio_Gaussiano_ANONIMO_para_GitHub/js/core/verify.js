/* ============================================================================
   LABORATORIO GAUSSIANO — js/core/verify.js
   Verificación mediante algoritmos INDEPENDIENTES del Dijkstra minimax:

   (A) Kruskal por umbrales (Union-Find): se añaden las aristas por longitud
       creciente; d_T(z) = primera longitud L² para la que z entra en la
       componente del inicio.  No comparte código con el Dijkstra.
   (B) Conectividad BFS a L fijo: comprueba la equivalencia
       M_T(R) ≤ L  ⇔  ρ_T(L) ≥ R  sobre todas las distancias de retícula.
   (C) Reconstrucción de caminos: cada camino devuelto es válido (aristas entre
       primos del dominio) y su salto máximo coincide con el coste asignado.

   Si (A) y el método principal discrepan, el resultado NO es fiable y el
   motor lo indica explícitamente.
   ============================================================================ */
(function (root) {
  'use strict';
  const LG = root.LG || (root.LG = {});
  const G = () => LG.graph, M = () => LG.minimax;

  /** (A) Costes minimax por Kruskal/Union-Find (independiente). */
  function kruskalCosts(dom, start, Lcap2) {
    const g = G(), n = dom.n, cost = new Int32Array(n).fill(-1), uf = new g.UnionFind(n);
    if (start < 0) return { cost, method: 'kruskal-unionfind' };
    cost[start] = 0;
    const dists = g.latticeDistances(Lcap2), T = dom.T, side = dom.side, grid = dom.grid;
    const half = g.halfOffsetsUpTo(Lcap2);
    let hi = 0;
    for (const d2 of dists) {
      // aristas de longitud exactamente √d2
      const offs = [];
      while (hi < half.length && half[hi].d2 <= d2) { if (half[hi].d2 === d2) offs.push(half[hi]); hi++; }
      for (let u = 0; u < n; u++) {
        const a = dom.ax[u], b = dom.bx[u];
        for (let k = 0; k < offs.length; k++) {
          const o = offs[k], na = a + o.dx, nb = b + o.dy;
          if (na < -T || na > T || nb < -T || nb > T) continue;
          const v = grid[(na + T) + (nb + T) * side];
          if (v >= 0) uf.union(u, v);
        }
      }
      const rs = uf.find(start);
      for (let u = 0; u < n; u++) if (cost[u] === -1 && uf.find(u) === rs) cost[u] = d2;
    }
    return { cost, method: 'kruskal-unionfind' };
  }

  /** Compara dos vectores de coste. Devuelve { ok, mismatches: [{id, a, b}] (máx. 20), nMismatch }. */
  function compareCosts(costA, costB) {
    const mismatches = []; let nMismatch = 0;
    for (let i = 0; i < costA.length; i++) if (costA[i] !== costB[i]) { nMismatch++; if (mismatches.length < 20) mismatches.push({ id: i, a: costA[i], b: costB[i] }); }
    return { ok: nMismatch === 0, mismatches, nMismatch };
  }

  /** (B) Equivalencia minimax ⇔ conectividad para todas las distancias de retícula ≤ Lcap². */
  function checkEquivalence(dom, res, prof) {
    const g = G(), m = M(), problems = [];
    for (const L2 of g.latticeDistances(res.Lcap2)) {
      const comp = g.componentBFS(dom, res.start, L2);
      const r = m.rho(dom, res, L2);
      if (comp.maxNorm !== r.norm2 || comp.count !== r.count)
        problems.push({ L2, bfsMaxNorm: comp.maxNorm, rhoNorm: r.norm2, bfsCount: comp.count, rhoCount: r.count });
      // M_T(r_k) ≤ L² ⇔ ρ_T(L) ≥ r_k para todo k determinado
      for (let k = 0; k < prof.norms.length; k++) {
        const mk = prof.m[k]; if (mk === -1) continue;
        const lhs = mk <= L2, rhs = comp.maxNorm >= prof.norms[k];
        if (lhs !== rhs) { problems.push({ L2, k, mk, maxNorm: comp.maxNorm }); break; }
      }
    }
    return { ok: problems.length === 0, problems };
  }

  /** (C) Validez de los caminos reconstruidos para una muestra de vértices (o todos si n pequeño). */
  function checkPaths(dom, res, sample) {
    const m = M(), g = G(), problems = []; let checked = 0;
    const ids = []; for (let i = 0; i < dom.n; i++) if (res.cost[i] !== -1) ids.push(i);
    const step = sample && ids.length > sample ? Math.ceil(ids.length / sample) : 1;
    for (let j = 0; j < ids.length; j += step) {
      const id = ids[j], p = m.pathTo(dom, res, id); checked++;
      if (!p.ids.length || p.ids[0] !== res.start || p.ids[p.ids.length - 1] !== id) { problems.push({ id, reason: 'camino no conecta inicio y destino' }); continue; }
      if (p.max2 !== res.cost[id]) problems.push({ id, reason: 'salto máximo del camino ≠ coste minimax', max2: p.max2, cost: res.cost[id] });
      for (let i = 1; i < p.ids.length; i++) if (g.dist2(dom, p.ids[i - 1], p.ids[i]) > res.cost[id]) { problems.push({ id, reason: 'arista mayor que el coste' }); break; }
    }
    return { ok: problems.length === 0, problems, checked };
  }

  /** Monotonías: M_T(R) no decreciente en R; ρ_T(L) no decreciente en L. */
  function checkMonotonic(dom, res, prof) {
    const g = G(), m = M(), problems = [];
    let last = -1;
    for (let k = 0; k < prof.m.length; k++) { const v = prof.m[k]; if (v === -1) continue; if (v < last) problems.push({ type: 'M no monótona', k }); last = v; }
    let lastR = -2;
    for (const L2 of g.latticeDistances(res.Lcap2)) { const r = m.rho(dom, res, L2).norm2; if (r < lastR) problems.push({ type: 'rho no monótona', L2 }); lastR = r; }
    return { ok: problems.length === 0, problems };
  }

  /** Ejecuta todas las verificaciones. */
  function verifyAll(dom, res, prof, opts) {
    opts = opts || {};
    const kr = kruskalCosts(dom, res.start, res.Lcap2);
    const cmp = compareCosts(res.cost, kr.cost);
    const eq = opts.skipEquivalence ? { ok: null, problems: [] } : checkEquivalence(dom, res, prof);
    const paths = checkPaths(dom, res, opts.pathSample || 2000);
    const mono = checkMonotonic(dom, res, prof);
    const ok = cmp.ok && eq.ok !== false && paths.ok && mono.ok;
    return { ok, kruskal: cmp, equivalence: eq, paths, monotonic: mono, methods: ['dijkstra-minimax-dial', 'kruskal-unionfind', 'bfs-conectividad', 'reconstruccion-caminos'] };
  }

  LG.verify = { kruskalCosts, compareCosts, checkEquivalence, checkPaths, checkMonotonic, verifyAll };
})(typeof globalThis !== 'undefined' ? globalThis : this);
