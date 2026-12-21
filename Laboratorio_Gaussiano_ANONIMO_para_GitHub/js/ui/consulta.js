/* Guía de consulta: enlaces de interfaz; motor matemático intacto. */
(function(){
  'use strict';
  document.getElementById('btn-guia').onclick = () => document.querySelector('[data-sec="guia"]').click();
  document.querySelectorAll('[data-consulta-preset]').forEach(button => button.addEventListener('click', () => {
    if (!window.LG || !LG.app || !LG.app.consultaPreset) return;
    LG.app.consultaPreset(Number(button.dataset.consultaPreset), button.dataset.consultaMode || 'antes');
  }));
  document.getElementById('consulta-before').onclick = () => LG.app.consultaMode('antes');
  document.getElementById('consulta-after').onclick = () => LG.app.consultaMode('despues');
})();
