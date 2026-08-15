import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AgentsModule } from '../agents/agents.module';
import { ProvidersModule } from '../providers/providers.module';
import { TeamsModule } from '../teams/teams.module';
import { ToolsModule } from '../tools/tools.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { Workflow } from './entities/workflow.entity';
import { WorkflowVersion } from './entities/workflow-version.entity';
import { GraphValidatorService } from './graph-validator.service';
import { PublicWorkflowsController } from './public-workflows.controller';
import { WorkflowVersionSubscriber } from './workflow-version.subscriber';
import { WorkflowRunCountSubscriber } from './workflow-run-count.subscriber';
import { WorkflowGenerateService } from './workflow-generate.service';
import { WorkflowsController } from './workflows.controller';
import { WorkflowsService } from './workflows.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Workflow, WorkflowVersion]),
    WorkspacesModule,
    AgentsModule,
    TeamsModule,
    ToolsModule,
    ProvidersModule,
  ],
  controllers: [WorkflowsController, PublicWorkflowsController],
  providers: [
    WorkflowsService,
    WorkflowGenerateService,
    GraphValidatorService,
    WorkflowVersionSubscriber,
    WorkflowRunCountSubscriber,
  ],
  exports: [WorkflowsService, GraphValidatorService],
})
export class WorkflowsModule {}
