import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AgentsModule } from '../agents/agents.module.js';
import { ConnectorsModule } from '../connectors/connectors.module';
import { TeamsModule } from '../teams/teams.module.js';
import { ToolsModule } from '../tools/tools.module';
import { WorkflowsModule } from '../workflows/workflows.module.js';
import { AgentPinResolver } from './agent-pin.resolver.js';
import { EventInbox } from './entities/event-inbox.entity.js';
import { JobOutbox } from './entities/job-outbox.entity.js';
import { ProcessedEvent } from './entities/processed-event.entity.js';
import { RunStep } from './entities/run-step.entity.js';
import { Run } from './entities/run.entity.js';
import { JobOutboxService } from './job-outbox.service.js';
import { RedisStreamsService } from './redis-streams.service.js';
import { RunLeaseService } from './run-lease.service.js';
import { RunStepSubscriber } from './run-step.subscriber.js';
import { RunSubscriber } from './run.subscriber.js';
import { RunsController } from './runs.controller.js';
import { RunsService } from './runs.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Run,
      RunStep,
      JobOutbox,
      EventInbox,
      ProcessedEvent,
    ]),
    WorkflowsModule,
    AgentsModule,
    TeamsModule,
    ToolsModule,
    ConnectorsModule,
  ],
  controllers: [RunsController],
  providers: [
    RunsService,
    JobOutboxService,
    RunLeaseService,
    RedisStreamsService,
    AgentPinResolver,
    RunSubscriber,
    RunStepSubscriber,
  ],
  exports: [
    RunsService,
    JobOutboxService,
    RunLeaseService,
    RedisStreamsService,
    TypeOrmModule,
  ],
})
export class RunsModule {}
