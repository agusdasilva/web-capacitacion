const {createPool} = require('mysql2/promise');
const {createDemoStore} = require('./store');

async function createMysqlDemoStore(options, initialState = createDemoStore().snapshot()) {
  const pool = createPool({...options, charset: 'utf8mb4', connectionLimit: 4});
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS crm_demo_state (
      id TINYINT UNSIGNED PRIMARY KEY,
      snapshot JSON NOT NULL
    ) ENGINE=InnoDB`);
    await pool.execute(
      'INSERT INTO crm_demo_state (id, snapshot) VALUES (1, ?) ON DUPLICATE KEY UPDATE id = id',
      [JSON.stringify(initialState)]
    );
  } catch (error) {
    await pool.end();
    throw error;
  }

  const select = 'SELECT CAST(snapshot AS CHAR CHARACTER SET utf8mb4) AS snapshot FROM crm_demo_state WHERE id = 1';
  return {
    async snapshot() {
      const [[row]] = await pool.query(select);
      return createDemoStore(JSON.parse(row.snapshot)).snapshot();
    },
    async mutate(operation) {
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        const [[row]] = await connection.query(`${select} FOR UPDATE`);
        const outcome = createDemoStore(JSON.parse(row.snapshot)).mutate(operation);
        if (outcome.changed) {
          await connection.execute('UPDATE crm_demo_state SET snapshot = ? WHERE id = 1', [JSON.stringify(outcome.snapshot)]);
        }
        await connection.commit();
        return outcome;
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    },
    close: () => pool.end()
  };
}

module.exports = {createMysqlDemoStore};
