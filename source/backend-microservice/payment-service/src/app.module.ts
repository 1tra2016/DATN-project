import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import configuration from '@config/configuration.js';
import { RolesGuard } from '@common/guards/roles.guard.js';
import { ProfileGuard } from './profile.guard.js';

import { PaymentsModule } from './modules/payments/payments.module.js';
function validateConnections(env: Record<string, string>) {
  if (!env.PAYMENT_INTERNAL_KEY || env.PAYMENT_INTERNAL_KEY.length < 32) throw new Error('PAYMENT_INTERNAL_KEY requires at least 32 characters');
  for (const name of ['ORDERING_URL']) {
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
        // SQL migrations own the schema, including partial indexes and locking constraints.
        synchronize: false,
        ...(configService.get('database.ssl') && { ssl: { rejectUnauthorized: true } }),
      }),
    }),
    PaymentsModule,
  ],
  controllers: [],
  providers: [AppService, { provide: APP_GUARD, useClass: ProfileGuard }, { provide: APP_GUARD, useClass: RolesGuard }],
})
export class AppModule {}
