import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createPublicKey } from 'node:crypto';
import { verify } from 'jsonwebtoken';
import { Role } from '@common/enums.js';
import { IS_PUBLIC_KEY } from '@common/decorators/public.decorator.js';

@Injectable()
export class ProfileGuard implements CanActivate {
  private readonly publicKey;

  constructor(private readonly reflector: Reflector) {
    const pem = Buffer.from(process.env.JWT_ACCESS_PUBLIC_KEY_B64 || '', 'base64').toString();
    if (!pem.startsWith('-----BEGIN PUBLIC KEY-----')) throw new Error('Missing JWT access public key');
    this.publicKey = createPublicKey(pem);
    if (this.publicKey.asymmetricKeyType !== 'rsa') throw new Error('Expected RSA public key');
  }

  canActivate(ctx: ExecutionContext) {
    if (this.reflector.getAllAndOverride(IS_PUBLIC_KEY, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest();
    const token = /^Bearer ([^ ]+)$/i.exec(req.headers.authorization || '')?.[1];
    if (!token) throw new UnauthorizedException();

    try {
      const claims = verify(token, this.publicKey, {
        algorithms: ['RS256'],
        issuer: 'identity-service',
        audience: 'restaurant-api',
        maxAge: '15m',
      });
      if (typeof claims === 'string' || !Number.isSafeInteger(claims.sub) ||
          !Number.isSafeInteger(claims.exp) || !Object.values(Role).includes(claims.role) ||
          typeof claims.fullName !== 'string') throw new UnauthorizedException();
      req.user = { id: claims.sub, role: claims.role, fullName: claims.fullName };
      return true;
    } catch {
      throw new UnauthorizedException();
    }
  }
}
