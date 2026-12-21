/* ============================================================================
   LABORATORIO GAUSSIANO — js/core/exact.js
   Aritmética exacta sobre enteros: raíces cuadradas simplificadas, comparaciones
   exactas de sumas de raíces y certificación del dominio (T ≥ R + L).

   Convención fundamental del motor: TODAS las longitudes se almacenan como su
   CUADRADO ENTERO (norma, distancia², L², M²). Así, la igualdad y el orden entre
   longitudes se deciden comparando enteros, nunca decimales.
   ============================================================================ */
(function (root) {
  'use strict';
  const LG = root.LG || (root.LG = {});

  /** Descompone n = coef² · rad con rad libre de cuadrados. */
  function simplifySqrt(n) {
    if (!Number.isInteger(n) || n < 0) throw new Error('simplifySqrt: se esperaba un entero ≥ 0, recibido ' + n);
    if (n === 0) return { coef: 0, rad: 1 };
    let coef = 1, rad = 1, m = n;
    for (let p = 2; p * p <= m; p++) {
      let e = 0;
      while (m % p === 0) { m = m / p; e++; }
      if (e) { coef *= Math.pow(p, Math.floor(e / 2)); if (e % 2) rad *= p; }
    }
    if (m > 1) rad *= m;
    return { coef, rad };
  }

  /** Cadena exacta de √n: "0", "3", "√5", "2√2". n = -1 o Infinity → "∞". */
  function sqrtStr(n) {
    if (n === Infinity || n === -1 || n === null || n === undefined) return '∞';
    const { coef, rad } = simplifySqrt(n);
    if (rad === 1) return String(coef);
    if (coef === 1) return '√' + rad;
    return coef + '√' + rad;
  }

  /** Cadena exacta de √n con el radicando visible: "√13", "√8 = 2√2". */
  function sqrtStrFull(n) {
    if (n === Infinity || n === -1) return '∞';
    const s = sqrtStr(n);
    const { coef, rad } = simplifySqrt(n);
    if (rad === 1 || coef === 1) return s === String(n) ? s : (rad === 1 ? s : '√' + n);
    return '√' + n + ' = ' + s;
  }

  /** Valor decimal de √n con `dec` decimales (cadena). */
  function sqrtDec(n, dec) {
    if (n === Infinity || n === -1) return '∞';
    return Math.sqrt(n).toFixed(dec === undefined ? 4 : dec);
  }

  /** Diferencia exacta √a − √b como cadena simbólica ("√2 − 1", "3 − 2√2"). */
  function diffStr(a, b) {
    if (a === Infinity || a === -1) return '∞';
    const sa = simplifySqrt(a), sb = simplifySqrt(b);
    if (sa.rad === sb.rad) {                    // mismo radicando: se restan los coeficientes
      const c = sa.coef - sb.coef;
      if (c === 0) return '0';
      if (sa.rad === 1) return String(c);
      return (c === 1 ? '' : c === -1 ? '−' : c) + '√' + sa.rad;
    }
    return sqrtStr(a) + ' − ' + sqrtStr(b);
  }

  /** ¿Es n un cuadrado perfecto? */
  function isSquare(n) { const r = Math.round(Math.sqrt(n)); return r * r === n; }

  /**
   * Compara exactamente √a + √b con √c (todos enteros ≥ 0).
   * Devuelve -1, 0 ó 1 según √a+√b <, =, > √c.
   * (√a+√b)² = a + b + 2√(ab).  Comparar con c:  2√(ab) ? c − a − b.
   */
  function cmpSumSqrt(a, b, c) {
    const rhs = c - a - b;
    if (rhs < 0) return 1;                      // lado izquierdo ≥ 0 > rhs
    const lhs2 = 4 * a * b, rhs2 = rhs * rhs;   // ambos lados no negativos: elevar al cuadrado
    return lhs2 < rhs2 ? -1 : lhs2 > rhs2 ? 1 : 0;
  }

  /**
   * Teorema de suficiencia del dominio: si un camino de salto máximo L alcanza
   * por primera vez el radio R en B, entonces |B| < R + L. Por tanto, si
   * T ≥ R + L, el disco de radio T contiene todos los caminos relevantes y
   * M_T(R) = M_∞(R).  Comparación exacta con T², R², L² enteros.
   */
  function domainCertifies(T2, R2, L2) {
    if (L2 === Infinity || L2 === -1) return false;
    return cmpSumSqrt(R2, L2, T2) <= 0;         // √R2 + √L2 ≤ √T2
  }

  /** Radio mínimo entero T que certifica (R, L): el menor T con T ≥ R + L. */
  function minCertifyingT(R2, L2) {
    let T = Math.ceil(Math.sqrt(R2) + Math.sqrt(L2)) - 1;
    if (T < 1) T = 1;
    while (!domainCertifies(T * T, R2, L2)) T++;
    return T;
  }

  /** Formato de un entero gaussiano a+bi. */
  function gaussStr(a, b) {
    const re = a < 0 ? '−' + (-a) : String(a);
    if (b === 0) return re;
    const im = b === 1 ? 'i' : b === -1 ? '−i' : (b < 0 ? '−' + (-b) : b) + 'i';
    if (a === 0) return im;
    return re + (b < 0 ? ' − ' : ' + ') + im.replace('−', '');
  }

  LG.exact = { simplifySqrt, sqrtStr, sqrtStrFull, sqrtDec, diffStr, isSquare, cmpSumSqrt, domainCertifies, minCertifyingT, gaussStr };
})(typeof globalThis !== 'undefined' ? globalThis : this);
