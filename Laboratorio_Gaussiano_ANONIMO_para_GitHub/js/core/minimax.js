/* ============================================================================
   LABORATORIO GAUSSIANO — js/core/minimax.js
   Coste minimax por vértice d_T(z), función M_T(R), radio alcanzable ρ_T(L),
   umbrales críticos, caminos testigo, explicación geométrica de un umbral y
   certificación del dominio.

   ALGORITMO PRINCIPAL (Dijkstra minimax, variante de Dial con cubos):
     d(z0) = 0;  al relajar la arista u→v:  d(v) ← min( d(v), max(d(u), |u−v|²) ).
   Justificación: el operador max es monótono y asociativo, así que el "coste de
   camino" c(P) = max de sus aristas satisface c(P·e) ≥ c(P); por tanto Dijkstra
   (procesar vértices por coste creciente) devuelve el mínimo sobre todos los
   caminos. Trabajamos con CUADRADOS ENTEROS: como x ↦ x² es creciente en [0,∞),
   minimizar el máximo de las longitudes equivale a minimizar el máximo de sus
   cuadrados, y las comparaciones son exactas.

   La vecindad se limita a |u−v|² ≤ Lcap² (tope configurable). Esto es EXACTO para
   todo vértice con d_T(z) ≤ Lcap²: cualquier camino óptimo hacia él sólo usa
   aristas de longitud ≤ Lcap. Los vértices que no se alcanzan quedan marcados
   como "no determinado (> Lcap)", nunca se les asigna un valor inventado.
   ============================================================================ */
(function (root) {
  'use strict';
  const LG = root.LG || (root.LG = {});
  const G = () => LG.graph, X = () => LG.exact;

  const ALGORITHM_VERSION = '1.0.0';
  const UNKNOWN = -1;              // coste no determinado (supera Lcap)

  /** Crea el estado reanudable del Dijkstra minimax (Dial). */
  function createMinimaxState(dom, start, Lcap2) {
    const n = dom.n;
    const cost = new Int32Array(n).fill(UNKNOWN), parent = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    const buckets = new Array(Lcap2 + 1);
    const st = { dom, start, Lcap2, cost, parent, done, buckets, cur: 0, ptr: 0, popped: 0, finished: false, offs: G().offsetsUpTo(Lcap2) };
    if (start >= 0) { cost[start] = 0; buckets[0] = [start]; } else st.finished = true;
    return st;
  }

  /** Avanza el cálculo hasta `budget` extracciones. Devuelve true si ha terminado. */
  function stepMinimax(st, budget) {
    if (st.finished) return true;
    const { dom, cost, parent, done, buckets, offs } = st;
    const T = dom.T, side = dom.side, grid = dom.grid, ax = dom.ax, bx = dom.bx;
    let work = 0;
    while (st.cur <= st.Lcap2) {
      const bk = buckets[st.cur];
      if (!bk || st.ptr >= bk.length) { buckets[st.cur] = null; st.cur++; st.ptr = 0; continue; }
      const u = bk[st.ptr++];
      if (done[u] || cost[u] !== st.cur) continue;       // entrada obsoleta
      done[u] = 1; st.popped++;
      const cu = st.cur, a = ax[u], b = bx[u];
      for (let k = 0; k < offs.length; k++) {
        const o = offs[k], na = a + o.dx, nb = b + o.dy;
        if (na < -T || na > T || nb < -T || nb > T) continue;
        const v = grid[(na + T) + (nb + T) * side];
        if (v < 0 || done[v]) continue;
        const nc = o.d2 > cu ? o.d2 : cu;
        if (cost[v] === UNKNOWN || nc < cost[v]) {
          cost[v] = nc; parent[v] = u;
          (buckets[nc] || (buckets[nc] = [])).push(v);
        }
      }
      if (++work >= budget) return false;
    }
    st.finished = true;
    return true;
  }

  /** Versión síncrona (pruebas, Python-like). */
  function computeCostsSync(dom, start, Lcap2) {
    const st = createMinimaxState(dom, start, Lcap2);
    stepMinimax(st, Infinity);
    return finalizeCosts(st);
  }

  /** Versión asíncrona por lotes: no bloquea la interfaz y admite cancelación. */
  function computeCostsAsync(dom, start, Lcap2, opts) {
    opts = opts || {};
    const st = createMinimaxState(dom, start, Lcap2);
    const budget = opts.budget || 4000;
    return new Promise((resolve, reject) => {
      const tick = () => {
        if (opts.isCancelled && opts.isCancelled()) { reject(new Error('cancelado')); return; }
        const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
        let fin = false;
        while (!fin && (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0 < 14) fin = stepMinimax(st, budget);
        if (opts.onProgress) opts.onProgress(st.popped, dom.n, st.cur);
        if (fin) resolve(finalizeCosts(st)); else setTimeout(tick, 0);
      };
      tick();
    });
  }

  function finalizeCosts(st) {
    let unknown = 0; for (let i = 0; i < st.dom.n; i++) if (st.cost[i] === UNKNOWN) unknown++;
    return { cost: st.cost, parent: st.parent, Lcap2: st.Lcap2, start: st.start, unknown, method: 'dijkstra-minimax-dial' };
  }

  /**
   * Perfil de M_T sobre los módulos distintos r_1 < r_2 < … (norms = r_k²):
   *   m[k] = min { d_T(z) : |z| ≥ r_k } = mínimo sufijo de los costes ordenados por norma.
   * m[k] = UNKNOWN si todos los vértices con |z| ≥ r_k tienen coste no determinado.
   * Como los costes conocidos son ≤ Lcap² < costes desconocidos, el mínimo es exacto
   * siempre que exista algún coste conocido en el sufijo.
   */
  function profile(dom, res) {
    const norms = dom.norms, K = norms.length, m = new Array(K).fill(UNKNOWN), witness = new Array(K).fill(-1), ties = new Array(K).fill(0);
    let best = UNKNOWN, bestId = -1, nTies = 0;
    for (let k = K - 1; k >= 0; k--) {
      const s = dom.normStart[k], e = k + 1 < K ? dom.normStart[k + 1] : dom.n;
      for (let j = s; j < e; j++) {
        const id = dom.byNorm[j], c = res.cost[id];
        if (c === UNKNOWN) continue;
        if (best === UNKNOWN || c < best) { best = c; bestId = id; nTies = 1; }
        else if (c === best) { nTies++; if (dom.norm[id] < dom.norm[bestId]) bestId = id; }
      }
      m[k] = best; witness[k] = bestId;
    }
    // witness[k] = vértice de MENOR norma (≥ r_k) que realiza el mínimo; ties[k] = cuántos vértices de esa misma
    // norma mínima realizan el mínimo (destinos óptimos equivalentes, normalmente asociados y conjugados).
    for (let k = 0; k < K; k++) {
      if (witness[k] < 0) continue;
      const wn = dom.norm[witness[k]], j = norms.indexOf(wn), s = dom.normStart[j], e = j + 1 < K ? dom.normStart[j + 1] : dom.n;
      let c = 0; for (let q = s; q < e; q++) if (res.cost[dom.byNorm[q]] === m[k]) c++;
      ties[k] = c;
    }
    return { norms, m, witness, ties, Lcap2: res.Lcap2 };
  }

  /** M_T(R) para R² = R2 arbitrario: primer módulo ≥ R. Devuelve { value, k } (value = Infinity si no hay objetivo). */
  function M_of(prof, R2) {
    const norms = prof.norms;
    let lo = 0, hi = norms.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (norms[mid] < R2) lo = mid + 1; else hi = mid; }
    if (lo >= norms.length) return { value: Infinity, k: -1 };
    return { value: prof.m[lo], k: lo };
  }

  /** ρ_T(L): mayor norma entre los vértices con d_T(z) ≤ L². Devuelve { norm2, ids, count }. */
  function rho(dom, res, L2) {
    let best = -1, ids = [], count = 0;
    for (let i = 0; i < dom.n; i++) {
      const c = res.cost[i]; if (c === UNKNOWN || c > L2) continue;
      count++;
      if (dom.norm[i] > best) { best = dom.norm[i]; ids = [i]; } else if (dom.norm[i] === best) ids.push(i);
    }
    return { norm2: best, ids, count };
  }

  /**
   * Umbrales críticos: r_k es crítico si m[k+1] > m[k] (ambos determinados).
   * Devuelve [{ k, r2, nextNorm, mBefore, mAfter, delta2..., trivial }].
   * trivial = true cuando mBefore = 0 (salida del punto inicial; no se cuenta como umbral de la investigación principal).
   */
  function thresholds(prof) {
    const out = [];
    for (let k = 0; k + 1 < prof.norms.length; k++) {
      const a = prof.m[k], b = prof.m[k + 1];
      if (a === UNKNOWN || b === UNKNOWN) continue;
      if (b > a) out.push({ k, r2: prof.norms[k], nextNorm: prof.norms[k + 1], mBefore: a, mAfter: b, trivial: a === 0 });
    }
    let idx = 0;
    for (const t of out) { t.index = t.trivial ? 0 : ++idx; }
    return out;
  }

  /** Camino desde el inicio hasta `target` siguiendo los predecesores. Devuelve { ids, d2s, max2, hops }. */
  function pathTo(dom, res, target) {
    if (target < 0 || res.cost[target] === UNKNOWN) return { ids: [], d2s: [], max2: UNKNOWN, hops: 0 };
    const ids = [];
    for (let v = target, guard = 0; v !== -1 && guard <= dom.n; v = res.parent[v], guard++) ids.push(v);
    ids.reverse();
    const d2s = [];
    let max2 = 0;
    for (let i = 1; i < ids.length; i++) { const d = G().dist2(dom, ids[i - 1], ids[i]); d2s.push(d); if (d > max2) max2 = d; }
    return { ids, d2s, max2, hops: Math.max(0, ids.length - 1) };
  }

  /** Todos los vértices con |z| ≥ r_k cuyo coste es m[k] (candidatos a destino óptimo). */
  function optimalTargets(dom, res, prof, k) {
    const m = prof.m[k], out = [];
    if (m === UNKNOWN) return out;
    for (let j = dom.normStart[k]; j < dom.n; j++) { const id = dom.byNorm[j]; if (res.cost[id] === m) out.push(id); }
    return out;
  }

  /**
   * Explicación geométrica de un umbral crítico (r_k, m_k → m_{k+1}):
   *   antes   = componente del inicio con L² = m_k
   *   previa  = componente con todas las distancias de retícula < m_{k+1}
   *   después = componente con L² = m_{k+1}
   *   puentes = aristas de longitud EXACTA √m_{k+1} que salen de `previa` hacia un vértice desde el cual,
   *             sin volver a entrar en `previa`, se alcanza un objetivo con |z| ≥ r_{k+1}.
   * Todo primer cruce de cualquier camino óptimo pertenece a este conjunto, y cada puente listado abre
   * realmente una ruta: no se elige uno arbitrariamente.
   */
  function explainThreshold(dom, start, th) {
    const g = G();
    const before = g.componentBFS(dom, start, th.mBefore);
    const prevL2 = g.prevLatticeDistance(th.mAfter);
    const previa = prevL2 >= th.mBefore ? g.componentBFS(dom, start, prevL2) : before;
    const after = g.componentBFS(dom, start, th.mAfter);
    // Union-Find sobre los vértices fuera de `previa` con aristas ≤ m_{k+1}
    const uf = new g.UnionFind(dom.n), half = g.halfOffsetsUpTo(th.mAfter), T = dom.T, side = dom.side, grid = dom.grid;
    for (let u = 0; u < dom.n; u++) {
      if (previa.inComp[u]) continue;
      const a = dom.ax[u], b = dom.bx[u];
      for (let k = 0; k < half.length; k++) {
        const o = half[k], na = a + o.dx, nb = b + o.dy;
        if (na < -T || na > T || nb < -T || nb > T) continue;
        const v = grid[(na + T) + (nb + T) * side];
        if (v >= 0 && !previa.inComp[v]) uf.union(u, v);
      }
    }
    const hasTarget = new Uint8Array(dom.n);
    for (let u = 0; u < dom.n; u++) if (!previa.inComp[u] && dom.norm[u] >= th.nextNorm) hasTarget[uf.find(u)] = 1;
    const bridges = [], exact = g.offsetsUpTo(th.mAfter).filter(o => o.d2 === th.mAfter);
    for (let u = 0; u < dom.n; u++) {
      if (!previa.inComp[u]) continue;
      const a = dom.ax[u], b = dom.bx[u];
      for (let k = 0; k < exact.length; k++) {
        const o = exact[k], na = a + o.dx, nb = b + o.dy;
        if (na < -T || na > T || nb < -T || nb > T) continue;
        const v = grid[(na + T) + (nb + T) * side];
        if (v >= 0 && !previa.inComp[v] && hasTarget[uf.find(v)]) bridges.push([u, v]);
      }
    }
    const newIds = [];
    for (let u = 0; u < dom.n; u++) if (after.inComp[u] && !before.inComp[u]) newIds.push(u);
    const targets = newIds.filter(u => dom.norm[u] >= th.nextNorm);
    return { before, previa, after, prevL2, bridges, newIds, targets };
  }

  /**
   * Certificación del resultado M_T(R) = m con R² = R2:
   *   'certificado' si T ≥ R + √m (teorema de suficiencia), 'finito' en caso contrario,
   *   'indeterminado' si m no se determinó (tope Lcap), 'inalcanzable' si m = ∞ en el dominio.
   */
  function certification(dom, R2, m) {
    if (m === Infinity) return { level: 'inalcanzable', ok: false, minT: null };
    if (m === UNKNOWN) return { level: 'indeterminado', ok: false, minT: null };
    const ok = X().domainCertifies(dom.T2, R2, m);
    return { level: ok ? 'certificado' : 'finito', ok, minT: X().minCertifyingT(R2, m) };
  }

  LG.minimax = { ALGORITHM_VERSION, UNKNOWN, createMinimaxState, stepMinimax, computeCostsSync, computeCostsAsync, profile, M_of, rho, thresholds, pathTo, optimalTargets, explainThreshold, certification };
})(typeof globalThis !== 'undefined' ? globalThis : this);
