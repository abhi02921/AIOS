import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { ToolsModule } from '../tools/tools.module';
import { ProvidersModule } from '../providers/providers.module';
import { AgentGenerateService } from './agent-generate.service';
import { AgentVersionSubscriber } from './agent-version.subscriber';
import { AgentVersionsService } from './agent-versions.service';
import { AgentsController } from './agents.controller';
import { AgentsService } from './agents.service';
import { Agent } from './entities/agent.entity';
import { AgentVersion } from './entities/agent-version.entity';
import { AgentVersionTool } from './entities/agent-version-tool.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Agent, AgentVersion, AgentVersionTool]),
    WorkspacesModule,
    ToolsModule,
    ProvidersModule,
  ],
  controllers: [AgentsController],
  providers: [
    AgentsService,
    AgentVersionsService,
    AgentGenerateService,
    AgentVersionSubscriber,
  ],
  exports: [AgentsService, AgentVersionsService],
})
export class AgentsModule {}
