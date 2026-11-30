// Pruebas HTTP con JWT/bcrypt reales y un doble de base de datos en memoria.
// No ejecutan SQL ni sustituyen una prueba contra MySQL.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

process.env.JWT_SECRET = 'clave-exclusiva-de-pruebas-no-utilizar-en-produccion';
const users = new Map();
let databaseUnavailable = false;
let queryCount = 0;
const password = 'contrasena-de-prueba';
const passwordHash = bcrypt.hashSync(password, 4);

const fakeDb = {
  query(sql, values, callback) {
    if (typeof values === 'function') { callback = values; values = []; }
    queryCount++;
    if (databaseUnavailable) return callback(new Error('Base de prueba no disponible'));
    const query = sql.replace(/\s+/g, ' ').trim();
    if (query.startsWith('SELECT ') && query.includes(' FROM usuarios WHERE ')) {
      let rows = [...users.values()];
      if (query.includes('WHERE id = ?')) rows = rows.filter(user => user.id === values[0]);
      else if (query.includes('WHERE email = ?')) rows = rows.filter(user => user.email === values[0]);
      else throw new Error(`Consulta no implementada por el doble: ${query}`);
      const fields = query.slice(7, query.indexOf(' FROM '));
      return callback(null, rows.map(row => fields === '*' ? {...row} :
        Object.fromEntries(fields.split(', ').map(field => [field, row[field]]))));
    }
    if (query === 'UPDATE usuarios SET activo = false WHERE id = ?') {
      const user = users.get(values[0]);
      if (user) user.activo = 0;
      return callback(null, { affectedRows: user ? 1 : 0 });
    }
    if (query.includes(' FROM notificaciones WHERE usuario_id = ?')) {
      return callback(null, [{id: 10, mensaje: `Aviso para ${values[0]}`, leida: false}]);
    }
    throw new Error(`Consulta no implementada por el doble: ${query}`);
  }
};
const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb };
const app = require('../app');
let server;
let baseUrl;

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
beforeEach(() => {
  users.clear();
  users.set(1, {id: 1, nombre: 'Admin', email: 'admin@test.invalid', password: passwordHash, rol: 'admin', activo: 1});
  users.set(2, {id: 2, nombre: 'Vendedor', email: 'vendedor@test.invalid', password: passwordHash, rol: 'vendedor', activo: 1});
  users.set(3, {id: 3, nombre: 'Inactivo', email: 'inactivo@test.invalid', password: passwordHash, rol: 'vendedor', activo: 0});
  databaseUnavailable = false;
  queryCount = 0;
});

function token(id, options = {}) {
  const user = users.get(id);
  return jwt.sign({id, rol: user?.rol || 'admin'}, process.env.JWT_SECRET, { expiresIn: '2h', ...options });
}
async function request(path, {authorization, method = 'GET', body} = {}) {
  const headers = {};
  if (authorization) headers.Authorization = authorization;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${baseUrl}${path}`, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)});
  return {status: response.status, body: await response.json()};
}

test('el login activo emite un JWT y nunca devuelve el hash', async () => {
  const result = await request('/login', {method: 'POST', body: {email: 'vendedor@test.invalid', password}});
  assert.equal(result.status, 200);
  assert.equal(jwt.verify(result.body.token, process.env.JWT_SECRET).id, 2);
  assert.equal(result.body.usuario.password, undefined);
});

test('una cuenta inactiva no puede iniciar sesión con la contraseña correcta', async () => {
  const result = await request('/login', {method: 'POST', body: {email: 'inactivo@test.invalid', password}});
  assert.equal(result.status, 401);
  assert.equal(result.body.token, undefined);
});

test('correo inexistente y contraseña incorrecta devuelven el mismo mensaje', async () => {
  const nonexistent = await request('/login', {method: 'POST', body: {email: 'nadie@test.invalid', password}});
  const wrongPassword = await request('/login', {method: 'POST', body: {email: 'vendedor@test.invalid', password: 'incorrecta'}});
  assert.equal(nonexistent.status, 401);
  assert.deepEqual(nonexistent, wrongPassword);
});

test('las cuentas activas, inactivas e inexistentes realizan una comparación bcrypt', async t => {
  const compare = t.mock.method(bcrypt, 'compare');
  for (const email of ['vendedor@test.invalid', 'inactivo@test.invalid', 'inexistente@test.invalid']) {
    const previousCalls = compare.mock.callCount();
    const result = await request('/login', {method: 'POST', body: {email, password: 'incorrecta'}});
    assert.equal(result.status, 401);
    assert.equal(compare.mock.callCount(), previousCalls + 1);
  }
});

test('el login rechaza entradas que no son texto', async () => {
  const result = await request('/login', {method: 'POST', body: {email: {}, password: []}});
  assert.equal(result.status, 400);
  assert.equal(queryCount, 0);
});

test('un JWT vencido, mal firmado o con formato de cabecera incorrecto no accede', async () => {
  for (const authorization of [undefined, 'Basic abc', `Bearer ${token(2, {expiresIn: -1})}`, `Bearer ${jwt.sign({id: 2}, 'otra-clave')}`]) {
    const result = await request('/perfil', {authorization});
    assert.equal(result.status, 401);
  }
  assert.equal(queryCount, 0);
});

test('un JWT firmado sin ID de usuario válido no accede', async () => {
  const invalid = jwt.sign({id: '2', rol: 'admin'}, process.env.JWT_SECRET);
  assert.equal((await request('/perfil', {authorization: `Bearer ${invalid}`})).status, 401);
  assert.equal(queryCount, 0);
});

test('desactivar un usuario bloquea también su JWT ya emitido', async () => {
  const existingToken = token(2);
  const deactivation = await request('/usuarios/2', {method: 'DELETE', authorization: `Bearer ${token(1)}`});
  assert.equal(deactivation.status, 200);
  assert.equal((await request('/perfil', {authorization: `Bearer ${existingToken}`})).status, 401);
});

test('el rol vigente prevalece sobre el rol admin de un JWT anterior', async () => {
  const oldAdminToken = token(1);
  users.get(1).rol = 'vendedor';
  const result = await request('/usuarios/2', {authorization: `Bearer ${oldAdminToken}`});
  assert.equal(result.status, 403);
});

test('una cuenta eliminada no conserva acceso con su JWT', async () => {
  const existingToken = token(2);
  users.delete(2);
  assert.equal((await request('/perfil', {authorization: `Bearer ${existingToken}`})).status, 401);
});

test('un error de base de datos impide autorizar la petición', async () => {
  databaseUnavailable = true;
  assert.equal((await request('/perfil', {authorization: `Bearer ${token(2)}`})).status, 503);
});

test('un administrador puede cargar un usuario para editarlo sin recibir su contraseña', async () => {
  const result = await request('/usuarios/2', {authorization: `Bearer ${token(1)}`});
  assert.equal(result.status, 200);
  assert.equal(result.body.id, 2);
  assert.equal(result.body.password, undefined);
});

test('un vendedor no puede cargar otra cuenta para administración', async () => {
  assert.equal((await request('/usuarios/1', {authorization: `Bearer ${token(2)}`})).status, 403);
});

test('la lectura administrativa distingue ID inválido y usuario inexistente', async () => {
  const authorization = `Bearer ${token(1)}`;
  assert.equal((await request('/usuarios/2abc', {authorization})).status, 400);
  assert.equal((await request('/usuarios/99', {authorization})).status, 404);
});

test('los roles desconocidos se rechazan al crear y editar cuentas', async () => {
  const authorization = `Bearer ${token(1)}`;
  assert.equal((await request('/usuarios', {authorization, method: 'POST', body: {nombre: 'X', email: 'x@test.invalid', password, rol: 'superadmin'}})).status, 400);
  assert.equal((await request('/usuarios/2', {authorization, method: 'PUT', body: {rol: 'superadmin'}})).status, 400);
});

test('notificaciones está montado, requiere sesión y utiliza al usuario autenticado', async () => {
  assert.equal((await request('/notificaciones')).status, 401);
  const result = await request('/notificaciones?usuario_id=1', {authorization: `Bearer ${token(2)}`});
  assert.equal(result.status, 200);
  assert.equal(result.body[0].mensaje, 'Aviso para 2');
});
