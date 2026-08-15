import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { SnakeNamingStrategy } from '../common/database/snake-naming.strategy';
import { AgentVersionTool } from '../modules/agents/entities/agent-version-tool.entity';
import { AgentVersion } from '../modules/agents/entities/agent-version.entity';
import { Agent } from '../modules/agents/entities/agent.entity';
import { ApprovalRequest } from '../modules/hitl/entities/approval-request.entity';
import { EventInbox } from '../modules/runs/entities/event-inbox.entity';
import { JobOutbox } from '../modules/runs/entities/job-outbox.entity';
import { ProcessedEvent } from '../modules/runs/entities/processed-event.entity';
import { RunStep } from '../modules/runs/entities/run-step.entity';
import { Run } from '../modules/runs/entities/run.entity';
import { TeamMember } from '../modules/teams/entities/team-member.entity';
import { Team } from '../modules/teams/entities/team.entity';
import { ConnectorConnection } from '../modules/connectors/entities/connector-connection.entity';
import { Connector } from '../modules/connectors/entities/connector.entity';
import { Template } from '../modules/templates/entities/template.entity';
import { Tool } from '../modules/tools/entities/tool.entity';
import { WorkflowVersion } from '../modules/workflows/entities/workflow-version.entity';
import { Workflow } from '../modules/workflows/entities/workflow.entity';
import { Workspace } from '../modules/workspaces/entities/workspace.entity';

const appDataSource = new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL ?? 'postgresql://aios:aios@127.0.0.1:5432/aios',
  namingStrategy: new SnakeNamingStrategy(),
  synchronize: false,
  migrationsRun: false,
  migrationsTableName: 'aios_migrations',
  entities: [
    Workspace,
    Agent,
    AgentVersion,
    AgentVersionTool,
    Team,
    TeamMember,
    Tool,
    Connector,
    ConnectorConnection,
    Workflow,
    WorkflowVersion,
    Template,
    Run,
    RunStep,
    JobOutbox,
    EventInbox,
    ProcessedEvent,
    ApprovalRequest,
  ],
  migrations: [`${__dirname}/migrations/*.{ts,js}`],
  subscribers: [],
});

export default appDataSource;
