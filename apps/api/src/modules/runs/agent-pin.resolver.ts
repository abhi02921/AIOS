import {
  modelSupportsMaxTokens,
  modelSupportsTemperature,
  type AgentVersionSnapshot,
  type ToolSnapshot,
} from '@aios/shared';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AgentVersionsService } from '../agents/agent-versions.service.js';
import { AgentsService } from '../agents/agents.service.js';
import type { AgentVersionResponse } from '../agents/mappers/agent.mapper.js';
import { parseStoredTemperature } from '../agents/utils/agent-instructions.util';
import { ConnectorsService } from '../connectors/connectors.service';
import { ToolsService } from '../tools/tools.service';

@Injectable()
export class AgentPinResolver {
  constructor(
    private readonly agentsService: AgentsService,
    private readonly agentVersionsService: AgentVersionsService,
    private readonly toolsService: ToolsService,
    private readonly connectorsService: ConnectorsService,
    private readonly dataSource: DataSource,
  ) {}

  async resolveAgentPin(
    agentId: string,
    version: number | 'current',
  ): Promise<AgentVersionSnapshot> {
    const manager = this.dataSource.manager;
    const agent = await this.agentsService.requireActiveAgent(manager, agentId);

    if (version === 'current') {
      if (!agent.currentVersionId) {
        throw new Error(`Agent ${agentId} has no current version`);
      }
      const loaded =
        await this.agentVersionsService.loadCurrentVersionWithTools(
          manager,
          agentId,
          agent.currentVersionId,
        );
      return this.fromLoadedVersion(loaded.version.agentId, loaded.version.id, {
        role: loaded.version.role,
        goal: loaded.version.goal,
        systemPrompt: loaded.version.systemPrompt,
        modelProvider: loaded.version.modelProvider,
        modelId: loaded.version.modelId,
        temperature: parseStoredTemperature(loaded.version.temperature),
        maxTokens: loaded.version.maxTokens,
        memoryType: loaded.version.memoryType,
        retryMax: loaded.version.retryMax,
        retryBackoffMs: loaded.version.retryBackoffMs,
        timeoutSeconds: loaded.version.timeoutSeconds,
        guardrails: loaded.version.guardrails ?? {},
        tools: loaded.tools.map((tool) => ({
          id: tool.id,
          toolId: tool.toolId,
          config: tool.config ?? {},
        })),
      });
    }

    const response = await this.agentsService.getVersion(agentId, version);
    return this.fromVersionResponse(response);
  }

  async resolveAgentVersionPin(
    agentId: string,
    agentVersionId: string,
  ): Promise<AgentVersionSnapshot> {
    await this.agentsService.requireActiveAgent(
      this.dataSource.manager,
      agentId,
    );
    const loaded = await this.agentVersionsService.loadCurrentVersionWithTools(
      this.dataSource.manager,
      agentId,
      agentVersionId,
    );
    return this.fromLoadedVersion(loaded.version.agentId, loaded.version.id, {
      role: loaded.version.role,
      goal: loaded.version.goal,
      systemPrompt: loaded.version.systemPrompt,
      modelProvider: loaded.version.modelProvider,
      modelId: loaded.version.modelId,
      temperature: parseStoredTemperature(loaded.version.temperature),
      maxTokens: loaded.version.maxTokens,
      memoryType: loaded.version.memoryType,
      retryMax: loaded.version.retryMax,
      retryBackoffMs: loaded.version.retryBackoffMs,
      timeoutSeconds: loaded.version.timeoutSeconds,
      guardrails: loaded.version.guardrails ?? {},
      tools: loaded.tools.map((tool) => ({
        id: tool.id,
        toolId: tool.toolId,
        config: tool.config ?? {},
      })),
    });
  }

  private async fromVersionResponse(
    response: AgentVersionResponse,
  ): Promise<AgentVersionSnapshot> {
    return this.fromLoadedVersion(response.agentId, response.id, response);
  }

  private async fromLoadedVersion(
    agentId: string,
    agentVersionId: string,
    response: Pick<
      AgentVersionResponse,
      | 'role'
      | 'goal'
      | 'systemPrompt'
      | 'modelProvider'
      | 'modelId'
      | 'temperature'
      | 'maxTokens'
      | 'memoryType'
      | 'retryMax'
      | 'retryBackoffMs'
      | 'timeoutSeconds'
      | 'guardrails'
      | 'tools'
    >,
  ): Promise<AgentVersionSnapshot> {
    const toolSnapshots: ToolSnapshot[] = await Promise.all(
      response.tools.map(async (tool) => {
        const catalogTool = await this.toolsService.findById(tool.toolId);
        await this.toolsService.validateConfig(tool.toolId, tool.config ?? {}, {
          requireRequired: false,
        });
        const snapshot: ToolSnapshot = {
          toolId: tool.toolId,
          key: catalogTool.key,
          kind: catalogTool.kind,
          config: tool.config ?? {},
          configSchema: catalogTool.configSchema,
          connectorId: catalogTool.connectorId ?? undefined,
        };
        if (catalogTool.kind === 'mcp') {
          if (!catalogTool.connectorId) {
            throw new Error(`MCP tool ${catalogTool.key} has no connector`);
          }
          const agent = await this.agentsService.requireActiveAgent(
            this.dataSource.manager,
            agentId,
          );
          const connection =
            await this.connectorsService.requireConnectedForConnector(
              agent.workspaceId,
              catalogTool.connectorId,
            );
          const accessToken =
            this.connectorsService.decryptAccessToken(connection);
          snapshot.mcpUrl =
            connection.mcpUrlOverride ?? connection.connector?.mcpUrl ?? undefined;
          snapshot.config = {
            ...snapshot.config,
            ...(accessToken ? { accessToken } : {}),
          };
        }
        return snapshot;
      }),
    );

    return {
      agentId,
      agentVersionId,
      role: response.role,
      goal: response.goal,
      systemPrompt: response.systemPrompt,
      modelProvider: response.modelProvider,
      modelId: response.modelId,
      temperature: response.temperature,
      maxTokens: response.maxTokens,
      supportsTemperature: modelSupportsTemperature(response.modelId),
      supportsMaxTokens: modelSupportsMaxTokens(response.modelId),
      memoryType: response.memoryType,
      retryMax: response.retryMax,
      retryBackoffMs: response.retryBackoffMs,
      timeoutSeconds: response.timeoutSeconds,
      guardrails: response.guardrails ?? {},
      tools: toolSnapshots,
    };
  }
}
