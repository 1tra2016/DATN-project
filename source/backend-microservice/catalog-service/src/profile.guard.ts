import { CanActivate, ExecutionContext, Injectable, HttpException, ServiceUnavailableException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '@common/decorators/public.decorator.js';

@Injectable()
export class ProfileGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  async canActivate(ctx: ExecutionContext) {
    if (this.reflector.getAllAndOverride(IS_PUBLIC_KEY, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest();
    try {
      const response = await fetch(process.env.IDENTITY_URL + '/api/auth/profile', {
        headers: { authorization: req.headers.authorization || '' },
        redirect: 'error',
        signal: AbortSignal.timeout(3000),
      });
      const body = await response.json();
      if ([401, 403].includes(response.status)) throw new HttpException(body, response.status);
      if (!response.ok || !body.success || !body.data?.isActive || !Number.isInteger(body.data.id)) throw new Error();
      req.user = body.data;
      return true;
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw new ServiceUnavailableException('Identity unavailable');
    }
  }
}
