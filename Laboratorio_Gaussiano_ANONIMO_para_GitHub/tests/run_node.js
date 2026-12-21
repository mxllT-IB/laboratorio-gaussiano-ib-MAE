// Ejecución en Node de la batería original de pruebas del motor, sin DOM.
const path = require('path');
const root = path.join(__dirname, '..');
for (const rel of ['js/core/exact.js','js/core/primes.js','js/core/graph.js','js/core/minimax.js','js/core/verify.js','tests/tests.js']) require(path.join(root,rel));
const result = globalThis.LG_TESTS.runAll();
for (const r of result) console.log(`${r.ok?'OK':'FALLO'} ${r.name}${r.ok?'':' -- '+r.error}`);
const failed=result.filter(r=>!r.ok);
console.log(`\n${result.length-failed.length}/${result.length} pruebas superadas`);
if(failed.length) process.exitCode=1;
