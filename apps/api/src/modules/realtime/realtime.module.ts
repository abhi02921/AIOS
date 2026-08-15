import { Module } from '@nestjs/common';
import { HitlModule } from '../hitl/hitl.module.js';
import { RunsModule } from '../runs/runs.module.js';
import { RealtimeGateway } from './realtime.gateway.js';
import { RunEventsDlqService } from './run-events-dlq.service.js';
import { RunEventsInboxConsumer } from './run-events-inbox.consumer.js';
import { RunEventsProjectorService } from './run-events-projector.service.js';

@Module({
  imports: [RunsModule, HitlModule],
  providers: [
    RealtimeGateway,
    RunEventsProjectorService,
    RunEventsDlqService,
    RunEventsInboxConsumer,
  ],
  exports: [RealtimeGateway, RunEventsProjectorService],
})
export class RealtimeModule {}
