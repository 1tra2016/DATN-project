const configuredBaseUrl = (__ENV.BASE_URL || 'http://localhost:3000').replace(
  /\/+$/,
  '',
);

export const BASE_URL = configuredBaseUrl.replace(/\/api$/i, '');
export const API_URL = `${BASE_URL}/api`;

export const COMMON_THRESHOLDS = {
  http_req_failed: ['rate<0.01'],
  http_req_duration: ['p(95)<500'],
  checks: ['rate>0.99'],
};

export function jsonParams(token, name) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return {
    headers,
    tags: { name },
  };
}
