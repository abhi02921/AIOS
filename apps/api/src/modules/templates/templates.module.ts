import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AgentsModule } from '../agents/agents.module';
import { TeamsModule } from '../teams/teams.module';
import { WorkflowsModule } from '../workflows/workflows.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { Template } from './entities/template.entity';
import { TemplatesController } from './templates.controller';
import { TemplatesService } from './templates.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Template]),
    WorkspacesModule,
    AgentsModule,
    TeamsModule,
    WorkflowsModule,
  ],
  controllers: [TemplatesController],
  providers: [TemplatesService],
  exports: [TemplatesService],
})
export class TemplatesModule {}
