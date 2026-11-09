import { Controller, Get, Param, ParseEnumPipe, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { UsersService } from './users.service.js';
import { Role } from '@prisma/client';
import { ClerkAuthGuard } from '../auth/guards/clerk-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';

@ApiTags('users')
@ApiBearerAuth()
@UseGuards(ClerkAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'List platform users filtered by role (admin only)' })
  @ApiQuery({ name: 'role', enum: Role, required: false })
  async findAll(@Query('role', new ParseEnumPipe(Role, { optional: true })) role?: Role) {
    return this.usersService.findAll(role);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get user details by ID (admin only)' })
  async findById(@Param('id') id: string) {
    return this.usersService.findById(id);
  }
}
