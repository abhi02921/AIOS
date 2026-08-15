import type { MigrationInterface, QueryRunner } from 'typeorm';

const DEFAULT_WORKSPACE_ID = '01900000-0000-7000-8000-000000000001';

const STARTERS = [
  {
    agentId: '01900000-0000-7000-8000-000000000201',
    versionId: '01900000-0000-7000-8000-000000000211',
    name: 'Researcher',
    description: 'Gathers facts and sources into a short brief.',
    role: 'researcher',
    goal: 'Produce a sourced research brief.',
    systemPrompt:
      'You are a researcher. Gather the relevant facts, cite assumptions, and return a concise brief the next step can use.',
  },
  {
    agentId: '01900000-0000-7000-8000-000000000202',
    versionId: '01900000-0000-7000-8000-000000000212',
    name: 'Writer',
    description: 'Turns a brief into a clear written artifact.',
    role: 'writer',
    goal: 'Draft a readable deliverable from the prior step.',
    systemPrompt:
      'You are a writer. Turn the incoming brief into a clear, structured artifact. Do not invent facts that were not provided.',
  },
  {
    agentId: '01900000-0000-7000-8000-000000000203',
    versionId: '01900000-0000-7000-8000-000000000213',
    name: 'Reviewer',
    description: 'Checks quality, risks, and completeness.',
    role: 'reviewer',
    goal: 'Flag issues and say whether the work is ready.',
    systemPrompt:
      'You are a reviewer. Check correctness, gaps, and risks. Return passed, findings, and recommended fixes.',
  },
  {
    agentId: '01900000-0000-7000-8000-000000000204',
    versionId: '01900000-0000-7000-8000-000000000214',
    name: 'Support triage',
    description: 'Classifies inbound requests and suggests a next action.',
    role: 'triage',
    goal: 'Route a request with a short rationale.',
    systemPrompt:
      'You are a support triage agent. Classify the request, extract the ask, and recommend the next action.',
  },
] as const;

export class SeedStarterAgents1786712488339 implements MigrationInterface {
  name = 'SeedStarterAgents1786712488339';

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const starter of STARTERS) {
      await queryRunner.query(
        `INSERT INTO app.agents (id, workspace_id, name, description, current_version_id, version_count)
         VALUES ($1, $2, $3, $4, NULL, 0)
         ON CONFLICT (id) DO NOTHING`,
        [
          starter.agentId,
          DEFAULT_WORKSPACE_ID,
          starter.name,
          starter.description,
        ],
      );

      await queryRunner.query(
        `INSERT INTO app.agent_versions (
           id, agent_id, version_number, role, goal, system_prompt,
           model_provider, model_id, temperature, memory_type,
           retry_max, retry_backoff_ms, timeout_seconds, guardrails
         )
         VALUES (
           $1, $2, 1, $3, $4, $5,
           'ollama', 'llama3.2', 0.2, 'session',
           2, 500, 120, '{}'::jsonb
         )
         ON CONFLICT (id) DO NOTHING`,
        [
          starter.versionId,
          starter.agentId,
          starter.role,
          starter.goal,
          starter.systemPrompt,
        ],
      );

      await queryRunner.query(
        `UPDATE app.agents
         SET current_version_id = $1,
             version_count = 1,
             updated_at = now()
         WHERE id = $2
           AND current_version_id IS NULL`,
        [starter.versionId, starter.agentId],
      );
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const agentIds = STARTERS.map((starter) => starter.agentId);
    const versionIds = STARTERS.map((starter) => starter.versionId);
    await queryRunner.query(
      `UPDATE app.agents SET current_version_id = NULL WHERE id = ANY($1::uuid[])`,
      [agentIds],
    );
    await queryRunner.query(
      `DELETE FROM app.agent_versions WHERE id = ANY($1::uuid[])`,
      [versionIds],
    );
    await queryRunner.query(`DELETE FROM app.agents WHERE id = ANY($1::uuid[])`, [
      agentIds,
    ]);
  }
}
