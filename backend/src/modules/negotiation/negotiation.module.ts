import { Module } from '@nestjs/common';
import { NegotiationController } from './negotiation.controller.js';
import { NegotiationService } from './negotiation.service.js';

@Module({
  controllers: [NegotiationController],
  providers: [NegotiationService],
})
export class NegotiationModule {}
