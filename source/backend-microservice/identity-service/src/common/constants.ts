import { InjectionToken } from '@nestjs/common';
import type { IResetPasswordTokenRepository } from '@modules/auth/repositories/reset-password-token.repository.interface';

export const RESET_PASSWORD_TOKEN_REPOSITORY_TOKEN: InjectionToken<IResetPasswordTokenRepository> = Symbol('IResetPasswordTokenRepository');
