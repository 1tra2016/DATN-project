const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn, execFileSync } = require('node:child_process');
const { parseEnv } = require('node:util');
const { Client } = require('pg');
const proxy = require('http-proxy').createProxyServer();
const host = '127.0.0.1',
  port = 55938;
const services = { identity: 39101, catalog: 39102, ordering: 39103, payment: 39104 };
const local = path.resolve('.local-run');
const data = path.join(local, 'data');
const pw = path.join(local, 'password');
const children = [];
const config = parseEnv(fs.readFileSync('.env', 'utf8'));
const bin = process.env.PG_BIN || 'C:/Program Files/PostgreSQL/18/bin';
function pg(command, args) {
  execFileSync(path.join(bin, command + '.exe'), args, { windowsHide: true, stdio: 'inherit' });
}
let started = false,
  stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  if (started) pg('pg_ctl', ['-D', data, '-m', 'fast', 'stop']);
  process.exit(code);
}
function fail(err) {
  console.error(err.message);
  stop(1);
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
proxy.on('error', (_err, _req, res) => {
  if (res.writeHead && !res.headersSent) res.writeHead(502);
  res.end();
});
const routes = [...fs.readFileSync('gateway/default.conf', 'utf8').matchAll(/location ~\* (\S+) \{ proxy_pass \$(\w+);/g)].map(([, p, name]) => [
  new RegExp(p, 'i'),
  name,
]);
const target = (name) => 'http://' + host + ':' + services[name];
const gateway = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  delete req.headers['x-internal-key']; delete req.headers['x-payment-key'];
  const files = { '/api/docs': 'gateway/index.html', '/api/docs/': 'gateway/index.html', '/api/docs-json': 'gateway/openapi.json' };
  if (Object.hasOwn(files, url)) {
    res.setHeader('content-type', url.endsWith('json') ? 'application/json' : 'text/html');
    return res.end(fs.readFileSync(files[url]));
  }
  const service = url.startsWith('/socket.io/menu/') ? 'catalog' : /^\/api\/?$|^\/socket\.io\/|^\/api\/docs\//.test(url) ? 'ordering' : routes.find(([re]) => re.test(url))?.[1];
  if (!service) {
    res.writeHead(404);
    return res.end();
  }
  proxy.web(req, res, { target: target(service) });
});
gateway.on('upgrade', (req, socket, head) => {
  if (!req.url.startsWith('/socket.io/')) return socket.destroy();
  delete req.headers['x-internal-key']; delete req.headers['x-payment-key'];
  proxy.ws(req, socket, head, { target: target(req.url.startsWith('/socket.io/menu/') ? 'catalog' : 'ordering') });
});
gateway.on('error', fail);
const infraOnly = process.argv.includes('--infra');
function serviceConfig(name, apiPort, password) {
  const cwd = path.resolve(name + '-service');
  const env = parseEnv(fs.readFileSync(path.join(cwd, '.env.example'), 'utf8'));
  for (const [key, value] of Object.entries(config)) env[key] = value;
  Object.assign(env, { LISTEN_HOST: host, DB_PORT: String(port), DB_PASS: password, PORT: String(apiPort), DB_SYNC: 'false', NODE_ENV: 'test' });
  if (name === 'catalog') {
    for (const key of Object.keys(env)) if (key.startsWith('RABBITMQ_')) env[key] = undefined;
  }
  if (name !== 'identity') {
    for (const key of ['JWT_ACCESS_PRIVATE_KEY_B64', 'JWT_REFRESH_SECRET', 'JWT_ACCESS_SECRET']) env[key] = undefined;
  }
  return { cwd, env };
}
function configure() {
  for (const [name, apiPort] of Object.entries(services)) {
    const password = config[name.toUpperCase() + '_DB_PASS'];
    if (!password) throw Error('Missing DB password for ' + name);
    const { cwd, env } = serviceConfig(name, apiPort, password);
    const file = path.join(cwd, '.env');
    if (fs.existsSync(file)) continue;
    const content =
      Object.entries(env).filter(([, value]) => value !== undefined)
        .map(([key, value]) => key + '=' + JSON.stringify(value))
        .join('\n') + '\n';
    fs.writeFileSync(file, content, { flag: 'wx', mode: 0o600 });
  }
}
async function main() {
  if (infraOnly || process.argv.includes('--configure')) configure();
  if (process.argv.includes('--configure')) return;
  fs.mkdirSync(local, { recursive: true });
  if (!fs.existsSync(pw)) fs.writeFileSync(pw, require('node:crypto').randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
  if (!fs.existsSync(path.join(data, 'PG_VERSION')))
    pg('initdb', ['-D', data, '-U', 'local_admin', '-A', 'scram-sha-256', '--pwfile=' + pw, '-E', 'UTF8', '--locale=C']);
  pg('pg_ctl', ['-D', data, '-o', '-h ' + host + ' -p ' + port, '-l', path.join(local, 'postgres.log'), '-w', 'start']);
  started = true;
  // A stop request left after a failed launch belongs to the previous run.
  fs.rmSync(path.join(local, 'stop'), { force: true });
  const admin = new Client({ host, port, user: 'local_admin', password: fs.readFileSync(pw, 'utf8'), database: 'postgres' });
  await admin.connect();
  for (const [name, apiPort] of Object.entries(services)) {
    const password = config[name.toUpperCase() + '_DB_PASS'];
    if (!password) throw Error('Missing DB password for ' + name);
    const role = await admin.query('select 1 from pg_roles where rolname=$1', [name]);
    if (!role.rowCount) {
      const sql = await admin.query("select format('CREATE ROLE %I LOGIN PASSWORD %L',$1::text,$2::text) as ddl", [name, password]);
      await admin.query(sql.rows[0].ddl);
    }
    if (!(await admin.query('select 1 from pg_database where datname=$1', [name])).rowCount) {
      await admin.query('CREATE DATABASE ' + name + ' OWNER ' + name);
    }
    await admin.query('REVOKE CONNECT ON DATABASE ' + name + ' FROM PUBLIC');
    const db = new Client({ host, port, database: name, user: name, password });
    await db.connect();
    if (!(await db.query("select 1 from pg_tables where schemaname='public'")).rowCount)
      await db.query(fs.readFileSync(name + '-service/migrations/001-schema.sql', 'utf8'));
    const upgraded = ['payment','ordering'].includes(name) && (await db.query(
      "SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 AND column_name=$2",
      name==='payment'?['payment_transactions','order_ids']:['checkout_reservations','release_at']
    )).rowCount;
    if (!upgraded) {
    if(name==='payment')await db.query(fs.readFileSync('payment-service/migrations/003-late-payments.sql','utf8'));
    if(name==='ordering')await db.query(fs.readFileSync('ordering-service/migrations/003-reservations.sql','utf8'));
    if(name==='payment')await db.query(fs.readFileSync('payment-service/migrations/002-refunds.sql','utf8'));
    if (name === 'ordering') await db.query(fs.readFileSync('ordering-service/migrations/002-availability.sql', 'utf8'));
    if (name === 'payment') await db.query(fs.readFileSync('payment-service/migrations/004-tracing.sql', 'utf8'));
    if (name === 'catalog') await db.query(fs.readFileSync('catalog-service/migrations/005-restrict-category-delete.sql', 'utf8'));
    if (name === 'catalog') {
      const legacy = await db.query(`
        SELECT to_regclass('public.catalog_item_versions') AS versions,
               EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_schema='public' AND table_name='items' AND column_name='deleted_at') AS soft_delete`);
      if (legacy.rows[0].soft_delete) {
        for (const migration of ['002-availability', '004-tracing', '006-hard-delete-items'])
          await db.query(fs.readFileSync('catalog-service/migrations/' + migration + '.sql', 'utf8'));
      }
      if (legacy.rows[0].soft_delete || legacy.rows[0].versions)
        await db.query(fs.readFileSync('catalog-service/migrations/007-inline-item-version.sql', 'utf8'));
    }
    if (['catalog', 'ordering'].includes(name)) await db.query(fs.readFileSync(name + '-service/migrations/010-direct-menu.sql', 'utf8'));
    if (name === 'catalog') await db.query(fs.readFileSync('catalog-service/migrations/011-remove-item-version.sql', 'utf8'));
    if (name === 'catalog') await db.query(fs.readFileSync('catalog-service/migrations/012-required-item-category.sql', 'utf8'));
    if (['ordering','payment'].includes(name)) await db.query(fs.readFileSync(name+'-service/migrations/008-table-code.sql','utf8'));
    if (['ordering','payment'].includes(name)) await db.query(fs.readFileSync(name+'-service/migrations/009-transfer.sql','utf8'));
      if (['ordering','payment'].includes(name)) await db.query(fs.readFileSync(name+'-service/migrations/011-payment-sessions.sql','utf8'));
    }
    if (name === 'ordering') await db.query(fs.readFileSync('ordering-service/migrations/012-order-item-name.sql', 'utf8'));
    await db.end();
    if (infraOnly) continue;
    const { cwd, env } = serviceConfig(name, apiPort, password);
    const log = fs.openSync(path.join(local, name + '.log'), 'a');
    const child = spawn(process.execPath, ['-r', 'tsconfig-paths/register', 'dist/main.js'], { cwd, env: { ...process.env, ...env }, windowsHide: true, stdio: ['ignore', log, log] });
    children.push(child);
    child.on('error', fail);
    child.on('exit', () => {
      if (!stopping) fail(Error(name + ' exited. See .local-run/' + name + '.log'));
    });
  }
  await admin.end();
  for (const name of infraOnly ? [] : Object.keys(services)) {
    for (let i = 0; ; i++) {
      if (
        await fetch(target(name) + '/api/docs-json', { signal: AbortSignal.timeout(1000) })
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      if (i >= 100) throw Error(name + ' startup timeout');
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  gateway.listen(3000, host, () => console.log('Ready http://127.0.0.1:3000/api/docs/'));
  setInterval(() => {
    if (fs.existsSync('.local-run/stop')) {
      fs.unlinkSync('.local-run/stop');
      stop();
    }
  }, 1000);
}
main().catch(fail);
