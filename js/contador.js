(function () {
  'use strict';

  var REFRESH_MS = 15 * 60 * 1000;

  var API_BASE = ((window.CIP_CONFIG && window.CIP_CONFIG.API_BASE) || '').replace(/\/+$/, '');
  var ENDPOINT = ((window.CIP_CONFIG && window.CIP_CONFIG.ASISTENCIA_ENDPOINT) || '')
    || (API_BASE ? API_BASE + '/asistencia' : '');

  if (!ENDPOINT) return;

  var contador = document.createElement('aside');
  contador.className = 'cip-contador';
  contador.id = 'cip-contador';
  contador.setAttribute('role', 'status');
  contador.setAttribute('aria-live', 'polite');
  contador.setAttribute('aria-label', 'Registros de atención en el CIP Sucre');
  contador.hidden = true;
  contador.innerHTML = [
    '<span class="cip-contador__dot" aria-hidden="true"></span>',
    '<span class="cip-contador__body">',
    '  <span class="cip-contador__num" id="cip-contador-personas">—</span>',
    '  <span class="cip-contador__label">Registros</span>',
    '  <span class="cip-contador__sub" id="cip-contador-detalle"></span>',
    '</span>'
  ].join('');

  document.body.appendChild(contador);

  var numeroEl = document.getElementById('cip-contador-personas');
  var detalleEl = document.getElementById('cip-contador-detalle');

  function formatear(valor) {
    if (typeof valor !== 'number' || !isFinite(valor)) return '';
    return new Intl.NumberFormat('es-CO').format(valor);
  }

  function normalizarTexto(valor) {
    return String(valor == null ? '' : valor)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function numero(valor) {
    var limpio = String(valor == null ? '' : valor).replace(/[^\d.-]/g, '');
    if (!limpio) return null;
    var n = Number(limpio);
    return isFinite(n) && n >= 0 ? Math.round(n) : null;
  }

  function buscarIndicador(indicadores, predicado) {
    if (!Array.isArray(indicadores)) return null;
    for (var i = 0; i < indicadores.length; i++) {
      var item = indicadores[i];
      if (!item || typeof item !== 'object') continue;
      if (predicado(normalizarTexto(item.Indicador))) {
        var valor = numero(item.Valor);
        if (valor !== null) return valor;
      }
    }
    return null;
  }

  function normalizar(datos) {
    if (!datos || typeof datos !== 'object') return null;

    // Respuesta del proxy /api/asistencia.
    if (typeof datos.personas === 'number') return datos;

    // Respuesta cruda del flujo de Power Automate (modo local directo).
    if (!Array.isArray(datos.indicadores)) return null;

    var eventosLista = Array.isArray(datos.eventos) ? datos.eventos : [];

    var personas = buscarIndicador(datos.indicadores, function (nombre) {
      return nombre.indexOf('personas') !== -1 && nombre.indexOf('sin ') === -1;
    });

    var atenciones = buscarIndicador(datos.indicadores, function (nombre) {
      return nombre.indexOf('total de registros') !== -1;
    });

    var eventos = buscarIndicador(datos.indicadores, function (nombre) {
      return nombre.indexOf('planillas') !== -1 || nombre.indexOf('eventos') !== -1;
    });

    if (eventos === null && eventosLista.length) eventos = eventosLista.length;

    if (atenciones === null) {
      var suma = 0;
      for (var i = 0; i < eventosLista.length; i++) {
        var asistentes = numero(eventosLista[i] && eventosLista[i].Asistentes);
        if (asistentes !== null) suma += asistentes;
      }
      atenciones = suma || null;
    }

    if (personas === null && atenciones === null) return null;

    return {
      personas: personas,
      atenciones: atenciones,
      eventos: eventos,
      actualizado: typeof datos.actualizado === 'string' ? datos.actualizado : null
    };
  }

  function pintar(datos) {
    var limpio = normalizar(datos);
    if (!limpio) return;

    // El contador público muestra el total de registros de atención.
    var registros = typeof limpio.atenciones === 'number'
      ? limpio.atenciones
      : limpio.personas;

    if (typeof registros !== 'number') return;

    numeroEl.textContent = formatear(registros);

    detalleEl.textContent = typeof limpio.eventos === 'number'
      ? formatear(limpio.eventos) + ' eventos'
      : '';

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
