// Run after npm run build. No network or persistent database needed.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { generateKeys } = require('../scripts/access-keys.cjs');
const { JwtService } = require('../identity-service/node_modules/@nestjs/jwt');
const { ConfigService } = require('../identity-service/node_modules/@nestjs/config');
const { AuthService } = require('../identity-service/dist/modules/auth/auth.service.js');
const { JwtStrategy } = require('../identity-service/dist/modules/auth/strategies/jwt.strategy.js');

async function test() {
  Object.assign(process.env, generateKeys(), { JWT_REFRESH_SECRET: randomUUID(), JWT_REFRESH_EXPIRATION: '7d' });
  const config = new ConfigService(require('../identity-service/dist/config/configuration.js').default());
  const user = { id: 42, role: 'STAFF', fullName: 'Nguyễn Văn A', isActive: true };
  let stored;
  const users = { findById: async () => user };
  const jwt = new JwtService();
  const auth = new AuthService(jwt, config, {
    upsertForUser: async row => { stored = row; },
    findByUserId: async () => stored,
  }, users);
  const strategy = new JwtStrategy(config, users);
  const first = await auth.generateAndPersistTokens(user);
  const claims = jwt.verify(first.accessToken, {
    publicKey: config.get('jwt.accessPublicKey'), algorithms: ['RS256'],
    issuer: 'identity-service', audience: 'restaurant-api',
  });
  assert.equal(claims.exp - claims.iat, 900);
  assert.equal(claims.fullName, user.fullName);
  assert.equal((await strategy.validate(claims)).id, user.id);
  delete process.env.JWT_ACCESS_PRIVATE_KEY_B64;
  delete process.env.JWT_REFRESH_SECRET;
  const guards = ['catalog', 'ordering', 'payment'].map(name => {
    const { ProfileGuard } = require('../' + name + '-service/dist/profile.guard.js');
    return new ProfileGuard({ getAllAndOverride: () => false });
  });
  function check(token) {
    for (const guard of guards) {
      const req = { headers: { authorization: 'Bearer ' + token } };
      const run = () => guard.canActivate({
        getClass() {}, getHandler() {}, switchToHttp: () => ({ getRequest: () => req }),
      });
      if (!token || token === first.refreshToken) assert.throws(run, e => e.getStatus() === 401);
      else {
        assert.equal(run(), true);
        assert.deepEqual(req.user, { id: user.id, role: user.role, fullName: user.fullName });
      }
    }
  }
  check(first.accessToken);
  check(first.refreshToken);
  check('');
  const now = Date.now;
  Date.now = () => claims.exp * 1000;
  try {
    for (const guard of guards) {
      assert.throws(() => guard.canActivate({
        getClass() {}, getHandler() {}, switchToHttp: () => ({
          getRequest: () => ({ headers: { authorization: 'Bearer ' + first.accessToken } }),
        }),
      }), e => e.getStatus() === 401);
    }
    user.fullName = 'Trần Văn B';
    user.role = 'OWNER';
    const next = await auth.refreshTokens(first.refreshToken);
    check(next.accessToken);
    await assert.rejects(auth.refreshTokens(first.refreshToken), e => e.getStatus() === 401);
    user.isActive = false;
    await assert.rejects(auth.refreshTokens(next.refreshToken), e => e.getStatus() === 401);
  } finally { Date.now = now; }
  console.log('PASS RS256, local guards, 15m expiry, refreshed claims, rotation and inactive account');
}
test().catch(error => { console.error(error); process.exitCode = 1; });
