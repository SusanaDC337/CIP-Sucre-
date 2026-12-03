'use strict';

/**
 * GET /api/asistencia
 *
 * Proxy de solo lectura hacia el flujo de Power Automate que devuelve los
 * indicadores de asistencia del CIP. La URL firmada vive en la variable de
 * entorno ASISTENCIA_ENDPOINT y nunca llega al navegador.
 *
 * Devuelve únicamente los números que necesita el contador público:
 *   { personas, atenciones, eventos, actualizado }
 */

var http = require('../lib/http');

var ENDPOINT = process.env.ASISTENCIA_ENDPOINT || '';
var CACHE_MS = 60 * 1000;
var UPSTREAM_TIMEOUT_MS = 15000;

var cache = { at: 0, payload: null };

function normalizarTexto(value) {
  return String(value == null ? '' : value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function numero(value) {
  if (value == null) return null;
  var limpio = String(value).replace(/[^\d.-]/g, '');
  if (!limpio) return null;
  var n = Number(limpio);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}

function buscarIndicador(indicadores, predicado) {
  if (!Array.isArray(indicadores)) return null;
  for (var i = 0; i < indicadores.length; i++) {
    var item = indicadores[i];
    if (!item || typeof item !== 'object') continue;
    var nombre = normalizarTexto(item.Indicador);
    if (predicado(nombre)) {
      var valor = numero(item.Valor);
      if (valor !== null) return valor;
    }
  }
  return null;
}

function calcular(datos) {
  if (!datos || typeof datos !== 'object') {
    throw new Error('payload inválido');
  }

  var indicadores = datos.indicadores;
  var eventosLista = Array.isArray(datos.eventos) ? datos.eventos : [];

  var personas = buscarIndicador(indicadores, function (nombre) {
    return nombre.indexOf('personas') !== -1 && nombre.indexOf('sin ') === -1;
  });

  var atenciones = buscarIndicador(indicadores, function (nombre) {
    return nombre.indexOf('total de registros') !== -1;
  });

  var eventos = buscarIndicador(indicadores, function (nombre) {
    return nombre.indexOf('planillas') !== -1 || nombre.indexOf('eventos') !== -1;
  });

  var sinIdentificacion = buscarIndicador(indicadores, function (nombre) {
    return nombre.indexOf('sin ') !== -1 && nombre.indexOf('identificacion') !== -1;
  });

  // Respaldo por si el flujo deja de exponer el indicador de eventos.
  if (eventos === null && eventosLista.length) {
    eventos = eventosLista.length;
  }

  // Respaldo por si falta el total de registros: suma la columna Asistentes.
  if (atenciones === null) {
    var suma = 0;
    for (var i = 0; i < eventosLista.length; i++) {
      var asistentes = numero(eventosLista[i] && eventosLista[i].Asistentes);
      if (asistentes !== null) suma += asistentes;
    }
    atenciones = suma || null;
  }

  if (personas === null && atenciones === null) {
    throw new Error('sin indicadores utilizables');
  }

  return {
    personas: personas,
    atenciones: atenciones,
    eventos: eventos,
    sinIdentificacion: sinIdentificacion,
    actualizado: typeof datos.actualizado === 'string' ? datos.actualizado : null
  };
}

module.exports = async function handler(req, res) {
  if (http.handlePreflight(req, res)) return;

  http.applyCors(req, res);

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD, OPTIONS');
    return http.sendJson(res, 405, { success: false, mensaje: 'Método no permitido.' });
  }

  if (!ENDPOINT) {
    console.error('[asistencia] falta la variable de entorno ASISTENCIA_ENDPOINT');
    return http.sendJson(res, 500, { success: false, mensaje: 'Fuente de asistencia no configurada.' });
  }

  if (!http.applyRateLimit(req, res, 60)) return;

  var ahora = Date.now();
  if (cache.payload && ahora - cache.at < CACHE_MS) {
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=120');
    return http.sendJson(res, 200, cache.payload);
  }

  try {
    var respuesta = await fetch(ENDPOINT, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
    });

    if (!respuesta.ok) {
      throw new Error('upstream status ' + respuesta.status);
    }

    var datos = await respuesta.json();
    var payload = calcular(datos);

    cache = { at: ahora, payload: payload };
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=120');
    return http.sendJson(res, 200, payload);
  } catch (error) {
    // Nunca devolvemos detalles del upstream: la URL contiene la firma.
    console.error('[asistencia] error:', error && error.message);
    res.setHeader('Cache-Control', 'no-store');
    return http.sendJson(res, 502, {
      success: false,
      mensaje: 'No se pudo consultar el contador de asistencia.'
    });
  }
};
