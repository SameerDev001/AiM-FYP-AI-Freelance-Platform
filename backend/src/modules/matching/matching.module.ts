import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AiModule } from '../../integrations/ai/ai.module.js';
import { PricingModule } from '../pricing/pricing.module.js';
import { InvitationsController, MatchingController } from './matching.controller.js';
import { MatchingService } from './matching.service.js';

/** UC-04: Developer Vector Matching and Fair Discovery. */
@Module({
  imports: [AuthModule, AiModule, PricingModule],
  controllers: [MatchingController, InvitationsController],
  providers: [MatchingService],
  exports: [MatchingService],
})
export class MatchingModule {}
