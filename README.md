# CIP Sucre — Sitio web

Sitio estático del Centro de Innovación y Productividad de Sucre (Oficina de
Innovación, Tecnología y Competitividad — Gobernación de Sucre).

- `index.html`: landing institucional.
- `reserva.html`: agenda de espacios con disponibilidad en vivo y formulario de solicitud.
- `config.js`: configuración pública (sin secretos).
- `api/`: proxy serverless hacia los flujos de Power Automate.
- `lib/http.js`: utilidades compartidas del proxy (CORS, rate limit, respuestas JSON).

## Variables de entorno

Las URLs de Power Automate llevan un parámetro `sig` que **no puede viajar al
navegador**. Viven únicamente como variables de entorno del proxy.

1. Copiar `.env.example` a `.env`.
2. Completar `DATOS_ENDPOINT`, `RESERVA_ENDPOINT` y `ALLOWED_ORIGINS`.

| Variable | Uso |
|---|---|
| `DATOS_ENDPOINT` | Flujo GET que devuelve las reservas |
| `RESERVA_ENDPOINT` | Flujo POST que registra una reserva |
| `ASISTENCIA_ENDPOINT` | Flujo GET con los indicadores de personas atendidas |
| `EMPRESAS_ENDPOINT` | Flujo GET con el registro empresarial del CIP |
| `ALLOWED_ORIGINS` | Orígenes autorizados por CORS, separados por coma |
| `RATE_LIMIT_PER_MIN` | Límite por IP y por minuto (por defecto 20) |

Nunca commitear `.env`: ya está en `.gitignore`.

## Desarrollo local

`reserva.html` funciona en dos modos:

1. **Directo** — si existe `config.local.js` (no versionado), usa las URLs
   firmadas de Power Automate tal cual. Es lo que permite levantar el sitio con
   cualquier servidor estático:

   ```bash
   python3 -m http.server 8081
   ```

2. **Proxy** — si `config.local.js` no existe, cae en `/api`, que necesita un
   runtime Node. Es el modo de producción.

El archivo `config.local.js` contiene las firmas: **está en `.gitignore` y no se
despliega**. Nunca lo subas al repositorio.

## Demo en GitHub Pages (sin backend)

`config.pages.js` contiene las URLs firmadas y se carga después de `config.js`
en `index.html` y `reserva.html`. Permite que la demo de GitHub Pages funcione
sin las funciones `/api`.

**Advertencia:** ese archivo es público. Cualquiera puede leer las firmas y
llamar directamente a los flujos de Power Automate. Usarlo solo para demos y
rotar las firmas al terminar.

## Deploy

El sitio necesita un host que ejecute las funciones de `api/` para producción.
**GitHub Pages no ejecuta `/api`**: solo sirve la demo estática usando
`config.pages.js`, y `/api/*` devolvería 404.

Con Vercel alcanza con importar el repositorio: sirve los `.html` como
estáticos y publica `api/*.js` como funciones Node automáticamente.

```
vercel            # preview
vercel --prod     # producción
```

Recordar cargar las variables de entorno en el panel del proyecto.

## Contrato del proxy

`GET /api/disponibilidad` → array de reservas confirmadas y futuras:

```json
[
  {
    "espacio": "Laboratorio de Productividad",
    "fechaInicio": "2026-11-20",
    "fechaFin": "2026-11-20",
    "horarioInicio": "08:00",
    "horarioFin": "12:00",
    "estado": "Confirmado"
  }
]
```

El proxy descarta filas vacías, registros no confirmados, reservas pasadas y
duplicados exactos.

`POST /api/reserva` → `{ "success": true }` o `{ "success": false, "mensaje": "..." }`.

`GET /api/asistencia` → indicadores del contador público:

```json
{
  "personas": 419,
  "atenciones": 596,
  "eventos": 81,
  "sinIdentificacion": 14,
  "actualizado": "2026-12-02T20:14:41.4843509Z"
}
```

`GET /api/empresas` → directorio del registro empresarial:

```json
{
  "total": 25,
  "organizaciones": [
    {
      "codigo": "ORG - 2026 - 001",
      "nombre": "ALLCOM: Ideas de Conectan Territorios",
      "tipo_usuario": "Empresa",
      "sector": "Servicios",
      "municipio": "Sincelejo (Capital)",
      "fecha_registro": "7/29/2026"
    }
  ],
  "actualizado": "2026-12-02T21:20:40.156Z"
}
```

Campos: `tipo_solicitud`, `espacio`, `personas`, `fecha`, `horaInicio`,
`horaFin`, `nombreEmpresa`, `correo`, `objetivo`.

## Pendientes conocidos

- **Rotar las firmas de Power Automate.** Las `sig` anteriores estuvieron
  expuestas en `config.js` y quedaron en el historial de git. El proxy no las
  vuelve secretas de forma retroactiva.
- **Licencia Power Automate Premium de prueba**: vence aproximadamente el
  2026-12-05. Después de esa fecha la disponibilidad deja de actualizarse.
- **Calidad de datos del flujo**: la lista arrastra filas vacías y duplicados.
  El proxy los filtra, pero conviene corregirlo en el origen (`fechaFin >= hoy`,
  sin filas en blanco, deduplicar).
