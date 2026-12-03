'use strict';

/**
 * GET /api/disponibilidad
 *
 * Proxy de solo lectura hacia el flujo de Power Automate que devuelve las
 * reservas. La URL firmada vive en la variable de entorno DATOS_ENDPOINT y
 * nunca llega al navegador.
 *
 * Además de ocultar la firma, este endpoint normaliza y limpia los datos:
 *  - descarta filas vacías (espacio "" / fecha 1900-01-00) que genera la lista
 *  - descarta registros que no estén en estado "Confirmado"
 *  - descarta reservas ya terminadas
 *  - elimina duplicados exactos
 */

var http = require('../lib/http');

var ENDPOINT = process.env.DATOS_ENDPOINT || '';
var CACHE_MS = 30 * 1000;
var MAX_RECORDS = 2000;
var UPSTREAM_TIMEOUT_MS = 15000;

var cache = { at: 0, payload: null };

function esFechaValida(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function esHoraValida(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function limpiarTexto(value, max) {
  if (typeof value !== 'string') return '';
  // Quita caracteres de control y recorta longitud.
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, max);
}

function normalizar(item) {
  if (!item || typeof item !== 'object') return null;

  var espacio = limpiarTexto(item.espacio, 120);
  var fechaInicio = limpiarTexto(item.fechaInicio, 10);
  var fechaFin = limpiarTexto(item.fechaFin, 10);
  var horarioInicio = limpiarTexto(item.horarioInicio, 5);
  var horarioFin = limpiarTexto(item.horarioFin, 5);
  var estado = limpiarTexto(item.estado, 40);

  if (!espacio) return null;
  if (estado !== 'Confirmado') return null;
  if (!esFechaValida(fechaInicio) || !esFechaValida(fechaFin)) return null;
  if (!esHoraValida(horarioInicio) || !esHoraValida(horarioFin)) return null;
  if (horarioFin <= horarioInicio) return null;
  if (fechaFin < fechaInicio) return null;

  return {
    espacio: espacio,
    fechaInicio: fechaInicio,
    fechaFin: fechaFin,
    horarioInicio: horarioInicio,
    horarioFin: horarioFin,
    estado: estado
  };
}

async function traerReservas() {
  var respuesta = await fetch(ENDPOINT, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
  });

  if (!respuesta.ok) {
    throw new Error('upstream status ' + respuesta.status);
  }

  var datos = await respuesta.json();
  var lista = Array.isArray(datos) ? datos : (datos && Array.isArray(datos.reservas) ? datos.reservas : null);
  if (lista === null) throw new Error('upstream payload inválido');

  var hoy = http.nowIsoDate();
  var vistos = new Set();
  var salida = [];

  for (var i = 0; i < lista.length && salida.length < MAX_RECORDS; i++) {
    var reserva = normalizar(lista[i]);
    if (!reserva) continue;
    if (reserva.fechaFin < hoy) continue;

    var clave = [
      reserva.espacio,
      reserva.fechaInicio,
      reserva.fechaFin,
      reserva.horarioInicio,
      reserva.horarioFin
    ].join('|');
    if (vistos.has(clave)) continue;
    vistos.add(clave);

    salida.push(reserva);
  }

  salida.sort(function (a, b) {
    return a.fechaInicio.localeCompare(b.fechaInicio) || a.horarioInicio.localeCompare(b.horarioInicio);
  });

  return salida;
}

module.exports = async function handler(req, res) {
  if (http.handlePreflight(req, res)) return;

  http.applyCors(req, res);

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD, OPTIONS');
    return http.sendJson(res, 405, { success: false, mensaje: 'Método no permitido.' });
  }

  if (!ENDPOINT) {
    console.error('[disponibilidad] falta la variable de entorno DATOS_ENDPOINT');
    return http.sendJson(res, 500, { success: false, mensaje: 'Fuente de datos no configurada.' });
  }

  if (!http.applyRateLimit(req, res, 60)) return;

  var ahora = Date.now();
  if (cache.payload && ahora - cache.at < CACHE_MS) {
    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
    return http.sendJson(res, 200, cache.payload);
  }

  try {
    var payload = await traerReservas();
    cache = { at: ahora, payload: payload };
    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
    return http.sendJson(res, 200, payload);
  } catch (error) {
    // Nunca devolvemos detalles del upstream: la URL contiene la firma.
    console.error('[disponibilidad] error:', error && error.message);
    res.setHeader('Cache-Control', 'no-store');
    return http.sendJson(res, 502, {
      success: false,
      mensaje: 'No se pudo consultar la disponibilidad en este momento.'
    });
  }
};
