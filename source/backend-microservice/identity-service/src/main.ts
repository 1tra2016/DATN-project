// Must be first: pins the process timezone to UTC before any DB/date usage.
import './set-timezone.js';
import { tracing } from './tracing.js';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';
import { HttpExceptionFilter } from '@common/filters/http-exception.filter.js';
import { getCorsOrigins } from '@common/utils/cors.util.js';

import { writeFileSync } from 'fs';
import { join } from 'path';

(async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });

  app.use(cookieParser());

  app.setGlobalPrefix('api');

  // Enable CORS
  app.enableCors({
    origin: getCorsOrigins(process.env.CORS_ORIGIN),
    credentials: true,
  });

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Global exception filter
  app.useGlobalFilters(new HttpExceptionFilter());

  // Configure Swagger API metadata and parameters
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Restaurant Ordering System API')
    .setDescription('Backend API specifications and test panel for the F&B ordering system.')
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        name: 'JWT',
        description: 'Enter your JWT access token to access secured routes',
        in: 'header',
      },
      'JWT-auth',
    )
    .build();

  // Generate OpenAPI document
  const document = SwaggerModule.createDocument(app, swaggerConfig);

  // Export OpenAPI JSON
  if (process.env.EXPORT_OPENAPI === 'true')
    writeFileSync(join(process.cwd(), 'identity-openapi.json'), JSON.stringify(document, null, 2), 'utf-8');

  if (tracing) {
    const shutdown = () => void tracing?.shutdown().catch(() => undefined);
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
  }
  app.enableShutdownHooks();

  // Serve Swagger UI documentation at /api/docs
  SwaggerModule.setup('/api/docs', app, document);

  await app.listen(process.env.PORT ?? 3000, process.env.LISTEN_HOST ?? '0.0.0.0');
})().catch((error) => {
  console.error('Error starting application:', error);
  process.exit(1);
});
