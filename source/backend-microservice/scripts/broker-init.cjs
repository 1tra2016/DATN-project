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
for (const file of ['.env', 'catalog-service/.env', 'ordering-service/.env']) {
  if (!fs.existsSync(file)) continue;
  const env = parseEnv(fs.readFileSync(file, 'utf8'));
  const missing = Object.entries(values).filter(([k]) => !env[k]);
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
