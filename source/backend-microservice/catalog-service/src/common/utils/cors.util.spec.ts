import { isCorsOriginAllowed } from './cors.util.js';

describe('isCorsOriginAllowed', () => {
  it('allows origins listed in the environment value', () => {
    expect(
      isCorsOriginAllowed(
        'http://localhost:8080',
        'http://localhost:3001,http://localhost:8080',
      ),
    ).toBe(true);
  });

  it('rejects origins not listed in the environment value', () => {
    expect(
      isCorsOriginAllowed(
        'http://localhost:5173',
        'http://localhost:3001,http://localhost:8080',
      ),
    ).toBe(false);
  });

  it('allows requests without an Origin header', () => {
    expect(isCorsOriginAllowed(undefined, 'http://localhost:8080')).toBe(true);
  });
});
