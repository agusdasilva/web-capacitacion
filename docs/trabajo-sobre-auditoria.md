# Trabajo sobre el informe de Luna

Fecha: 4 de noviembre de 2026.

Repositorio de origen: https://github.com/agusdasilva/web-capacitacion. Base revisada: `d6792da0cb27ead5e51a9be870bc4b9b3dc508df`.

La copia de trabajo está en `C:\Users\Usuario\Documents\el-aguila-crm`, rama `codex/crm-base-review`. Las correcciones son locales; no se publicaron ni se enviaron al repositorio remoto. Esta aplicación corresponde a El Águila Sanitarios.

## Resultado

Luna revisó el código propio y redactó `auditoria-luna.md`. El agente principal contrastó sus hallazgos, corrigió una interpretación del SQL y realizó las verificaciones de ejecución. El informe de Luna describe el estado original; este documento registra los cambios posteriores.

La conclusión es conservar la estructura Angular/Express/MySQL y la administración de usuarios como punto de partida. El dominio comercial debe desarrollarse: clientes, conversaciones, mensajes, responsables, estados y notas. Varias secciones de capacitación son componentes vacíos; el nombre de un módulo no demuestra que una función esté terminada.

## Correcciones aplicadas

| Hallazgo | Cambio local | Verificación |
|---|---|---|
| Una cuenta desactivada podía ingresar | El login exige una cuenta activa antes de emitir JWT | Prueba de login inactivo con contraseña correcta |
| Un JWT conservaba permisos anteriores | Cada petición autenticada consulta el usuario activo y su rol vigente; tokens inválidos/vencidos devuelven 401 | Pruebas de desactivación posterior al login, eliminación de cuenta y degradación de administrador |
| Validación insuficiente en autenticación | Cabecera Bearer válida, JWT HS256 e ID entero positivo; login valida tipos y usa mensaje uniforme y comparación bcrypt para cuentas activas, inactivas e inexistentes | Pruebas de token mal firmado, expirado y sin ID válido; entradas no textuales y ejecución de bcrypt en los tres casos |
| Perfil Angular apuntaba a rutas inexistentes | Se usan `/api/perfil` y `/api/mi-perfil` | Dos pruebas HTTP del servicio Angular |
| Edición de usuario no podía precargar los datos | Se agregó `GET /api/usuarios/:id`, restringido a administradores y sin hash de contraseña | Pruebas de administrador, vendedor, ID inválido y cuenta inexistente |
| Roles/ID administrativos insuficientemente validados | Solo se admiten roles `admin` y `vendedor`; lectura, edición y desactivación validan ID entero positivo | Pruebas de rol desconocido y de ID inválido |
| Router de notificaciones sin montar | Se registró bajo `/api` | Prueba HTTP de sesión obligatoria y consulta del usuario autenticado |
| Producción apuntaba a un dominio de ejemplo | API relativa `/api` | Build de producción; requiere un proxy de hosting que dirija esa ruta a Express |
| Dos pruebas de guías mal configuradas | Se declararon los componentes no standalone y se agregaron dependencias de prueba | Suite completa de Angular |
| Backend sin suite ejecutable | App exportable sin abrir puerto al importarla, comandos `start`/`test` y pruebas de acceso | 16 pruebas HTTP con base simulada (`test/access.test.js`; desde entonces `npm test` también corre las del simulador, 35 en total, ver `simulador-crm.md`) |

La desactivación y el cambio de rol tienen efecto en la siguiente petición. Las operaciones ya iniciadas no se cancelan. El cambio de contraseña todavía no revoca todos los JWT previos.

Luna realizó una segunda revisión de los cambios y de las pruebas. Señaló la diferencia temporal del login al omitir bcrypt en cuentas no disponibles; se agregó la comparación con hash ficticio y una prueba determinista. Revisó esa mitigación sin objeciones nuevas. Los flujos actuales generan hashes con costo 10; falta comprobar si una base existente contiene hashes de otro costo, que podrían conservar diferencias de tiempo.

Montar el router de notificaciones permite usar sus endpoints; su pantalla sigue pendiente. Corregir los endpoints de perfil no implementa la pantalla de perfil, que también sigue vacía.

## Verificaciones ejecutadas

- Frontend: instalación reproducible con `npm ci --ignore-scripts --no-audit --no-fund`.
- Estado original: build de producción correcto; suite Angular con 7 pruebas aprobadas y 2 fallidas por configuración de los componentes de guías.
- Después de los cambios: `npm test -- --watch=false --browsers=ChromeHeadless`, **11/11 aprobadas** en Chrome Headless.
- Después de los cambios: `npm run build -- --configuration production`, **correcto**.
- Backend: **16/16 pruebas HTTP aprobadas** (corresponden a `test/access.test.js`; desde entonces `npm test` también ejecuta las del simulador, 35 en total, ver `simulador-crm.md`), ejecutadas con Node **24.22.1**. Usan Express, bcrypt y JWT reales, y un doble de base de datos en memoria. No ejecutan SQL ni acreditan conectividad/migraciones MySQL.
- Backend original: sintaxis correcta en 16 archivos de aplicación; arranque y `/api/health` con respuesta 200 usando Node 24.22.1, sin comprobar base de datos.
- `git diff --check`: correcto al cierre de las correcciones.

## Cómo repetir las verificaciones

Desde `frontend/plataforma-capacitacion`:

```powershell
$env:CHROME_BIN = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
npm test -- --watch=false --browsers=ChromeHeadless
npm run build -- --configuration production
```

Desde `backend`, con Node 24 seleccionado en el entorno:

```powershell
npm test
```

En esta máquina el Node predeterminado es 26.5.0. La dependencia de JWT versionada en el repositorio falla al cargar en ese runtime con `Cannot read properties of undefined (reading 'prototype')`. Se usó el Node 24.22.1 incluido en el runtime local de Codex:

```powershell
& 'C:\Program Files\WindowsApps\OpenAI.CodexPrimaryRuntime.v26-1030-493-0_26.1030.493.0_x64__3k8sg7r9htsxt\dependencies\node\bin\node.exe' --test test/access.test.js
```

La ubicación del runtime de Codex puede cambiar. No se actualizaron dependencias ni se modificó el Node global. Antes de alojar la aplicación se debe fijar y reproducir una versión compatible.

Desde el 30/11/2026 el backend también corre en Node 26 (ver `docs/simulador-crm.md`).

## Límites y pendientes

No se identificó una instalación local disponible de MySQL/MariaDB en PATH, servicios o ubicaciones habituales. No se abrió una base de catálogo, no se ejecutó `Db.sql` ni se modificaron datos reales. `/api/health` solo confirma el proceso HTTP; no acredita que MySQL funcione.

No se verificaron hosting, HTTPS, funcionamiento integral en navegador con usuarios reales, WhatsApp ni Xpyme. La API relativa de producción requiere servir la aplicación y el proxy `/api` bajo el mismo origen, conservando el prefijo que espera Express. No se desplegó esta configuración.

Persisten tareas de endurecimiento y operación: limitación de intentos de login compartida/normalizada y con limpieza de entradas, revocación de sesiones al cambiar contraseña, validación de entradas del resto de la API, gestión segura de secretos, CORS para orígenes aprobados, pool/reconexión MySQL, logs y copias de seguridad. Los guards del frontend todavía leen el token local; la autorización efectiva la aplica el backend. Los defectos del cálculo de exámenes del informe no se tocaron en este alcance.

El SQL original conserva operaciones de prueba y una credencial de desarrollo incrustada; no se reproduce aquí ni se da por válida en producción. Sus dos creaciones de `videos` usan `IF NOT EXISTS`: la segunda se omite, por lo que no incorpora `descripcion`. Se necesitan migraciones nuevas para el CRM; no ejecutar ese archivo como migración.

## Siguiente entrega recomendada

1. Preparar una base MySQL de desarrollo vacía y migraciones revisables de usuarios/clientes/conversaciones/mensajes/notas. No importar bases de Hausag ni ejecutar el SQL de pruebas original.
2. Conectar y comprobar altas, edición, login y desactivación contra esa base real.
3. Construir el primer recorrido CRM con datos ficticios: dos vendedores ven una consulta, uno la toma de forma atómica y ambos pueden consultar su historial.
4. Definir quién puede responder y reasignar, los estados y los datos mínimos de cliente.
5. Confirmar número y modalidad de WhatsApp para integrar mensajes reales. Investigar versión/acceso de Xpyme en paralelo antes de diseñar su sincronización.

Esta revisión mejora la base; todavía no constituye un CRM operativo ni una autorización de despliegue.
