/* ============================================================================
   LABORATORIO GAUSSIANO — js/core/primes.js
   Criba de Eratóstenes, primalidad gaussiana y construcción del dominio V_T.

   Dominio: V_T = { z ∈ Z[i] : z primo gaussiano, |z| ≤ T }  (T entero ≥ 1).
   Cada vértice recibe un índice 0..n-1; `grid` permite pasar de (a,b) al índice
   en O(1):  grid[(a+T) + (b+T)·(2T+1)] = id  ó  -1.
   ============================================================================ */
(function (root) {
  'use strict';
  const LG = root.LG || (root.LG = {});

  const sieveCache = { max: -1, arr: null };

  /** Criba de Eratóstenes hasta maxN (incluido). Devuelve Uint8Array (1 = primo). */
  function sieve(maxN) {
    if (sieveCache.arr && sieveCache.max >= maxN) return sieveCache.arr;
    const s = new Uint8Array(maxN + 1).fill(1);
    s[0] = 0; if (maxN >= 1) s[1] = 0;
    for (let i = 2; i * i <= maxN; i++) if (s[i]) for (let j = i * i; j <= maxN; j += i) s[j] = 0;
    sieveCache.max = maxN; sieveCache.arr = s;
    return s;
  }

  /**
   * Primalidad gaussiana de a+bi (a, b enteros):
   *  - a ≠ 0 y b ≠ 0: primo ⇔ a²+b² es primo ordinario.
   *  - sobre un eje: primo ⇔ |coordenada no nula| es primo ≡ 3 (mod 4).
   *  Las unidades ±1, ±i y el 0 no son primos.
   */
  function isGaussianPrime(a, b, s) {
    if (a !== 0 && b !== 0) {
      const n = a * a + b * b;
      const sv = s && s.length > n ? s : sieve(n);
      return sv[n] === 1;
    }
    const p = Math.abs(a + b);                   // exactamente una coordenada es cero
    if (p < 2) return false;
    const sv = s && s.length > p ? s : sieve(p);
    return sv[p] === 1 && p % 4 === 3;
  }

  /**
   * Clasificación (determina el color):
   *  0 = inerte sobre un eje (±p, ±pi con p ≡ 3 mod 4), norma p²
   *  1 = norma 2 (asociados de 1+i, ramificado)
   *  2 = norma primo ≡ 1 (mod 8)
   *  3 = norma primo ≡ 5 (mod 8)
   */
  function classify(a, b) {
    if (a === 0 || b === 0) return 0;
    const n = a * a + b * b;
    if (n === 2) return 1;
    return n % 8 === 1 ? 2 : 3;
  }
  const CLASS_NAMES = [
    'Inerte sobre un eje (p ≡ 3 mod 4)',
    'Norma 2 (asociado de 1+i)',
    'Norma ≡ 1 (mod 8)',
    'Norma ≡ 5 (mod 8)'
  ];

  const domainCache = new Map();

  /**
   * Construye V_T. Devuelve:
   *  { T, T2, n, ax, bx, norm, cls, grid, side, byNorm (ids ordenados por norma, luego a, luego b),
   *    norms (normas distintas ordenadas), normStart (inicio en byNorm de cada norma), startId (id de 1+i) }
   */
  function buildDomain(T) {
    T = Math.floor(T);
    if (!(T >= 1)) throw new Error('El radio de exploración T debe ser un entero ≥ 1.');
    if (domainCache.has(T)) return domainCache.get(T);
    const T2 = T * T, side = 2 * T + 1, s = sieve(T2);
    const ax = [], bx = [], norm = [], cls = [];
    const grid = new Int32Array(side * side).fill(-1);
    for (let b = -T; b <= T; b++) {
      const b2 = b * b;
      for (let a = -T; a <= T; a++) {
        const n = a * a + b2;
        if (n > T2) continue;
        let prime;
        if (a !== 0 && b !== 0) prime = s[n] === 1;
        else { const p = Math.abs(a + b); prime = p >= 2 && s[p] === 1 && p % 4 === 3; }
        if (!prime) continue;
        grid[(a + T) + (b + T) * side] = ax.length;
        ax.push(a); bx.push(b); norm.push(n); cls.push(classify(a, b));
      }
    }
    const n = ax.length;
    const byNorm = Array.from({ length: n }, (_, i) => i).sort((i, j) => norm[i] - norm[j] || ax[i] - ax[j] || bx[i] - bx[j]);
    const norms = [], normStart = [];
    for (let k = 0; k < n; k++) {
      const v = norm[byNorm[k]];
      if (!norms.length || norms[norms.length - 1] !== v) { norms.push(v); normStart.push(k); }
    }
    const dom = {
      T, T2, n, side,
      ax: Int32Array.from(ax), bx: Int32Array.from(bx), norm: Int32Array.from(norm), cls: Uint8Array.from(cls),
      grid, byNorm: Int32Array.from(byNorm), norms, normStart,
      startId: grid[(1 + T) + (1 + T) * side],
      idOf(a, b) { if (a < -T || a > T || b < -T || b > T) return -1; return grid[(a + T) + (b + T) * side]; }
    };
    domainCache.set(T, dom);
    if (domainCache.size > 6) domainCache.delete(domainCache.keys().next().value);
    return dom;
  }

  /** Asociados y conjugado de z = a+bi (puntos geométricos distintos). */
  function associates(a, b) {
    return [[a, b], [-b, a], [-a, -b], [b, -a]];           // z, iz, −z, −iz
  }
  function conjugate(a, b) { return [a, -b]; }
  function quadrant(a, b) {
    if (a > 0 && b > 0) return 'I'; if (a < 0 && b > 0) return 'II';
    if (a < 0 && b < 0) return 'III'; if (a > 0 && b < 0) return 'IV';
    return 'sobre un eje';
  }

  LG.primes = { sieve, isGaussianPrime, classify, CLASS_NAMES, buildDomain, associates, conjugate, quadrant };
})(typeof globalThis !== 'undefined' ? globalThis : this);
