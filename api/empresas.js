'use strict';

/**
 * GET /api/empresas
 *
 * Proxy de solo lectura hacia el flujo de Power Automate del registro
 * empresarial del CIP. La URL firmada vive en EMPRESAS_ENDPOINT y nunca llega
 * al navegador.
 *
 * Devuelve el directorio normalizado:
 *   { total, organizaciones: [...], actualizado }
 */

var http = require('../lib/http');

var ENDPOINT = process.env.EMPRESAS_ENDPOINT || '';
var CACHE_MS = 60 * 1000;
var UPSTREAM_TIMEOUT_MS = 15000;
var MAX_ORGS = 200;

var cache = { at: 0, payload: null };

function texto(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, max);
}

function normalizar(item) {
  if (!item || typeof item !== 'object') return null;

  var nombre = texto(item.nombre, 160);
  if (!nombre) return null;

  return {
    codigo: texto(item.codigo, 40),
    nombre: nombre,
    tipo_usuario: texto(item.tipo_usuario, 60),
    sector: texto(item.sector, 80),
    municipio: texto(item.municipio, 80),
    fecha_registro: texto(item.fecha_registro, 40)
  };
}

function calcular(datos) {
  if (!datos || typeof datos !== 'object') {
    throw new Error('payload inválido');
  }

  // El flujo puede entregar la lista clásica (organizaciones) o solo el
  // conteo del formulario nuevo (respuestas).
  var lista = Array.isArray(datos.organizaciones) ? datos.organizaciones
    : (Array.isArray(datos.respuestas) ? datos.respuestas : null);
  if (lista === null && typeof datos.respuestas !== 'number') {
    throw new Error('sin organizaciones');
  }
  lista = lista || [];

  var salida = [];
  var vistos = new Set();

  for (var i = 0; i < lista.length && salida.length < MAX_ORGS; i++) {
    var organizacion = normalizar(lista[i]);
    if (!organizacion) continue;

    var clave = (organizacion.codigo + '|' + organizacion.nombre).toLowerCase();
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    salida.push(organizacion);
  }

  var total = Number(datos.total_organizaciones);
  if (!Number.isFinite(total)) total = Number(datos.respuestas);
  if (!Number.isFinite(total) || total < salida.length) {
    total = salida.length;
  }

  return {
    total: Math.round(total),
    organizaciones: salida,
    actualizado: typeof datos.generado === 'string'
      ? datos.generado
      : (typeof datos.actualizado === 'string' ? datos.actualizado : null)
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
    console.error('[empresas] falta la variable de entorno EMPRESAS_ENDPOINT');
    return http.sendJson(res, 500, { success: false, mensaje: 'Fuente de empresas no configurada.' });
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
    console.error('[empresas] error:', error && error.message);
    res.setHeader('Cache-Control', 'no-store');
    return http.sendJson(res, 502, {
      success: false,
      mensaje: 'No se pudo consultar el directorio de empresas.'
    });
  }
};
