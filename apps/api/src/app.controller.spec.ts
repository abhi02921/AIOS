import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { RedisService } from './common';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        {
          provide: DataSource,
          useValue: { query: jest.fn().mockResolvedValue([{ '?column?': 1 }]) },
        },
        {
          provide: RedisService,
          useValue: { streams: { ping: jest.fn().mockResolvedValue('PONG') } },
        },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('health', () => {
    it('returns service health', () => {
      expect(appController.health()).toEqual({
        status: 'ok',
        service: 'aios-api',
        version: '0.1.0',
      });
    });

    it('checks readiness dependencies', async () => {
      await expect(appController.readiness()).resolves.toEqual({
        status: 'ready',
        database: 'up',
        redis: 'up',
      });
    });
  });
});
