'use strict';

/**
 * Utilidades compartidas por las funciones de /api.
 * Sin dependencias externas: solo Node 18+ (fetch global).
 */

var WINDOW_MS = 60 * 1000;
var DEFAULT_MAX = Number(process.env.RATE_LIMIT_PER_MIN || 20);
var hits = new Map();

function clientIp(req) {
  var fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length) return fwd.split(',')[0].trim();
  var real = req.headers['x-real-ip'];
  if (typeof real === 'string' && real.length) return real;
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

// Rate limit en memoria: es por instancia, no global. Suficiente para frenar
// abuso trivial; para producción seria usar Vercel KV / Upstash.
function applyRateLimit(req, res, max) {
  var limit = max || DEFAULT_MAX;
  var now = Date.now();
  var ip = clientIp(req);

  if (hits.size > 5000) {
    hits.forEach(function (value, key) {
      if (now - value.start > WINDOW_MS) hits.delete(key);
    });
  }

  var entry = hits.get(ip);
  if (!entry || now - entry.start > WINDOW_MS) {
    hits.set(ip, { start: now, count: 1 });
    return true;
  }
  entry.count += 1;
  if (entry.count <= limit) return true;

  res.setHeader('Retry-After', String(Math.ceil((WINDOW_MS - (now - entry.start)) / 1000)));
  sendJson(res, 429, {
    success: false,
    mensaje: 'Demasiadas solicitudes. Intenta de nuevo en un minuto.'
  });
  return false;
}

// Orígenes permitidos por CORS. Si ALLOWED_ORIGINS está vacío, solo se aceptan
// llamadas del mismo origen (el navegador las permite sin cabecera CORS).
function applyCors(req, res) {
  var origin = req.headers.origin;
  var list = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(function (s) { return s.trim(); })
    .filter(Boolean);

  if (origin && list.indexOf(origin) !== -1) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function sendJson(res, status, payload) {
  var body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(body);
}

function handlePreflight(req, res) {
  if (req.method !== 'OPTIONS') return false;
  applyCors(req, res);
  res.statusCode = 204;
  res.end();
  return true;
}

function nowIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

module.exports = {
  applyCors: applyCors,
  applyRateLimit: applyRateLimit,
  sendJson: sendJson,
  handlePreflight: handlePreflight,
  clientIp: clientIp,
  nowIsoDate: nowIsoDate
};
