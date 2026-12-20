import { BadRequestException } from '@nestjs/common';
import { ErrorCode } from '@common/error-codes.js';
import { Role } from '@common/enums.js';
import { ROLES_KEY } from '@common/decorators/roles.decorator.js';
import type { IRefreshTokenRepository } from '@modules/auth/repositories/refresh-token.repository.interface.js';
import { User } from './entities/user.entity.js';
import { CreateUserDto, UpdateUserDto } from './dtos/user-dtos.js';
import { UserController } from './users.controller.js';
import type { IUserRepository } from './repositories/user.repository.interface.js';
import { UsersService } from './users.service.js';

describe('UsersService account management', () => {
  let service: UsersService;
  let userRepository: jest.Mocked<IUserRepository>;
  let refreshTokenRepository: jest.Mocked<IRefreshTokenRepository>;

  beforeEach(() => {
    userRepository = {
      findById: jest.fn(),
      findAll: jest.fn(),
      findWithOptions: jest.fn(),
      save: jest.fn(),
      saveMany: jest.fn(),
      delete: jest.fn(),
      softDelete: jest.fn(),
      exists: jest.fn(),
      findByEmail: jest.fn(),
      findByPhone: jest.fn(),
      findPaginated: jest.fn(),
    };
    refreshTokenRepository = {
      findByUserId: jest.fn(),
      upsertForUser: jest.fn(),
      revokeByUserId: jest.fn(),
    };
    service = new UsersService(userRepository, refreshTokenRepository);
  });

  it('creates users with a server-generated password hash and no exposed password', async () => {
    userRepository.findByEmail.mockResolvedValue(null);
    userRepository.save.mockImplementation(async (user) =>
      Object.assign(user, { id: 12 }),
    );
    const dto: CreateUserDto = {
      email: 'staff@example.com',
      role: Role.STAFF,
      fullName: 'Test Staff',
    };

    const created = await service.create(dto);

    expect(userRepository.save.mock.calls[0][0].passwordHash).toMatch(
      /^\$2[aby]\$/,
    );
    expect(created).not.toHaveProperty('passwordHash');
    expect(created).not.toHaveProperty('password');
  });

  it('rejects editing the authenticated user through staff management', async () => {
    userRepository.findById.mockResolvedValue(
      Object.assign(new User(), {
        id: 12,
        email: 'owner@example.com',
        fullName: 'Owner',
        role: Role.OWNER,
        passwordHash: 'stored-hash',
      }),
    );

    let caught: unknown;
    try {
      await service.update(12, { fullName: 'Changed name' }, 12);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(BadRequestException);
    if (caught instanceof BadRequestException) {
      expect(caught.getResponse()).toMatchObject({
        errorCode: ErrorCode.CANNOT_EDIT_SELF,
      });
    }
    expect(userRepository.save).not.toHaveBeenCalled();
  });

  it('does not mutate email or password even if extra fields bypass DTO validation', async () => {
    const user = Object.assign(new User(), {
      id: 14,
      email: 'staff@example.com',
      fullName: 'Old name',
      role: Role.STAFF,
      passwordHash: 'existing-hash',
    });
    userRepository.findById.mockResolvedValue(user);
    userRepository.save.mockResolvedValue(user);
    const dto = Object.assign(new UpdateUserDto(), {
      fullName: 'Updated name',
      email: 'changed@example.com',
      password: 'new-password',
    });

    await service.update(14, dto, 1);

    expect(user.email).toBe('staff@example.com');
    expect(user.passwordHash).toBe('existing-hash');
    expect(user.fullName).toBe('Updated name');
  });

  it('restricts staff-management endpoints to owners', () => {
    expect(Reflect.getMetadata(ROLES_KEY, UserController)).toEqual([
      Role.OWNER,
    ]);
  });
});
