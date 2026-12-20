import { UnauthorizedException } from '@nestjs/common';
export function internalKey() {
  const key = process.env.INTERNAL_KEY;
  if (!key || key.length < 32) throw new Error('Missing INTERNAL_KEY');
  return key;
}
export function authorizeInternal(key: string) {
  if (key !== internalKey()) throw new UnauthorizedException();
}
export function sendInternal(url: string, data: unknown) {
  return fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-internal-key': internalKey() },
    body: JSON.stringify(data),
    redirect: 'error',
    signal: AbortSignal.timeout(3000),
  });
}
