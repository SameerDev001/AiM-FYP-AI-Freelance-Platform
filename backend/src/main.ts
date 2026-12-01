import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { IncomingMessage, ServerResponse } from 'node:http';
import helmetImport, { type HelmetOptions } from 'helmet';
import { AppModule } from './app.module.js';

// helmet ships separate ESM and CommonJS type files. Some build tools (Vercel's included)
// resolve the CommonJS one, where the default import is typed as the module object rather
// than the function. Unwrap it so the call works under every module resolution mode.
type HelmetMiddleware = (
  options?: Readonly<HelmetOptions>,
) => (req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => void;
const helmetExport: unknown = helmetImport;
const helmet = (
  typeof helmetExport === 'function' ? helmetExport : (helmetExport as { default: unknown }).default
) as HelmetMiddleware;

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const configService = app.get(ConfigService);

  // On Vercel every request arrives through Vercel's proxy, which sets x-forwarded-for
  // to the real client IP. Trust it there so per-IP rate limits apply per visitor.
  if (process.env['VERCEL']) {
    app.set('trust proxy', true);
  }

  const apiPrefix: string = configService.get<string>('apiPrefix') ?? 'api';
  const frontendUrl: string = configService.get<string>('frontendUrl') ?? 'http://localhost:5173';
  const port: number = configService.get<number>('port') ?? 3000;

  // Security middleware
  app.use(helmet());

  // CORS – allow frontend origin
  app.enableCors({
    origin: frontendUrl,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  // Global API prefix: /api
  app.setGlobalPrefix(apiPrefix);

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Swagger documentation at /api/docs
  const swaggerConfig = new DocumentBuilder()
    .setTitle('AiM API')
    .setDescription(
      'AiM – AI Orchestrated Freelance Platform. Backend API documentation.',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup(`${apiPrefix}/docs`, app, document);

  await app.listen(port);

  console.log(`\n🚀 AiM Backend is running on: http://localhost:${port}/${apiPrefix}`);
  console.log(`📄 Swagger docs:              http://localhost:${port}/${apiPrefix}/docs`);
  console.log(`🌐 CORS origin allowed:        ${frontendUrl}\n`);
}

await bootstrap();
