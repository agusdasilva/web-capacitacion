const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createMysqlDemoStore} = require('../demo/mysql-store');

const database = process.env.CRM_TEST_DB_NAME;

test('MySQL conserva el estado al reconectar y protege las escrituras concurrentes', {skip: !database}, async t => {
  assert.match(database, /_test$/);
  assert.notEqual(database, process.env.CRM_DB_NAME);
  const options = {
    database, host: process.env.CRM_DB_HOST || '127.0.0.1', port: Number(process.env.CRM_DB_PORT || 3306),
    user: process.env.CRM_DB_USER, password: process.env.CRM_DB_PASSWORD
  };
  const first = await createMysqlDemoStore(options);
  const second = await createMysqlDemoStore(options);
  t.after(() => second.close());
  let saved;
  try {
    const {snapshot} = await first.mutate(demo => demo.reset('admin'));
    const id = snapshot.conversations[0].id;
    const claims = await Promise.allSettled([
      first.mutate(demo => demo.claim(id, 'ana')),
      second.mutate(demo => demo.claim(id, 'lucia'))
    ]);
    const winner = claims.find(claim => claim.status === 'fulfilled').value.snapshot.conversations[0].assigneeId;
    assert.equal(claims.find(claim => claim.status === 'rejected').reason.status, 409);

    await first.mutate(demo => demo.send(id, winner, {text: 'Mensaje persistido con acentos'}));
    await second.mutate(demo => demo.note(id, 'martin', {text: 'Nota persistida'}));
    const outcome = await first.mutate(demo => demo.client(id, winner, {expectedVersion: 1, localidad: 'Batán'}));
    saved = outcome.snapshot;
    await assert.rejects(first.mutate(demo => {
      demo.note(id, 'ana', {text: 'Nota de una operación que falla'});
      demo.client(id, 'ana', {expectedVersion: 1, localidad: 'Otro lugar'});
    }), {status: 409});
  } finally {
    await first.close();
  }

  const restarted = await createMysqlDemoStore(options);
  t.after(() => restarted.close());
  assert.deepEqual(await restarted.snapshot(), saved);
});
