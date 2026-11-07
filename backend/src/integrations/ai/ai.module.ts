import { Logger, Module } from '@nestjs/common';
import { GeminiService } from '../gemini/gemini.service.js';
import { OpenAiService } from '../openai/openai.service.js';
import { AI_PROVIDER, type AiProvider } from './ai-provider.interface.js';

/**
 * Picks the AI provider at startup from whichever API key is set, preferring
 * Gemini (free tier). With no key, the unconfigured Gemini provider is used so
 * scoping runs in manual-form fallback mode (FR-SCP-08).
 */
@Module({
  providers: [
    GeminiService,
    OpenAiService,
    {
      provide: AI_PROVIDER,
      inject: [GeminiService, OpenAiService],
      useFactory: (gemini: GeminiService, openai: OpenAiService): AiProvider => {
        const logger = new Logger('AiProvider');
        const active = gemini.isConfigured ? gemini : openai.isConfigured ? openai : gemini;
        if (active.isConfigured) logger.log(`AI scoping enabled via ${active.label}`);
        else logger.warn('No AI API key set: scoping runs in manual-form fallback mode.');
        return active;
      },
    },
  ],
  exports: [AI_PROVIDER],
})
export class AiModule {}
