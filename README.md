# Plataforma de capacitación

Esta copia incluye un [simulador local del CRM de El Águila](docs/simulador-crm.md), disponible con `npm run demo` en backend y frontend. Usa datos ficticios y no conecta WhatsApp; por defecto guarda el estado en memoria y, opcionalmente, lo persiste en MySQL (`CRM_DB_NAME`). El backend requiere Node 24: Node 26 no es compatible con la dependencia actual de `jsonwebtoken`.

Este repositorio contiene una aplicación web dividida en **backend** y **frontend**.

## Backend

- Node.js con Express.
- Usa MySQL como base de datos (ver `Db.sql` para la estructura inicial).
- Las variables de entorno se definen en `backend/.env`.
- Se inicia con:

```bash
cd backend
npm install
node app.js
```

Incluye múltiples rutas bajo `/api`. Se añadió una ruta de chequeo de estado:

```
GET /api/health
```

Retorna un JSON con el estado del servidor.

## Frontend

- Proyecto Angular ubicado en `frontend/plataforma-capacitacion`.
- Para iniciar en modo desarrollo:

```bash
cd frontend/plataforma-capacitacion
npm install
npm start
```

Luego abre `http://localhost:4200/` en el navegador.
