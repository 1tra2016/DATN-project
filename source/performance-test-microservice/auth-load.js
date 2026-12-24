import { options as config, run, getAuthToken, get, assert, API_URL, jsonParams, expectEnvelope } from './common.js';
import http from 'k6/http';
import { sleep } from 'k6';

export const options = config(1, 5);
if (__ENV.REFRESH === 'yes' && (options.vus !== 1 || options.iterations !== 1)) throw Error('Use VUS=1 ITERATIONS=1 for refresh');
export function setup() { return __ENV.REFRESH === 'yes' ? null : getAuthToken(); }
export default function (token) {
  run(() => {
    if (!token) token = getAuthToken();
    assert(Array.isArray(get('/tables', 'protected_tables', token)), 'valid local JWT');
    if (__ENV.REFRESH === 'yes') {
      sleep(Number(__ENV.REFRESH_DELAY || 1));
      const r = http.post(API_URL + '/auth/refresh', null, jsonParams(null, 'refresh'));
      const fresh = expectEnvelope(r, 200, 'refresh').accessToken;
      assert(fresh && Array.isArray(get('/tables', 'refreshed_tables', fresh)), 'refreshed JWT');
    }
  });
}
