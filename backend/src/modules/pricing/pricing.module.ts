import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PricingClientModule } from '../../integrations/pricing/pricing.module.js';
import { PricingController } from './pricing.controller.js';
import { PricingService } from './pricing.service.js';

/** UC-03: Regional Cost & Duration Estimation. */
@Module({
  imports: [AuthModule, PricingClientModule],
  controllers: [PricingController],
  providers: [PricingService],
  exports: [PricingService],
})
export class PricingModule {}
