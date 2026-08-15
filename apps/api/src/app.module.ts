import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import {
  ProblemDetailsFilter,
  RedisModule,
  createNestTypeOrmModuleOptions,
} from './common';
import { appConfigModule } from './config';
import { buildAppConfiguration } from './config/configuration.factory';
import { validateEnv } from './config/env.validation';
import { AgentsModule } from './modules/agents/agents.module';
import { ConnectorsModule } from './modules/connectors/connectors.module';
import { HitlModule } from './modules/hitl/hitl.module';
import { ProvidersModule } from './modules/providers/providers.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { RunsModule } from './modules/runs/runs.module';
import { TeamsModule } from './modules/teams/teams.module';
import { TemplatesModule } from './modules/templates/templates.module';
import { ToolsModule } from './modules/tools/tools.module';
import { WorkflowsModule } from './modules/workflows/workflows.module';
import { WorkspacesModule } from './modules/workspaces/workspaces.module';

@Module({
  imports: [
    appConfigModule,
    TypeOrmModule.forRootAsync({
      useFactory: () =>
        createNestTypeOrmModuleOptions(
          buildAppConfiguration(validateEnv(process.env)),
        ),
    }),
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60_000,
        limit: 120,
      },
    ]),
    RedisModule,
    WorkspacesModule,
    AgentsModule,
    TeamsModule,
    ToolsModule,
    ConnectorsModule,
    ProvidersModule,
    WorkflowsModule,
    TemplatesModule,
    RunsModule,
    HitlModule,
    RealtimeModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_FILTER,
      useClass: ProblemDetailsFilter,
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
