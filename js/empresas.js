(function () {
  'use strict';

  var REFRESH_MS = 15 * 60 * 1000;

  var API_BASE = ((window.CIP_CONFIG && window.CIP_CONFIG.API_BASE) || '').replace(/\/+$/, '');
  var ENDPOINT = ((window.CIP_CONFIG && window.CIP_CONFIG.EMPRESAS_ENDPOINT) || '')
    || (API_BASE ? API_BASE + '/empresas' : '');

  if (!ENDPOINT) return;

  var contador = document.createElement('aside');
  contador.className = 'cip-contador cip-contador--empresas';
  contador.id = 'cip-contador-empresas';
  contador.setAttribute('role', 'status');
  contador.setAttribute('aria-live', 'polite');
  contador.setAttribute('aria-label', 'Empresas registradas en el CIP Sucre');
  contador.hidden = true;
  contador.innerHTML = [
    '<span class="cip-contador__dot" aria-hidden="true"></span>',
    '<span class="cip-contador__body">',
    '  <span class="cip-contador__num" id="cip-empresas-total">—</span>',
    '  <span class="cip-contador__label">Empresas</span>',
    '  <span class="cip-contador__sub">Banco de Empresas</span>',
    '</span>'
  ].join('');

  document.body.appendChild(contador);

  var numeroEl = document.getElementById('cip-empresas-total');

  function formatear(valor) {
    return new Intl.NumberFormat('es-CO').format(valor);
  }

  function normalizar(datos) {
    if (!datos || typeof datos !== 'object') return null;

    var lista = Array.isArray(datos.organizaciones) ? datos.organizaciones : [];
    var total = Number(datos.total != null ? datos.total : datos.total_organizaciones);

    // El flujo nuevo entrega el conteo en "respuestas" (número o lista).
    if (!isFinite(total) || total < 0) {
      total = typeof datos.respuestas === 'number'
        ? datos.respuestas
        : (Array.isArray(datos.respuestas) ? datos.respuestas.length : lista.length);
    }
    if (!isFinite(total) || total < 0) return null;

    return { total: Math.round(total) };
  }

  function pintar(datos) {
    var limpio = normalizar(datos);
    if (!limpio) return;

    numeroEl.textContent = formatear(limpio.total);
    contador.hidden = false;
  }

  function cargar() {
    fetch(ENDPOINT, {
      headers: { Accept: 'application/json' },
      cache: 'no-store'
    })
      .then(function (respuesta) {
        if (!respuesta.ok) throw new Error('HTTP ' + respuesta.status);
        return respuesta.json();
      })
      .then(pintar)
      .catch(function () {
        // Si falla, se conserva el último valor visible o queda oculto.
      });
  }

  cargar();
  setInterval(cargar, REFRESH_MS);
})();
