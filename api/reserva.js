'use strict';

/**
 * POST /api/reserva
 *
 * Proxy de escritura hacia el flujo de Power Automate de reservas. La URL
 * firmada vive en la variable de entorno RESERVA_ENDPOINT.
 *
 * Valida el payload antes de reenviarlo: sin esto, cualquiera podía escribir
 * filas arbitrarias en la lista de SharePoint.
 */

var http = require('../lib/http');

var ENDPOINT = process.env.RESERVA_ENDPOINT || '';
var UPSTREAM_TIMEOUT_MS = 20000;
var MAX_ANIOS_FUTURO = 3;
var MAX_SOLICITUDES_POR_MINUTO = 10;

var RE_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function texto(value, max, min) {
  var limpio = typeof value === 'string'
    ? value.replace(/[\u0000-\u001F\u007F]/g, ' ').trim()
    : '';
  if (limpio.length < (min || 1) || limpio.length > max) return null;
  return limpio;
}

function leerCuerpo(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return Promise.resolve(req.body);
  }
  return new Promise(function (resolve, reject) {
    var trozos = [];
    var longitud = 0;
    req.on('data', function (trozo) {
      longitud += trozo.length;
      if (longitud > 16 * 1024) {
        reject(new Error('payload demasiado grande'));
        req.destroy();
        return;
      }
      trozos.push(trozo);
    });
    req.on('end', function () {
      try {
        resolve(JSON.parse(Buffer.concat(trozos).toString('utf8')));
      } catch (error) {
        reject(new Error('json inválido'));
      }
    });
    req.on('error', reject);
  });
}

function validar(entrada) {
  if (!entrada || typeof entrada !== 'object') return 'Solicitud inválida.';

  var tipoSolicitud = texto(entrada.tipo_solicitud, 120);
  var espacio = texto(entrada.espacio, 120);
  var nombre = texto(entrada.nombreEmpresa, 120, 2);
  var correo = texto(entrada.correo, 160);
  var objetivo = texto(entrada.objetivo, 500, 3);

  if (!tipoSolicitud) return 'Seleccione el tipo de solicitud.';
  if (!espacio) return 'Seleccione un espacio.';
  if (!nombre) return 'Indique el nombre o la empresa.';
  if (!correo || !RE_CORREO.test(correo)) return 'El correo no es válido.';
  if (!objetivo) return 'Describa el objetivo de la reserva.';

  var personas = Number(entrada.personas);
  if (!Number.isInteger(personas) || personas < 1 || personas > 500) {
    return 'El número de personas debe estar entre 1 y 500.';
  }

  var fecha = typeof entrada.fecha === 'string' ? entrada.fecha : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return 'La fecha no es válida.';

  var hoy = http.nowIsoDate();
  var limite = new Date();
  limite.setFullYear(limite.getFullYear() + MAX_ANIOS_FUTURO);
  if (fecha < hoy) return 'No se pueden reservar fechas pasadas.';
  if (fecha > limite.toISOString().slice(0, 10)) return 'La fecha está fuera del rango permitido.';

  var horaInicio = typeof entrada.horaInicio === 'string' ? entrada.horaInicio : '';
  var horaFin = typeof entrada.horaFin === 'string' ? entrada.horaFin : '';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(horaInicio)) return 'La hora de inicio no es válida.';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(horaFin)) return 'La hora de fin no es válida.';
  if (horaFin <= horaInicio) return 'La hora de fin debe ser posterior a la de inicio.';

  return null;
}

function construirPayload(entrada) {
  return {
    tipo_solicitud: texto(entrada.tipo_solicitud, 120),
    espacio: texto(entrada.espacio, 120),
    personas: Number(entrada.personas),
    fecha: entrada.fecha,
    horaInicio: entrada.horaInicio,
    horaFin: entrada.horaFin,
    nombreEmpresa: texto(entrada.nombreEmpresa, 120),
    correo: texto(entrada.correo, 160).toLowerCase(),
    objetivo: texto(entrada.objetivo, 500)
  };
}

module.exports = async function handler(req, res) {
  if (http.handlePreflight(req, res)) return;

  http.applyCors(req, res);

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return http.sendJson(res, 405, { success: false, mensaje: 'Método no permitido.' });
  }

  if (!ENDPOINT) {
    console.error('[reserva] falta la variable de entorno RESERVA_ENDPOINT');
    return http.sendJson(res, 500, { success: false, mensaje: 'El servicio de reservas no está configurado.' });
  }

  if (!http.applyRateLimit(req, res, MAX_SOLICITUDES_POR_MINUTO)) return;

  var entrada;
  try {
    entrada = await leerCuerpo(req);
  } catch (error) {
    return http.sendJson(res, 400, { success: false, mensaje: 'Solicitud inválida.' });
  }

  var errorValidacion = validar(entrada);
  if (errorValidacion) {
    return http.sendJson(res, 400, { success: false, mensaje: errorValidacion });
  }

  try {
    var respuesta = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(construirPayload(entrada)),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
    });

    var cuerpo = null;
    try {
      cuerpo = await respuesta.json();
    } catch (error) {
      cuerpo = null;
    }

    if (!respuesta.ok) {
      console.error('[reserva] upstream status', respuesta.status);
      return http.sendJson(res, 502, {
        success: false,
        mensaje: 'No se pudo registrar la solicitud. Intenta de nuevo en unos minutos.'
      });
    }

    if (cuerpo && cuerpo.success === true) {
      return http.sendJson(res, 200, { success: true });
    }

    return http.sendJson(res, 200, {
      success: false,
      mensaje: (cuerpo && typeof cuerpo.mensaje === 'string')
        ? cuerpo.mensaje.slice(0, 200)
        : 'El servidor rechazó la solicitud.'
    });
  } catch (error) {
    console.error('[reserva] error:', error && error.message);
    return http.sendJson(res, 502, {
      success: false,
      mensaje: 'No se pudo registrar la solicitud. Intenta de nuevo en unos minutos.'
    });
  }
};
