const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

module.exports = async function testOrderItemMigration(db) {
  const migration = fs.readFileSync(
    path.join(__dirname, '..', 'ordering-service', 'migrations', '012-order-item-name.sql'),
    'utf8',
  );
  const createTable = () => db.query(`
    CREATE TEMP TABLE order_items (
      order_id integer NOT NULL,
      item_id integer NOT NULL,
      price_at_order numeric(10,2) NOT NULL,
      item_snapshot jsonb NOT NULL
    )
  `);
  try {
    await createTable();
    await db.query('INSERT INTO order_items VALUES ($1, $2, $3, $4)', [
      101, 42, '15000.00', JSON.stringify({ id: 42, name: 'Cà phê', price: 15000, isRemain: true }),
    ]);
    await db.query(migration);
    await db.query(migration);
    const migrated = await db.query('SELECT * FROM pg_temp.order_items');
    assert.deepEqual(migrated.rows, [
      { order_id: 101, item_id: 42, price_at_order: '15000.00', item_name: 'Cà phê' },
    ]);
    await db.query('DROP TABLE pg_temp.order_items');

    await createTable();
    await db.query("INSERT INTO order_items VALUES (102, 43, 20000, '{}')");
    await assert.rejects(db.query(migration), /missing, invalid, or conflicting snapshot name/);
    await db.query('ROLLBACK');
    const legacy = await db.query('SELECT * FROM pg_temp.order_items');
    assert.equal(legacy.rows[0].order_id, 102);
    assert.deepEqual(legacy.rows[0].item_snapshot, {});
    assert.equal('item_name' in legacy.rows[0], false);

    await db.query(`UPDATE order_items SET item_snapshot = '{"name": 42}'`);
    await assert.rejects(db.query(migration), /missing, invalid, or conflicting snapshot name/);
    await db.query('ROLLBACK');
    await db.query('ALTER TABLE order_items ADD COLUMN item_name text');
    await db.query(`UPDATE order_items SET item_name = 'Other', item_snapshot = '{"name":"Tea"}'`);
    await assert.rejects(db.query(migration), /missing, invalid, or conflicting snapshot name/);
    await db.query('ROLLBACK');
    const conflicting = await db.query('SELECT item_name, item_snapshot FROM pg_temp.order_items');
    assert.deepEqual(conflicting.rows[0], { item_name: 'Other', item_snapshot: { name: 'Tea' } });
  } finally {
    await db.query('ROLLBACK');
    await db.query('DROP TABLE IF EXISTS pg_temp.order_items');
  }
};
