import { UnauthorizedException } from '@nestjs/common';
export function internalKey() {
  const key = process.env.INTERNAL_KEY;
  if (!key || key.length < 32) throw new Error('Missing INTERNAL_KEY');
  return key;
}
export function authorizeInternal(key: string) {
  if (key !== internalKey()) throw new UnauthorizedException();
}
