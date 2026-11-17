import { Module } from '@nestjs/common';
import { PricingModelClient } from './pricing-model.client.js';

@Module({
  providers: [PricingModelClient],
  exports: [PricingModelClient],
})
export class PricingClientModule {}
