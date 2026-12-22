import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import configuration from '@config/configuration.js';
import { RolesGuard } from '@common/guards/roles.guard.js';
import { ProfileGuard } from './profile.guard.js';

import { OrdersModule } from './modules/orders/orders.module.js';
import { TableModule } from './modules/tables/table.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { RealtimeModule } from './modules/realtime/realtime.module.js';

function validateConnections(env: Record<string, string>) {
  if (!env.INTERNAL_KEY || env.INTERNAL_KEY.length < 32) throw new Error('INTERNAL_KEY requires at least 32 characters');
  for (const name of ['IDENTITY_URL', 'CATALOG_URL']) {
    if (!env[name] || !['http:', 'https:'].includes(new URL(env[name]).protocol)) throw new Error('Invalid ' + name);
  }
  if (!env.PAYMENT_INTERNAL_KEY || env.PAYMENT_INTERNAL_KEY.length<32) throw Error('Missing PAYMENT_INTERNAL_KEY');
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
    OrdersModule,
    TableModule,
    ReportsModule,
    RealtimeModule,
  ],
  controllers: [AppController],
  providers: [AppService, { provide: APP_GUARD, useClass: ProfileGuard }, { provide: APP_GUARD, useClass: RolesGuard }],
})
export class AppModule {}
