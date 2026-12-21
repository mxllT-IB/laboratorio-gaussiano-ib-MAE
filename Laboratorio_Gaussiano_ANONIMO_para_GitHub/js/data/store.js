/* ============================================================================
   LABORATORIO GAUSSIANO — js/data/store.js
   Persistencia local (localStorage): configuración, experimentos, cuaderno de
   investigación y figuras guardadas. Exportación/importación del proyecto completo.
   Sin cuentas ni servicios externos.
   ============================================================================ */
(function (root) {
  'use strict';
  const LG = root.LG || (root.LG = {});
  const KEY = 'laboratorio_gaussiano_consulta_v1';

  function load() {
    try { const s = localStorage.getItem(KEY); if (s) return JSON.parse(s); } catch (e) { console.warn('No se pudo leer el almacenamiento local:', e); }
    return { version: 1, config: {}, experimentos: [], cuaderno: [], figuras: [] };
  }
  const data = load();
  let saveTimer = null, lastError = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify(data)); lastError = null; }
      catch (e) { lastError = e; console.error('No se pudo guardar en el almacenamiento local:', e); if (LG.ui && LG.ui.toast) LG.ui.toast('No se pudo guardar: ' + e.message, 'error'); }
    }, 150);
  }
  function uid(prefix) { return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7); }

  const store = {
    get config() { return data.config; },
    setConfig(patch) { Object.assign(data.config, patch); save(); },
    get experimentos() { return data.experimentos; },
    addExperimento(exp) { exp.id = exp.id || uid('exp'); data.experimentos.push(exp); save(); return exp; },
    updateExperimento(id, patch) { const e = data.experimentos.find(x => x.id === id); if (e) { Object.assign(e, patch); save(); } return e; },
    removeExperimento(id) { data.experimentos = data.experimentos.filter(x => x.id !== id); data.figuras = data.figuras.filter(f => f.experimentoId !== id); save(); },
    getExperimento(id) { return data.experimentos.find(x => x.id === id); },
    get cuaderno() { return data.cuaderno; },
    addNota(n) { n.id = uid('nota'); n.fecha = new Date().toISOString(); data.cuaderno.push(n); save(); return n; },
    updateNota(id, patch) { const n = data.cuaderno.find(x => x.id === id); if (n) { Object.assign(n, patch); save(); } },
    removeNota(id) { data.cuaderno = data.cuaderno.filter(x => x.id !== id); save(); },
    get figuras() { return data.figuras; },
    addFigura(f) { f.id = uid('fig'); f.fecha = new Date().toISOString(); data.figuras.push(f); save(); return f; },
    updateFigura(id, patch) { const f = data.figuras.find(x => x.id === id); if (f) { Object.assign(f, patch); save(); } },
    removeFigura(id) { data.figuras = data.figuras.filter(x => x.id !== id); save(); },
    exportProject() { return JSON.stringify({ aplicacion: 'Laboratorio Gaussiano', version: 1, exportado: new Date().toISOString(), ...data }, null, 1); },
    importProject(json, modo) {
      const obj = typeof json === 'string' ? JSON.parse(json) : json;
      if (!obj || !Array.isArray(obj.experimentos)) throw new Error('El archivo no parece un proyecto del Laboratorio Gaussiano.');
      if (modo === 'reemplazar') { data.experimentos = obj.experimentos; data.cuaderno = obj.cuaderno || []; data.figuras = obj.figuras || []; data.config = obj.config || {}; }
      else {
        const ids = new Set(data.experimentos.map(e => e.id));
        for (const e of obj.experimentos) if (!ids.has(e.id)) data.experimentos.push(e);
        const nids = new Set(data.cuaderno.map(e => e.id));
        for (const n of obj.cuaderno || []) if (!nids.has(n.id)) data.cuaderno.push(n);
        const fids = new Set(data.figuras.map(e => e.id));
        for (const f of obj.figuras || []) if (!fids.has(f.id)) data.figuras.push(f);
      }
      save();
      return { experimentos: data.experimentos.length, notas: data.cuaderno.length, figuras: data.figuras.length };
    },
    get lastError() { return lastError; },
    uid,
    usage() { try { return (localStorage.getItem(KEY) || '').length; } catch (e) { return -1; } }
  };
  LG.store = store;
})(typeof globalThis !== 'undefined' ? globalThis : this);
