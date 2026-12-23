const fs = require('node:fs');
const { parseEnv } = require('node:util');
const { generateKeyPairSync, createPrivateKey, createPublicKey } = require('node:crypto');

function generateKeys() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 3072 });
  return {
    JWT_ACCESS_PRIVATE_KEY_B64: Buffer.from(privateKey.export({ format: 'pem', type: 'pkcs8' })).toString('base64'),
    JWT_ACCESS_PUBLIC_KEY_B64: Buffer.from(publicKey.export({ format: 'pem', type: 'spki' })).toString('base64'),
  };
}

function configureKeys() {
  const root = parseEnv(fs.readFileSync('.env', 'utf8'));
  const keys = root.JWT_ACCESS_PRIVATE_KEY_B64 || root.JWT_ACCESS_PUBLIC_KEY_B64 ? root : generateKeys();
  const priv = createPrivateKey(Buffer.from(keys.JWT_ACCESS_PRIVATE_KEY_B64, 'base64'));
  const pub = createPublicKey(Buffer.from(keys.JWT_ACCESS_PUBLIC_KEY_B64, 'base64'));
  if (priv.asymmetricKeyType !== 'rsa' || !createPublicKey(priv).equals(pub)) throw Error('Invalid RSA key pair');
  for (const name of ['', 'identity', 'catalog', 'ordering', 'payment']) {
    const file = name ? name + '-service/.env' : '.env';
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    const env = parseEnv(text);
    for (const field of ['JWT_ACCESS_PUBLIC_KEY_B64', 'JWT_ACCESS_PRIVATE_KEY_B64']) {
      if (env[field] && env[field] !== keys[field]) throw Error('Different key configured in ' + file);
    }
    const issuer = !name || name === 'identity';
    const lines = text.trimEnd().split(/\r?\n/).filter(line =>
      !/^JWT_ACCESS_(PRIVATE_KEY_B64|PUBLIC_KEY_B64|SECRET|EXPIRATION)=/.test(line) &&
      (issuer || !/^JWT_REFRESH_SECRET=/.test(line)));
    if (issuer) lines.push('JWT_ACCESS_PRIVATE_KEY_B64=' + keys.JWT_ACCESS_PRIVATE_KEY_B64);
    lines.push('JWT_ACCESS_PUBLIC_KEY_B64=' + keys.JWT_ACCESS_PUBLIC_KEY_B64);
    fs.writeFileSync(file, lines.join('\n') + '\n');
  }
}
module.exports = { generateKeys, configureKeys };
if (require.main === module) configureKeys();
