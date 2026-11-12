import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AiModule } from '../../integrations/ai/ai.module.js';
import { ScopingController } from './scoping.controller.js';
import { ScopingService } from './scoping.service.js';

/** UC-02: Interactive AI Project Scoping. */
@Module({
  imports: [AuthModule, AiModule],
  controllers: [ScopingController],
  providers: [ScopingService],
  exports: [ScopingService],
})
export class ScopingModule {}
