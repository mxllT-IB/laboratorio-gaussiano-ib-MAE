/* ============================================================================
   LABORATORIO GAUSSIANO — tests/tests.js
   Batería de pruebas matemáticas. Se ejecuta en Node (node tests/run_node.js)
   y en el navegador (tests/tests.html). Sólo depende de los módulos del motor.
   ============================================================================ */
(function (root) {
  'use strict';
  const LG = root.LG;
  const results = [];
  function test(name, fn) {
    try { fn(); results.push({ name, ok: true }); }
    catch (e) { results.push({ name, ok: false, error: String(e && e.message || e) }); }
  }
  function eq(a, b, msg) { if (a !== b) throw new Error((msg || 'esperado') + ': ' + JSON.stringify(b) + ', obtenido: ' + JSON.stringify(a)); }
  function ok(c, msg) { if (!c) throw new Error(msg || 'condición falsa'); }
  function runAll() {
    results.length = 0;
    const P = LG.primes, X = LG.exact, G = LG.graph, M = LG.minimax, V = LG.verify;

    /* ---------- 15.1 Primalidad gaussiana ---------- */
    test('1+i es primo gaussiano', () => ok(P.isGaussianPrime(1, 1)));
    test('2+i es primo gaussiano', () => ok(P.isGaussianPrime(2, 1)));
    test('1+2i es primo gaussiano', () => ok(P.isGaussianPrime(1, 2)));
    test('3 es primo gaussiano', () => ok(P.isGaussianPrime(3, 0)));
    test('5 no es primo gaussiano', () => ok(!P.isGaussianPrime(5, 0)));
    test('2 no es primo gaussiano', () => ok(!P.isGaussianPrime(2, 0)));
    test('las unidades no son primas', () => { ok(!P.isGaussianPrime(1, 0)); ok(!P.isGaussianPrime(-1, 0)); ok(!P.isGaussianPrime(0, 1)); ok(!P.isGaussianPrime(0, -1)); });
    test('0 no es primo gaussiano', () => ok(!P.isGaussianPrime(0, 0)));
    test('−3i, 7, −7i son primos; 11+... 3+4i (norma 25) no', () => { ok(P.isGaussianPrime(0, -3)); ok(P.isGaussianPrime(7, 0)); ok(P.isGaussianPrime(0, -7)); ok(!P.isGaussianPrime(3, 4)); });
    test('asociados y conjugados son puntos distintos', () => { const A = P.associates(2, 1); eq(A.length, 4); eq(new Set(A.map(p => p.join(','))).size, 4); eq(P.conjugate(2, 1).join(','), '2,-1'); });
    test('para T=5 hay 32 primos gaussianos', () => eq(P.buildDomain(5).n, 32));
    test('el dominio es un disco (no un cuadrado): 4+4i ∉ V_5, 3+4i ∉ V_5', () => { const d = P.buildDomain(5); eq(d.idOf(4, 4), -1); eq(d.idOf(5, 0), -1); ok(d.idOf(4, 1) >= 0); });
    test('clasificación: 3 → eje, 1+i → norma 2, 1+4i (17) → ≡1 mod 8, 2+i (5) → ≡5 mod 8', () => { eq(P.classify(3, 0), 0); eq(P.classify(1, 1), 1); eq(P.classify(1, 4), 2); eq(P.classify(2, 1), 3); });

    /* ---------- 15.2 Distancias exactas ---------- */
    const dom5 = P.buildDomain(5);
    const d2 = (p, q) => G.dist2(dom5, dom5.idOf(p[0], p[1]), dom5.idOf(q[0], q[1]));
    test('|(2+i)−(1+i)| = 1', () => eq(d2([2, 1], [1, 1]), 1));
    test('|3−(2+i)| = √2', () => { eq(d2([3, 0], [2, 1]), 2); eq(X.sqrtStr(2), '√2'); });
    test('|(−3)−(3)| = 6, |(1+4i)−(−1−4i)| = √68 = 2√17', () => { eq(d2([-3, 0], [3, 0]), 36); eq(X.sqrtStr(36), '6'); eq(d2([1, 4], [-1, -4]), 68); eq(X.sqrtStr(68), '2√17'); });
    test('simetría de la distancia y coordenadas negativas', () => { eq(d2([-2, -1], [1, 1]), d2([1, 1], [-2, -1])); eq(d2([-2, -1], [1, 1]), 13); });
    test('simplificación exacta: √8 = 2√2, √9 = 3, √50 = 5√2, √0 = 0', () => { eq(X.sqrtStr(8), '2√2'); eq(X.sqrtStr(9), '3'); eq(X.sqrtStr(50), '5√2'); eq(X.sqrtStr(0), '0'); });
    test('diferencia exacta √2 − 1 y √8 − √2 = √2', () => { eq(X.diffStr(2, 1), '√2 − 1'); eq(X.diffStr(8, 2), '√2'); });
    test('comparación exacta √a+√b vs √c sin decimales', () => { eq(X.cmpSumSqrt(2, 2, 8), 0); eq(X.cmpSumSqrt(5, 2, 16), -1); eq(X.cmpSumSqrt(5, 2, 13), 1); eq(X.cmpSumSqrt(9, 1, 16), 0); eq(X.cmpSumSqrt(9, 2, 16), 1); });
    test('distancias de retícula: 1, 2, 4, 5, 8, 9, 10 …', () => eq(G.latticeDistances(10).join(','), '1,2,4,5,8,9,10'));

    /* ---------- 15.3 Primeros resultados minimax ---------- */
    const dom = P.buildDomain(12), res = M.computeCostsSync(dom, dom.startId, 25), prof = M.profile(dom, res);
    test('d_T(1+i) = 0 (punto inicial)', () => eq(res.cost[dom.startId], 0));
    test('M_T(√5) = 1', () => eq(M.M_of(prof, 5).value, 1));
    test('M_T(3) = √2', () => { eq(M.M_of(prof, 9).value, 2); eq(X.sqrtStr(2), '√2'); });
    test('primer umbral crítico positivo en R_c = √5 con ΔM = √2 − 1', () => {
      const th = M.thresholds(prof).filter(t => !t.trivial);
      ok(th.length > 0, 'no hay umbrales'); eq(th[0].r2, 5); eq(th[0].mBefore, 1); eq(th[0].mAfter, 2); eq(X.diffStr(th[0].mAfter, th[0].mBefore), '√2 − 1');
    });
    test('el umbral √2 → √5 (0 → 1) se marca como trivial y no se numera', () => { const th = M.thresholds(prof); eq(th[0].r2, 2); eq(th[0].trivial, true); eq(th[0].index, 0); });
    test('M_T(R) = +∞ cuando no hay vértice objetivo en el dominio', () => eq(M.M_of(prof, 10000).value, Infinity));
    test('ρ_T(1) = √5 (componente {1+i, 2+i, 1+2i})', () => { const r = M.rho(dom, res, 1); eq(r.norm2, 5); eq(r.count, 3); });
    test('origen 0 no pertenece al dominio y no es punto inicial', () => { eq(dom.idOf(0, 0), -1); eq(dom.ax[dom.startId] + ',' + dom.bx[dom.startId], '1,1'); });

    /* ---------- 15.4 Propiedades generales ---------- */
    test('monotonía de M_T(R) y de ρ_T(L)', () => ok(V.checkMonotonic(dom, res, prof).ok));
    test('equivalencia minimax ⇔ conectividad (BFS independiente)', () => { const e = V.checkEquivalence(dom, res, prof); ok(e.ok, JSON.stringify(e.problems.slice(0, 3))); });
    test('coincidencia Dijkstra-minimax vs Kruskal/Union-Find', () => { const k = V.kruskalCosts(dom, dom.startId, 25); const c = V.compareCosts(res.cost, k.cost); ok(c.ok, JSON.stringify(c.mismatches.slice(0, 3))); });
    test('caminos reconstruidos válidos y coste del camino = valor minimax', () => { const p = V.checkPaths(dom, res, 0); ok(p.ok, JSON.stringify(p.problems.slice(0, 3))); ok(p.checked > 50); });
    test('monotonía de M_T(R) al aumentar T (T=8 → T=12)', () => {
      const d8 = P.buildDomain(8), r8 = M.computeCostsSync(d8, d8.startId, 25), p8 = M.profile(d8, r8);
      for (let k = 0; k < p8.norms.length; k++) { const a = p8.m[k], b = M.M_of(prof, p8.norms[k]).value; if (a !== -1 && b !== -1) ok(b <= a, 'M_12 ≤ M_8 falla en k=' + k); }
    });
    test('tratamiento de módulos repetidos: los 8 asociados/conjugados de norma 5 son vértices distintos', () => { const s = dom.normStart[1], e = dom.normStart[2]; eq(dom.norms[1], 5); eq(e - s, 8); });
    test('objetivos inalcanzables con tope L: coste no determinado (−1), nunca un valor inventado', () => { const r = M.computeCostsSync(dom, dom.startId, 1); ok(r.unknown > 0); eq(r.cost[dom.idOf(3, 0)], -1); eq(M.profile(dom, r).m[dom.norms.indexOf(9)], -1); });
    test('ausencia de discontinuidades por redondeo: todos los costes son enteros (cuadrados exactos)', () => { for (let i = 0; i < dom.n; i++) ok(Number.isInteger(res.cost[i])); });
    test('certificación: M_T(3)=√2 certificada en T=12 (T ≥ 3+√2), no en T=4', () => { ok(M.certification(dom, 9, 2).ok); ok(!M.certification(P.buildDomain(4), 9, 2).ok); eq(X.minCertifyingT(9, 2), 5); });
    test('explicación de un umbral: existen puentes de longitud exacta √2 para el umbral √5', () => {
      const th = M.thresholds(prof).find(t => t.r2 === 5), ex = M.explainThreshold(dom, dom.startId, th);
      ok(ex.bridges.length > 0); for (const [u, v] of ex.bridges) eq(G.dist2(dom, u, v), 2);
      ok(ex.targets.length > 0); for (const t of ex.targets) ok(dom.norm[t] >= 9);
    });
    test('camino vacío / de un único vértice se gestiona sin error', () => { const p = M.pathTo(dom, res, dom.startId); eq(p.ids.length, 1); eq(p.hops, 0); eq(p.max2, 0); const q = M.pathTo(dom, res, -1); eq(q.ids.length, 0); });
    test('verificación completa en T=20 (Lcap=√34)', () => { const d = P.buildDomain(20), r = M.computeCostsSync(d, d.startId, 34), p = M.profile(d, r); const v = V.verifyAll(d, r, p); ok(v.ok, JSON.stringify({ k: v.kruskal.nMismatch, e: v.equivalence.problems.slice(0, 2), p: v.paths.problems.slice(0, 2) })); });
    test('variante: otro punto inicial (2+i) también verifica', () => { const s = dom.idOf(2, 1), r = M.computeCostsSync(dom, s, 25), p = M.profile(dom, r); ok(V.verifyAll(dom, r, p).ok); eq(r.cost[s], 0); });

    return results;
  }
  root.LG_TESTS = { runAll, results };
})(typeof globalThis !== 'undefined' ? globalThis : this);
