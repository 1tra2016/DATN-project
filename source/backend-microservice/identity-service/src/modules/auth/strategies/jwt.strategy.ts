import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createPublicKey } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsersService } from '@modules/users/users.service.js';
import { IJwtPayload } from '@modules/auth/interfaces/jwt-payload.interface.js';
import { ErrorCode } from '@common/error-codes.js';

/**
 * Passport JWT strategy for access token validation.
 *
 * How it works:
 * 1. Extracts JWT from the Authorization header (Bearer scheme)
 * 2. Verifies the token signature using the RSA public key
 * 3. Calls validate() with the decoded payload
 * 4. validate() looks up the user in DB and checks if account is active
 * 5. The returned user object is attached to request.user
 *
 * This strategy runs on every request (unless @Public() is set).
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly configService: ConfigService,
    private readonly usersService: UsersService,
  ) {
    const publicKey = configService.getOrThrow<string>('jwt.accessPublicKey');
    const privateKey = configService.getOrThrow<string>('jwt.accessPrivateKey');
    if (!privateKey.includes('BEGIN PRIVATE KEY') || !publicKey.includes('BEGIN PUBLIC KEY') ||
        !createPublicKey(privateKey).equals(createPublicKey(publicKey)) ||
        createPublicKey(publicKey).asymmetricKeyType !== 'rsa') {
      throw new Error('Expected a matching RSA access token key pair');
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: publicKey,
      algorithms: ['RS256'],
      issuer: 'identity-service',
      audience: 'restaurant-api',
    });
  }

  async validate(payload: IJwtPayload) {
    if (!Number.isSafeInteger(payload.sub) || !Number.isSafeInteger(payload.exp)) {
      throw new UnauthorizedException();
    }
    const user = await this.usersService.findById(payload.sub);

    if (!user) {
      throw new UnauthorizedException({
        message: 'User not found',
        errorCode: ErrorCode.USER_NOT_FOUND,
      });
    }

    if (!user.isActive) {
      throw new UnauthorizedException({
        message: 'Account has been deactivated',
        errorCode: ErrorCode.ACCOUNT_INACTIVE,
      });
    }

    const { passwordHash: _passwordHash, ...userWithoutPassword } = user;
    return userWithoutPassword;
  }
}
