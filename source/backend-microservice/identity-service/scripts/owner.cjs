const { Client } = require('pg');
const bcrypt = require('bcryptjs');
async function run() {
  const { OWNER_EMAIL, OWNER_PASSWORD, DB_HOST, DB_PORT, DB_USER, DB_PASS, DB_NAME } = process.env;
  if (!OWNER_EMAIL || !OWNER_PASSWORD || OWNER_PASSWORD.length < 12)
    throw Error('Set OWNER_EMAIL and OWNER_PASSWORD (12+ characters) on identity');
  const db = new Client({ host: DB_HOST, port: Number(DB_PORT), user: DB_USER, password: DB_PASS, database: DB_NAME });
  await db.connect();
  try {
    const result = await db.query(
      "INSERT INTO users(email,password_hash,full_name,role) VALUES ($1,$2,'Owner','OWNER') ON CONFLICT (email) DO NOTHING",
      [OWNER_EMAIL, await bcrypt.hash(OWNER_PASSWORD, 12)],
    );
    console.log(result.rowCount ? 'Created owner' : 'Email already registered');
  } finally {
    await db.end();
  }
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
