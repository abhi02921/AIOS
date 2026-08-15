import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AgentVersionOptionalFields1786712488338 implements MigrationInterface {
  name = 'AgentVersionOptionalFields1786712488338';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "app"."agent_versions" DROP CONSTRAINT "agent_versions_values_check"`,
    );
    await queryRunner.query(
      `ALTER TABLE "app"."agent_versions" ALTER COLUMN "role" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "app"."agent_versions" ALTER COLUMN "goal" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "app"."agent_versions" ALTER COLUMN "temperature" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "app"."agent_versions" ADD CONSTRAINT "agent_versions_values_check" CHECK ("version_number" > 0 AND ("temperature" IS NULL OR ("temperature" >= 0 AND "temperature" <= 2)) AND ("max_tokens" IS NULL OR "max_tokens" > 0) AND "retry_max" >= 0 AND "retry_backoff_ms" >= 0 AND ("timeout_seconds" IS NULL OR "timeout_seconds" > 0))`,
    );
    await queryRunner.query(`
      UPDATE app.templates
      SET bundle = jsonb_set(
        bundle,
        '{agents}',
        COALESCE((
          SELECT jsonb_agg(
            CASE
              WHEN COALESCE(btrim(agent->>'instructions'), '') <> '' THEN agent
              ELSE agent || jsonb_build_object(
                'instructions',
                NULLIF(
                  btrim(concat_ws(
                    E'\\n\\n',
                    NULLIF(
                      concat_ws(
                        ' ',
                        CASE WHEN NULLIF(btrim(agent->>'role'), '') IS NOT NULL
                          THEN 'You are ' || btrim(agent->>'role') || '.' END,
                        CASE WHEN NULLIF(btrim(agent->>'goal'), '') IS NOT NULL
                          THEN 'Goal: ' || btrim(agent->>'goal') || '.' END
                      ),
                      ''
                    ),
                    NULLIF(btrim(agent->>'systemPrompt'), '')
                  )),
                  ''
                )
              )
            END
          )
          FROM jsonb_array_elements(bundle->'agents') AS agent
        ), bundle->'agents')
      )
      WHERE bundle ? 'agents'
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "app"."agent_versions" DROP CONSTRAINT "agent_versions_values_check"`,
    );
    await queryRunner.query(
      `UPDATE "app"."agent_versions" SET "role" = '' WHERE "role" IS NULL`,
    );
    await queryRunner.query(
      `UPDATE "app"."agent_versions" SET "goal" = '' WHERE "goal" IS NULL`,
    );
    await queryRunner.query(
      `UPDATE "app"."agent_versions" SET "temperature" = 0 WHERE "temperature" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "app"."agent_versions" ALTER COLUMN "role" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "app"."agent_versions" ALTER COLUMN "goal" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "app"."agent_versions" ALTER COLUMN "temperature" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "app"."agent_versions" ADD CONSTRAINT "agent_versions_values_check" CHECK ("version_number" > 0 AND "temperature" >= 0 AND "temperature" <= 2 AND ("max_tokens" IS NULL OR "max_tokens" > 0) AND "retry_max" >= 0 AND "retry_backoff_ms" >= 0 AND ("timeout_seconds" IS NULL OR "timeout_seconds" > 0))`,
    );
  }
}
