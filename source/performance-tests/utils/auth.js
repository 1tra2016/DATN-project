import http from 'k6/http';
import { fail } from 'k6';
import { API_URL, jsonParams } from './config.js';
import { expectEnvelope } from './helpers.js';

export function getAuthToken() {
  if (!__ENV.AUTH_EMAIL || !__ENV.AUTH_PASSWORD) {
    fail(
      'Set AUTH_EMAIL and AUTH_PASSWORD to a valid STAFF or OWNER account for protected test flows.',
    );
  }

  const response = http.post(
    `${API_URL}/auth/login`,
    JSON.stringify({
      email: __ENV.AUTH_EMAIL,
      password: __ENV.AUTH_PASSWORD,
    }),
    jsonParams(null, 'auth_login'),
  );
  const data = expectEnvelope(response, 200, 'login');

  if (typeof data.accessToken !== 'string' || data.accessToken.length === 0) {
    fail('Login response did not contain data.accessToken.');
  }

  return data.accessToken;
}
