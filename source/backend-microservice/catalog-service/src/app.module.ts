import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import configuration from '@config/configuration.js';
import { RolesGuard } from '@common/guards/roles.guard.js';
import { ProfileGuard } from './profile.guard.js';

import { ItemsModule } from './modules/items/item.module.js';
import { CategoriesModule } from './modules/categories/categories.module.js';
import { UploadsModule } from './modules/uploads/uploads.module.js';

function validateConnections(env: Record<string, string>) {
  if (!env.INTERNAL_KEY || env.INTERNAL_KEY.length < 32) throw new Error('INTERNAL_KEY requires at least 32 characters');
  for (const name of ['IDENTITY_URL', 'ORDERING_URL']) {
    if (!env[name] || !['http:', 'https:'].includes(new URL(env[name]).protocol)) throw new Error('Invalid ' + name);
  }
  return env;
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      validate: validateConnections,
      load: [configuration],
    }),

    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.get('database.host'),
        port: configService.get('database.port'),
        username: configService.get('database.username'),
        password: configService.get('database.password'),
        database: configService.get('database.database'),
        autoLoadEntities: true,
        synchronize: process.env.DB_SYNC === 'true' && process.env.NODE_ENV !== 'production',
        ...(configService.get('database.ssl') && { ssl: { rejectUnauthorized: true } }),
      }),
    }),
    ItemsModule,
    CategoriesModule,
    UploadsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ProfileGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
