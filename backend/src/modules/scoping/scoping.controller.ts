import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import type { Request, Response } from 'express';
import { ClerkAuthGuard } from '../auth/guards/clerk-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { ScopingService, type ScopingEvent } from './scoping.service.js';
import { ImportConversationDto, SendMessageDto, UpdateBriefDto } from './dto/update-brief.dto.js';

/**
 * UC-02 Interactive AI Project Scoping. Client accounts only; every route
 * checks the project belongs to the caller (NFR-SEC-05).
 */
@ApiTags('scoping')
@ApiBearerAuth()
@UseGuards(ThrottlerGuard, ClerkAuthGuard, RolesGuard)
@Roles(Role.CLIENT)
@Controller('scoping/projects')
export class ScopingController {
  constructor(private readonly scoping: ScopingService) {}

  @Get()
  @ApiOperation({ summary: "List the client's draft and locked briefs (FR-SCP-09)" })
  async list(@Req() req: any) {
    return { projects: await this.scoping.list(req.user.id), aiAvailable: this.scoping.aiAvailable };
  }

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Start a new project brief (FR-SCP-01)' })
  async create(@Req() req: any) {
    return this.scoping.create(req.user.id);
  }

  @Post('import')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Continue a guest-trial conversation as a real project' })
  async importConversation(@Req() req: any, @Body() dto: ImportConversationDto) {
    return this.scoping.importConversation(req.user.id, dto.messages);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Brief, conversation and AI availability' })
  async get(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.scoping.get(req.user.id, id);
  }

  @Post(':id/messages')
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @ApiOperation({ summary: 'Send a message; streams the brief update and AI reply (server-sent events)' })
  @ApiProduces('text/event-stream')
  @ApiResponse({ status: 200, description: 'Events: message, brief, delta, done, fallback, error' })
  async sendMessage(
    @Req() req: Request & { user: { id: string } },
    @Res() res: Response,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendMessageDto,
  ) {
    // Ownership / locked checks before the stream opens, so these come back as normal HTTP errors.
    await this.scoping.assertCanMessage(req.user.id, id);

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const abort = new AbortController();
    res.on('close', () => abort.abort());
    const send = (e: ScopingEvent | { event: 'error'; data: { message: string } }) => {
      if (!res.writableEnded) res.write(`event: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`);
    };

    try {
      await this.scoping.sendMessage(req.user.id, id, dto.content, send, abort.signal);
    } catch (err: any) {
      send({
        event: 'error',
        data: { message: err?.response?.message ?? 'Something went wrong. Please try again.' },
      });
    } finally {
      res.end();
    }
  }

  @Put(':id/brief')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Edit the draft brief, or save the fallback form (FR-SCP-08)' })
  async updateBrief(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBriefDto) {
    return this.scoping.updateBrief(req.user.id, id, dto);
  }

  @Post(':id/lock')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Confirm and lock the brief (FR-SCP-06/07); requires ≥ 80% completeness' })
  async lock(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.scoping.lock(req.user.id, id);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a draft (locked briefs cannot be deleted)' })
  async remove(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    await this.scoping.remove(req.user.id, id);
  }
}
