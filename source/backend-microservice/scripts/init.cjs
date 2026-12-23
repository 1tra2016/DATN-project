const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const keys = 'IDENTITY_DB_PASS CATALOG_DB_PASS ORDERING_DB_PASS INTERNAL_KEY JWT_REFRESH_SECRET VNPAY_SECURE_SECRET'.split(' ');
const config = keys.map((k) => k + '=' + randomBytes(32).toString('hex')).join('\n');
fs.writeFileSync('.env', config + '\n' + fs.readFileSync('.env.example', 'utf8'), { flag: 'wx', mode: 0o600 });

require('./access-keys.cjs').configureKeys();
require('./broker-init.cjs');
