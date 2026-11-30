const {test, before, after, beforeEach} = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const {createDemoApp} = require('../demo-server');
const {createDemoStore} = require('../demo/store');

const store = createDemoStore();
let server;
let baseUrl;
before(async () => {
  server = createDemoApp(store).listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}/demo-api`;
});
after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
beforeEach(() => store.reset('admin'));
async function request(path, {seller = 'ana', method = 'GET', body, origin} = {}) {
  const headers = {};
  if (seller) headers['X-Demo-Seller'] = seller;
  if (origin) headers.Origin = origin;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${baseUrl}${path}`, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)});
  return {status: response.status, body: await response.json()};
}
const first = () => store.snapshot().conversations[0];

test('la demo declara canal simulado, identificadores ficticios y los cuatro roles', async () => {
  const result = await request('/state');
  assert.equal(result.status, 200);
  assert.equal(result.body.channel, 'simulated');
  assert.equal(result.body.businessPhone, 'DEMO-000');
  assert.deepEqual(new Set(result.body.sellers.map(profile => profile.rol)), new Set(['admin', 'gerente', 'vendedor', 'expedicion']));
  assert.equal(result.body.conversations.length, 3);
});

test('rechaza llamadas sin vendedor de prueba o con uno inexistente', async () => {
  assert.equal((await request('/state', {seller: null})).status, 401);
  assert.equal((await request('/state', {seller: 'desconocido'})).status, 401);
});

test('rechaza solicitudes de un navegador en un origen externo', async () => {
  assert.equal((await request('/state', {origin: 'https://otro-sitio.invalid'})).status, 403);
});

test('dos vendedores reciben el mensaje nuevo en sus conexiones y pueden recuperar el estado al reconectar', async t => {
  async function connect(seller) {
    const controller = new AbortController();
    t.after(() => controller.abort());
    const response = await fetch(`${baseUrl}/events?seller=${seller}`, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)])
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^text\/event-stream/);
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    return {
      close: () => controller.abort(),
      async next() {
        while (true) {
          const boundary = buffer.indexOf('\n\n');
          if (boundary !== -1) {
            const line = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);
            if (line.startsWith('data: ')) return JSON.parse(line.slice(6));
          } else {
            const {value, done} = await reader.read();
            assert.equal(done, false);
            buffer += value;
          }
        }
      }
    };
  }

  const [ana, lucia] = await Promise.all(['ana', 'lucia'].map(connect));
  const [initial] = await Promise.all([ana.next(), lucia.next()]);
  const id = initial.conversations[0].id;
  const incoming = await request('/simulator/incoming', {method: 'POST', body: {conversationId: id, text: 'Consulta en vivo'}});
  for (const snapshot of await Promise.all([ana.next(), lucia.next()])) {
    assert.equal(snapshot.revision, incoming.body.revision);
    assert.equal(snapshot.conversations[0].messages.at(-1).text, 'Consulta en vivo');
    assert.equal(snapshot.selectedId, undefined);
  }
  lucia.close();
  const saved = await request(`/conversations/${id}/notes`, {method: 'POST', body: {text: 'Nota durante la desconexión'}});
  const reconnected = await connect('lucia');
  assert.deepEqual(await reconnected.next(), saved.body);
  ana.close();
  reconnected.close();
});

test('dos vendedores que toman el mismo caso tienen un solo ganador', async () => {
  const id = first().id;
  const results = await Promise.all(['ana', 'lucia'].map(seller => request(`/conversations/${id}/claim`, {seller, method: 'POST'})));
  assert.deepEqual(results.map(item => item.status).sort(), [200, 409]);
  const winner = store.snapshot().conversations.find(item => item.id === id).assigneeId;
  const loser = winner === 'ana' ? 'lucia' : 'ana';
  assert.equal((await request(`/conversations/${id}/messages`, {seller: loser, method: 'POST', body: {text: 'No debería responder'}})).status, 409);
});

test('tomar un caso propio dos veces no duplica la asignación en el historial', async () => {
  const id = first().id;
  await request(`/conversations/${id}/claim`, {method: 'POST'});
  const length = first().messages.length;
  await request(`/conversations/${id}/claim`, {method: 'POST'});
  assert.equal(first().messages.length, length);
});

test('solo responde el responsable y el mensaje queda visible para otro vendedor', async () => {
  const id = first().id;
  const path = `/conversations/${id}`;
  assert.equal((await request(`${path}/messages`, {method: 'POST', body: {text: 'Hola'}})).status, 409);
  await request(`${path}/claim`, {method: 'POST'});
  const result = await request(`${path}/messages`, {method: 'POST', body: {text: 'Respuesta simulada'}});
  assert.equal(result.status, 200);
  const shared = (await request('/state', {seller: 'lucia'})).body.conversations.find(item => item.id === id);
  assert.equal(shared.messages.at(-1).actorId, 'ana');
  assert.equal(shared.messages.at(-1).text, 'Respuesta simulada');
  assert.equal(shared.status, 'esperando');
});

test('reasignar revoca el permiso de respuesta del anterior responsable', async () => {
  const id = first().id;
  await request(`/conversations/${id}/claim`, {method: 'POST'});
  assert.equal((await request(`/conversations/${id}`, {method: 'PATCH', body: {assigneeId: 'lucia'}})).status, 403);
  const reassigned = await request(`/conversations/${id}`, {seller: 'gerente', method: 'PATCH', body: {assigneeId: 'lucia'}});
  assert.equal(reassigned.status, 200);
  assert.equal((await request(`/conversations/${id}/messages`, {method: 'POST', body: {text: 'Soy Ana'}})).status, 409);
  assert.equal((await request(`/conversations/${id}/messages`, {seller: 'lucia', method: 'POST', body: {text: 'Soy Lucía'}})).status, 200);
});

test('un vendedor cambia el estado de sus casos y un gerente supervisa toda la bandeja', async () => {
  const id = first().id;
  const change = seller => request(`/conversations/${id}`, {seller, method: 'PATCH', body: {status: 'ganada'}});
  assert.equal((await change('ana')).status, 403);
  assert.equal((await change('gerente')).status, 200);
  assert.equal(first().status, 'ganada');
});

test('Expedición consulta y anota ventas ganadas y su conexión en vivo recibe solo esos casos', async () => {
  const id = first().id;
  const seller = 'expedicion';
  const notes = text => request(`/conversations/${id}/notes`, {seller, method: 'POST', body: {text}});
  assert.deepEqual((await request('/state', {seller})).body.conversations, []);
  assert.equal((await notes('Caso aún abierto')).status, 404);
  assert.equal((await request(`/conversations/${id}`, {seller: 'admin', method: 'PATCH', body: {assigneeId: seller}})).status, 400);
  await request(`/conversations/${id}`, {seller: 'gerente', method: 'PATCH', body: {status: 'ganada'}});
  const saved = await notes('Preparar para retiro');
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.conversations.map(item => item.id), [id]);
  assert.equal(first().notes.at(-1).actorId, seller);
  assert.equal((await request(`/conversations/${id}/messages`, {seller, method: 'POST', body: {text: 'Respuesta externa'}})).status, 403);
  assert.equal((await request(`/conversations/${id}/client`, {seller, method: 'PATCH', body: {expectedVersion: 1, nombre: 'Cambio'}})).status, 403);
  assert.equal((await request(`/conversations/${id}/read`, {seller, method: 'POST'})).status, 403);
  const controller = new AbortController();
  try {
    const stream = await fetch(`${baseUrl}/events?seller=${seller}`, {signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)])});
    const reader = stream.body.pipeThrough(new TextDecoderStream()).getReader();
    let received = '';
    while (!received.includes('\n\n')) {
      const {value, done} = await reader.read();
      assert.equal(done, false);
      received += value;
    }
    assert.deepEqual(JSON.parse(received.slice(6)).conversations.map(item => item.id), [id]);
  } finally {
    controller.abort();
  }
});

test('una conversación cerrada requiere reapertura para responder y se reabre ante un mensaje entrante', async () => {
  const id = first().id;
  await request(`/conversations/${id}/claim`, {method: 'POST'});
  await request(`/conversations/${id}`, {method: 'PATCH', body: {status: 'cerrada'}});
  assert.equal((await request(`/conversations/${id}/messages`, {method: 'POST', body: {text: 'Hola'}})).status, 409);
  await request('/simulator/incoming', {method: 'POST', body: {conversationId: id, text: 'Tengo otra consulta'}});
  assert.equal(first().status, 'asignada');
});

test('una nota interna queda separada de los mensajes y conserva autor', async () => {
  const id = first().id;
  const oldMessages = first().messages.length;
  const result = await request(`/conversations/${id}/notes`, {seller: 'martin', method: 'POST', body: {text: 'Pedir medidas'}});
  assert.equal(result.status, 200);
  assert.equal(first().notes.at(-1).actorId, 'martin');
  assert.equal(first().messages.length, oldMessages);
});

test('editar la ficha valida todos los campos antes de modificarla', async () => {
  const id = first().id;
  const original = first().client.nombre;
  assert.equal((await request(`/conversations/${id}/client`, {method: 'PATCH', body: {nombre: 'No guardar', tipo: 'Inválido', expectedVersion: 1}})).status, 400);
  assert.equal(first().client.nombre, original);
  assert.equal((await request(`/conversations/${id}/client`, {method: 'PATCH', body: {nombre: 'Cliente actualizado', localidad: 'Batán', expectedVersion: 1}})).status, 200);
  assert.equal(first().client.localidad, 'Batán');
});

test('una ficha desactualizada no sobrescribe cambios guardados por otro vendedor', async () => {
  const id = first().id;
  await request(`/conversations/${id}/client`, {method: 'PATCH', body: {empresa: 'Empresa de Ana', expectedVersion: 1}});
  const conflict = await request(`/conversations/${id}/client`, {seller: 'lucia', method: 'PATCH', body: {localidad: 'Miramar', expectedVersion: 1}});
  assert.equal(conflict.status, 409);
  assert.equal(first().client.empresa, 'Empresa de Ana');
  assert.equal(first().client.localidad, 'Mar del Plata');
});

test('el simulador crea un contacto ficticio y reconoce su identificador en futuras consultas', async () => {
  const body = {nombre: 'Contacto nuevo', telefono: 'DEMO-004', text: 'Una consulta de prueba'};
  const created = await request('/simulator/incoming', {method: 'POST', body});
  assert.equal(created.status, 200);
  const repeated = await request('/simulator/incoming', {method: 'POST', body});
  assert.equal(repeated.body.conversations.length, 4);
  assert.equal(repeated.body.selectedId, created.body.selectedId);
  assert.equal(repeated.body.conversations.find(item => item.id === created.body.selectedId).messages.length, 2);
});

test('un teléfono real o un mensaje vacío no crea contactos', async () => {
  for (const body of [{nombre: 'X', telefono: '+5492231234567', text: 'Hola'}, {nombre: 'X', telefono: 'DEMO-004', text: ' '}]) {
    assert.equal((await request('/simulator/incoming', {method: 'POST', body})).status, 400);
  }
  assert.equal(store.snapshot().conversations.length, 3);
});

test('estados y responsables inválidos no producen cambios parciales', async () => {
  const id = first().id;
  assert.equal((await request(`/conversations/${id}`, {seller: 'gerente', method: 'PATCH', body: {status: 'ganada', assigneeId: 'nadie'}})).status, 401);
  assert.equal(first().status, 'nueva');
  assert.equal((await request(`/conversations/${id}`, {method: 'PATCH', body: {status: 'inventado'}})).status, 400);
});

test('restaurar elimina únicamente los datos simulados y aumenta la revisión', async () => {
  await request('/simulator/incoming', {method: 'POST', body: {nombre: 'X', telefono: 'DEMO-004', text: 'Hola'}});
  const old = store.snapshot().revision;
  assert.equal((await request('/simulator/reset', {seller: 'gerente', method: 'POST'})).status, 403);
  const result = await request('/simulator/reset', {seller: 'admin', method: 'POST'});
  assert.equal(result.body.conversations.length, 3);
  assert.ok(result.body.revision > old);
});

test('la copia de estado no permite modificar el almacén desde el consumidor', () => {
  const snapshot = store.snapshot();
  snapshot.conversations[0].client.nombre = 'Cambio externo';
  assert.notEqual(first().client.nombre, 'Cambio externo');
});
