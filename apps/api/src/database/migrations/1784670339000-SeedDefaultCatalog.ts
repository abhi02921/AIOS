import type { MigrationInterface, QueryRunner } from 'typeorm';

const DEFAULT_WORKSPACE_ID = '01900000-0000-7000-8000-000000000001';
const HTTP_TOOL_ID = '01900000-0000-7000-8000-000000000010';
const JSON_TOOL_ID = '01900000-0000-7000-8000-000000000011';
const SDLC_TEMPLATE_ID = '01900000-0000-7000-8000-000000000100';

const httpToolSchema = {
  type: 'object',
  required: ['method', 'url'],
  additionalProperties: false,
  properties: {
    method: {
      type: 'string',
      enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    },
    url: { type: 'string', minLength: 1 },
    headers: {
      type: 'object',
      additionalProperties: { type: 'string' },
    },
    body: {},
    timeoutSeconds: { type: 'integer', minimum: 1, maximum: 120 },
  },
};

const jsonTransformSchema = {
  type: 'object',
  required: ['operation'],
  additionalProperties: false,
  properties: {
    operation: {
      type: 'string',
      enum: ['pick', 'merge', 'stringify'],
    },
    input: {},
    fields: {
      type: 'array',
      items: { type: 'string' },
    },
    value: {},
  },
};

const sdlcBundle = {
  agents: [
    {
      key: 'product',
      name: 'Product Manager',
      description:
        'Turns a request into explicit requirements and acceptance criteria.',
      role: 'Product manager',
      goal: 'Produce a concise, testable product brief.',
      systemPrompt:
        'Clarify the requested outcome, constraints, risks, and measurable acceptance criteria.',
      modelProvider: 'ollama',
      modelId: 'llama3.2',
      temperature: 0.2,
      memoryType: 'session',
      retryMax: 2,
      retryBackoffMs: 500,
      timeoutSeconds: 120,
    },
    {
      key: 'architect',
      name: 'Software Architect',
      description: 'Produces a safe implementation design.',
      role: 'Software architect',
      goal: 'Design the smallest maintainable implementation.',
      systemPrompt:
        'Create an implementation design with boundaries, failure modes, and verification.',
      modelProvider: 'ollama',
      modelId: 'llama3.2',
      temperature: 0.1,
      memoryType: 'session',
      retryMax: 2,
      retryBackoffMs: 500,
      timeoutSeconds: 120,
    },
    {
      key: 'developer',
      name: 'Developer',
      description: 'Produces the implementation proposal.',
      role: 'Senior developer',
      goal: 'Implement the approved requirements and design.',
      systemPrompt:
        'Return implementation output with explicit assumptions and tests.',
      modelProvider: 'ollama',
      modelId: 'llama3.2',
      temperature: 0.15,
      memoryType: 'session',
      retryMax: 2,
      retryBackoffMs: 500,
      timeoutSeconds: 180,
      tools: [{ toolId: JSON_TOOL_ID, config: { operation: 'stringify' } }],
    },
    {
      key: 'qa',
      name: 'QA Reviewer',
      description: 'Checks the proposal against acceptance criteria.',
      role: 'QA reviewer',
      goal: 'Find correctness and regression risks.',
      systemPrompt:
        'Evaluate the implementation and return passed, findings, and recommended fixes.',
      modelProvider: 'ollama',
      modelId: 'llama3.2',
      temperature: 0,
      memoryType: 'none',
      retryMax: 1,
      retryBackoffMs: 500,
      timeoutSeconds: 120,
    },
    {
      key: 'release',
      name: 'Release Writer',
      description: 'Summarizes the final approved result.',
      role: 'Release manager',
      goal: 'Produce the final user-facing handoff.',
      systemPrompt:
        'Summarize what was delivered, verification completed, and remaining risks.',
      modelProvider: 'ollama',
      modelId: 'llama3.2',
      temperature: 0.1,
      memoryType: 'none',
      retryMax: 1,
      retryBackoffMs: 500,
      timeoutSeconds: 120,
    },
  ],
  teams: [
    {
      key: 'delivery_team',
      name: 'Delivery Team',
      description:
        'Architecture, implementation, and QA working under a supervisor.',
      supervisorConfig: {
        strategy: 'dynamic',
        maxTurns: 6,
        retryMax: 1,
      },
      members: [
        { agentKey: 'architect', role: 'architect', order: 0 },
        { agentKey: 'developer', role: 'developer', order: 1 },
        { agentKey: 'qa', role: 'reviewer', order: 2 },
      ],
    },
  ],
  tools: [HTTP_TOOL_ID, JSON_TOOL_ID],
  workflow: {
    schemaVersion: '1.0',
    meta: {
      name: 'SDLC Delivery',
      description:
        'Clone-on-demand software delivery workflow covering all eight MVP node types.',
      guardrails: {
        maxSteps: 50,
        maxTokens: 100000,
        maxCostUsd: 2,
        maxSeconds: 600,
      },
    },
    nodes: [
      {
        id: 'trigger',
        type: 'trigger',
        position: { x: 0, y: 0 },
        properties: {
          triggerType: 'manual',
          inputSchema: {
            type: 'object',
            required: ['request'],
            properties: {
              request: { type: 'string', minLength: 1 },
              needsRework: { type: 'boolean', default: false },
            },
          },
        },
      },
      {
        id: 'brief',
        type: 'agent',
        position: { x: 220, y: 0 },
        properties: {
          agentRef: { agentId: 'product', version: 'current' },
          inputMapping: { request: '{{input.request}}' },
          outputKey: 'brief',
        },
      },
      {
        id: 'architecture',
        type: 'agent',
        position: { x: 440, y: 0 },
        properties: {
          agentRef: { agentId: 'architect', version: 'current' },
          inputMapping: { brief: '{{nodes.brief}}' },
          outputKey: 'architecture',
        },
      },
      {
        id: 'delivery',
        type: 'team',
        position: { x: 660, y: 0 },
        properties: {
          teamRef: { teamId: 'delivery_team' },
          mode: 'dynamic',
          supervisorConfig: { maxTurns: 6, retryMax: 1 },
          inputMapping: {
            brief: '{{nodes.brief}}',
            architecture: '{{nodes.architecture}}',
          },
          outputKey: 'delivery',
        },
      },
      {
        id: 'parallel_review',
        type: 'parallel',
        position: { x: 880, y: 0 },
        properties: {
          branches: [
            { id: 'normalize', label: 'Normalize output' },
            { id: 'quality', label: 'Quality review' },
          ],
          joinNodeId: 'review_gate',
          failurePolicy: 'fail_fast',
          joinPolicy: 'all',
        },
      },
      {
        id: 'normalize_output',
        type: 'tool',
        position: { x: 1100, y: -120 },
        properties: {
          toolId: JSON_TOOL_ID,
          config: {
            operation: 'stringify',
            input: '{{nodes.delivery}}',
          },
          outputKey: 'normalized',
        },
      },
      {
        id: 'quality_review',
        type: 'agent',
        position: { x: 1100, y: 120 },
        properties: {
          agentRef: { agentId: 'qa', version: 'current' },
          inputMapping: { delivery: '{{nodes.delivery}}' },
          outputKey: 'quality',
        },
      },
      {
        id: 'review_gate',
        type: 'human_approval',
        position: { x: 1320, y: 0 },
        properties: {
          title: 'Approve delivery result',
          instructions:
            'Review the implementation and QA findings. Edit the release note if needed.',
          presentMapping: {
            delivery: '{{nodes.delivery}}',
            quality: '{{nodes.quality}}',
          },
          editableSchema: {
            type: 'object',
            properties: {
              releaseNote: { type: 'string' },
            },
          },
        },
      },
      {
        id: 'rework_decision',
        type: 'decision',
        position: { x: 1540, y: -60 },
        properties: {
          conditions: [
            {
              id: 'rework',
              label: 'Rework',
              when: {
                field: 'input.needsRework',
                op: 'eq',
                value: true,
              },
            },
          ],
          defaultHandle: 'release',
        },
      },
      {
        id: 'rework_loop',
        type: 'loop',
        position: { x: 1760, y: -160 },
        properties: {
          mode: 'count',
          count: 1,
          maxIterations: 1,
        },
      },
      {
        id: 'release',
        type: 'agent',
        position: { x: 1980, y: 40 },
        properties: {
          agentRef: { agentId: 'release', version: 'current' },
          inputMapping: {
            delivery: '{{nodes.delivery}}',
            quality: '{{nodes.quality}}',
          },
          outputKey: 'final',
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'trigger', target: 'brief' },
      { id: 'e2', source: 'brief', target: 'architecture' },
      { id: 'e3', source: 'architecture', target: 'delivery' },
      { id: 'e4', source: 'delivery', target: 'parallel_review' },
      {
        id: 'e5',
        source: 'parallel_review',
        sourceHandle: 'normalize',
        target: 'normalize_output',
      },
      {
        id: 'e6',
        source: 'parallel_review',
        sourceHandle: 'quality',
        target: 'quality_review',
      },
      { id: 'e7', source: 'normalize_output', target: 'review_gate' },
      { id: 'e8', source: 'quality_review', target: 'review_gate' },
      {
        id: 'e9',
        source: 'review_gate',
        sourceHandle: 'approved',
        target: 'rework_decision',
      },
      {
        id: 'e10',
        source: 'review_gate',
        sourceHandle: 'rejected',
        target: 'release',
      },
      {
        id: 'e11',
        source: 'rework_decision',
        sourceHandle: 'rework',
        target: 'rework_loop',
      },
      {
        id: 'e12',
        source: 'rework_decision',
        sourceHandle: 'release',
        target: 'release',
      },
      {
        id: 'e13',
        source: 'rework_loop',
        sourceHandle: 'iterate',
        target: 'delivery',
      },
      {
        id: 'e14',
        source: 'rework_loop',
        sourceHandle: 'exit',
        target: 'release',
      },
    ],
  },
};

export class SeedDefaultCatalog1784670339000 implements MigrationInterface {
  name = 'SeedDefaultCatalog1784670339000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO app.workspaces (id, name)
       VALUES ($1, $2)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, updated_at = now()`,
      [DEFAULT_WORKSPACE_ID, 'Default Workspace'],
    );

    await queryRunner.query(
      `INSERT INTO app.tools (id, key, name, description, kind, config_schema)
       VALUES
         ($1, 'http_request', 'HTTP Request', $2, 'http', $3::jsonb),
         ($4, 'json_transform', 'JSON Transform', $5, 'builtin', $6::jsonb)
       ON CONFLICT (key) DO UPDATE SET
         name = EXCLUDED.name,
         description = EXCLUDED.description,
         kind = EXCLUDED.kind,
         config_schema = EXCLUDED.config_schema`,
      [
        HTTP_TOOL_ID,
        'SSRF-safe HTTP tool with bounded methods, timeout, redirects, and response size.',
        JSON.stringify(httpToolSchema),
        JSON_TOOL_ID,
        'Deterministic local JSON projection, merge, and serialization.',
        JSON.stringify(jsonTransformSchema),
      ],
    );

    await queryRunner.query(
      `INSERT INTO app.templates
         (id, name, description, category, bundle, is_seed)
       VALUES ($1, $2, $3, $4, $5::jsonb, true)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         description = EXCLUDED.description,
         category = EXCLUDED.category,
         bundle = EXCLUDED.bundle,
         is_seed = true,
         deleted_at = NULL,
         updated_at = now()`,
      [
        SDLC_TEMPLATE_ID,
        'SDLC Delivery',
        'Clone-on-demand multi-agent delivery workflow with approval and recovery seams.',
        'Software Delivery',
        JSON.stringify(sdlcBundle),
      ],
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM app.templates WHERE id = $1`, [
      SDLC_TEMPLATE_ID,
    ]);
    await queryRunner.query(`DELETE FROM app.tools WHERE id IN ($1, $2)`, [
      HTTP_TOOL_ID,
      JSON_TOOL_ID,
    ]);
    await queryRunner.query(`DELETE FROM app.workspaces WHERE id = $1`, [
      DEFAULT_WORKSPACE_ID,
    ]);
  }
}
