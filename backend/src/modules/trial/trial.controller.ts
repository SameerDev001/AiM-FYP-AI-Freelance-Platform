import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { TrialMessageDto } from './dto/trial-message.dto.js';
import { TrialService, type TrialEvent } from './trial.service.js';

/**
 * Free trial of the scoping assistant. Public on purpose: no sign-in, nothing stored.
 * Abuse is limited per request here and per visitor / per day in TrialService.
 */
@ApiTags('trial')
@UseGuards(ThrottlerGuard)
@Controller('trial')
export class TrialController {
  constructor(private readonly trial: TrialService) {}

  @Get('status')
  @ApiOperation({ summary: 'Is the AI available, and how many free messages does a trial have?' })
  status() {
    return { aiAvailable: this.trial.aiAvailable, maxMessages: this.trial.maxMessages };
  }

  @Post('messages')
  @HttpCode(200)
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @ApiOperation({ summary: 'Send the conversation so far; streams the brief, the AI reply and a rough estimate (SSE)' })
  @ApiProduces('text/event-stream')
  async messages(@Req() req: Request, @Res() res: Response, @Body() dto: TrialMessageDto) {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const abort = new AbortController();
    res.on('close', () => abort.abort());
    const send = (e: TrialEvent | { event: 'error'; data: { message: string } }) => {
      if (!res.writableEnded) res.write(`event: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`);
    };

    try {
      await this.trial.run(dto.messages, req.ip ?? 'unknown', send, abort.signal);
    } catch {
      send({ event: 'error', data: { message: 'Something went wrong. Please try again.' } });
    } finally {
      res.end();
    }
  }
}
