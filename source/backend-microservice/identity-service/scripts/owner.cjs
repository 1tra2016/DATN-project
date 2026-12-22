const { Client } = require('pg');
const bcrypt = require('bcryptjs');
async function run() {
  const { OWNER_EMAIL, OWNER_PASSWORD, DB_HOST, DB_PORT, DB_USER, DB_PASS, DB_NAME } = process.env;
  const bootstrap = process.argv.includes('--if-no-owner');
  const db = new Client({ host: DB_HOST, port: Number(DB_PORT), user: DB_USER, password: DB_PASS, database: DB_NAME });
  await db.connect();
  try {
    if (bootstrap) {
      await db.query('BEGIN');
      await db.query('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE');
      if ((await db.query("SELECT 1 FROM users WHERE role = 'OWNER' LIMIT 1")).rowCount) {
        await db.query('COMMIT');
        console.log('Owner already exists, skipping');
        return;
      }
    }
    if (!OWNER_EMAIL || !OWNER_PASSWORD || OWNER_PASSWORD.length < 12)
      throw Error('Set owner email and password (12+ characters)');
    const result = await db.query(
      "INSERT INTO users(email,password_hash,full_name,role) VALUES ($1,$2,'Owner','OWNER') ON CONFLICT (email) DO NOTHING",
      [OWNER_EMAIL, await bcrypt.hash(OWNER_PASSWORD, 12)],
    );
    if (bootstrap && !result.rowCount) throw Error('Seed email already belongs to another user');
    if (bootstrap) await db.query('COMMIT');
    console.log(result.rowCount ? 'Created owner' : 'Email already registered');
  } catch (error) {
    if (bootstrap) await db.query('ROLLBACK');
    throw error;
  } finally {
    await db.end();
  }
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
