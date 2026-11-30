# Auditoría técnica inicial — CRM para El Águila Sanitarios

**Fecha:** 4 de noviembre de 2026  
**Versión auditada:** commit `d6792da0cb27ead5e51a9be870bc4b9b3dc508df`, anterior a las correcciones del agente principal. Para el estado posterior, ver `trabajo-sobre-auditoria.md`.  
**Repositorio auditado:** copia local de `agusdasilva/web-capacitacion` en `C:\Users\Usuario\Documents\el-aguila-crm`.  
**Alcance:** lectura del código propio de backend y frontend, configuración versionada, esquema SQL y requisitos de continuidad. No se ejecutaron scripts SQL, instalaciones, pruebas ni builds; se excluyeron dependencias y artefactos generados. Este archivo es el único creado por la auditoría.

## Dictamen ejecutivo

La copia es una plataforma de capacitación (exámenes, preguntas, guías, videos, foros y estadísticas), no una base de CRM lista para extender: la búsqueda del código propio no encontró módulos de clientes, conversaciones, WhatsApp ni Xpyme. Lo reutilizable es principalmente infraestructura de arranque (Angular/Express/MySQL), el patrón de JWT/roles y algunas operaciones aisladas. Para cumplir el objetivo se necesita diseñar y construir el dominio CRM; no conviene presentar el estado actual como MVP operativo.

Hay además bloqueos concretos antes de usar esta base incluso como punto de partida desplegable: el `environment.prod.ts` apunta a un dominio de ejemplo; dos métodos de perfil del frontend llaman rutas inexistentes; el login no consulta `activo`, y las credenciales de JWT no se revalidan contra el estado/rol actual de la cuenta. El SQL es un script de desarrollo/capacitación con permisos amplios, DDL no idempotente, tablas duplicadas y un `DELETE` de datos de preguntas; **no ejecutarlo en una base real ni adaptarlo como migración de CRM**.

## Hallazgos priorizados

### Brecha principal de alcance — El esquema y la aplicación no implementan los requisitos del CRM

**Confirmado.** `Db.sql` define `usuarios`, `examenes`, `preguntas`, `respuestas`, `resultados`, `guias`, `videos`, `vistas_video`, `foros`, `respuestas_foro`, `notificaciones` y `guias_vistas` (por ejemplo `Db.sql:4-10`, `Db.sql:16` en adelante y `Db.sql:140-155`). El backend registra rutas de esas mismas áreas en `backend/app.js:18-42`. En los módulos propios no aparecen entidades ni rutas para clientes, conversaciones, mensajes, responsables comerciales, estados, notas, presupuestos o integraciones WhatsApp/Xpyme.

**Impacto:** no existe una bandeja compartida, ficha e historial de cliente ni asignación de conversación que se pueda habilitar mediante configuración. La única notificación hallada es una tabla y CRUD de avisos internos; no es una notificación de mensajes entrantes.

**Dirección:** conservar, si conviene, la base técnica; diseñar el modelo CRM, migraciones nuevas y API/frontend del flujo comercial antes de estimar el trabajo restante. WhatsApp y Xpyme deben quedar como integraciones por evaluar; no hay evidencia de proveedor, webhook, envío/recepción ni API de Xpyme en este repositorio.

### P1 — Las cuentas desactivadas todavía pueden iniciar sesión

**Confirmado.** El borrado lógico modifica `activo` (`backend/routes/usuarios.routes.js:131-139`), pero la consulta de login busca solo por correo (`backend/routes/auth.routes.js:33-45`) y después firma JWT sin incluir/verificar `activo` (`:68-73`). La lista de administración, en cambio, filtra las cuentas activas (`usuarios.routes.js:7-14`), por lo que la intención de estado activo sí está reflejada en el dominio.

**Impacto:** desactivar a un vendedor no revoca su acceso de login. Los JWT previamente emitidos tampoco se invalidan al desactivar una cuenta, cambiarle el rol o cambiar la contraseña: el middleware valida firma/expiración y confía en los claims del token (`backend/middlewares/auth.middleware.js:3-16`, `20-25`) sin consultar al usuario actual. Un token de administrador emitido antes de cambiar/desactivar su cuenta conserva el rol firmado hasta expirar.

**Corrección prioritaria:** exigir `activo = true` al autenticar y validar estado/rol vigente en autorización (o introducir revocación/versionado de sesión). Definir también qué acción invalida sesiones existentes.

### P1 — Endpoints del perfil en Angular no coinciden con Express

**Confirmado.** El backend expone `GET /api/perfil` y `PUT /api/mi-perfil` (`backend/routes/usuarios.routes.js:17-31`, `:59-81`). El frontend añade `/usuarios` a `environment.apiUrl` (`frontend/plataforma-capacitacion/src/app/core/services/usuario.service.ts:11`) y luego solicita `/usuarios/perfil` y `/usuarios/mi-perfil` (`:15-21`), que no están definidos: ambos devuelven 404. Además, `obtenerUsuario(id)` solicita `GET /api/usuarios/:id` (`:41-44`), ruta que tampoco existe en el backend (la única ruta de lectura individual es `/api/perfil`, ligado al usuario del token).

**Impacto:** lectura/edición de perfil y precarga de usuario para edición no funcionarán desde esos métodos. Es un desajuste verificable sin ejecutar la app.

### P1 — El frontend de producción no tiene API configurada para el proyecto

**Confirmado.** `frontend/plataforma-capacitacion/src/environments/environment.prod.ts:1-4` apunta a `https://midominio.com/api` y el comentario pide reemplazarlo. No hay configuración de hosting/origen productivo en el código inspeccionado. El backend escucha en `PORT` o 3000 (`backend/app.js:53-57`) y usa conexión MySQL por variables (`backend/db.js`; plantilla `backend/.env.example`).

**Impacto:** un build de producción consumiría un host de ejemplo. Sigue pendiente definir dominio/subdominio, proxy HTTPS, CORS de origen limitado, secretos y operación del proceso/base. `app.js:14-16` habilita CORS global sin restringir origen; para producción debe configurarse con los orígenes concretos. Si frontend y API se sirven bajo el mismo dominio mediante reverse proxy, `environment.prod.ts` podría usar una ruta relativa como `/api`, sujeta a confirmar la topología final.

### P1 — El archivo SQL no es una migración segura ni un esquema de CRM

**Confirmado por inspección estática; no se ejecutó.** El script crea la base `plataforma_examenes` (`Db.sql:1-2`), crea un usuario y otorga privilegios totales sobre ella (`:12-14`; no se reproduce aquí ningún valor de credencial), declara `videos` dos veces (`:85-92` y `:94-101`), altera tablas con `ADD COLUMN` sin protección de repetición (`:134-138`) y contiene cambios/consultas de prueba, incluido un `DELETE FROM preguntas` (`:158-165`). La segunda declaración de `videos` usa `IF NOT EXISTS`, por lo que no falla: MySQL la omite y conserva la primera definición, que no incluye `descripcion`. La repetición del script sí puede fallar en `CREATE TABLE usuarios` y en los `ALTER TABLE`; además contiene inserciones de datos de ejemplo y un `DELETE`, por lo que no es seguro tratarlo como migración repetible.

**Impacto:** no es repetible ni seguro para despliegue/migración. El usuario/privilegios declarados y los datos iniciales son de capacitación. Mantenerlo separado de los scripts versionados de migración nuevos; retirar cualquier credencial incrustada y rotarla si alguna vez se reutilizó fuera de desarrollo.

### P1 — El cálculo de resultados acepta respuestas incompletas y duplica solicitudes concurrentes

**Confirmado (riesgo del módulo existente de capacitación, no requisito CRM).** El backend acepta el arreglo recibido y crea respuestas por cada elemento sin validar que todas las preguntas pertenezcan al examen declarado (`backend/routes/respuestas.routes.js:7-38`). Luego calcula la nota sobre las respuestas que existan (`backend/routes/resultados.routes.js:47-64`), sin comprobar que se contestaron todas las preguntas ni que cada una aparezca exactamente una vez. La comprobación de resultado previo y la inserción están separadas sin transacción/índice único visible en `Db.sql:110-122`, así que solicitudes simultáneas pueden superar la comprobación.

**Impacto:** permite notas basadas en una muestra parcial y carreras de resultados duplicados. No afecta directamente al CRM, pero refleja que las operaciones transaccionales del repo requieren rediseño y pruebas antes de reutilizarlas para mensajes/asignaciones.

### P2 — El bloqueo de login no es fiable entre instancias y permite enumerar cuentas

**Confirmado.** El contador `intentosFallidos` está en memoria del proceso (`backend/routes/auth.routes.js:9-12`); solo aumenta para contraseñas incorrectas de cuentas existentes (`:38-60`), y el mensaje diferencia “usuario no encontrado” de “contraseña incorrecta” (`:38-60`). Reiniciar o escalar backend reinicia el contador por proceso; consultas repetidas a emails inexistentes no lo activan.

**Impacto:** control de fuerza bruta inconsistente y señales para enumerar usuarios. Para acceso real de vendedores, aplicar limitación compartida por IP/cuenta y mensajes de autenticación uniformes, más controles de auditoría.

### P2 — Pantalla de notificaciones todavía es un placeholder

**Confirmado.** Existe un router con consulta del propio usuario, alta de admin y marcar/borrar notificaciones (`backend/routes/notificaciones.routes.js:6-79`), pero `backend/app.js:18-42` no lo importa ni lo monta. Por eso esas rutas no se exponen en la aplicación. En el frontend, el HTML solo muestra `listado-notificaciones works!` (`frontend/plataforma-capacitacion/src/app/features/notificaciones/pages/listado-notificaciones/listado-notificaciones.component.html:1`), el componente no tiene lógica (`.../listado-notificaciones.component.ts`) y su módulo no declara rutas (`frontend/plataforma-capacitacion/src/app/features/notificaciones/notificaciones-routing.module.ts:4-8`). No se encontró servicio Angular, polling, SSE o WebSocket.

**Impacto:** aunque existe código CRUD parcial, su router no está montado, así que la API no está disponible; tampoco hay interfaz ni entrega en tiempo real. No debe confundirse con bandeja de WhatsApp o notificaciones de mensajes.

## Autorización y acceso a datos

- **Patrón de autorización observado en handlers:** varias lecturas/escrituras personales usan `req.usuario.id` del JWT, no un ID arbitrario. Ejemplos: perfil (`usuarios.routes.js:18-22`), resultados propios (`backend/routes/resultados.routes.js:7-21`), notificaciones (`notificaciones.routes.js:7-19`, `:43-78`) y vistas de guías (`guias_vistas.routes.js:27-43`). El router de notificaciones no está montado actualmente; las operaciones administrativas de routers montados aplican `soloAdmins` en la mayoría de rutas de mantenimiento.
- **Límite importante:** esta separación no corrige sesiones de usuarios inactivos/roles antiguos descritas arriba. El rol vive en claims del JWT de dos horas (`auth.routes.js:68-73`; middleware `auth.middleware.js:12-24`).
- **Frontend:** `AuthGuard` acepta la mera presencia de token; `AdminGuard` lee el rol del payload, así que la navegación es solo conveniencia visual y no sustituye la autorización backend. El token se almacena en `localStorage` (`frontend/plataforma-capacitacion/src/app/core/services/token.service.ts:8-21`), accesible para JavaScript de la página; para un CRM con datos personales conviene evaluar mitigación XSS y estrategia de sesión antes de producción.
- **Desajuste adicional:** las rutas de usuario listan activos para admin pero no hay endpoint backend `GET /api/usuarios/:id`, aunque el servicio lo llama (detallado arriba).

**Correcciones acotadas sugeridas para la base de capacitación:** filtrar login por `activo` y hacer que las solicitudes protegidas consulten el estado y rol actuales; acordar si revocar JWT en desactivación/cambio de clave. Alinear URLs de perfil y decidir/implementar lectura de usuario por ID con autorización admin. Montar el router de notificaciones en `app.js` solo si se desea exponerlo. Si frontend y API van bajo un mismo origen con proxy, configurar la API de producción como `/api`; documentar proxy, HTTPS, origen CORS y gestión de proceso/secretos antes del despliegue. No se editaron estos archivos: son recomendaciones para el agente principal.

## Inventario reutilizable

| Área | Estado observado | Reutilización razonable |
|---|---|---|
| Angular 19 | SPA modular con lazy loading y guards (`frontend/plataforma-capacitacion/src/app/app-routing.module.ts`) | Base visual/estructura, tras retirar o reemplazar pantallas de capacitación. |
| Express 5 + MySQL | Express monta routers bajo `/api`; `mysql2` usa conexión única en `backend/db.js` | Arranque y consultas parametrizadas como referencia. No equivale a arquitectura CRM completa. |
| Auth | bcrypt, JWT de 2 h, roles `admin`/`vendedor`, middleware | Patrón inicial a reforzar con ciclo de vida de cuenta/sesión y validación de entradas. |
| Usuarios | alta, edición, soft-delete y perfil; ver `backend/routes/usuarios.routes.js` | Referencia parcial para cuentas vendedor; revisar contrato API y gestión de altas/desactivación. |
| Notificaciones | tabla y router CRUD parcial no montado; pantalla placeholder | Puede inspirar avisos internos; antes hay que montar la API y construir UI; sin entrega activa ni eventos de WhatsApp. |
| Modelo de datos | dominio de aprendizaje, sin clientes ni conversación | No reutilizar como esquema de CRM. Diseñar migraciones CRM aparte. |

## Requisitos: cobertura actual

| Requisito expresado | Cobertura en la copia | Evidencia / brecha |
|---|---|---|
| Cuenta individual para cada vendedor | Parcial | Usuario/email/contraseña y rol; problemas con activo, sesión y perfil. |
| Bandeja compartida de WhatsApp | No implementado | No hay endpoints, modelos ni conexión de WhatsApp encontrados. |
| Cliente identificado por teléfono y ficha | No implementado | No existe modelo/ruta de cliente. |
| Responsable por conversación | No implementado | No existe conversación/asignación. |
| Historial visible por equipo | No implementado | No hay mensajes ni permisos de historial comercial. |
| Estados comerciales y notas | No implementado | Sin entidades/campos/rutas CRM. |
| Responder usando número comercial | No implementado | Ninguna integración WhatsApp; número/proveedor tampoco confirmados en requisitos. |
| Evaluar integración Xpyme | Pendiente externo | El código no contiene integración; la disponibilidad de API/datos requeridos no está confirmada. |

## Pruebas y alcance de esta auditoría

- **Por esta auditoría:** no se ejecutaron instalaciones, pruebas, build ni SQL. **Complemento reportado por el agente principal en paralelo:** build de producción Angular pasó; en las pruebas ChromeHeadless, 7 pasaron y 2 fallaron (`ListadoGuiasComponent` e `HistorialGuiasComponent`, por importarlos como standalone aunque no lo son). La sintaxis de 16 archivos de backend pasó. `/api/health` respondió HTTP 200 bajo Node v24.22.1, sin base de datos; esto valida disponibilidad HTTP de health, no conectividad DB. El arranque bajo Node v26.5 falló al cargar `jsonwebtoken` con `Cannot read properties of undefined (reading prototype)`; queda pendiente revisar compatibilidad/dependencia transitiva, sin atribuirlo como defecto confirmado del código propio. El principal no encontró MySQL/mysqld/Docker en PATH, por lo que no hubo validación contra base real.
- Backend: `backend/package.json:5-7` tiene un script `test` que solo imprime que no hay tests y termina con error. No existe suite funcional de backend indicada por ese script.
- Frontend: el paquete declara `ng test` (`frontend/plataforma-capacitacion/package.json:4-10`) y se localizaron 9 archivos `.spec.ts`. Son tests del frontend existente de capacitación; no prueban CRM ni endpoints de backend. Según el resultado paralelo del principal, 7 pasan y 2 fallan por las importaciones no standalone indicadas arriba.
- Verificación realizada en esta revisión: inspección estática y comparación de nombres/métodos de rutas frontend-backend, sin ejecución.

## Plan recomendado

1. **Antes de desplegar o invitar vendedores:** sustituir `environment.prod.ts` por configuración real segura; definir dominio/HTTPS/proxy/CORS; fijar secretos por entorno; restringir/revisar permisos de DB; retirar credenciales del SQL; no ejecutar `Db.sql` en una base no descartable.
2. **Endurecer la base de usuarios:** login solo para `activo`; revalidar cuenta y rol en backend o incorporar revocación/versionado; corregir rutas perfil y lectura de usuario; validar rol/email/campos y cubrir desactivaciones/cambios de permisos.
3. **Acordar alcance del CRM:** reglas de quién puede responder, asignación y reasignación, estados, datos mínimos de ficha y conservación del historial; definir política de notas y auditoría.
4. **Diseñar primero las entidades y API CRM:** clientes, conversaciones, mensajes/eventos, asignaciones, estados, notas y auditoría; constraints e índices por teléfono/fecha/estado/responsable; operaciones atómicas para asignaciones y recepción idempotente de eventos.
5. **Elegir canal WhatsApp tras confirmar número/proveedor y requisitos**; diseñar webhooks, firma/verificación, reintentos, deduplicación, plantillas y salida usando la integración admitida. Nada de ello está presente hoy.
6. **Investigar Xpyme con el proveedor/empresa:** versión y módulos, API/exportaciones, datos fuente, lectura/escritura y reglas de duplicados. Mantenerlo fuera del MVP hasta validar conectividad y alcance.
7. **Añadir cobertura enfocada al nuevo dominio:** autorización de vendedores entre sí, visibilidad del historial compartido, asignación concurrente, ingestión duplicada de mensajes, permisos, validación/privacidad y recuperación ante fallos. Completar tests existentes de frontend solo cuando el agente principal implemente los cambios.

## Pendiente de confirmación

- Entorno real de despliegue, dominio, proveedor de hosting y límites del plan.
- Número comercial, modalidad/proveedor WhatsApp, volumen y reglas de respuesta concurrente.
- Cantidad de vendedores y permisos para ver/responder/reasignar.
- Versión de Xpyme y mecanismo de integración disponible.
- Los hallazgos de lógica de exámenes están confirmados por código, pero se separan como deuda de la app fuente, no como requisitos del CRM.




