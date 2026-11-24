import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AiModule } from '../../integrations/ai/ai.module.js';
import { PricingModule } from '../pricing/pricing.module.js';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';

/** Admin dashboard metrics. */
@Module({
  imports: [AuthModule, AiModule, PricingModule],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
