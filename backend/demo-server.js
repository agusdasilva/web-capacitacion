const express = require('express');
const {createDemoStore, demoProfile, canSeeConversation, DemoError} = require('./demo/store');

function createDemoApp(store = createDemoStore(), login) {
  const app = express();
  // Este servidor de simulación se inicia por separado, ligado solo a localhost.
  // Rechaza navegadores de otro origen y métodos que pretendan usarse como API externa.
  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (origin && !['http://localhost:4200', 'http://127.0.0.1:4200', 'http://localhost:3100', 'http://127.0.0.1:3100'].includes(origin)) {
      return res.status(403).json({mensaje: 'El simulador solo admite el entorno local.'});
    }
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({limit: '20kb'}));
  if (login) {
    const {randomBytes} = require('node:crypto');
    const bcrypt = require('bcryptjs');
    const {createAuthRouter} = require('./routes/auth.routes');
    const demoUser = {
      id: 1,
      nombre: 'Vendedor de prueba',
      email: login.email,
      rol: 'vendedor',
      activo: true,
      password: bcrypt.hashSync(login.password, 10)
    };
    app.use('/demo-auth', createAuthRouter({
      findUserByEmail: async email => email.trim().toLowerCase() === demoUser.email ? demoUser : undefined,
      jwtSecret: randomBytes(32)
    }));
  }
  const subscribers = new Set();
  app.get('/demo-api/events', async (req, res) => {
    // EventSource no admite un encabezado personalizado. El ID es una identidad ficticia.
    const profile = demoProfile(req.query.seller);
    res.set({'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no'});
    res.flushHeaders();

    let lastRevision = -1;
    function write(chunk) {
      if (res.destroyed) return;
      // Al reconectar se envía el estado actual. Evita acumular copias para una conexión lenta.
      if (res.writableLength > 512 * 1024) res.destroy();
      else res.write(chunk);
    }
    function send(snapshot) {
      if (snapshot.revision <= lastRevision) return;
      lastRevision = snapshot.revision;
      write(`data: ${JSON.stringify(snapshotFor(profile, snapshot))}\n\n`);
    }
    const heartbeat = setInterval(() => write(': heartbeat\n\n'), 15000);
    res.once('close', () => { subscribers.delete(send); clearInterval(heartbeat); });
    subscribers.add(send);
    try {
      send(await store.snapshot());
    } catch (error) {
      res.destroy();
    }
  });

  app.use('/demo-api', (req, res, next) => {
    res.locals.profile = demoProfile(req.get('x-demo-seller'));
    next();
  });
  app.get('/demo-api/state', async (req, res) => res.json(snapshotFor(res.locals.profile, await store.snapshot())));
  const mutation = operation => async (req, res) => {
    const profile = res.locals.profile;
    const {snapshot, changed, result} = await store.mutate(demo => operation(demo, profile.id, req));
    if (changed) {
      for (const send of subscribers) send(snapshot);
    }
    const view = snapshotFor(profile, snapshot);
    res.json(result === undefined ? view : {...view, selectedId: result});
  };
  app.post('/demo-api/conversations/:id/claim', mutation((demo, actor, req) => demo.claim(req.params.id, actor)));
  app.patch('/demo-api/conversations/:id', mutation((demo, actor, req) => demo.update(req.params.id, actor, req.body || {})));
  app.post('/demo-api/conversations/:id/messages', mutation((demo, actor, req) => demo.send(req.params.id, actor, req.body || {})));
  app.post('/demo-api/conversations/:id/notes', mutation((demo, actor, req) => demo.note(req.params.id, actor, req.body || {})));
  app.patch('/demo-api/conversations/:id/client', mutation((demo, actor, req) => demo.client(req.params.id, actor, req.body || {})));
  app.post('/demo-api/conversations/:id/read', mutation((demo, actor, req) => demo.read(req.params.id, actor)));
  app.post('/demo-api/simulator/incoming', mutation((demo, actor, req) => demo.incoming(actor, req.body || {})));
  app.post('/demo-api/simulator/reset', mutation((demo, actor) => demo.reset(actor)));
  app.use((error, req, res, next) => {
    const status = error instanceof DemoError ? error.status : (error.status === 400 || error.status === 413 ? error.status : 500);
    res.status(status).json({mensaje: error instanceof DemoError ? error.message : 'No se pudo procesar la solicitud de prueba.'});
  });
  return app;
}

function snapshotFor(profile, snapshot) {
  return profile.permissions.attend ? snapshot : {
    ...snapshot,
    conversations: snapshot.conversations.filter(conversation => canSeeConversation(profile, conversation))
  };
}

async function start() {
  const {CRM_DB_NAME, CRM_DB_HOST, CRM_DB_PORT, CRM_DB_USER, CRM_DB_PASSWORD, CRM_DEMO_SEED_FILE} = process.env;
  let store;
  if (CRM_DB_NAME) {
    if (!CRM_DB_USER || !CRM_DB_PASSWORD) throw new Error('Completá CRM_DB_USER y CRM_DB_PASSWORD.');
    const {readFile} = require('node:fs/promises');
    const {createMysqlDemoStore} = require('./demo/mysql-store');
    const seed = CRM_DEMO_SEED_FILE ? JSON.parse(await readFile(CRM_DEMO_SEED_FILE, 'utf8')) : undefined;
    store = await createMysqlDemoStore({
      host: CRM_DB_HOST || '127.0.0.1', port: Number(CRM_DB_PORT || 3306),
      user: CRM_DB_USER, password: CRM_DB_PASSWORD, database: CRM_DB_NAME
    }, seed);
  }
  const password = process.env.DEMO_LOGIN_PASSWORD;
  const login = password ? {
    email: (process.env.DEMO_LOGIN_EMAIL || 'demo@elaguila.test').trim().toLowerCase(),
    password
  } : undefined;
  const app = createDemoApp(store, login);
  app.listen(3100, '127.0.0.1', () => {
    console.log(`Simulador CRM en http://127.0.0.1:3100 con almacenamiento ${store ? 'MySQL' : 'en memoria'}.`);
  }).on('error', async error => {
    await store?.close();
    console.error(`No se pudo iniciar el servidor de demo (${error.code}).`);
    process.exitCode = 1;
  });
}

if (require.main === module) start().catch(error => {
  console.error(`No se pudo iniciar el almacenamiento del simulador (${error.code || error.message}).`);
  process.exitCode = 1;
});
module.exports = {createDemoApp};
