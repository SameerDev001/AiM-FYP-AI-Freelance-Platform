import { Module } from '@nestjs/common';
import { AiModule } from '../../integrations/ai/ai.module.js';
import { PricingClientModule } from '../../integrations/pricing/pricing.module.js';
import { TrialController } from './trial.controller.js';
import { TrialService } from './trial.service.js';

/** Free, no-sign-in trial of the scoping assistant. Stores nothing. */
@Module({
  imports: [AiModule, PricingClientModule],
  controllers: [TrialController],
  providers: [TrialService],
})
export class TrialModule {}
