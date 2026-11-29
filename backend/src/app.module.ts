import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import configuration from './config/configuration.js';
import { validationSchema } from './config/validation.js';
import { HealthModule } from './health/health.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { ProjectsModule } from './modules/projects/projects.module.js';
import { ScopingModule } from './modules/scoping/scoping.module.js';
import { PricingModule } from './modules/pricing/pricing.module.js';
import { MatchingModule } from './modules/matching/matching.module.js';
import { TrialModule } from './modules/trial/trial.module.js';
import { NegotiationModule } from './modules/negotiation/negotiation.module.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { PrismaModule } from './database/prisma.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validationSchema,
    }),
    // NFR-SEC-07: rate limiting. Applied per controller with ThrottlerGuard;
    // defaults here, stricter limits on auth routes via @Throttle.
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 60 }],
      errorMessage: 'Too many requests. Please wait a minute and try again.',
    }),
    PrismaModule,
    HealthModule,
    AuthModule,
    UsersModule,
    ProjectsModule,
    ScopingModule,
    PricingModule,
    MatchingModule,
    TrialModule,
    NegotiationModule,
    AdminModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
