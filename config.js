/*
 * Configuración pública del sitio.
 *
 * IMPORTANTE: este archivo se sirve al navegador tal cual. No debe contener
 * credenciales, firmas ni URLs firmadas de Power Automate.
 *
 * Las firmas (parámetro `sig`) viven como variables de entorno del proxy en
 * /api: DATOS_ENDPOINT y RESERVA_ENDPOINT. Ver README.md.
 */
window.CIP_CONFIG = {
  // Base del proxy. Si el sitio y el proxy viven en el mismo dominio, dejar "/api".
  API_BASE: "/api"
};
