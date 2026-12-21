const { randomBytes } = require('node:crypto');
if (!require('node:fs').existsSync('test/.env'))
  require('node:fs').writeFileSync(
    'test/.env',
    'TEST_USER=events_' + randomBytes(5).toString('hex') + '\nTEST_PASSWORD=' + randomBytes(32).toString('hex') + '\n',
    { flag: 'wx', mode: 0o600 },
  );
