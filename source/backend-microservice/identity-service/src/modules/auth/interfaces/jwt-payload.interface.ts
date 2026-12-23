import { Role } from '@common/enums.js';

export interface IJwtPayload {
  sub: number;
  role: Role;
  fullName: string;
  iat?: number;
  exp?: number;
}
