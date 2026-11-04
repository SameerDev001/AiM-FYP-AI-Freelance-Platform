import { Test, TestingModule } from '@nestjs/testing';
import { HealthController } from './health.controller.js';
import { PrismaService } from '../database/prisma.service.js';

describe('HealthController', () => {
  let controller: HealthController;

  const mockPrismaService = {
    isHealthy: vi.fn().mockResolvedValue(true),
  };

  const mockResponse = {
    status: vi.fn(),
  } as any;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
      ],
    }).compile();

    controller = module.get<HealthController>(HealthController);
  });

  it('should return ok status when database is healthy', async () => {
    mockPrismaService.isHealthy.mockResolvedValueOnce(true);
    const result = await controller.check(mockResponse);
    expect(result.status).toBe('ok');
    expect(result.application).toBe('AiM Backend');
    expect(result.database).toBe('connected');
    expect(result.message).toBe('Backend is running successfully');
  });

  it('should return degraded status when database is disconnected', async () => {
    mockPrismaService.isHealthy.mockResolvedValueOnce(false);
    const result = await controller.check(mockResponse);
    expect(result.status).toBe('degraded');
    expect(result.database).toBe('disconnected');
    expect(mockResponse.status).toHaveBeenCalledWith(503);
  });
});
