import type { ToolSnapshot } from '@aios/shared';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  notFoundProblem,
  validationProblem,
} from '../workspaces/exceptions/problem.exception';
import { TOOL_CONFIG_VALIDATION_PATH } from './constants/tools.constants';
import { Tool } from './entities/tool.entity';
import {
  validateToolConfig,
  type ValidateToolConfigOptions,
} from './utils/config-validator.util';

export interface ToolCatalogItem {
  id: string;
  key: string;
  name: string;
  description: string | null;
  kind: Tool['kind'];
  connectorId: string | null;
  configSchema: Tool['configSchema'];
  createdAt: string;
}

export interface ToolCatalogSnapshot {
  schemaVersion: '1.0';
  tools: ToolCatalogItem[];
}

@Injectable()
export class ToolsService {
  constructor(
    @InjectRepository(Tool)
    private readonly toolRepository: Repository<Tool>,
  ) {}

  async list(): Promise<{ items: ToolCatalogItem[] }> {
    const tools = await this.toolRepository.find({
      order: { key: 'ASC' },
    });
    return { items: tools.map((tool) => this.toCatalogItem(tool)) };
  }

  async findById(toolId: string): Promise<ToolCatalogItem> {
    const tool = await this.toolRepository.findOne({ where: { id: toolId } });
    if (!tool) {
      throw notFoundProblem(`Tool ${toolId} was not found`);
    }
    return this.toCatalogItem(tool);
  }

  async findByKey(key: string): Promise<ToolCatalogItem> {
    const tool = await this.toolRepository.findOne({ where: { key } });
    if (!tool) {
      throw notFoundProblem(`Tool ${key} was not found`);
    }
    return this.toCatalogItem(tool);
  }

  async validateConfig(
    toolId: string,
    config: ToolSnapshot['config'],
    options: ValidateToolConfigOptions = {},
  ): Promise<void> {
    const tool = await this.toolRepository.findOne({ where: { id: toolId } });
    if (!tool) {
      throw notFoundProblem(`Tool ${toolId} was not found`);
    }

    const result = validateToolConfig(tool.configSchema, config, options);
    if (!result.valid) {
      throw validationProblem(
        `Tool config for ${tool.key} is invalid`,
        undefined,
        result.errors.map((error) => ({
          field: `${TOOL_CONFIG_VALIDATION_PATH}.${error.field}`,
          message: error.message,
        })),
      );
    }
  }

  async getCatalogSnapshot(): Promise<ToolCatalogSnapshot> {
    const tools = await this.toolRepository.find({
      order: { key: 'ASC' },
    });

    return {
      schemaVersion: '1.0',
      tools: tools.map((tool) => this.toCatalogItem(tool)),
    };
  }

  async buildToolSnapshot(
    toolId: string,
    config: ToolSnapshot['config'],
  ): Promise<ToolSnapshot> {
    const tool = await this.findById(toolId);
    await this.validateConfig(toolId, config);
    return {
      toolId,
      key: tool.key,
      kind: tool.kind,
      config,
      configSchema: tool.configSchema,
      connectorId: tool.connectorId ?? undefined,
    };
  }

  private toCatalogItem(tool: Tool): ToolCatalogItem {
    return {
      id: tool.id,
      key: tool.key,
      name: tool.name,
      description: tool.description,
      kind: tool.kind,
      connectorId: tool.connectorId,
      configSchema: tool.configSchema,
      createdAt: tool.createdAt.toISOString(),
    };
  }
}
