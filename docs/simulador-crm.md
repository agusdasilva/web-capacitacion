# Simulador CRM — El Águila Sanitarios

Actualizado el 30 de noviembre de 2026.

Primera versión local para probar la atención comercial con consultas ficticias. Se abre en **http://127.0.0.1:4200/crm-demo**.

## Qué permite probar

- Bandeja compartida, búsqueda por cliente/interés/empresa y filtros de casos propios o sin asignar.
- Perfiles ficticios elegibles desde el menú de perfil. Los permisos de cada perfil se aplican en la interfaz y en el servidor local. Las cuentas comerciales quedan para una etapa posterior.
- Tomar una conversación. Si dos vendedores intentan tomarla a la vez, uno recibe un conflicto. Con MySQL, la decisión queda protegida por una transacción.
- Consultar el historial, cambiar estados y asignar responsables según el rol. El responsable atiende el chat desde el simulador.
- Respuestas simuladas con autor y hora. Ningún mensaje se envía fuera del simulador.
- Ficha editable con nombre, tipo, empresa, localidad e intereses. Si otro vendedor guardó una versión nueva, el sistema rechaza una edición desactualizada y permite recargar la ficha.
- Notas internas separadas de los mensajes del cliente y visibles para los perfiles con acceso al caso.
- Simular una entrada en un hilo existente o crear un contacto ficticio, usando identificadores `DEMO-001`, `DEMO-004`, etc. No admite un teléfono real como identificador del simulador.
- Restaurar los tres ejemplos iniciales con confirmación dentro de la pantalla.

## Roles de prueba

| Rol | Permisos en la demo |
| --- | --- |
| Administrador · Sofía | Accede a toda la bandeja, asigna responsables, cambia estados y puede restaurar los ejemplos. |
| Gerente · Gabriel | Supervisa toda la bandeja, asigna responsables y cambia estados. |
| Vendedor · Ana, Martín y Lucía | Ve la bandeja, toma chats libres y responde o cambia el estado de los que tiene asignados. Puede editar fichas y agregar notas. |
| Expedición · Valeria | Consulta el historial y la ficha de las ventas en estado «Ganada» y agrega notas internas. |

Administrador y Gerente también pueden tomar un chat y responder cuando quedan como responsables. El perfil se elige por pestaña para probar las funciones de cada rol.

## Cómo iniciarlo de nuevo

En esta PC, MySQL y la configuración privada de la demo quedaron en `%LOCALAPPDATA%\ElAguilaCRM`. Si MySQL está detenido, iniciarlo en una terminal:

```powershell
$crmLocal = Join-Path $env:LOCALAPPDATA 'ElAguilaCRM'
$crmMysql = Join-Path $crmLocal 'mysql-8.4.13-winx64'
$crmData = Join-Path $crmLocal 'mysql-data'
& (Join-Path $crmMysql 'bin/mysqld.exe') --no-defaults --console "--basedir=$crmMysql" "--datadir=$crmData" --bind-address=127.0.0.1 --port=33306 --mysqlx=OFF
```

Abrir otras dos terminales en la copia local del proyecto. Usar Node 24 o superior para el backend con ingreso habilitado:

```powershell
cd C:\Users\Usuario\Documents\el-aguila-crm\backend
node --env-file="$env:LOCALAPPDATA\ElAguilaCRM\crm-demo.env" demo-server.js
```

```powershell
cd C:\Users\Usuario\Documents\el-aguila-crm\frontend\plataforma-capacitacion
npm run demo
```

Después abrir http://127.0.0.1:4200/crm-demo. Mantener las terminales en ejecución. Los puertos locales son 33306 para MySQL, 3100 para el backend y 4200 para Angular.

Para habilitar el formulario de ingreso de la demo, iniciá el servidor de demo con Node 24 o superior y definí `DEMO_LOGIN_PASSWORD` en esa terminal antes de ejecutar `npm run demo`. El correo predeterminado es `demo@elaguila.test`. Podés cambiarlo mediante `DEMO_LOGIN_EMAIL`. El usuario vive en memoria y se autentica desde http://127.0.0.1:4200/auth/login. La configuración de frontend `demo` dirige ese formulario al servidor local y abre la bandeja al ingresar.

Para usar otra base MySQL, crear un esquema exclusivo para la demo y configurar `CRM_DB_NAME`, `CRM_DB_USER` y `CRM_DB_PASSWORD`. `CRM_DB_HOST` y `CRM_DB_PORT` tienen como valores predeterminados `127.0.0.1` y `3306`. El usuario de la base necesita permisos `CREATE`, `SELECT`, `INSERT` y `UPDATE` en ese esquema. Ejecutar `npm run demo` sin `CRM_DB_NAME` abre una demo temporal en memoria. El ingreso usa la dependencia JWT que necesita el runtime compatible descrito en `trabajo-sobre-auditoria.md`.

## Recorrido sugerido

1. Elegir Ana y abrir una consulta sin responsable.
2. Pulsar «Tomar conversación», escribir una respuesta y enviarla.
3. Completar la ficha y agregar una nota interna.
4. Cambiar a Martín y comprobar que puede consultar el caso de Ana. Cambiar a Gerente para reasignarlo o marcarlo como «Ganada», y abrir Expedición para consultar esa venta.
5. Pulsar «Simular mensaje entrante» y elegir el mismo contacto o crear uno nuevo.
6. Para probar dos vendedores a la vez, abrir la dirección en dos pestañas y elegir un vendedor diferente en cada una. Las identidades se guardan por pestaña. Los mensajes, responsables y notas se actualizan en tiempo real. Al recuperar la conexión, la bandeja recibe el estado actual.

El estado inicial tiene tres consultas ficticias. La copia local de MySQL se inicializó con el historial que ya estaba abierto en la demo.

## Almacenamiento y aislamiento

MySQL guarda el estado compartido de la demo como un documento JSON en `crm_demo_state`. El servidor envía el estado a las pestañas conectadas mediante eventos de servidor (SSE) después de confirmar la transacción. Esta implementación usa un solo proceso de backend. Los borradores se conservan por conversación y vendedor durante la sesión de la página y se pierden al recargarla. El restablecimiento explícito afecta a todas las pestañas de esta demo y a su base local.

Los servicios escuchan solo en `127.0.0.1`. El proxy de Angular dirige `/demo-api` al puerto 3100. El cliente HTTP, la conexión SSE y el esquema MySQL son exclusivos de la demo. Las rutas del simulador viven en `backend/demo-server.js`.

La configuración Angular de producción reemplaza `demo.routes.ts` por `demo.routes.prod.ts`, que contiene una lista vacía. El build de producción no incorpora la ruta ni el componente de simulación. No se publicó ni se envió ningún cambio al repositorio remoto.

El canal actual es simulado. La integración con el número comercial requiere un canal de WhatsApp Business y cuentas y permisos de producción para los vendedores.

## Verificación de la bandeja en tiempo real

- Dos vendedores reciben un mensaje entrante por SSE. Al reconectar se recuperan los cambios hechos durante la desconexión.
- Con MySQL, dos intentos de tomar el mismo caso tienen un solo ganador. Mensajes, notas y ficha persisten al volver a abrir el almacén. Un conflicto de versión revierte la operación.
- La prueba MySQL se ejecuta definiendo `CRM_TEST_DB_NAME` con un esquema separado terminado en `_test`. En esta PC se usó `crm_demo_test`.

## Verificación inicial del simulador

- Backend: **35 pruebas aprobadas**: 16 de la base de acceso existente con DB simulada y 19 del simulador usando su servidor HTTP y almacén real en memoria. Incluyen toma simultánea, permiso de respuesta, reasignación, reapertura, notas, ficha con versión y reinicio de ejemplos. Además hay 1 prueba opcional contra MySQL (`demo-mysql.test.js`), que se omite si no está definida `CRM_TEST_DB_NAME`.
- Frontend: **16 pruebas aprobadas** en Chrome Headless. Las nuevas cubren borradores por hilo/vendedor, conflictos de ficha, lectura del mensaje simulado y reconexión al reiniciar el proceso.
- Build de producción correcto, sin importar el componente de demo.
- Verificación manual en navegador: tomar caso, responder, guardar nota, simular respuesta del cliente, cambiar de vendedor, editar ficha y crear un contacto nuevo.
- Revisión visual en escritorio de 1280 px y móvil de 390 px; sin desbordamiento horizontal en la vista móvil. Se restauró el tamaño habitual del navegador al terminar.
- Luna revisó el código y señaló tres problemas iniciales de borradores, edición simultánea y lectura; se corrigieron y su segunda revisión no encontró nuevas objeciones.

Captura de la versión probada: `crm-demo.jpg`.

## Reverificación del 30 de noviembre de 2026

- Backend con Node 24.22.1: 35/35 aprobadas (16 de acceso y 19 del simulador).
- Backend con Node 26.5.0: 35/35 aprobadas y 1 omitida (la prueba de MySQL, porque el servidor estaba detenido). Node 26 ahora funciona gracias a `jsonwebtoken` 9.0.3 más un override de npm que reemplaza `buffer-equal-constant-time` por la copia local `backend/vendor/buffer-equal-constant-time`, que usa `crypto.timingSafeEqual` en vez de `SlowBuffer` (eliminado en Node 26). Por eso `engines` pasó a `>=24`. Una firma alterada sigue fallando con `JsonWebTokenError: invalid signature`.
- Frontend: 16/16 pruebas en Chrome Headless; el build de producción sale bien sin el componente de demo (solo queda la ruta `/crm-demo` en la redirección del login y en el getter `isDemo`) y `ng build --configuration demo` también compila.
- La prueba de MySQL no se volvió a correr porque el servidor local estaba detenido.
