/* Verificación independiente de los valores citados en la exploración. */
const path = require('path');
const root = path.join(__dirname, '..');
for (const rel of ['js/core/exact.js','js/core/primes.js','js/core/graph.js','js/core/minimax.js','js/core/verify.js']) require(path.join(root,rel));
const {primes:P, graph:G, minimax:M, verify:V} = globalThis.LG;
const dom = P.buildDomain(150);
const res = M.computeCostsSync(dom,dom.startId,64);
const prof=M.profile(dom,res);
const th=M.thresholds(prof).filter(x=>!x.trivial);
const expected=[[5,1,2],[137,2,4],[2053,4,8],[8737,8,10]];
const found=th.map(x=>[x.r2,x.mBefore,x.mAfter]);
if(JSON.stringify(found)!==JSON.stringify(expected)) throw new Error('Difieren los umbrales: '+JSON.stringify(found));
if(dom.n!==10052 || res.unknown!==0) throw new Error('Dominio o costes no determinados');
const compExpected=[[1,3,5],[2,100,137],[4,720,2053],[8,2996,8737]];
for(const [L2,count,maxNorm] of compExpected){
  const c=G.componentBFS(dom,dom.startId,L2);
  if(c.count!==count || c.maxNorm!==maxNorm) throw new Error(`L²=${L2}: ${c.count} puntos y norma ${c.maxNorm}`);
}
const v=V.verifyAll(dom,res,prof,{pathSample:2000});
if(!v.ok) throw new Error('Verificación cruzada no superada');
console.log('RESULTADO: VERIFICADO');
console.log('T=150; primos=10052; costes sin determinar=0; umbrales=',JSON.stringify(found));
console.log('Componentes previas=',JSON.stringify(compExpected));
console.log('Dijkstra, Kruskal, BFS, caminos y monotonía: concordancia confirmada.');
