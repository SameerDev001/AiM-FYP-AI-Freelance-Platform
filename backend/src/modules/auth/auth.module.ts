import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { clerkClientProvider } from './clerk-client.provider.js';
import { ClerkAuthGuard } from './guards/clerk-auth.guard.js';
import { RolesGuard } from './guards/roles.guard.js';
import { ClerkClockService } from './clerk-clock.service.js';

@Module({
  controllers: [AuthController],
  providers: [AuthService, ClerkAuthGuard, RolesGuard, ClerkClockService, clerkClientProvider],
  exports: [AuthService, ClerkAuthGuard, RolesGuard, ClerkClockService],
})
export class AuthModule {}
