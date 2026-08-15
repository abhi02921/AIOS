import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  });

  it('/api/v1/health (GET)', () => {
    return request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200)
      .expect({
        status: 'ok',
        service: 'aios-api',
        version: '0.1.0',
      });
  });

  it('/api/v1/ready (GET)', () => {
    return request(app.getHttpServer())
      .get('/api/v1/ready')
      .expect(200)
      .expect({
        status: 'ready',
        database: 'up',
        redis: 'up',
      });
  });

  it('rejects malformed resource identifiers before database access', () => {
    return request(app.getHttpServer())
      .get('/api/v1/public/workflows/not-a-uuid/trigger-schema')
      .expect(400)
      .expect('Content-Type', /application\/problem\+json/);
  });

  afterAll(async () => {
    await app.close();
  });
});
