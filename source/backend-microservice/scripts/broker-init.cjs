const fs = require('node:fs');
const { parseEnv } = require('node:util');
const { randomBytes } = require('node:crypto');
const root = parseEnv(fs.readFileSync('.env', 'utf8'));
const values = {
  RABBITMQ_HOST: '127.0.0.1',
  RABBITMQ_PORT: '5672',
  RABBITMQ_USER: 'restaurant_' + randomBytes(5).toString('hex'),
  RABBITMQ_PASSWORD: randomBytes(32).toString('hex'),
};
for (const k of Object.keys(values)) if (root[k]) values[k] = root[k];
const internalKey=root.INTERNAL_KEY||randomBytes(32).toString('hex');
const paymentKey=root.PAYMENT_INTERNAL_KEY||randomBytes(32).toString('hex');
for (const file of ['.env', 'catalog-service/.env', 'ordering-service/.env','payment-service/.env']) {
  const keys={...values};
  if(file==='.env'||file.startsWith('catalog')||file.startsWith('ordering'))keys.INTERNAL_KEY=internalKey;
  if(!file.startsWith('catalog')) keys.PAYMENT_INTERNAL_KEY=paymentKey;
  if(file==='.env')keys.PAYMENT_DB_PASS=root.PAYMENT_DB_PASS||randomBytes(32).toString('hex');
  if(file.startsWith('ordering'))keys.PAYMENT_URL='http://127.0.0.1:39104';
  if (!fs.existsSync(file)) continue;
  const env = parseEnv(fs.readFileSync(file, 'utf8'));
  const missing = Object.entries(keys).filter(([k]) => !env[k]);
  for (const [k, value] of missing) {
    if (Object.hasOwn(env, k)) {
      const text = fs.readFileSync(file, 'utf8');
      fs.writeFileSync(
        file,
        text.replace(new RegExp('^' + k + '=.*$', 'm'), () => k + '=' + JSON.stringify(value)),
      );
    }
  }
  const additions = missing.filter(([k]) => !Object.hasOwn(env, k));
  if (additions.length) fs.appendFileSync(file, '\n' + additions.map(([k, v]) => k + '=' + JSON.stringify(v)).join('\n') + '\n');
}
