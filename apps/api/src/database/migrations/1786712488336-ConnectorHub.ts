import { MigrationInterface, QueryRunner } from "typeorm";

export class ConnectorHub1786712488336 implements MigrationInterface {
    name = 'ConnectorHub1786712488336'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TYPE "app"."tool_kind" ADD VALUE IF NOT EXISTS 'mcp'`);
        await queryRunner.query(`CREATE TYPE "app"."connector_kind" AS ENUM('mcp')`);
        await queryRunner.query(`CREATE TYPE "app"."connector_auth_type" AS ENUM('oauth2', 'bearer', 'none')`);
        await queryRunner.query(`CREATE TABLE "app"."connectors" ("id" uuid NOT NULL, "key" character varying NOT NULL, "name" character varying NOT NULL, "description" text, "kind" "app"."connector_kind" NOT NULL, "auth_type" "app"."connector_auth_type" NOT NULL, "mcp_url" character varying, "oauth_config" jsonb NOT NULL DEFAULT '{}', "config_schema" jsonb NOT NULL DEFAULT '{}', "is_seed" boolean NOT NULL DEFAULT false, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_7b6fdd4504f608a94fb344918ee" UNIQUE ("key"), CONSTRAINT "PK_c1334e2a68a8de86d1732a8e3fb" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "app"."connector_connection_status" AS ENUM('pending', 'connected', 'error')`);
        await queryRunner.query(`CREATE TABLE "app"."connector_connections" ("id" uuid NOT NULL, "workspace_id" uuid NOT NULL, "connector_id" uuid NOT NULL, "status" "app"."connector_connection_status" NOT NULL, "display_name" character varying NOT NULL, "mcp_url_override" character varying, "access_token_enc" text, "refresh_token_enc" text, "expires_at" TIMESTAMP WITH TIME ZONE, "scopes" text array NOT NULL DEFAULT '{}', "metadata" jsonb NOT NULL DEFAULT '{}', "last_error" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "connector_connections_workspace_connector_name_unique" UNIQUE ("workspace_id", "connector_id", "display_name"), CONSTRAINT "PK_107932f165f86af81176ae739b9" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "app"."tools" ADD "connector_id" uuid`);
        await queryRunner.query(`ALTER TABLE "app"."connector_connections" ADD CONSTRAINT "FK_53826808cbf6a978dbb60d36310" FOREIGN KEY ("workspace_id") REFERENCES "app"."workspaces"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "app"."connector_connections" ADD CONSTRAINT "FK_3fff8f5ad477145f7d8c8d6bca8" FOREIGN KEY ("connector_id") REFERENCES "app"."connectors"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "app"."tools" ADD CONSTRAINT "FK_8f93ace4775d6e5fbfbce0f8396" FOREIGN KEY ("connector_id") REFERENCES "app"."connectors"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "app"."tools" DROP CONSTRAINT "FK_8f93ace4775d6e5fbfbce0f8396"`);
        await queryRunner.query(`ALTER TABLE "app"."connector_connections" DROP CONSTRAINT "FK_3fff8f5ad477145f7d8c8d6bca8"`);
        await queryRunner.query(`ALTER TABLE "app"."connector_connections" DROP CONSTRAINT "FK_53826808cbf6a978dbb60d36310"`);
        await queryRunner.query(`ALTER TABLE "app"."tools" DROP COLUMN "connector_id"`);
        await queryRunner.query(`DROP TABLE "app"."connector_connections"`);
        await queryRunner.query(`DROP TYPE "app"."connector_connection_status"`);
        await queryRunner.query(`DROP TABLE "app"."connectors"`);
        await queryRunner.query(`DROP TYPE "app"."connector_auth_type"`);
        await queryRunner.query(`DROP TYPE "app"."connector_kind"`);
    }

}
